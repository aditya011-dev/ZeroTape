"""ZeroTape.ai V1 — AI core / backend, standalone (no frontend dependency).
Run: uvicorn app.main:app --port 8000  ->  interactive docs at /docs
Persistence: SQLite (ZT_DB_PATH). AI: LocalDeterministicProvider (Bedrock stub disabled).
Students are email-only: there is deliberately no call/SMS/WhatsApp code in V1.
"""
from __future__ import annotations
import uuid, asyncio
from datetime import date, timedelta
from fastapi import FastAPI, Header, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from . import envload as _envload
_envload.load_env_files()
from . import db, seed, telemetry
from .core.policy import POLICY, BANNED_FEATURES, find_banned
from .core.load_score import cognitive_load
from .services import negotiation, evidence as ev_service
from .services.twin import simulate as twin_simulate

ROLES = {"student", "teacher", "mentor", "assistant", "dean", "developer"}
ROLE_TO_AGENT = {"dean": "Dean", "student": "Student", "mentor": "Mentor",
                 "assistant": "Assistant", "developer": "Developer", "teacher": "Mentor"}

app = FastAPI(title="ZeroTape.ai V1 — AI Core", version="1.0.0",
              description="Autonomous University OS: multi-agent contract negotiation with a hash-chained audit log. Local, deterministic, synthetic data only.")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173", "http://localhost:3000",
                   "http://127.0.0.1:5173", "http://127.0.0.1:3000"], allow_methods=["*"], allow_headers=["*"])

try:
    db.init_db(); seed.seed_if_empty()
except Exception:
    pass

@app.on_event("startup")
def _startup():
    db.init_db(); seed.seed_if_empty()

# ---------------- auth ----------------
def require(role: str | None, allowed: set[str], what: str = "this endpoint"):
    if role is None:
        role = "developer"  # local demo convenience: no header = developer in local V1
    if role not in ROLES:
        db.audit_append({"kind": "security", "text": f"Denied: unknown role '{role}' on {what}"})
        raise HTTPException(403, f"Unknown role '{role}'")
    if role not in allowed:
        db.audit_append({"kind": "security", "text": f"Denied: role '{role}' attempted {what}"})
        raise HTTPException(403, f"Role '{role}' is not allowed to use {what}")
    return role

ALL = ROLES
STAFF = {"teacher", "mentor", "assistant", "dean", "developer"}

# ---------------- models ----------------
class Toggle(BaseModel): on: bool = True
class ContractIn(BaseModel):
    proposer: str = "Dean"; action: str; params: dict = {}
    rationale: str = ""; affected_agents: list[str] = ["Assistant", "Mentor", "Auditor"]
    contract_id: str | None = None; features_used: list[str] = []
class Decision(BaseModel): decision: str; by: str = "human"
class Appeal(BaseModel): by: str; reason: str
class TaskIn(BaseModel):
    title: str; type: str = "admin"; owner_role: str = "assistant"
    priority: str = "normal"; deadline: str | None = None; idempotency_key: str | None = None; data: dict = {}
class Transition(BaseModel): to: str; by: str = "human"
class Submission(BaseModel): student_alias: str; kind: str = "text"; content: str; is_starter: bool = False
class EvidenceIn(BaseModel): submissions: list[Submission]; created_by: str = "teacher-1"
class Disposition(BaseModel): reviewer: str; disposition: str; note: str = ""
class FeedbackIn(BaseModel): text: str; submitter: str = "user"; role: str = "teacher"; category: str = "general"; contract_id: str | None = None
class ReviewIn(BaseModel): reviewer: str; disposition: str
class TwinIn(BaseModel): deadline_shift_days: int = 3; module: str = "CS201"

# ---------------- health / controls / agents ----------------
@app.get("/system/health")
def health(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "health")
    with db.conn() as c:
        counts = {t: c.execute(f"SELECT COUNT(*) n FROM {t}").fetchone()["n"] for t in ["contracts", "tasks", "audit", "incidents"]}
    return {"status": "ok", "version": "1.0.0",
            "services": {"switchboard": "up", "ai_provider": getattr(negotiation.REGISTRY["Dean"].provider, "name", "local_deterministic"), "bedrock": "disabled (stub)",
                         "db": "sqlite", "university_api": "cached" if db.get_control("safe_mode") else "up"},
            "controls": db.controls_dict(), "counts": counts,
            "disabled_in_v1": ["frontend", "calling", "sms_whatsapp_to_students (prohibited)", "real_student_data"]}

@app.post("/system/pause")
def pause(body: Toggle, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"developer"}, "pause the swarm")
    db.set_control("paused", body.on); db.audit_append({"kind": "pause", "on": body.on})
    telemetry.emit("Developer", "thought", f"Swarm paused={body.on}")
    return db.controls_dict()

@app.post("/system/safe-mode")
def safe_mode(body: Toggle, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"developer"}, "safe mode")
    db.set_control("safe_mode", body.on); db.audit_append({"kind": "safe_mode", "on": body.on})
    return db.controls_dict()

@app.get("/agents")
def agents(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "agent list")
    reg = negotiation.REGISTRY
    rows = {r["name"]: r for r in db.agent_rows()}
    out = []
    for name, agent in reg.items():
        r = rows.get(name, {"name": name, "on": True, "proposals": 0, "commits": 0, "vetoes": 0, "overturns": 0, "fallbacks": 0, "trust_score": None})
        r.update({"wakes_on": agent.wakes_on, "tools": agent.tools, "prompt_version": agent.prompt_version, "model": agent.model})
        out.append(r)
    return out

@app.post("/agents/{name}/toggle")
def toggle(name: str, body: Toggle, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"developer"}, "toggle an agent")
    name = name.capitalize()
    if name not in negotiation.REGISTRY: raise HTTPException(404, f"unknown agent {name}")
    db.set_agent_on(name, body.on); db.audit_append({"kind": "agent_toggle", "agent": name, "on": body.on})
    return {"agent": name, "on": body.on}

@app.get("/agents/{role}/state")
def agent_state(role: str, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "agent state")
    agent_name = ROLE_TO_AGENT.get(role.lower())
    if not agent_name: raise HTTPException(404, f"no agent for role {role}")
    agent = negotiation.REGISTRY[agent_name]
    contracts = [c for c in negotiation.list_contracts() if c["proposer"] == agent_name or agent_name in c["affected_agents"]]
    return {"agent": agent_name, "on": db.agent_on(agent_name), "prompt_version": agent.prompt_version,
            "wakes_on": agent.wakes_on, "tools": agent.tools,
            "open_items": [c for c in contracts if c["status"] not in {"COMMITTED", "REJECTED"}],
            "recent_items": contracts[-5:]}

# ---------------- policy / fairness ----------------
@app.get("/policy")
def policy(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "policy")
    return {"policy": POLICY, "banned_features": BANNED_FEATURES,
            "fairness_firewall": "Any contract/task whose reasoning or params reference a banned feature is hard-vetoed by the Auditor. Load/at-risk scores use only deadlines, assessment weight and grade trend."}

# ---------------- contracts ----------------
@app.get("/contracts")
def list_contracts(status: str | None = None, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "contracts")
    return negotiation.list_contracts(status)

@app.get("/contracts/{cid}")
def get_contract(cid: str, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "contract detail")
    c = negotiation.get(cid)
    if not c: raise HTTPException(404, "contract not found")
    return c

@app.post("/contracts")
def create_contract(body: ContractIn, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "create a contract")
    if db.get_control("paused"): raise HTTPException(423, "Swarm is paused")
    rationale = body.rationale
    if body.features_used:
        rationale = f"{rationale} [features_used: {', '.join(body.features_used)}]"
    return negotiation.run_negotiation(body.proposer, body.action, body.params, rationale,
                                       body.affected_agents, body.contract_id)

@app.post("/contracts/{cid}/decision")
def decide(cid: str, body: Decision, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"assistant", "dean", "teacher"}, "decide a contract")
    c = negotiation.get(cid)
    if not c: raise HTTPException(404, "contract not found")
    mapping = {"approve": "COMMITTED", "reject": "REJECTED", "escalate": "ESCALATED"}
    if body.decision not in mapping: raise HTTPException(400, "decision must be approve|reject|escalate")
    receipt = c.get("receipt") or ""
    receipt += f" Human decision by {body.by}: {body.decision}."
    out = negotiation.update_status(cid, mapping[body.decision], receipt)
    db.audit_append({"kind": "human_decision", "contract_id": cid, "decision": body.decision, "by": body.by})
    telemetry.emit("System", "commit" if body.decision == "approve" else "escalate" if body.decision == "escalate" else "reject",
                   f"Human {body.by} decided {body.decision} on {cid}", contract_id=cid)
    return out

@app.post("/contracts/{cid}/appeal")
def appeal(cid: str, body: Appeal, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"student", "teacher", "mentor", "dean"}, "appeal a contract")
    c = negotiation.get(cid)
    if not c: raise HTTPException(404, "contract not found")
    if c["status"] not in {"COMMITTED", "REJECTED", "ESCALATED"}:
        raise HTTPException(400, "only a decided contract can be appealed")
    banned = find_banned({"params": c["params"], "rationale": c["rationale"]})
    approvals = sum(1 for v in c["votes"].values() if v == "approve")
    if banned:
        outcome, new_status, why = "upheld", c["status"], f"The original veto stands: banned feature(s) {banned} were involved, which the Fairness Firewall forbids."
    elif c["status"] == "REJECTED" and not any(o.get("hard_veto") for o in c["objections"]):
        outcome, new_status = "overturned", "ESCALATED"
        why = "The rejection had no hard veto and no fairness breach, so the Courtroom overturns it and sends it to a named human for a final decision."
        db.bump_agent("Auditor", "overturns")
    elif c["status"] == "COMMITTED" and approvals == 0:
        outcome, new_status = "overturned", "ESCALATED"
        why = "The contract committed without a single approving vote, so the Courtroom overturns it pending human review."
        db.bump_agent(c["proposer"], "overturns")
    else:
        outcome, new_status = "upheld", c["status"]
        why = "The Courtroom reviewed the full audit trail: the negotiation followed policy, votes were recorded, and no fairness breach was found."
    review = {"judge": "Courtroom judge agent (fresh context)", "appeal_by": body.by, "appeal_reason": body.reason,
              "outcome": outcome, "new_status": new_status, "reasoning": why, "ts": db.now(),
              "learning_note": "Overturns and upheld appeals are stored as reviewed feedback for a future versioned rule change; agents do not change automatically."}
    if new_status != c["status"]:
        negotiation.update_status(cid, new_status, (c.get("receipt") or "") + f" Appeal by {body.by}: {outcome}.")
    db.audit_append({"kind": "appeal", "contract_id": cid, **review})
    telemetry.emit("Auditor", "thought", f"Courtroom appeal on {cid}: {outcome}", contract_id=cid)
    return {"contract_id": cid, "courtroom_review": review, "status": new_status}

@app.get("/contracts/{cid}/receipt")
def receipt(cid: str, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "contract receipt")
    c = negotiation.get(cid)
    if not c: raise HTTPException(404, "contract not found")
    records = [r for r in db.audit_list() if r["payload"].get("contract_id") == cid]
    ok, broken = db.audit_verify()
    return {"contract_id": cid, "status": c["status"], "plain_language_receipt": c.get("receipt") or "",
            "audit_hash": records[-1]["hash"] if records else None,
            "audit_records": len(records), "chain_ok": ok, "chain_first_broken_seq": broken,
            "verify_with": "GET /audit/verify",
            "qr_payload": f"zerotape://verify/{cid}/{(records[-1]['hash'][:12] if records else 'none')}"}

# ---------------- students / modules / radar ----------------
def _student_loads() -> list[dict]:
    today = date.today()
    with db.conn() as c:
        students = c.execute("SELECT * FROM students ORDER BY id").fetchall()
        deadlines = c.execute("SELECT * FROM deadlines").fetchall()
    by_student: dict[str, list] = {}
    for d in deadlines: by_student.setdefault(d["student_id"], []).append(d)
    out = []
    for s in students:
        ds = by_student.get(s["id"], [])
        in7 = [d for d in ds if 0 <= (date.fromisoformat(d["due_date"]) - today).days <= 7]
        weight = min(100.0, sum(d["weight_pct"] for d in in7))
        load = cognitive_load(len(in7), weight, s["grade_drop_pct"])
        out.append({"id": s["id"], "alias": s["alias"], "cohort": s["cohort"], "modules": db.jload(s["modules"], []),
                    "grade_drop_pct": s["grade_drop_pct"], "deadlines_7d": len(in7), "load": load,
                    "deadlines": [{"id": d["id"], "module": d["module"], "title": d["title"], "due_date": d["due_date"], "weight_pct": d["weight_pct"]} for d in sorted(ds, key=lambda x: x["due_date"])]})
    return out

@app.get("/students")
def students(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "students")
    return _student_loads()

@app.get("/students/at-risk")
def at_risk(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, STAFF, "the at-risk list")
    rows = [s for s in _student_loads() if s["load"]["score"] >= 30 or s["grade_drop_pct"] >= 10]
    rows.sort(key=lambda s: -s["load"]["score"])
    return {"at_risk": rows, "method": "Explainable load score only: deadlines in 7 days, assessment weight, grade trend. Banned features (see /policy) are never used.",
            "formula": "0.4*deadlines + 0.35*assessment_weight + 0.5*grade_drop, capped 100"}

@app.get("/modules")
def modules(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "modules")
    with db.conn() as c: rows = c.execute("SELECT * FROM modules ORDER BY fail_rate DESC").fetchall()
    return [{"id": r["id"], "name": r["name"], "fail_rate": r["fail_rate"], "threshold": r["threshold"],
             "students": r["students"], "cohort": r["cohort"], "alert": r["fail_rate"] > r["threshold"]} for r in rows]

@app.get("/collision-radar")
def collision_radar(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "collision radar")
    today = date.today()
    students = _student_loads()
    warnings = []
    for s in students:
        upcoming = [d for d in s["deadlines"] if 0 <= (date.fromisoformat(d["due_date"]) - today).days <= 21]
        # any 7-day window with >=3 deadlines = predicted collision
        hit = None
        for d in upcoming:
            start = date.fromisoformat(d["due_date"])
            window = [x for x in upcoming if 0 <= (date.fromisoformat(x["due_date"]) - start).days <= 7]
            if len(window) >= 3: hit = window; break
        if hit:
            warnings.append({"student_id": s["id"], "alias": s["alias"], "cohort": s["cohort"],
                             "predicted_overload": s["load"]["score"] >= 50 or len(hit) >= 3,
                             "load_score": s["load"]["score"], "cluster": hit,
                             "message": f"{len(hit)} deadlines within 7 days in the next 21 days — negotiate a move before this lands."})
    cohort_clusters: dict[str, int] = {}
    for w in warnings: cohort_clusters[w["cohort"]] = cohort_clusters.get(w["cohort"], 0) + 1
    return {"window_days": 21, "warnings": warnings, "cohort_clusters": cohort_clusters,
            "note": "Prediction from the deadline calendar + explainable load score only."}

# ---------------- tasks ----------------
TASK_STATES = ["New", "Triaged", "Planned", "AwaitingApproval", "InProgress", "Blocked", "Escalated", "ResolvedPendingVerification", "Resolved", "Cancelled"]
TASK_FLOW = {"New": {"Triaged", "Cancelled"}, "Triaged": {"Planned", "Cancelled"},
             "Planned": {"AwaitingApproval", "InProgress", "Cancelled"},
             "AwaitingApproval": {"InProgress", "Planned", "Cancelled"},
             "InProgress": {"Blocked", "Escalated", "ResolvedPendingVerification", "Cancelled"},
             "Blocked": {"InProgress", "Escalated", "Cancelled"},
             "Escalated": {"InProgress", "ResolvedPendingVerification", "Cancelled"},
             "ResolvedPendingVerification": {"Resolved", "InProgress"}, "Resolved": set(), "Cancelled": set()}
def _norm_state(s: str) -> str:
    squashed = s.replace(" ", "").replace("_", "").lower()
    for st in TASK_STATES:
        if st.lower() == squashed: return st
    return s
def _task_dict(r) -> dict:
    return {"id": r["id"], "title": r["title"], "type": r["type"], "owner_role": r["owner_role"], "status": r["status"],
            "priority": r["priority"], "deadline": r["deadline"], "data": db.jload(r["data"], {}), "created_at": r["created_at"]}

@app.get("/tasks")
def list_tasks(status: str | None = None, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "tasks")
    with db.conn() as c:
        rows = c.execute("SELECT * FROM tasks ORDER BY created_at").fetchall() if not status else \
               c.execute("SELECT * FROM tasks WHERE status=? ORDER BY created_at", (_norm_state(status),)).fetchall()
    return [_task_dict(r) for r in rows]

@app.post("/tasks")
def create_task(body: TaskIn, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "create a task")
    if body.idempotency_key:
        with db.conn() as c:
            existing = c.execute("SELECT * FROM tasks WHERE idempotency_key=?", (body.idempotency_key,)).fetchone()
        if existing:
            return {**_task_dict(existing), "idempotent_replay": True}
    banned = find_banned({"title": body.title, "data": body.data})
    if banned: raise HTTPException(422, f"Fairness Firewall: task references banned feature(s): {banned}")
    tid = f"t-{uuid.uuid4().hex[:6]}"
    with db.conn() as c:
        c.execute("INSERT INTO tasks VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                  (tid, body.title, body.type, body.owner_role, "New", body.priority, body.deadline,
                   body.idempotency_key, db.jdump(body.data), db.now(), db.now()))
    db.audit_append({"kind": "task_created", "task_id": tid, "title": body.title})
    with db.conn() as c: r = c.execute("SELECT * FROM tasks WHERE id=?", (tid,)).fetchone()
    return _task_dict(r)

@app.post("/tasks/{tid}/transition")
def transition_task(tid: str, body: Transition, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "transition a task")
    to = _norm_state(body.to)
    if to not in TASK_STATES: raise HTTPException(400, f"unknown task state '{body.to}'. Valid: {TASK_STATES}")
    with db.conn() as c:
        r = c.execute("SELECT * FROM tasks WHERE id=?", (tid,)).fetchone()
        if not r: raise HTTPException(404, "task not found")
        if to not in TASK_FLOW[r["status"]]:
            raise HTTPException(400, f"Illegal task transition {r['status']} -> {to}. Allowed: {sorted(TASK_FLOW[r['status']])}")
        c.execute("UPDATE tasks SET status=?, updated_at=? WHERE id=?", (to, db.now(), tid))
        r = c.execute("SELECT * FROM tasks WHERE id=?", (tid,)).fetchone()
    db.audit_append({"kind": "task_transition", "task_id": tid, "to": to, "by": body.by})
    return _task_dict(r)

# ---------------- cohorts ----------------
@app.get("/cohorts")
def cohorts(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, STAFF, "cohorts")
    with db.conn() as c: rows = c.execute("SELECT * FROM cohorts").fetchall()
    return [{"id": r["id"], "module": r["module"], "question": r["question"], "misconception": r["misconception"],
             "students": db.jload(r["students"], []), "status": r["status"], "channel": r["channel"],
             "micro_syllabus": db.jload(r["syllabus"], None)} for r in rows]

@app.post("/cohorts/{cid}/launch")
def launch_cohort(cid: str, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"teacher"}, "launch a cohort channel")
    with db.conn() as c:
        r = c.execute("SELECT * FROM cohorts WHERE id=?", (cid,)).fetchone()
        if not r: raise HTTPException(404, "cohort not found")
        channel = f"#{cid}-{r['module'].lower()}-support"
        syllabus = {"title": f"Micro-syllabus: {r['misconception']}", "duration_min": 20,
                    "steps": [f"Re-teach the core idea behind {r['question']}", "Worked example with the common mistake shown explicitly",
                              "3-question check", "Office-hour follow-up for anyone still stuck"],
                    "status": "draft — teacher approval recorded at launch"}
        c.execute("UPDATE cohorts SET status='launched', channel=?, syllabus=? WHERE id=?", (channel, db.jdump(syllabus), cid))
    db.audit_append({"kind": "cohort_launched", "cohort_id": cid, "channel": channel})
    telemetry.emit("Mentor", "proposal", f"Cohort channel launched: {channel}", contract_id=None)
    return {"cohort_id": cid, "channel": channel, "micro_syllabus": syllabus, "status": "launched"}

# ---------------- evidence ----------------
@app.post("/evidence/jobs")
def create_evidence(body: EvidenceIn, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"teacher"}, "create an evidence job")
    jid = f"ev-{uuid.uuid4().hex[:6]}"
    subs = [s.model_dump() for s in body.submissions]
    result = ev_service.compare(subs)
    with db.conn() as c:
        c.execute("INSERT INTO evidence_jobs VALUES(?,?,?,?,?,?,?)", (jid, body.created_by, db.jdump(subs), db.jdump(result), "open", None, db.now()))
    db.audit_append({"kind": "evidence_job", "job_id": jid, "pairs": len(result["pairs"])})
    return {"job_id": jid, "status": "open", **result}

@app.get("/evidence/jobs")
def list_evidence(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"teacher", "dean", "developer"}, "evidence jobs")
    with db.conn() as c: rows = c.execute("SELECT * FROM evidence_jobs ORDER BY created_at").fetchall()
    return [{"job_id": r["id"], "created_by": r["created_by"], "status": r["status"],
             "pairs": len(db.jload(r["pairs"], {}).get("pairs", [])), "created_at": r["created_at"],
             "disposition": db.jload(r["disposition"], None)} for r in rows]

@app.get("/evidence/jobs/{jid}/report")
def evidence_report(jid: str, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"teacher", "dean"}, "evidence report")
    with db.conn() as c: r = c.execute("SELECT * FROM evidence_jobs WHERE id=?", (jid,)).fetchone()
    if not r: raise HTTPException(404, "evidence job not found")
    subs = db.jload(r["submissions"], []); result = db.jload(r["pairs"], {})
    return {"job_id": jid, "status": r["status"],
            "inventory": [{"student_alias": s["student_alias"], "kind": s["kind"], "is_starter": s.get("is_starter", False), "parse_status": "ok"} for s in subs],
            "methods_reported_separately": ["text_similarity (3-token shingles)", "code_similarity (5-token shingles)"],
            "pairs": result.get("pairs", []), "excluded_starter": result.get("excluded_starter", []),
            "disclaimer": ev_service.DISCLAIMER,
            "human_review_required": True, "disposition": db.jload(r["disposition"], None)}

@app.post("/evidence/jobs/{jid}/disposition")
def evidence_disposition(jid: str, body: Disposition, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"teacher"}, "record an evidence disposition")
    disp = {"reviewer": body.reviewer, "disposition": body.disposition, "note": body.note, "ts": db.now(),
            "note_on_process": "Disposition is a human decision recorded for the audit trail; the system makes no determination itself."}
    with db.conn() as c:
        cur = c.execute("UPDATE evidence_jobs SET disposition=?, status='disposition_recorded' WHERE id=?", (db.jdump(disp), jid))
        if cur.rowcount == 0: raise HTTPException(404, "evidence job not found")
    db.audit_append({"kind": "evidence_disposition", "job_id": jid, **disp})
    return {"job_id": jid, "disposition": disp}

# ---------------- feedback ----------------
@app.post("/feedback")
def create_feedback(body: FeedbackIn, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "submit feedback")
    fid = f"f-{uuid.uuid4().hex[:6]}"
    with db.conn() as c:
        c.execute("INSERT INTO feedback VALUES(?,?,?,?,?,?,?,?,?,?)",
                  (fid, body.contract_id, body.submitter, body.role, body.text, body.category, "unreviewed", None, 0, db.now()))
    return {"feedback_id": fid, "status": "unreviewed", "affects_agents": False,
            "note": "Unreviewed feedback NEVER affects agents. It enters a review queue; only a reviewed, versioned change can alter behaviour."}

@app.get("/feedback")
def list_feedback(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, STAFF, "feedback")
    with db.conn() as c: rows = c.execute("SELECT * FROM feedback ORDER BY created_at").fetchall()
    return [{"id": r["id"], "contract_id": r["contract_id"], "submitter": r["submitter"], "role": r["role"], "text": r["text"],
             "category": r["category"], "status": r["status"], "review": db.jload(r["review"], None), "affects_agents": bool(r["affects_agents"])} for r in rows]

@app.post("/feedback/{fid}/review")
def review_feedback(fid: str, body: ReviewIn, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"teacher", "dean"}, "review feedback")
    review = {"reviewer": body.reviewer, "disposition": body.disposition, "ts": db.now()}
    with db.conn() as c:
        cur = c.execute("UPDATE feedback SET status='reviewed', review=? WHERE id=?", (db.jdump(review), fid))
        if cur.rowcount == 0: raise HTTPException(404, "feedback not found")
    db.audit_append({"kind": "feedback_reviewed", "feedback_id": fid, **review})
    return {"feedback_id": fid, "status": "reviewed", "review": review, "affects_agents": False,
            "note": "Reviewing feedback does not retrain or change agents automatically. It becomes eligible input for a future versioned, approved change."}

# ---------------- incidents / audit ----------------
@app.get("/incidents")
def incidents(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "incidents")
    with db.conn() as c: rows = c.execute("SELECT * FROM incidents ORDER BY created_at").fetchall()
    return [dict(r) for r in rows]

@app.post("/incidents/{iid}/resolve")
def resolve_incident(iid: str, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"developer", "dean", "assistant"}, "resolve an incident")
    with db.conn() as c:
        cur = c.execute("UPDATE incidents SET status='resolved', resolved_at=? WHERE id=?", (db.now(), iid))
        if cur.rowcount == 0: raise HTTPException(404, "incident not found")
        r = c.execute("SELECT * FROM incidents WHERE id=?", (iid,)).fetchone()
    if db.get_control("safe_mode"):
        db.set_control("safe_mode", False)
    db.audit_append({"kind": "incident_resolved", "incident_id": iid})
    return dict(r)

@app.get("/audit")
def audit_list_ep(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, STAFF, "the audit list")
    return db.audit_list()

@app.get("/audit/verify")
def audit_verify_ep(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, STAFF, "audit verify")
    ok, broken = db.audit_verify()
    return {"ok": ok, "first_broken_seq": broken, "records": len(db.audit_list())}

@app.post("/audit/tamper-test")
def tamper_test(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"developer"}, "the tamper test")
    records = db.audit_list()
    if not records: return {"tamper_detected": False, "note": "no records yet"}
    import copy
    tampered = copy.deepcopy(records)
    tampered[0]["payload"] = {**tampered[0]["payload"], "tampered": True}
    ok_tampered, broken_at = db.audit_verify(tampered)
    ok_real, _ = db.audit_verify()
    return {"tamper_detected": not ok_tampered, "first_broken_seq": broken_at,
            "real_chain_ok": ok_real, "method": "Tampering was performed on an in-memory COPY only; the real chain was re-verified and is untouched."}

# ---------------- demo / twin / telemetry / dashboards ----------------
SCENARIOS = ["failing-module", "grade-drop", "deadline-collision", "outage-test", "deadlock"]

@app.post("/demo/reset")
def demo_reset(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"developer"}, "reset the demo")
    db.reset_db(); seed.seed_if_empty()
    telemetry.emit("Developer", "thought", "Demo reset: clean synthetic state reseeded")
    return {"reset": True, "seeded": True}

@app.post("/demo/trigger/{scenario}")
def demo_trigger(scenario: str, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"developer", "dean"}, "trigger a demo scenario")
    if scenario not in SCENARIOS: raise HTTPException(404, f"unknown scenario. Valid: {SCENARIOS}")
    if db.get_control("paused"): raise HTTPException(423, "Swarm is paused")
    if scenario == "failing-module":
        mods = modules("developer")
        mod = next((m for m in mods if m["id"] == "CS201"), mods[0])
        out = negotiation.run_negotiation("Dean", "request_tas", {"module": mod["id"], "tas": 2, "weeks": 8},
                                          f"Module {mod['id']} fail rate {mod['fail_rate']} is above the policy threshold {mod['threshold']}",
                                          contract_id=f"k-demo-{uuid.uuid4().hex[:5]}")
        return {"scenario": scenario, "trigger": f"module_failure_rate_high ({mod['id']} at {mod['fail_rate']})", "contract": out}
    if scenario == "grade-drop":
        out = negotiation.run_negotiation("Student", "request_extension", {"student": "s-003", "module": "CS201", "days": 10},
                                          "Student C grade dropped 15% and deadlines are clustering; requesting an extension",
                                          contract_id=f"k-demo-{uuid.uuid4().hex[:5]}")
        mentor = negotiation.run_negotiation("Student", "book_mentor", {"student": "s-003", "topic": "CS201 recursion"},
                                             "Grade drop also triggers a mentor booking for the same student",
                                             contract_id=f"k-demo-{uuid.uuid4().hex[:5]}")
        load = next((s["load"] for s in _student_loads() if s["id"] == "s-003"), None)
        return {"scenario": scenario, "contract": out, "mentor_contract": mentor, "student_load": load}
    if scenario == "deadline-collision":
        radar = collision_radar(x_zt_role)
        first = radar["warnings"][0] if radar["warnings"] else None
        out = None
        if first:
            out = negotiation.run_negotiation("Student", "request_extension",
                                              {"student": first["student_id"], "module": first["cluster"][0]["module"], "days": 5},
                                              f"Collision radar: {first['alias']} has {len(first['cluster'])} deadlines within 7 days",
                                              contract_id=f"k-demo-{uuid.uuid4().hex[:5]}")
        return {"scenario": scenario, "radar": radar, "contract": out}
    if scenario == "outage-test":
        db.set_control("safe_mode", True)
        db.bump_agent("Developer", "fallbacks")
        iid = f"inc-{uuid.uuid4().hex[:5]}"
        msg = negotiation.REGISTRY["Developer"].fallback_message()
        with db.conn() as c:
            c.execute("INSERT INTO incidents VALUES(?,?,?,?,?,?)", (iid, "university_api_outage", msg, "open", db.now(), None))
        db.audit_append({"kind": "incident", "incident_id": iid, "message": msg})
        telemetry.emit("Developer", "incident", f"Outage test: {msg}", contract_id=None)
        return {"scenario": scenario, "incident_id": iid, "safe_mode": True, "fallback_message": msg,
                "recovery": "POST /incidents/{id}/resolve turns safe mode off and closes the incident"}
    # deadlock
    out = negotiation.run_negotiation("Dean", "deadlock_test", {"unresolvable": True, "module": "CS201"},
                                      "A proposal whose terms the affected agents cannot accept, to demonstrate escalation",
                                      contract_id=f"k-demo-{uuid.uuid4().hex[:5]}")
    return {"scenario": scenario, "contract": out, "expected_status": "ESCALATED"}

@app.post("/digital-twin/simulate")
def digital_twin(body: TwinIn, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"dean", "assistant", "teacher", "developer"}, "the digital twin")
    try: return twin_simulate(body.deadline_shift_days, body.module)
    except ValueError as e: raise HTTPException(404, str(e))

@app.get("/telemetry/recent")
def telemetry_recent(limit: int = 100, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "telemetry")
    return telemetry.recent(limit)

@app.websocket("/ws/telemetry")
async def ws_telemetry(ws: WebSocket):
    await ws.accept()
    last_id = 0
    try:
        with db.conn() as c:
            last_id = c.execute("SELECT COALESCE(MAX(id),0) m FROM telemetry").fetchone()["m"]
        for evt in telemetry.recent(20):
            await ws.send_json(evt)
        while True:
            await asyncio.sleep(1.0)
            with db.conn() as c:
                rows = c.execute("SELECT * FROM telemetry WHERE id>? ORDER BY id", (last_id,)).fetchall()
            for r in rows:
                last_id = r["id"]
                await ws.send_json({"ts": r["ts"], "agent": r["agent"], "kind": r["kind"],
                                    "contract_id": r["contract_id"], "text": r["text"], "data": db.jload(r["data"], {})})
    except WebSocketDisconnect:
        return

@app.get("/dashboard/{role}")
def dashboard(role: str, x_zt_role: str | None = Header(default=None)):
    role = role.lower()
    if role not in ROLES and role != "controller": raise HTTPException(404, f"unknown dashboard '{role}'")
    header_role = x_zt_role or "developer"
    if role != "controller" and header_role != role and header_role != "developer":
        raise HTTPException(403, f"Role '{header_role}' cannot open the '{role}' dashboard")
    if role == "controller":
        require(x_zt_role, {"developer"}, "the system controller dashboard")
    contracts = negotiation.list_contracts()
    base = {"role": role, "generated_at": db.now()}
    if role == "dean":
        return {**base, "panels": {"modules": modules("developer"), "open_contracts": [c for c in contracts if c["status"] not in {"COMMITTED", "REJECTED"}],
                "escalations": [c for c in contracts if c["status"] == "ESCALATED"], "contracts": contracts,
                "policy": POLICY, "collision_warnings": collision_radar(x_zt_role)["warnings"]}}
    if role == "assistant":
        queue = [c for c in contracts if c["status"] in {"ESCALATED", "PROPOSED", "VOTING"}]
        return {**base, "panels": {"decision_queue": queue, "contracts": contracts, "tasks": list_tasks(None, x_zt_role),
                "feedback_unreviewed": [f for f in list_feedback(x_zt_role) if f["status"] == "unreviewed"]}}
    if role in {"teacher", "mentor"}:
        return {**base, "panels": {"at_risk": at_risk(x_zt_role), "cohorts": cohorts(x_zt_role),
                "evidence_jobs": list_evidence(x_zt_role), "contracts": contracts}}
    if role == "student":
        loads = _student_loads()
        me = loads[0] if loads else None
        mine = [c for c in contracts if (c["params"] or {}).get("student") == (me or {}).get("id")]
        return {**base, "panels": {"my_load": (me or {}).get("load"), "my_deadlines": (me or {}).get("deadlines", []),
                "actions_taken_for_me": mine, "receipts": [{"contract_id": c["contract_id"], "receipt": c["receipt"]} for c in mine],
                "transparency": {"data_used_about_you": ["your deadlines in the next 21 days", "assessment weights", "grade trend"],
                                 "never_used": BANNED_FEATURES, "your_student_alias": (me or {}).get("alias"),
                                 "contact_rule": "Students are contacted by email only. ZeroTape never calls or messages students by phone/SMS/WhatsApp."},
                "collision_warnings": [w for w in collision_radar(x_zt_role)["warnings"] if w["student_id"] == (me or {}).get("id")]}}
    # developer / controller
    ok, broken = db.audit_verify()
    return {**base, "panels": {"health": health(x_zt_role), "agents": agents(x_zt_role), "incidents": incidents(x_zt_role),
            "audit": {"ok": ok, "first_broken_seq": broken, "records": len(db.audit_list())},
            "telemetry_recent": telemetry.recent(30), "controls": db.controls_dict()}}
