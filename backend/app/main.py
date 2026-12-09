"""ZeroTape.ai V1 — AI core / backend, standalone (no frontend dependency).
Run: uvicorn app.main:app --port 8000  ->  interactive docs at /docs
Persistence: SQLite (ZT_DB_PATH). AI: LocalDeterministicProvider (Bedrock stub disabled).
Students are contacted by email and text message, never by phone call
(owner decision 2026-11-05). The mail layer (beta.26 engine, beta.27
transport, app/services/mail.py) runs on real Gmail: SMTP out, an
IMAP poller in, replies matched to their threads and answered
through the same governed paths as the Centre. The account and its
App Password live only in the backend's environment; until they
are set, everything waits in the tray with the plain reason
"Gmail is not connected yet". The in-app mailbox of beta.26 is
gone — the mail screens that remain are an oversight mirror for
the Dean, the Dean's Assistant and the controller.
There is deliberately no call code yet (calls are v4, staff only).
"""
from __future__ import annotations
import base64, os, tempfile, uuid, asyncio
from datetime import date, datetime, timedelta, timezone
from fastapi import FastAPI, Header, HTTPException, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel
from . import envload as _envload
_envload.load_env_files()
from . import db, seed, telemetry
from .core.policy import POLICY, BANNED_FEATURES, find_banned
from .core.plain import action_words, count_words, date_words, trait_words
from .core.load_score import cognitive_load
from .services import negotiation, evidence as ev_service
from .services import receipts as receipt_service, trust as trust_service, caps, shadow as shadow_service
from .services import policy_compiler, chaos as chaos_service, ask as ask_service, misconceptions as mc_service
from .services import rules as rules_service
from .services import directives as directives_service
from .services import departments as departments_service, deadlines as deadlines_service
from .services import reportcard as reportcard_service, shield as shield_service, learning as learning_service
from .services import centre as centre_service
from .services import meets as meets_service
from .services import briefing as briefing_service
from .services import mail as mail_service
from .services import assignments as assignments_service
from .services import routine as routine_service
from .services import watchers as watchers_service
from .services import teacher_rules as teacher_rules_service
from .services import auth as auth_service
from .services import keys as keys_service
from .services import d2l as d2l_service
from .services import d2l_sync as d2l_sync_service
from .services import checking as checking_service
from .services.twin import simulate as twin_simulate
from .brain import evaluate as brain_lab_evaluate
from .brain import shadow as brain_lab_shadow

APP_VERSION = "1.6.0-brain-level-up"

ROLES = {"student", "teacher", "mentor", "assistant", "dean", "developer"}
ROLE_TO_AGENT = {"dean": "Dean", "student": "Student", "mentor": "Mentor",
                 "assistant": "Assistant", "developer": "Developer", "teacher": "Mentor"}

app = FastAPI(title="ZeroTape.ai V1 — AI Core", version=APP_VERSION,
              description="Autonomous University OS: multi-agent contract negotiation with a hash-chained audit log. Local, deterministic, synthetic data only.")
_CORS_ORIGINS = ["http://localhost:5173", "http://localhost:3000",
                 "http://127.0.0.1:5173", "http://127.0.0.1:3000"]
# Production (v3 hosting): the deployed console's address is added by the
# host environment, comma-separated, so no code changes per deployment.
_CORS_ORIGINS += [o.strip() for o in os.environ.get("ZT_CORS_ORIGINS", "").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=_CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"],
                   allow_credentials=True)

try:
    db.init_db(); seed.seed_if_empty()
    departments_service.ensure_seed_department()
    policy_compiler.sync_live_policy()
except Exception:
    pass

@app.on_event("startup")
def _startup():
    db.init_db(); seed.seed_if_empty()
    try:
        departments_service.ensure_seed_department()
    except Exception:
        pass
    try:
        policy_compiler.sync_live_policy()
    except Exception:
        pass
    try:
        # The Gmail inbox watcher (beta.27): a quiet daemon thread.
        # While Gmail is unconfigured each cycle returns at once;
        # a failed cycle never takes the app down.
        mail_service.start_poller()
    except Exception:
        pass

@app.on_event("startup")
async def _startup_watchers():
    # The always-on engine (2026-11-27): an asyncio sweep loop on
    # the app's own event loop. Inert when ZT_WATCHERS is off; a
    # failed sweep is logged inside the loop and never takes the
    # app down.
    try:
        watchers_service.start_scheduler()
    except Exception:
        pass

@app.on_event("shutdown")
async def _shutdown_watchers():
    try:
        await watchers_service.stop_scheduler()
    except Exception:
        pass


# ---------------- sign-in gate (real ecosystem, 2026-11-27) ----------------
# With ZT_AUTH off (the default) this middleware is inert and the
# local demo behaves exactly as it always has. With sign-in on, the
# session cookie is the ONLY source of identity: the middleware
# resolves the signed-in person's part and writes it into the
# request's role headers itself, replacing anything the client
# sent — a role header from a browser is never trusted. A person
# whose key has been paused or retired is held at this door with
# the plain reason.
@app.middleware("http")
async def _auth_gate(request: Request, call_next):
    if not auth_service.auth_enabled():
        return await call_next(request)
    path = request.url.path
    if path == "/health" or path.startswith("/auth/") \
            or path.startswith("/d2l/"):
        # /d2l answers for itself: its endpoints resolve the
        # signed-in person from the session on their own, so a
        # person can connect D2L before they hold any part — the
        # identity still never comes from a client-sent header.
        return await call_next(request)
    user = auth_service.user_from_request(request)
    if user is None:
        return JSONResponse(
            {"detail": "Please sign in to use ZeroTape."}, status_code=401)
    hold = keys_service.access_hold(user["id"])
    if hold:
        return JSONResponse({"detail": hold}, status_code=403)
    identity = auth_service.identity_for_user(user)
    if not identity["roles"]:
        return JSONResponse(
            {"detail": "Your sign-in does not have a part in ZeroTape "
                       "yet. Claim your part, or enter a key."},
            status_code=403)
    sess = auth_service.session_from_request(request) or {}
    active = sess.get("role")
    if active not in identity["roles"]:
        active = identity["roles"][0]
    headers = [(k, v) for k, v in request.scope["headers"]
               if k not in (b"x-zt-role", b"x-zt-student-id")]
    headers.append((b"x-zt-role", active.encode()))
    if identity["kind"] == "student":
        headers.append((b"x-zt-student-id",
                        identity["student"]["id"].encode()))
    request.scope["headers"] = headers
    return await call_next(request)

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
    # Default deciding set (v2.0.0-beta.22): the Dean's Assistant is not
    # a voter on academic decisions — it runs the Dean's office.
    rationale: str = ""; affected_agents: list[str] = ["Mentor", "Student", "Auditor"]
    contract_id: str | None = None; features_used: list[str] = []
class Decision(BaseModel): decision: str; by: str = "human"
class Appeal(BaseModel):
    by: str; reason: str
    # Dean's Directive (beta.20): a Dean may attach a direction to her
    # challenge — the decision is then stopped at once and the named
    # approver answers for that one case. No Courtroom sits over the Dean.
    direction: str | None = None
    needs_approval_from: str | None = None
class DirectiveAnswer(BaseModel): approve: bool; by: str = ""
class TaskIn(BaseModel):
    title: str; type: str = "admin"; owner_role: str = "assistant"
    priority: str = "normal"; deadline: str | None = None; idempotency_key: str | None = None; data: dict = {}
class Transition(BaseModel): to: str; by: str = "human"
class Submission(BaseModel): student_alias: str; kind: str = "text"; content: str; is_starter: bool = False
class EvidenceIn(BaseModel): submissions: list[Submission]; created_by: str = "teacher-1"
class Disposition(BaseModel): reviewer: str; disposition: str; note: str = ""
class FeedbackIn(BaseModel): text: str; submitter: str = "user"; role: str = "teacher"; category: str = "general"; contract_id: str | None = None
class ReviewIn(BaseModel): reviewer: str; disposition: str
class TwinIn(BaseModel): deadline_shift_days: int = 3; module: str = "CS201"; disparity_threshold: float | None = None
class PolicyCompileIn(BaseModel): text: str; compiled_by: str = "dean"
class RuleProposeIn(BaseModel):
    text: str; by: str = ""
    # Scope (v2.0.0-beta.22, R5): "department" (the Dean decides) or
    # "own" (a teacher's own subject — live at once inside the ceiling).
    scope: str = "department"; module: str | None = None
class RuleDecideIn(BaseModel): approve: bool; reason: str = ""
class AskIn(BaseModel): question: str
class ZipIn(BaseModel): zip_base64: str; created_by: str = "teacher-1"
class LessonReview(BaseModel): reviewer: str; disposition: str; edits: dict | None = None
class ModuleIn(BaseModel):
    # Courses & Subjects (2026-11-04): `code` is the course code and becomes the
    # module id (e.g. "26CSE0104"). fail_rate/students are NOT accepted here —
    # they are measured by the system, never typed in by staff.
    code: str; name: str; cohort: str | None = None; threshold: float = 0.20
    credits: float | None = None; semester: str | None = None
    teacher: str | None = None; mentor: str | None = None; description: str | None = None
    department_id: str | None = None
class ModulePatch(BaseModel):
    # code is immutable (students + deadlines reference it): it is accepted in
    # the body only when identical to the path id, anything else is a 422.
    code: str | None = None
    name: str | None = None; cohort: str | None = None; threshold: float | None = None
    credits: float | None = None; semester: str | None = None
    teacher: str | None = None; mentor: str | None = None; description: str | None = None

# ---------------- health / controls / agents ----------------
@app.get("/health")
def plain_health():
    """The host's uptime check (production prep, 2026-11-27): plain, no
    sign-in and no role header, safe to expose — it answers only whether
    the app is up, which version it runs, and whether the database
    answers. The full health picture stays at /system/health, behind a
    role as before."""
    try:
        with db.conn() as c:
            c.execute("SELECT 1").fetchone()
        database = "reachable"
    except Exception:
        database = "unreachable"
    return {"status": "ok" if database == "reachable" else "degraded",
            "version": APP_VERSION, "database": database}


@app.get("/system/health")
def health(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "health")
    with db.conn() as c:
        counts = {t: c.execute(f"SELECT COUNT(*) n FROM {t}").fetchone()["n"] for t in ["contracts", "tasks", "audit", "incidents"]}
    return {"status": "ok", "version": APP_VERSION,
            "services": {"switchboard": "up", "ai_provider": getattr(negotiation.REGISTRY["Dean"].provider, "name", "local_deterministic"), "bedrock": "disabled (stub)",
                         "second_referee": "gemini" if negotiation.second_referee_enabled() else "off",
                         "db": "sqlite", "university_api": "cached" if db.get_control("safe_mode") else "up"},
            "controls": db.controls_dict(), "counts": counts,
            "agent_caps": caps.summary(),
            "shadow_agents": sorted(n for n, on in shadow_service.shadow_map().items() if on),
            "disabled_in_v1": ["frontend", "calling", "sms_whatsapp_to_students (prohibited)", "real_student_data"]}

@app.post("/system/pause")
def pause(body: Toggle, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"developer"}, "pause the swarm")
    db.set_control("paused", body.on); db.audit_append({"kind": "pause", "on": body.on})
    telemetry.emit("Developer", "thought", f"The agents were {'paused' if body.on else 'unpaused'}")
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
        r.update({"wakes_on": agent.wakes_on, "tools": agent.tools, "prompt_version": agent.prompt_version, "model": agent.model,
                  "shadow": shadow_service.is_shadow(name)})
        out.append(r)
    return out

@app.get("/agents/trust")
def agents_trust(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, STAFF, "agent trust scores")
    return trust_service.agent_trust()

@app.post("/agents/{name}/shadow")
def shadow_toggle(name: str, body: Toggle, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"developer"}, "toggle shadow mode for an agent")
    name = name.capitalize()
    if name not in negotiation.REGISTRY: raise HTTPException(404, f"unknown agent {name}")
    shadow_service.set_shadow(name, body.on)
    db.audit_append({"kind": "agent_shadow_toggle", "agent": name, "on": body.on})
    telemetry.emit("Developer", "thought", f"Test-only mode for {name} turned {'on' if body.on else 'off'}")
    return {"agent": name, "shadow": body.on,
            "note": "Test-only outcomes are written down as 'would have done' records and are never carried out."}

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
    version, _rules = policy_compiler.active_rules()
    return {"policy": POLICY, "banned_features": BANNED_FEATURES, "active_compiled_version": version,
            "fairness_firewall": "If a decision or task tries to use something on the never-use list, the fairness checker blocks it before any vote. Workload and at-risk scores use only deadlines, how much the work is worth, and grade trend."}

@app.post("/policy/compile")
def policy_compile(body: PolicyCompileIn, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"dean", "developer"}, "compile policy from handbook text")
    if not body.text.strip(): raise HTTPException(400, "no policy text supplied")
    out = policy_compiler.compile_policy(body.text, body.compiled_by)
    telemetry.emit("Dean", "thought", f"Policy compiled: {out['version']} ({len(out['rules'])} rules, {len(out['contradictions'])} contradictions)")
    return out

@app.get("/policy/versions")
def policy_versions(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "policy versions")
    return policy_compiler.versions()

# ---------------- rules system: suggest -> Dean approves -> live ----------------
@app.post("/rules/propose")
def rule_propose(body: RuleProposeIn, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"teacher", "mentor", "dean"}, "suggest a rule")
    if not body.text.strip(): raise HTTPException(400, "no rule text supplied")
    out = rules_service.propose(body.text.strip(), body.by.strip() or role, role,
                                scope=(body.scope or "department").lower(),
                                module=(body.module or "").strip().upper() or None)
    p = out["proposal"]
    telemetry.emit("Dean" if role == "dean" else "Mentor", "thought",
                   f"Rule suggested by {p['proposer']} ({role}): {p['status']}", contract_id=None)
    return out

@app.get("/rules/proposals")
def rule_proposals(x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"dean", "developer", "teacher", "mentor"}, "rule suggestions")
    if role in {"teacher", "mentor"}:
        return rules_service.list_proposals(role, proposer_role=role)
    return rules_service.list_proposals(role)

@app.post("/rules/proposals/{pid}/decide")
def rule_decide(pid: str, body: RuleDecideIn, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"dean"}, "decide a rule suggestion")
    out = rules_service.decide(pid, body.approve, body.reason, "dean")
    telemetry.emit("Dean", "thought",
                   f"Rule suggestion {pid}: {'approved — now live' if body.approve else 'said no'}", contract_id=None)
    return out

@app.get("/rules/active")
def rules_active(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "the rules in use")
    return rules_service.active()

# ---------------- teacher rules: the scoped tier (beta.46) ----------------
# A teacher's own rules for her own classes: proposed by a teacher
# or mentor, checked by the Dean agent, live provisionally at
# once, with the Dean told at that instant (her home feed reads
# GET /teacher-rules). Core rules are untouched by this tier.

class TeacherRuleIn(BaseModel):
    text: str

@app.post("/teacher-rules/preview")
def teacher_rule_preview(body: TeacherRuleIn, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"teacher", "mentor"}, "preview a rule for your classes")
    me = meets_service.identity_for(role, None)
    return teacher_rules_service.preview(body.text, teacher_id=me["id"])

@app.post("/teacher-rules")
def teacher_rule_propose(body: TeacherRuleIn, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"teacher", "mentor"}, "add a rule for your classes")
    if not body.text.strip(): raise HTTPException(400, "no rule text supplied")
    me = meets_service.identity_for(role, None)
    out = teacher_rules_service.propose(body.text, teacher_id=me["id"],
                                        teacher_name=me["name"])
    telemetry.emit("Dean", "thought",
                   f"Teacher rule by {out['teacher_name']} for {', '.join(out['modules'])}: {out['status']}",
                   contract_id=None)
    return out

@app.get("/teacher-rules")
def teacher_rules_list(x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"dean", "developer", "teacher", "mentor"},
                   "teacher rules")
    if role in {"teacher", "mentor"}:
        me = meets_service.identity_for(role, None)
        return teacher_rules_service.list_rules(teacher_id=me["id"])
    return teacher_rules_service.list_rules()

@app.post("/teacher-rules/{rid}/retire")
def teacher_rule_retire(rid: str, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"dean", "developer"}, "retire a teacher rule")
    out = teacher_rules_service.retire(rid, by="the Dean")
    if not out: raise HTTPException(404, "no such teacher rule")
    return out

@app.post("/teacher-rules/{rid}/promote")
def teacher_rule_promote(rid: str, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"dean"}, "promote a teacher rule")
    rule = teacher_rules_service.get(rid)
    if not rule: raise HTTPException(404, "no such teacher rule")
    # Promotion walks the EXISTING core path, as the Dean's own
    # suggestion — a compiled rule goes live core-wide at once; a
    # literal one becomes the Dean's guidance note, honestly.
    rules_service.propose(rule["text"], "the Dean", "dean")
    return teacher_rules_service.mark_promoted(rid, by="the Dean")

# ---------------- contracts ----------------
@app.get("/contracts")
def list_contracts(status: str | None = None, x_zt_role: str | None = Header(default=None),
                   x_zt_student_id: str | None = Header(default=None)):
    role = require(x_zt_role, ALL, "contracts")
    rows = negotiation.list_contracts(status)
    world = _seat_world(role, x_zt_student_id)
    if world is not None:
        # A case that names a course outside the seat's world is not
        # in the seat's payload at all; cases naming no course stay,
        # as department record the seat may still need to see.
        rows = [c for c in rows
                if not (c.get("params") or {}).get("module")
                or (c.get("params") or {}).get("module") in world]
    return negotiation.shape_many(rows, role)

@app.get("/contracts/{cid}")
def get_contract(cid: str, x_zt_role: str | None = Header(default=None),
                 x_zt_student_id: str | None = Header(default=None)):
    role = require(x_zt_role, ALL, "contract detail")
    c = negotiation.get(cid)
    if not c: raise HTTPException(404, "contract not found")
    world = _seat_world(role, x_zt_student_id)
    named = (c.get("params") or {}).get("module")
    if world is not None and named and named not in world:
        raise HTTPException(404, "contract not found")
    return negotiation.shape_for_user(c, role)

@app.post("/contracts")
def create_contract(body: ContractIn, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, ALL, "create a contract")
    if db.get_control("paused"): raise HTTPException(423, "Swarm is paused")
    rationale = body.rationale
    if body.features_used:
        rationale = f"{rationale} [features_used: {', '.join(body.features_used)}]"
    out = negotiation.run_negotiation(body.proposer, body.action, body.params, rationale,
                                      body.affected_agents, body.contract_id)
    return negotiation.shape_for_user(out, role)

@app.post("/contracts/{cid}/rework")
def send_rework(cid: str, x_zt_role: str | None = Header(default=None)):
    """Send the prepared fresh version of a caught proposal (fixing
    pass). The rework is recomputed from the stored record at send
    time — never trusted from the client — and runs the full usual
    negotiation, fairness check included. Only the proposer's own
    role (or the Dean) may send it."""
    role = require(x_zt_role, {"dean", "teacher", "mentor", "student", "assistant"},
                   "send the fixed proposal")
    c = negotiation.get(cid)
    if not c: raise HTTPException(404, "contract not found")
    rework = negotiation.prepare_rework(c)
    if rework is None:
        raise HTTPException(409, "There is no prepared fixed version of this "
                                 "proposal — it needs a fresh proposal written "
                                 "without the personal information.")
    agent_for_role = {"dean": "Dean", "teacher": "Mentor", "mentor": "Mentor",
                      "student": "Student", "assistant": "Assistant"}
    if role != "dean" and agent_for_role.get(role) != c["proposer"]:
        raise HTTPException(403, "Only the person who proposed this, or the "
                                 "Dean, can send the fixed version.")
    if db.get_control("paused"): raise HTTPException(423, "Swarm is paused")
    out = negotiation.run_negotiation(c["proposer"], rework["action"],
                                      rework["params"], rework["rationale"])
    db.audit_append({"kind": "rework_sent", "from_contract": cid,
                     "new_contract": out["contract_id"], "by_role": role})
    return negotiation.shape_for_user(out, role)

@app.post("/contracts/{cid}/decision")
def decide(cid: str, body: Decision, x_zt_role: str | None = Header(default=None)):
    # The final human call on an academic decision belongs to the Dean or
    # to a teacher/mentor — never to the Dean's Assistant (office-only,
    # v2.0.0-beta.22, register R3).
    require(x_zt_role, {"dean", "teacher", "mentor"}, "decide a contract")
    c = negotiation.get(cid)
    if not c: raise HTTPException(404, "contract not found")
    mapping = {"approve": "COMMITTED", "reject": "REJECTED", "escalate": "ESCALATED"}
    if body.decision not in mapping: raise HTTPException(400, "decision must be approve|reject|escalate")
    decision_words = {"approve": "approved it", "reject": "turned it down",
                      "escalate": "sent it to a senior decision-maker"}
    receipt = c.get("receipt") or ""
    receipt += f" A person made the final call: {body.by} {decision_words[body.decision]}."
    out = negotiation.update_status(cid, mapping[body.decision], receipt)
    out = negotiation.shape_for_user(out, x_zt_role)
    db.audit_append({"kind": "human_decision", "contract_id": cid, "decision": body.decision, "by": body.by})
    telemetry.emit("System", "commit" if body.decision == "approve" else "escalate" if body.decision == "escalate" else "reject",
                   f"A person ({body.by}) decided on {cid}: {decision_words[body.decision]}", contract_id=cid)
    return out

@app.post("/contracts/{cid}/appeal")
def appeal(cid: str, body: Appeal, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"student", "teacher", "mentor", "dean"}, "appeal a contract")
    c = negotiation.get(cid)
    if not c: raise HTTPException(404, "contract not found")
    if c["status"] not in {"COMMITTED", "REJECTED", "ESCALATED"}:
        raise HTTPException(400, "only a decided contract can be appealed")
    # --- Dean's Directive (beta.20): a challenge WITH a direction is not
    # judged by the Courtroom at all. The Dean is the top authority: the
    # decision freezes at once and the named approver answers for this
    # one case. Only the Dean can issue one; everyone else's challenge —
    # and a Dean challenge without a direction — keeps the Courtroom
    # flow below, untouched.
    if body.direction and body.direction.strip():
        if role != "dean":
            db.audit_append({"kind": "security", "text": f"Denied: role '{role}' tried to stop a decision with a direction"})
            raise HTTPException(403, "Only the Dean can stop a decision and give a direction — every other challenge goes to the checker")
        approver = (body.needs_approval_from or "").strip().lower()
        if approver not in directives_service.APPROVER_ROLES:
            raise HTTPException(400, "a direction must name whose approval this case needs: the subject's mentor or teacher")
        d = directives_service.issue(c, body.direction.strip(), approver, body.by)
        return {"contract_id": cid, "outcome": "directed", "status": "ON_HOLD", "directive": d}
    banned = find_banned({"params": c["params"], "rationale": c["rationale"]})
    approvals = sum(1 for v in c["votes"].values() if v == "approve")
    if banned:
        outcome, new_status, why = "upheld", c["status"], f"We checked the whole record again. The proposal used {', '.join(trait_words(b) for b in banned)} — personal background information never belongs in a decision, so this one stays as it is while a fixed version is prepared."
    elif c["status"] == "REJECTED" and not any(o.get("hard_veto") for o in c["objections"]):
        outcome, new_status = "overturned", "ESCALATED"
        why = "The decision to turn this down had no fairness block behind it, so it is overturned and sent to a named human for the final say."
        db.bump_agent("Auditor", "overturns")
    elif c["status"] == "COMMITTED" and approvals == 0:
        outcome, new_status = "overturned", "ESCALATED"
        why = "This was approved without a single yes vote, so it is overturned and sent to a human to look at it again."
        db.bump_agent(c["proposer"], "overturns")
    else:
        outcome, new_status = "upheld", c["status"]
        why = "The Courtroom read the full record: the rules were followed, the votes were written down, and no fairness problem was found — the decision stands."
    review = {"judge": "Courtroom judge agent (reads only this case's full record)", "appeal_by": body.by, "appeal_reason": body.reason,
              "outcome": outcome, "new_status": new_status, "reasoning": why, "ts": db.now(),
              "learning_note": "Overturned and upheld appeals are kept as checked feedback for a future agreed rule change; the agents never change on their own."}
    if new_status != c["status"]:
        negotiation.update_status(cid, new_status, (c.get("receipt") or "") + f" Appeal by {body.by} — Courtroom outcome: {outcome}.")
    # Courtroom/Appeals upgrade: every appeal is stored, and an OVERTURN creates
    # a reviewed learning note attached to the proposer agent. Notes are
    # informational only — visible in GET /appeals and GET /agents/trust, and
    # NEVER auto-applied to agent behaviour.
    learning_note = None
    if outcome == "overturned":
        learning_note = (f"Learning note for {c['proposer']} (checked by a person, for information only): your suggestion "
                         f"to {action_words(c['action'])} on decision {cid} was overturned on appeal. The Courtroom's reason: {why} "
                         "A person should check that any similar suggestion deals with this first.")
    appeal_id = f"ap-{uuid.uuid4().hex[:6]}"
    with db.conn() as conn:
        conn.execute("INSERT INTO appeals VALUES(?,?,?,?,?,?,?,?,?,?)",
                     (appeal_id, cid, body.by, body.reason, outcome, new_status, why, learning_note, c["proposer"], db.now()))
    db.audit_append({"kind": "appeal", "contract_id": cid, "appeal_id": appeal_id, **review})
    telemetry.emit("Auditor", "thought", f"Courtroom appeal on {cid}: {outcome}", contract_id=cid)
    return {"contract_id": cid, "courtroom_review": review, "status": new_status,
            "appeal_id": appeal_id, "learning_note": learning_note, "learning_note_attached_to": c["proposer"] if learning_note else None}

@app.get("/appeals")
def list_appeals(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, STAFF, "appeals")
    with db.conn() as conn:
        rows = conn.execute("SELECT * FROM appeals ORDER BY created_at").fetchall()
    return [{"appeal_id": r["id"], "contract_id": r["contract_id"], "by": r["by"], "reason": r["reason"],
             "status": r["outcome"], "outcome": r["outcome"], "new_status": r["new_status"],
             "reasoning": r["reasoning"], "learning_note": r["learning_note"],
             "learning_note_attached_to": r["attached_to"], "created_at": r["created_at"],
             "learning_notes_policy": "For information only — these notes never change how an agent behaves on their own."} for r in rows]

# ---------------- Dean's directives: stop a case, direct it, precedents follow ----------------
@app.get("/directives")
def list_directives(for_role: str | None = None, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, STAFF, "the Dean's directions")
    return directives_service.list_directives(for_role)

@app.post("/directives/{did}/answer")
def directive_answer(did: str, body: DirectiveAnswer, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, ALL, "answer a case waiting on the Dean's direction")
    d = directives_service.get_directive(did)
    if not d: raise HTTPException(404, "direction not found")
    if role != "dean" and role != d["needs_approval_from"]:
        db.audit_append({"kind": "security", "text": f"Denied: role '{role}' tried to answer a case waiting for '{d['needs_approval_from']}'"})
        raise HTTPException(403, f"This case is waiting for the {d['needs_approval_from']} — or the Dean — to answer")
    return directives_service.answer(did, body.approve, body.by.strip() or role)

@app.post("/directives/{did}/retire")
def directive_retire(did: str, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"dean"}, "retire a direction")
    return directives_service.retire(did, "dean")

@app.post("/directives/{did}/promote")
def directive_promote(did: str, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"dean"}, "make a direction into a rule for everyone")
    return directives_service.promote(did, "dean")

@app.get("/contracts/{cid}/receipt")
def receipt(cid: str, lang: str = "en", x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, ALL, "contract receipt")
    c = negotiation.get(cid)
    if not c: raise HTTPException(404, "contract not found")
    c = negotiation.shape_for_user(c, role)
    if lang not in receipt_service.SUPPORTED_LANGS:
        raise HTTPException(400, f"unsupported lang '{lang}'. Supported: {list(receipt_service.SUPPORTED_LANGS)}")
    return receipt_service.build_receipt(c, lang)

@app.get("/contracts/{cid}/receipt/qr")
def receipt_qr(cid: str, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "contract receipt QR")
    c = negotiation.get(cid)
    if not c: raise HTTPException(404, "contract not found")
    if c["status"] != "COMMITTED":
        raise HTTPException(409, "Checkable QR receipts are only given for approved contracts")
    return Response(content=receipt_service.qr_svg(c), media_type="image/svg+xml")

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
                    "roll_no": (s["roll_no"] if "roll_no" in s.keys() else None),
                    "email": (s["email"] if "email" in s.keys() else None),
                    "class_id": (s["class_id"] if "class_id" in s.keys() else None),
                    "grade_drop_pct": s["grade_drop_pct"], "deadlines_7d": len(in7), "load": load,
                    "deadlines": [{"id": d["id"], "module": d["module"], "title": d["title"], "due_date": d["due_date"], "weight_pct": d["weight_pct"]} for d in sorted(ds, key=lambda x: x["due_date"])]})
    return out

@app.get("/students")
def students(x_zt_role: str | None = Header(default=None),
             x_zt_student_id: str | None = Header(default=None)):
    role = require(x_zt_role, ALL, "students")
    rows = _student_loads()
    world = _seat_world(role, x_zt_student_id)
    if world is not None and role in ("teacher", "mentor"):
        rows = [s for s in rows if set(s.get("modules") or []) & set(world)]
        for s in rows:
            s["modules"] = [m for m in (s.get("modules") or []) if m in world]
            s["deadlines"] = [d for d in s.get("deadlines", [])
                              if d.get("module") in world]
    elif world is not None and role == "student":
        sid = x_zt_student_id
        if sid is None:
            sid = rows[0]["id"] if rows else None
        rows = [s for s in rows if s["id"] == sid]
    return rows

def _opted_out_ids() -> set[str]:
    with db.conn() as c:
        return {r["student_id"] for r in c.execute("SELECT student_id FROM student_prefs WHERE analytics_opt_out=1")}

@app.get("/students/at-risk")
def at_risk(x_zt_role: str | None = Header(default=None),
            x_zt_student_id: str | None = Header(default=None)):
    role = require(x_zt_role, STAFF, "the at-risk list")
    opted = _opted_out_ids()
    rows = [s for s in _student_loads() if (s["load"]["score"] >= 30 or s["grade_drop_pct"] >= 10) and s["id"] not in opted]
    world = _seat_world(role, x_zt_student_id)
    if world is not None:
        # Only the seat's own students, and only their own courses
        # and deadlines ride in the payload.
        rows = [s for s in rows if set(s.get("modules") or []) & set(world)]
        for s in rows:
            s["modules"] = [m for m in (s.get("modules") or []) if m in world]
            s["deadlines"] = [d for d in s.get("deadlines", [])
                              if d.get("module") in world]
    rows.sort(key=lambda s: -s["load"]["score"])
    return {"at_risk": rows, "method": "Workload score only: deadlines in the next 7 days, how much the work is worth, and grade trend. Things on the never-use list (see the rules) are never used.",
            "formula": "Deadlines count most, then how much the work is worth, then the grade trend — added together and capped at 100",
            "opted_out_excluded": len(opted),
            "opt_out_note": "Students who asked not to be counted in non-essential checks are left out of this list."}

# ---------------- student transparency centre ----------------
def _check_own_record(role: str, sid: str, student_header: str | None):
    """RBAC for student self-reads. Simplification (see docs/decisions.md):
    local V1 has no login, so a student caller identifies via the optional
    X-ZT-Student-Id header; without it, the demo identity is the first
    seeded student (same convention as the student dashboard)."""
    if role != "student":
        return
    effective = student_header
    if effective is None:
        loads = _student_loads()
        effective = loads[0]["id"] if loads else None
    if effective != sid:
        db.audit_append({"kind": "security", "text": f"Denied: student '{effective}' attempted to read transparency record of '{sid}'"})
        raise HTTPException(403, "Students may only read their own transparency record")

@app.get("/students/{sid}/transparency")
def student_transparency(sid: str, x_zt_role: str | None = Header(default=None),
                         x_zt_student_id: str | None = Header(default=None)):
    role = require(x_zt_role, ALL, "student transparency")
    _check_own_record(role, sid, x_zt_student_id)
    loads = {s["id"]: s for s in _student_loads()}
    me = loads.get(sid)
    if not me: raise HTTPException(404, "student not found")
    opted = sid in _opted_out_ids()
    def _mentions(params) -> bool:
        if isinstance(params, dict):
            return any(_mentions(v) for v in params.values())
        if isinstance(params, list):
            return any(_mentions(v) for v in params)
        return params == sid
    affecting = [negotiation.shape_for_user(c, role)
                 for c in negotiation.list_contracts() if _mentions(c.get("params") or {})]
    with db.conn() as conn:
        appeal_rows = [dict(r) for r in conn.execute("SELECT * FROM appeals ORDER BY created_at").fetchall()]
        note_rows = [dict(r) for r in conn.execute(
            "SELECT id, module, kind, text, by_name, by_role, created_at FROM student_notes "
            "WHERE student_id=? ORDER BY created_at DESC", (sid,)).fetchall()]
    my_appeals = [a for a in appeal_rows if a["contract_id"] in {c["contract_id"] for c in affecting}]
    return {"student_id": sid, "alias": me["alias"], "cohort": me["cohort"],
            "data_held": ["student alias", "cohort", "enrolled modules", "grade trend",
                          "assessment deadlines for the next 21 days"],
            "data_used_for_you": (["your deadlines in the next 21 days", "how much each piece of work is worth", "grade trend"]
                                  if not opted else
                                  ["essential records only — you asked not to be counted in non-essential checks, so the workload score and the at-risk list skip you"]),
            "never_used": [trait_words(b) for b in BANNED_FEATURES],
            "load": me["load"], "deadlines": me["deadlines"],
            "actions_affecting_you": [{"contract_id": c["contract_id"], "proposer": c["proposer"], "action": c["action"],
                                       "status": c["status"], "receipt": c.get("receipt")} for c in affecting],
            "receipts": [{"contract_id": c["contract_id"], "status": c["status"],
                          "plain_language_receipt": c.get("receipt"),
                          "get_full_receipt": f"GET /contracts/{c['contract_id']}/receipt"} for c in affecting],
            "appeals": [{"appeal_id": a["id"], "contract_id": a["contract_id"], "outcome": a["outcome"],
                         "reasoning": a["reasoning"]} for a in my_appeals],
            "checked_work": checking_service.results_for_student(sid),
            "notes_on_record": note_rows,
            "notes_words": "Notes and warnings on your record are written by your teacher or your mentor, in their own words. You can always see them. A warning never changes a mark by itself.",
            "opt_out": {"analytics_opt_out": opted,
                        "change_with": "Use the button on your student page to change this.",
                        "effect": "Asking not to be counted takes you off the non-essential lists (the at-risk list and workload-based follow-ups). Your own deadlines, receipts and appeals stay available to you."},
            "contact_rule": "ZeroTape writes to you by email and text message. It never calls you."}

@app.post("/students/{sid}/opt-out")
def student_opt_out(sid: str, body: Toggle, x_zt_role: str | None = Header(default=None),
                    x_zt_student_id: str | None = Header(default=None)):
    role = require(x_zt_role, ALL, "student opt-out")
    _check_own_record(role, sid, x_zt_student_id)
    with db.conn() as c:
        if not c.execute("SELECT id FROM students WHERE id=?", (sid,)).fetchone():
            raise HTTPException(404, "student not found")
        c.execute("INSERT INTO student_prefs VALUES(?,?,?) ON CONFLICT(student_id) DO UPDATE SET analytics_opt_out=excluded.analytics_opt_out, updated_at=excluded.updated_at",
                  (sid, 1 if body.on else 0, db.now()))
    db.audit_append({"kind": "student_opt_out", "student_id": sid, "opt_out": body.on, "by_role": role})
    return {"student_id": sid, "analytics_opt_out": body.on}

def _module_dict(r) -> dict:
    keys = r.keys()
    fail_rate = r["fail_rate"]
    # beta.46: a course under a teacher's live pass-mark rule shows
    # its standing by HER mark — the count behind the tile is the
    # watchers' count at her line, not the stored built-in rate.
    _eff = watchers_service.effective_below(r["id"])
    if _eff is not None and r["students"]:
        fail_rate = _eff / r["students"]
    return {"id": r["id"], "name": r["name"], "fail_rate": fail_rate, "threshold": r["threshold"],
            "students": r["students"], "cohort": r["cohort"], "alert": fail_rate > r["threshold"],
            "credits": r["credits"], "semester": r["semester"], "teacher": r["teacher"],
            "mentor": r["mentor"], "description": r["description"],
            "department_id": r["department_id"] if "department_id" in keys else None}

def _seat_world(role: str, student_id: str | None = None) -> list[str] | None:
    """The visibility law (beta.45): the courses in this seat's own
    world, shaped HERE, on the backend — another class's data is
    never in the seat's payload at all, not merely hidden by the
    page. A teacher's world is the subjects they teach (plus their
    mentored class's subjects when they also mentor); a student's
    is their own class's courses; the Dean, her Assistant and the
    Developer span the record and get None (no narrower world)."""
    if role not in ("teacher", "mentor", "student"):
        return None
    try:
        identity = meets_service.identity_for(role, student_id)
        return routine_service.world_modules(identity)
    except Exception:
        return None

@app.get("/modules")
def modules(x_zt_role: str | None = Header(default=None),
            x_zt_student_id: str | None = Header(default=None)):
    role = require(x_zt_role, ALL, "modules")
    with db.conn() as c: rows = c.execute("SELECT * FROM modules ORDER BY fail_rate DESC").fetchall()
    world = _seat_world(role, x_zt_student_id)
    if world is not None:
        rows = [r for r in rows if r["id"] in world]
    return [_module_dict(r) for r in rows]

# ---------------- courses & subjects management (2026-11-04) ----------------
# The course catalogue belongs to the Dean and the teaching staff
# (teacher/mentor, + developer). The Dean's Assistant is office-only and
# does NOT maintain it (truth table, v2.0.0-beta.22 register R8);
# students can read it via GET /modules but never write.
# Codes are stored upper-case, matching the seeded catalogue (CS201, MA101…).
CATALOGUE_WRITERS = {"dean", "teacher", "mentor", "developer"}
def _check_module_numbers(threshold: float | None, credits: float | None):
    if threshold is not None and not (0.0 <= threshold <= 1.0):
        raise HTTPException(422, "the help line must be a number between 0 and 1 (it is compared with the share of students failing — 0.2 means 20 out of 100)")
    if credits is not None and credits < 0:
        raise HTTPException(422, "credits cannot be below zero")

@app.post("/modules")
def create_module(body: ModuleIn, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, CATALOGUE_WRITERS, "add a course/subject")
    code = body.code.strip().upper()
    if not code: raise HTTPException(422, "course code is required")
    if not body.name.strip(): raise HTTPException(422, "course name/title is required")
    _check_module_numbers(body.threshold, body.credits)
    dept_id = body.department_id or departments_service.DEPARTMENT_ONE_ID
    with db.conn() as c:
        if c.execute("SELECT id FROM modules WHERE id=?", (code,)).fetchone():
            raise HTTPException(409, f"course code '{code}' already exists")
        c.execute("INSERT INTO modules(id,name,fail_rate,threshold,students,cohort,credits,semester,teacher,mentor,description,department_id)"
                  " VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                  (code, body.name.strip(), 0.0, body.threshold, 0, body.cohort,
                   body.credits, body.semester, body.teacher, body.mentor, body.description, dept_id))
        # A named teacher becomes the subject's teacher in the setup too.
        if body.teacher:
            tid = f"teacher-{code.lower()}"
            c.execute("INSERT OR IGNORE INTO people(id,name,role,department_id) VALUES(?,?,?,?)",
                      (tid, body.teacher, "teacher", dept_id))
            c.execute("INSERT OR IGNORE INTO subject_teachers VALUES(?,?)", (code, tid))
        r = c.execute("SELECT * FROM modules WHERE id=?", (code,)).fetchone()
    db.audit_append({"kind": "module_created", "module_id": code, "name": body.name.strip(), "by_role": role})
    return _module_dict(r)

@app.patch("/modules/{mid}")
def update_module(mid: str, body: ModulePatch, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, CATALOGUE_WRITERS, "edit a course/subject")
    mid = mid.strip().upper()
    with db.conn() as c:
        r = c.execute("SELECT * FROM modules WHERE id=?", (mid,)).fetchone()
    if not r: raise HTTPException(404, "module not found")
    if body.code is not None and body.code.strip().upper() != mid:
        raise HTTPException(422, "course code cannot be changed — students and deadlines reference it; add a new course instead")
    updates = {k: v for k, v in body.model_dump().items() if k != "code" and v is not None}
    if "name" in updates:
        if not updates["name"].strip(): raise HTTPException(422, "course name/title cannot be empty")
        updates["name"] = updates["name"].strip()
    _check_module_numbers(updates.get("threshold"), updates.get("credits"))
    if updates:
        with db.conn() as c:
            cols = ", ".join(f"{k}=?" for k in updates)  # keys come from the fixed ModulePatch model, never raw input
            c.execute(f"UPDATE modules SET {cols} WHERE id=?", (*updates.values(), mid))
            r = c.execute("SELECT * FROM modules WHERE id=?", (mid,)).fetchone()
        db.audit_append({"kind": "module_updated", "module_id": mid, "fields": sorted(updates), "by_role": role})
    return _module_dict(r)

# ---------------- deadlines: the teacher's own job (v2.0.0-beta.22, R2) ----------------
# A teacher (or mentor, by parity) sets and moves deadlines for their
# subjects directly — no Dean, no Assistant in the path — and every
# change is written into the hash-chained record. Approved extension
# decisions move the student's real deadline row (services/deadlines).
class DeadlineIn(BaseModel):
    student_id: str; module: str; title: str; due_date: str; weight_pct: float = 10.0
class DeadlineMoveIn(BaseModel): due_date: str

@app.get("/deadlines")
def deadlines_list(module: str | None = None, student_id: str | None = None,
                   x_zt_role: str | None = Header(default=None),
                   x_zt_student_id: str | None = Header(default=None)):
    role = require(x_zt_role, ALL, "deadlines")
    world = _seat_world(role, x_zt_student_id or student_id)
    if world is not None and module and module not in world:
        return []  # a course outside the seat's world: nothing of it is theirs
    rows = deadlines_service.list_deadlines(module, student_id)
    if world is not None:
        rows = [r for r in rows if r.get("module") in world]
    return rows

@app.post("/deadlines")
def deadline_create(body: DeadlineIn, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"teacher", "mentor"}, "set a deadline")
    if not body.title.strip(): raise HTTPException(422, "the deadline needs a name")
    return deadlines_service.create_deadline(body.student_id, body.module.strip().upper(),
                                             body.title, body.due_date, body.weight_pct, role)

@app.patch("/deadlines/{did}")
def deadline_move(did: str, body: DeadlineMoveIn, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"teacher", "mentor"}, "move a deadline")
    return deadlines_service.move_deadline(did, body.due_date, role)

# ---------------- student notes & warnings (v2.0.0-beta.22, Part E) ----------------
# A note / warning / final warning is a teacher's or mentor's own words on
# a student's record: audit-chained, visible to the student, and NEVER an
# auto-punishment — it feeds no score, verdict, or decision anywhere.
NOTE_KINDS = {"note": "note", "warning": "warning", "final warning": "final warning",
              "final_warning": "final warning"}
class NoteIn(BaseModel):
    kind: str = "note"; text: str; module: str | None = None; by: str = ""

def _note_dict(r) -> dict:
    return {"id": r["id"], "student_id": r["student_id"], "module": r["module"], "kind": r["kind"],
            "text": r["text"], "by_name": r["by_name"], "by_role": r["by_role"], "created_at": r["created_at"]}

@app.post("/students/{sid}/notes")
def student_note_create(sid: str, body: NoteIn, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"teacher", "mentor"}, "write a note on a student's record")
    kind = NOTE_KINDS.get((body.kind or "note").strip().lower())
    if kind is None: raise HTTPException(422, "a note must be a note, a warning, or a final warning")
    if not body.text.strip(): raise HTTPException(422, "write the note in your own words first")
    with db.conn() as c:
        s = c.execute("SELECT * FROM students WHERE id=?", (sid,)).fetchone()
        if not s: raise HTTPException(404, "student not found")
        # Name the writer from the setup where it can: the subject's
        # teacher for a course note, else the class mentor.
        person = None
        if body.module:
            person = departments_service.teacher_of(body.module.strip().upper())
        if person is None:
            person = departments_service.mentor_for_student(sid)
        by_name = body.by.strip() or (person or {}).get("name") or f"The {role}"
        nid = f"note-{uuid.uuid4().hex[:6]}"
        c.execute("INSERT INTO student_notes VALUES(?,?,?,?,?,?,?,?)",
                  (nid, sid, (body.module or "").strip().upper() or None, kind,
                   body.text.strip(), by_name, role, db.now()))
        r = c.execute("SELECT * FROM student_notes WHERE id=?", (nid,)).fetchone()
    out = _note_dict(r)
    db.audit_append({"kind": "student_note", "note_id": nid, "student_id": sid,
                     "note_kind": kind, "module": out["module"], "by_role": role, "by_name": by_name})
    telemetry.emit("Mentor", "thought",
                   f"A {kind} was recorded on {sid}'s record by {by_name}")
    return out

@app.get("/students/{sid}/notes")
def student_notes_list(sid: str, x_zt_role: str | None = Header(default=None),
                       x_zt_student_id: str | None = Header(default=None)):
    role = require(x_zt_role, ALL, "notes on a student's record")
    _check_own_record(role, sid, x_zt_student_id)
    with db.conn() as c:
        rows = c.execute("SELECT * FROM student_notes WHERE student_id=? ORDER BY created_at DESC",
                         (sid,)).fetchall()
    return [_note_dict(r) for r in rows]

def _clean_email(value: str | None) -> str | None:
    """A written-down email address, cleaned: empty clears it; a
    value that is not an address is refused in plain words."""
    import re as _re
    addr = (value or "").strip()
    if not addr:
        return None
    if not _re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", addr):
        raise HTTPException(422, "that does not look like an email address")
    return addr

# ---------------- department setup (v2.0.0-beta.22, Part C v1) ----------------
# Each department has its own Dean, and the Dean sets THEIR department
# up: name, classes, people, subjects, ceilings. One department per
# setup in this version; the model is additive so more can follow.
class DepartmentIn(BaseModel): name: str
class DepartmentPatch(BaseModel): name: str | None = None
class ClassIn(BaseModel): name: str; pathway: str | None = None; mentor_id: str | None = None
class ClassPatch(BaseModel): name: str | None = None; pathway: str | None = None; mentor_id: str | None = None
class PersonIn(BaseModel): name: str; role: str = "teacher"; email: str | None = None
class PersonEmailIn(BaseModel): email: str | None = None
class EmailIn(BaseModel): email: str | None = None
class SubjectTeacherIn(BaseModel): teacher_id: str | None = None; mentor_id: str | None = None
class CeilingsIn(BaseModel): ceilings: dict = {}

@app.get("/departments")
def departments_list(request: Request, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"dean", "developer"}, "the department list")
    out = departments_service.list_departments()
    if auth_service.auth_enabled():
        # Hard isolation: with sign-in on, a Dean sees her own
        # department in this list; only the Developer sees them all.
        user = auth_service.user_from_request(request)
        identity = auth_service.identity_for_user(user) if user else {}
        if identity.get("kind") != "developer":
            out = [d for d in out if d["id"] == identity.get("department_id")]
    return out

@app.get("/departments/{did}")
def department_get(did: str, request: Request, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, STAFF, "a department's setup")
    if auth_service.auth_enabled():
        # Hard isolation: a department's setup is read by its own
        # people and the Developer — never across departments.
        user = auth_service.user_from_request(request)
        identity = auth_service.identity_for_user(user) if user else {}
        if identity.get("kind") != "developer" \
                and identity.get("department_id") != did:
            raise HTTPException(403, "That is another department's "
                                     "setup — your ZeroTape only "
                                     "opens your own.")
    out = departments_service.get_department(did)
    if not out: raise HTTPException(404, "department not found")
    return out

@app.post("/departments")
def department_create(body: DepartmentIn, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"dean"}, "set up a department")
    if not body.name.strip(): raise HTTPException(422, "the department needs a name")
    did = f"dept-{uuid.uuid4().hex[:6]}"
    with db.conn() as c:
        c.execute("INSERT INTO departments VALUES(?,?,?,?)", (did, body.name.strip(), role, db.now()))
        c.execute("INSERT INTO people(id,name,role,department_id) VALUES(?,?,?,?)",
                  (f"dean-{did}", "The Dean", "dean", did))
        for key, value in (("max_extension_days", 7), ("ta_budget_cap", 1), ("ta_max_weeks", 6)):
            c.execute("INSERT INTO department_policy VALUES(?,?,?)", (did, key, db.jdump(value)))
    db.audit_append({"kind": "department_created", "department_id": did, "name": body.name.strip(), "by_role": role})
    return departments_service.get_department(did)

@app.patch("/departments/{did}")
def department_patch(did: str, body: DepartmentPatch, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"dean"}, "edit a department")
    with db.conn() as c:
        if not c.execute("SELECT id FROM departments WHERE id=?", (did,)).fetchone():
            raise HTTPException(404, "department not found")
        if body.name and body.name.strip():
            c.execute("UPDATE departments SET name=? WHERE id=?", (body.name.strip(), did))
    db.audit_append({"kind": "department_updated", "department_id": did, "by_role": role})
    return departments_service.get_department(did)

@app.post("/departments/{did}/classes")
def department_class_add(did: str, body: ClassIn, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"dean"}, "add a class to a department")
    if not body.name.strip(): raise HTTPException(422, "the class needs a name")
    cid = f"class-{uuid.uuid4().hex[:6]}"
    with db.conn() as c:
        if not c.execute("SELECT id FROM departments WHERE id=?", (did,)).fetchone():
            raise HTTPException(404, "department not found")
        if body.mentor_id and not c.execute("SELECT id FROM people WHERE id=? AND department_id=?",
                                            (body.mentor_id, did)).fetchone():
            raise HTTPException(422, "that mentor is not a person in this department")
        c.execute("INSERT INTO classes VALUES(?,?,?,?,?)",
                  (cid, did, body.name.strip(), body.pathway, body.mentor_id))
    db.audit_append({"kind": "department_class_added", "department_id": did, "class_id": cid,
                     "name": body.name.strip(), "by_role": role})
    return departments_service.get_department(did)

@app.patch("/departments/{did}/classes/{cid}")
def department_class_patch(did: str, cid: str, body: ClassPatch, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"dean"}, "edit a class")
    with db.conn() as c:
        r = c.execute("SELECT * FROM classes WHERE id=? AND department_id=?", (cid, did)).fetchone()
        if not r: raise HTTPException(404, "class not found in this department")
        if body.mentor_id is not None and body.mentor_id != "" and \
                not c.execute("SELECT id FROM people WHERE id=? AND department_id=?",
                              (body.mentor_id, did)).fetchone():
            raise HTTPException(422, "that mentor is not a person in this department")
        name = body.name.strip() if body.name and body.name.strip() else r["name"]
        pathway = body.pathway if body.pathway is not None else r["pathway"]
        mentor_id = body.mentor_id if body.mentor_id is not None else r["mentor_id"]
        c.execute("UPDATE classes SET name=?, pathway=?, mentor_id=? WHERE id=?",
                  (name, pathway, mentor_id or None, cid))
    db.audit_append({"kind": "department_class_updated", "department_id": did, "class_id": cid, "by_role": role})
    return departments_service.get_department(did)

@app.post("/departments/{did}/people")
def department_person_add(did: str, body: PersonIn, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"dean"}, "add a person to a department")
    if not body.name.strip(): raise HTTPException(422, "the person needs a name")
    person_role = (body.role or "teacher").strip().lower()
    if person_role not in {"teacher", "mentor", "dean", "assistant"}:
        raise HTTPException(422, "a person's part must be teacher, mentor, dean, or the Dean's Assistant")
    addr = _clean_email(body.email)
    pid = f"person-{uuid.uuid4().hex[:6]}"
    with db.conn() as c:
        if not c.execute("SELECT id FROM departments WHERE id=?", (did,)).fetchone():
            raise HTTPException(404, "department not found")
        c.execute("INSERT INTO people(id,name,role,department_id) VALUES(?,?,?,?)", (pid, body.name.strip(), person_role, did))
        if addr:
            c.execute("UPDATE people SET email=? WHERE id=?", (addr, pid))
    db.audit_append({"kind": "department_person_added", "department_id": did, "person_id": pid,
                     "name": body.name.strip(), "person_role": person_role,
                     "email_set": bool(addr), "by_role": role})
    if addr:
        mail_service.flush_outbox()
    return departments_service.get_department(did)

@app.patch("/departments/{did}/people/{pid}")
def department_person_email(did: str, pid: str, body: PersonEmailIn,
                            x_zt_role: str | None = Header(default=None)):
    """Write down (or clear) a person's email address — the address
    ZeroTape's Gmail letters go to, and the address its replies are
    matched by. Dean only: Department Setup is the Dean's page."""
    role = require(x_zt_role, {"dean"}, "write down a person's email address")
    addr = _clean_email(body.email)
    with db.conn() as c:
        p = c.execute("SELECT * FROM people WHERE id=? AND department_id=?", (pid, did)).fetchone()
        if not p: raise HTTPException(404, "person not found in this department")
        c.execute("UPDATE people SET email=? WHERE id=?", (addr, pid))
    db.audit_append({"kind": "person_email_updated", "department_id": did, "person_id": pid,
                     "name": p["name"], "email_set": bool(addr), "by_role": role})
    mail_service.flush_outbox()
    return departments_service.get_department(did)

@app.patch("/students/{sid}/email")
def student_email(sid: str, body: EmailIn, x_zt_role: str | None = Header(default=None)):
    """Write down (or clear) a student's email address."""
    role = require(x_zt_role, STAFF, "write down a student's email address")
    addr = _clean_email(body.email)
    with db.conn() as c:
        s = c.execute("SELECT id FROM students WHERE id=?", (sid,)).fetchone()
        if not s: raise HTTPException(404, "student not found")
        c.execute("UPDATE students SET email=? WHERE id=?", (addr, sid))
    db.audit_append({"kind": "student_email_updated", "student_id": sid,
                     "email_set": bool(addr), "by_role": role})
    mail_service.flush_outbox()
    return {"student_id": sid, "email": addr}

@app.patch("/departments/{did}/subjects/{mid}")
def department_subject_people(did: str, mid: str, body: SubjectTeacherIn,
                              x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"dean", "teacher", "mentor"}, "set who teaches a subject")
    mid = mid.strip().upper()
    with db.conn() as c:
        m = c.execute("SELECT * FROM modules WHERE id=?", (mid,)).fetchone()
        if not m: raise HTTPException(404, "course not found")
        if body.teacher_id is not None:
            p = c.execute("SELECT * FROM people WHERE id=?", (body.teacher_id,)).fetchone()
            if not p: raise HTTPException(422, "that teacher is not set up in the department")
            c.execute("DELETE FROM subject_teachers WHERE module_id=?", (mid,))
            c.execute("INSERT INTO subject_teachers VALUES(?,?)", (mid, body.teacher_id))
            c.execute("UPDATE modules SET teacher=? WHERE id=?", (p["name"], mid))
        if body.mentor_id is not None:
            p = c.execute("SELECT * FROM people WHERE id=?", (body.mentor_id,)).fetchone()
            if not p: raise HTTPException(422, "that mentor is not set up in the department")
            c.execute("UPDATE modules SET mentor=? WHERE id=?", (p["name"], mid))
    db.audit_append({"kind": "department_subject_updated", "department_id": did, "module_id": mid, "by_role": role})
    return departments_service.get_department(did)

@app.put("/departments/{did}/policy")
def department_policy_set(did: str, body: CeilingsIn, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"dean"}, "set a department's limits")
    with db.conn() as c:
        if not c.execute("SELECT id FROM departments WHERE id=?", (did,)).fetchone():
            raise HTTPException(404, "department not found")
        for key, value in (body.ceilings or {}).items():
            if key not in departments_service.CEILING_KEYS:
                raise HTTPException(422, f"'{key}' is not a limit the Dean sets — the limits are: "
                                         + ", ".join(departments_service.CEILING_KEYS))
            try:
                ivalue = int(value)
            except Exception:
                raise HTTPException(422, f"the limit '{key}' must be a whole number")
            if ivalue < 0:
                raise HTTPException(422, f"the limit '{key}' cannot be below zero")
            c.execute("INSERT OR REPLACE INTO department_policy VALUES(?,?,?)",
                      (did, key, db.jdump(ivalue)))
    db.audit_append({"kind": "department_policy_set", "department_id": did,
                     "ceilings": body.ceilings, "by_role": role})
    return departments_service.get_department(did)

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
                             "message": f"{len(hit)} deadlines fall within 7 days of each other in the next 21 days — ask for a deadline move before this lands."})
    cohort_clusters: dict[str, int] = {}
    for w in warnings: cohort_clusters[w["cohort"]] = cohort_clusters.get(w["cohort"], 0) + 1
    return {"window_days": 21, "warnings": warnings, "cohort_clusters": cohort_clusters,
            "note": "Worked out from the deadline calendar and the workload score only."}

# ---------------- tasks ----------------
# The jobs mechanism (v2.0.0-beta.38): a task is work one person
# holds. It is Open until they start it, In progress while they work,
# Done when they say it is done — and that is the whole machine. There
# is no check at the end and nobody verifies another person's work:
# permission is asked at the FRONT, when work is assigned (the
# assignment loop), never as an end-check. A holder who cannot move
# sets the stuck flag with one short reason; the flag, not a state,
# carries it. Databases written by the old ten-state machine are
# rewritten at open time (db.init_db's jobs mechanism pack).
TASK_STATES = ["Open", "InProgress", "Done", "Cancelled"]
TASK_FLOW = {"Open": {"InProgress", "Done", "Cancelled"},
             "InProgress": {"Done", "Cancelled"},
             "Done": set(), "Cancelled": set()}
# The old machine's words, kept only so an old caller (or an old
# database row that has not been rewritten yet) is understood and
# answered in the new language — never emitted.
_OLD_TASK_STATES = {"New": "Open", "Triaged": "Open", "Planned": "Open",
                    "AwaitingApproval": "Open", "Blocked": "Open",
                    "Escalated": "Open",
                    "ResolvedPendingVerification": "Open",
                    "Resolved": "Done"}
def _norm_state(s: str) -> str:
    squashed = s.replace(" ", "").replace("_", "").lower()
    for st in TASK_STATES:
        if st.lower() == squashed: return st
    for old, new in _OLD_TASK_STATES.items():
        if old.lower() == squashed: return new
    return s
_TASK_PLAIN = {"Done": "Done", "Cancelled": "Closed"}

def _ts_parse(value) -> datetime | None:
    if not value:
        return None
    try:
        out = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except Exception:
        try:
            out = datetime.combine(date.fromisoformat(str(value)[:10]),
                                   datetime.min.time())
        except Exception:
            return None
    return out if out.tzinfo else out.replace(tzinfo=timezone.utc)

def _task_urgent(status: str, deadline, updated_at) -> tuple[bool, str | None]:
    """A priority label exists only when the record makes the work
    genuinely urgent (beta.38 law): due within 48 hours (or past
    due), or open and untouched for more than 48 hours. The stored
    priority word alone never earns a label."""
    if status in ("Done", "Cancelled"):
        return False, None
    now = datetime.now(timezone.utc)
    dl = _ts_parse(deadline)
    if dl is not None and (dl - now) <= timedelta(hours=48):
        return True, "due soon"
    up = _ts_parse(updated_at)
    if up is not None and (now - up) > timedelta(hours=48):
        return True, "waiting a long time"
    return False, None

def _waiting_words(since_iso) -> str:
    """How long an open thing has been waiting, in plain words."""
    ts = _ts_parse(since_iso)
    if ts is None:
        return "waiting"
    days = (datetime.now(timezone.utc).date() - ts.date()).days
    if days <= 0:
        return "waiting since today"
    if days == 1:
        return "waiting since yesterday"
    return f"waiting for {count_words(days)} days"

def _task_owner_name(r, data: dict) -> str:
    """The NAME of the person who holds a task — an assignment names
    its holder; a seat's task resolves to the seat's named person.
    A bare role word is the last resort, never the headline."""
    if isinstance(data, dict) and data.get("assignee_name"):
        return data["assignee_name"]
    person = meets_service.person_for_role_module(
        r["owner_role"], (data or {}).get("module") if isinstance(data, dict) else None)
    if person and person.get("name"):
        return person["name"]
    return meets_service.ROLE_LABELS.get(r["owner_role"], r["owner_role"])

def _task_dict(r) -> dict:
    status = r["status"]
    data = db.jload(r["data"], {})
    if not isinstance(data, dict):
        data = {}
    stuck = data.get("stuck") if isinstance(data.get("stuck"), dict) else None
    urgent, urgent_reason = _task_urgent(status, r["deadline"], r["updated_at"])
    return {"id": r["id"], "title": r["title"], "type": r["type"], "owner_role": r["owner_role"], "status": status,
            "plain_status": _TASK_PLAIN.get(status, "Waiting"),
            "priority": r["priority"], "deadline": r["deadline"], "data": data,
            "stuck": stuck, "urgent": urgent, "urgent_reason": urgent_reason,
            "owner_name": _task_owner_name(r, data),
            "created_at": r["created_at"], "updated_at": r["updated_at"]}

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
    if banned: raise HTTPException(422, f"Fairness check: this task mentions {', '.join(trait_words(b) for b in banned)} — those are on the never-use list, so the task was not created")
    tid = f"t-{uuid.uuid4().hex[:6]}"
    data = {k: v for k, v in (body.data or {}).items() if k != "stuck"}
    with db.conn() as c:
        c.execute("INSERT INTO tasks VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                  (tid, body.title, body.type, body.owner_role, "Open", body.priority, body.deadline,
                   body.idempotency_key, db.jdump(data), db.now(), db.now()))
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
        current = _norm_state(r["status"])
        if to not in TASK_FLOW[current]:
            raise HTTPException(400, f"Illegal task transition {current} -> {to}. Allowed: {sorted(TASK_FLOW[current])}")
        data = db.jload(r["data"], {})
        if to in ("Done", "Cancelled") and isinstance(data, dict) and "stuck" in data:
            data = {k: v for k, v in data.items() if k != "stuck"}
            c.execute("UPDATE tasks SET status=?, data=?, updated_at=? WHERE id=?",
                      (to, db.jdump(data), db.now(), tid))
        else:
            c.execute("UPDATE tasks SET status=?, updated_at=? WHERE id=?", (to, db.now(), tid))
        r = c.execute("SELECT * FROM tasks WHERE id=?", (tid,)).fetchone()
    db.audit_append({"kind": "task_transition", "task_id": tid, "to": to, "by": body.by})
    return _task_dict(r)

# ------------- task actions (the jobs mechanism, beta.38) -------------
# The buttons a person actually presses on their Jobs page. Each one
# checks WHO is pressing (the holder works their own task; the person
# who asked can call it off), moves the record, writes the proof, and
# returns the row shaped for the presser — so the page can move the
# row at once and the consequence line it shows next is the receipt.

def _task_row(tid: str):
    with db.conn() as c:
        return c.execute("SELECT * FROM tasks WHERE id=?", (tid,)).fetchone()

def _task_sides(r, ident: dict) -> tuple[dict, bool, bool]:
    """(data, the caller holds this task, the caller asked for it)."""
    data = db.jload(r["data"], {})
    if not isinstance(data, dict):
        data = {}
    assignee_key = data.get("assignee_key")
    if assignee_key:
        is_owner = ident["key"] == assignee_key
    else:
        is_owner = ident["role"] == r["owner_role"] or ident["role"] == "developer"
    is_asker = bool(data.get("assigned_by_key")) and \
        ident["key"] == data["assigned_by_key"]
    return data, is_owner, is_asker

def _own_task_shape(r, ident: dict) -> dict:
    """One of the caller's own tasks, shaped for their Jobs page:
    the group it stands in, who it is with, what happens next (the
    consequence line shown BEFORE a button is pressed — after a
    press, the moved row and its new line are the receipt), and the
    actions this caller may honestly take."""
    t = _task_dict(r)
    data, is_owner, is_asker = _task_sides(r, ident)
    side = "owner" if is_owner else "asker"
    stuck = t["stuck"]
    owner_name = t["owner_name"]
    asker_name = data.get("assigned_by_name")
    status = t["status"]
    if status in ("Done", "Cancelled"):
        group = "done"
    elif side == "owner" or stuck:
        group = "needs"
    else:
        group = "waiting"
    if status == "Done":
        consequence = (f"Finished — {asker_name} has the news in their home."
                       if side == "owner" and asker_name else
                       f"Finished by {owner_name} — the news is in your home "
                       "and in the record." if side == "asker" else
                       "Finished and in the record.")
    elif status == "Cancelled":
        consequence = "Called off — nothing more is needed."
    elif stuck:
        reason = stuck.get("reason") or ""
        said = f"“{reason}”" if reason else "no reason was recorded"
        if side == "owner":
            consequence = (f"You marked this stuck — {said}. Start it again "
                           "when the way is clear; starting clears the "
                           "stuck mark.")
        else:
            consequence = (f"{owner_name} is stuck — {said}. A word from "
                           "you in the conversation can help clear the "
                           "way, or it waits for them.")
    elif side == "owner":
        hear = (f" {asker_name} hears it in their home." if asker_name else "")
        if status == "InProgress":
            consequence = ("You have started this. When the work is "
                           "finished, mark it done and it is "
                           "done." + hear +
                           " If something blocks it, say you are stuck" +
                           (f" and {asker_name} hears why."
                            if asker_name else "."))
        else:
            consequence = ("It is on your list. Start it when you begin; "
                           "when you mark it done, it is done."
                           + hear +
                           " If something blocks it, say you are stuck" +
                           (f" and {asker_name} hears why."
                            if asker_name else "."))
    else:
        consequence = (f"With {owner_name} — their ZeroTape is carrying "
                       "it. You will hear in your home when it is done, "
                       "or if they get stuck.")
    actions: list[str] = []
    if status in ("Open", "InProgress"):
        if side == "owner":
            actions = ["start", "done"] if stuck else ["start", "done", "stuck"]
            if status == "InProgress" and not stuck:
                actions = ["done", "stuck"]
            if not data.get("assigned_by_key"):
                actions.append("cancel")
        elif is_asker:
            actions = ["cancel"]
    return {**t, "group": group, "side": side, "asker_name": asker_name,
            "consequence": consequence, "actions": actions,
            "due_words": date_words(r["deadline"]) if r["deadline"] else None,
            "waiting_words": _waiting_words(r["updated_at"])}

def _spine_job_for(task_id: str):
    return assignments_service.job_for_task(task_id)

@app.post("/tasks/{tid}/start")
def task_start(tid: str, x_zt_role: str | None = Header(default=None),
               x_zt_student_id: str | None = Header(default=None)):
    """The holder begins the work (or takes it up again after being
    stuck — starting clears the stuck mark)."""
    role = require(x_zt_role, ALL, "start a task")
    ident = meets_service.identity_for(role, x_zt_student_id)
    r = _task_row(tid)
    if not r: raise HTTPException(404, "task not found")
    data, is_owner, _ = _task_sides(r, ident)
    if not is_owner:
        raise HTTPException(403, "Only the person who holds this work can start it.")
    status = _norm_state(r["status"])
    if status in ("Done", "Cancelled"):
        raise HTTPException(400, "That work is finished — there is nothing to start.")
    if status == "Open":
        transition_task(tid, Transition(to="InProgress", by=ident["name"]),
                        x_zt_role=role)
    if isinstance(data, dict) and data.get("stuck"):
        data = {k: v for k, v in data.items() if k != "stuck"}
        with db.conn() as c:
            c.execute("UPDATE tasks SET data=?, updated_at=? WHERE id=?",
                      (db.jdump(data), db.now(), tid))
    db.audit_append({"kind": "task_started", "task_id": tid,
                     "by": ident["key"], "by_name": ident["name"]})
    return _own_task_shape(_task_row(tid), ident)

@app.post("/tasks/{tid}/done")
def task_done(tid: str, x_zt_role: str | None = Header(default=None),
              x_zt_student_id: str | None = Header(default=None)):
    """The holder finishes the work. On the spine, finishing closes
    the job and writes the assigner's callback (assignments.complete);
    off the spine, the task is simply done — nobody checks it."""
    role = require(x_zt_role, ALL, "finish a task")
    ident = meets_service.identity_for(role, x_zt_student_id)
    r = _task_row(tid)
    if not r: raise HTTPException(404, "task not found")
    _, is_owner, _ = _task_sides(r, ident)
    if not is_owner:
        raise HTTPException(403, "Only the person who holds this work can mark it done.")
    if _spine_job_for(tid):
        try:
            assignments_service.complete(tid, ident)
        except assignments_service.AssignError as e:
            raise HTTPException(403, str(e))
    elif _norm_state(r["status"]) not in ("Done",):
        transition_task(tid, Transition(to="Done", by=ident["name"]),
                        x_zt_role=role)
    return _own_task_shape(_task_row(tid), ident)

class StuckIn(BaseModel):
    reason: str = ""

@app.post("/tasks/{tid}/stuck")
def task_stuck(tid: str, body: StuckIn,
               x_zt_role: str | None = Header(default=None),
               x_zt_student_id: str | None = Header(default=None)):
    """The holder says they are stuck, in one short line of their own
    words. The flag goes on the task, and on the spine the words
    travel to the person who asked, as their callback — never a
    silent stall."""
    role = require(x_zt_role, ALL, "say a task is stuck")
    ident = meets_service.identity_for(role, x_zt_student_id)
    r = _task_row(tid)
    if not r: raise HTTPException(404, "task not found")
    data, is_owner, _ = _task_sides(r, ident)
    if not is_owner:
        raise HTTPException(403, "Only the person who holds this work can say it is stuck.")
    if _norm_state(r["status"]) in ("Done", "Cancelled"):
        raise HTTPException(400, "That work is finished — it cannot be stuck now.")
    reason = (body.reason or "").strip() or "Something is blocking this work."
    if _spine_job_for(tid):
        try:
            assignments_service.flag_problem(tid, ident, reason)
        except assignments_service.AssignError as e:
            raise HTTPException(403, str(e))
    data = {k: v for k, v in data.items() if k != "stuck"}
    data["stuck"] = {"reason": reason, "by": ident["key"],
                     "by_name": ident["name"], "at": db.now()}
    with db.conn() as c:
        c.execute("UPDATE tasks SET data=?, updated_at=? WHERE id=?",
                  (db.jdump(data), db.now(), tid))
    db.audit_append({"kind": "task_stuck", "task_id": tid,
                     "by": ident["key"], "by_name": ident["name"],
                     "reason": reason})
    return _own_task_shape(_task_row(tid), ident)

@app.post("/tasks/{tid}/cancel")
def task_cancel(tid: str, x_zt_role: str | None = Header(default=None),
                x_zt_student_id: str | None = Header(default=None)):
    """Calling work off belongs to the person who asked for it (on
    the spine, the assigner; off it, the holder of their own list).
    The holder who cannot do the work says they are stuck instead —
    cancelling someone else's ask out from under them is not a move."""
    role = require(x_zt_role, ALL, "cancel a task")
    ident = meets_service.identity_for(role, x_zt_student_id)
    r = _task_row(tid)
    if not r: raise HTTPException(404, "task not found")
    data, is_owner, is_asker = _task_sides(r, ident)
    job = _spine_job_for(tid)
    if job:
        try:
            assignments_service.cancel(tid, ident)
        except assignments_service.AssignError as e:
            raise HTTPException(403, str(e))
    else:
        if not (is_owner or is_asker):
            raise HTTPException(403, "Only the person who asked for this work, or who holds it, can call it off.")
        if _norm_state(r["status"]) not in ("Cancelled",):
            transition_task(tid, Transition(to="Cancelled", by=ident["name"]),
                            x_zt_role=role)
    return _own_task_shape(_task_row(tid), ident)

@app.get("/jobs/tasks")
def jobs_tasks(x_zt_role: str | None = Header(default=None),
               x_zt_student_id: str | None = Header(default=None)):
    """The caller's own tasks for their Jobs page (beta.38): the
    tasks they hold or asked for, each shaped with its group, its
    consequence line and its honest actions. Work that rides the job
    spine (assignments) is NOT repeated here — the spine's own list
    carries it — and a meeting follow-up note is not work, so it is
    not listed either; the meeting itself is on the spine."""
    role = require(x_zt_role, ALL, "see your tasks")
    ident = meets_service.identity_for(role, x_zt_student_id)
    with db.conn() as c:
        spine_links = {r["link_id"] for r in c.execute(
            "SELECT link_id FROM agent_jobs WHERE kind='task'").fetchall()}
        rows = c.execute("SELECT * FROM tasks ORDER BY created_at").fetchall()
    mine = []
    for r in rows:
        if r["id"] in spine_links or r["type"] == "meet_nudge":
            continue
        _, is_owner, is_asker = _task_sides(r, ident)
        if is_owner or is_asker:
            mine.append(_own_task_shape(r, ident))
    return {"identity": {"role": ident["role"], "name": ident["name"],
                         "key": ident["key"]},
            "tasks": mine}

@app.get("/jobs/oversight")
def jobs_oversight(x_zt_role: str | None = Header(default=None)):
    """The Dean's one oversight surface (beta.38): every open job and
    task in the department, named by the person who HOLDS it, stuck
    ones first, then the longest waiting. Read-only but for one
    action — Remind (POST /jobs/remind). The Dean does not work or
    check other people's work from here; she sees it, and she can
    send a reminder into the holder's home."""
    require(x_zt_role, {"dean", "developer"}, "see the department's open work")
    items: list[dict] = []
    with db.conn() as c:
        task_rows = c.execute(
            "SELECT * FROM tasks WHERE status IN ('Open','InProgress') "
            "ORDER BY created_at").fetchall()
        job_rows = c.execute(
            "SELECT * FROM agent_jobs WHERE kind='meet' AND status IN "
            "('WAITING','COUNTERED') ORDER BY created_at").fetchall()
        meet_rows = {r["id"]: dict(r) for r in c.execute(
            "SELECT id, nudges_used, status FROM meet_requests").fetchall()}
    for r in task_rows:
        if r["type"] == "meet_nudge":
            continue  # the meeting itself is the row that matters
        t = _task_dict(r)
        data = t["data"]
        items.append({"kind": "task", "id": t["id"], "title": t["title"],
                      "holder_name": t["owner_name"],
                      "holder_key": data.get("assignee_key")
                      or f"role:{r['owner_role']}",
                      "status": t["status"], "stuck": t["stuck"],
                      "urgent": t["urgent"],
                      "urgent_reason": t["urgent_reason"],
                      "waiting_words": _waiting_words(r["updated_at"]),
                      "since": r["updated_at"], "can_remind": True,
                      "module": data.get("module")})
    for j in job_rows:
        meet = meet_rows.get(j["link_id"]) or {}
        urgent, urgent_reason = _task_urgent(j["status"], None,
                                             j["updated_at"])
        items.append({"kind": "meet", "id": j["link_id"], "job_id": j["id"],
                      "title": j["title"],
                      "holder_name": j["counterpart_name"],
                      "holder_key": j["counterpart_key"],
                      "status": j["status"], "stuck": None,
                      "urgent": urgent, "urgent_reason": urgent_reason,
                      "waiting_words": _waiting_words(j["updated_at"]),
                      "since": j["updated_at"],
                      "can_remind": bool(
                          j["status"] == "WAITING"
                          and (meet.get("nudges_used") or 0)
                          < meets_service.MAX_NUDGES),
                      "module": None})
    items.sort(key=lambda it: (0 if it["stuck"] else 1, it["since"]))
    return {"items": items}

class RemindIn(BaseModel):
    kind: str
    id: str

@app.post("/jobs/remind")
def jobs_remind(body: RemindIn,
                x_zt_role: str | None = Header(default=None)):
    """The Dean's one oversight action. For a task, the reminder
    travels the watcher home-line route: a proof-chain entry whose
    line belongs to the holder's home alone. For a meeting, it rides
    the spine's own nudge (with its bound) in the asker's name, and
    the Dean's press is chained beside it. Either way the press is
    recorded and the answer says where the reminder landed."""
    role = require(x_zt_role, {"dean", "developer"}, "send a reminder")
    ident = meets_service.identity_for(role)
    if body.kind == "task":
        r = _task_row(body.id)
        if not r:
            raise HTTPException(404, "that task is no longer there")
        if _norm_state(r["status"]) in ("Done", "Cancelled"):
            raise HTTPException(400, "That work is already finished — "
                                     "there is nothing to remind about.")
        data = db.jload(r["data"], {})
        if not isinstance(data, dict):
            data = {}
        holder_name = _task_owner_name(r, data)
        line = (f"{ident['name']} reminded you about “{r['title']}” — "
                "it is still open on your Jobs list.")
        payload = {"kind": "job_reminded", "task_id": body.id,
                   "by": ident["key"], "by_name": ident["name"],
                   "home_line": line}
        if data.get("assignee_key"):
            payload["for_key"] = data["assignee_key"]
        else:
            payload["for_role"] = r["owner_role"]
        db.audit_append(payload)
        return {"ok": True,
                "receipt": f"Reminder sent — it will be in "
                           f"{holder_name}'s home."}
    if body.kind == "meet":
        with db.conn() as c:
            jr = c.execute("SELECT * FROM agent_jobs WHERE kind='meet' "
                           "AND link_id=?", (body.id,)).fetchone()
        if not jr:
            raise HTTPException(404, "that meeting ask is no longer there")
        job = dict(jr)
        owner = meets_service.identity_for(
            job.get("owner_role") or "developer",
            job.get("owner_id") if job.get("owner_role") == "student"
            else None)
        try:
            meets_service.nudge(body.id, owner)
        except meets_service.MeetError as e:
            raise HTTPException(e.status, e.say)
        db.audit_append({"kind": "job_reminded", "meet_id": body.id,
                         "by": ident["key"], "by_name": ident["name"],
                         "text": f"{ident['name']} sent a reminder about "
                                 f"the meeting ask “{job.get('title')}”."})
        return {"ok": True,
                "receipt": f"Reminder sent — {job.get('counterpart_name')} "
                           "has a follow-up on their list."}
    raise HTTPException(400, "kind must be 'task' or 'meet'")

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
    require(x_zt_role, {"teacher", "mentor"}, "launch a cohort channel")
    with db.conn() as c:
        r = c.execute("SELECT * FROM cohorts WHERE id=?", (cid,)).fetchone()
        if not r: raise HTTPException(404, "cohort not found")
        channel = f"#{cid}-{r['module'].lower()}-support"
        syllabus = {"title": f"5-minute catch-up plan: {r['misconception']}", "duration_min": 20,
                    "steps": [f"Go over the main idea behind {r['question']} again", "A worked example with the common mistake shown clearly",
                              "3-question check", "Extra help time afterwards for anyone still stuck"],
                    "status": "draft — it becomes final when the teacher launches it"}
        c.execute("UPDATE cohorts SET status='launched', channel=?, syllabus=? WHERE id=?", (channel, db.jdump(syllabus), cid))
    db.audit_append({"kind": "cohort_launched", "cohort_id": cid, "channel": channel})
    telemetry.emit("Mentor", "proposal", f"Class help channel opened: {channel}", contract_id=None)
    return {"cohort_id": cid, "channel": channel, "micro_syllabus": syllabus, "status": "launched"}

# ---------------- evidence ----------------
def _store_evidence_job(subs: list[dict], created_by: str) -> dict:
    jid = f"ev-{uuid.uuid4().hex[:6]}"
    result = ev_service.compare(subs)
    with db.conn() as c:
        c.execute("INSERT INTO evidence_jobs VALUES(?,?,?,?,?,?,?)", (jid, created_by, db.jdump(subs), db.jdump(result), "open", None, db.now()))
    db.audit_append({"kind": "evidence_job", "job_id": jid, "pairs": len(result["pairs"])})
    return {"job_id": jid, "status": "open", **result}

@app.post("/evidence/jobs")
def create_evidence(body: EvidenceIn, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"teacher", "mentor"}, "create an evidence job")
    return _store_evidence_job([s.model_dump() for s in body.submissions], body.created_by)

@app.post("/evidence/jobs/zip")
def create_evidence_zip(body: ZipIn, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"teacher", "mentor"}, "create an evidence job from a ZIP")
    try:
        raw = base64.b64decode(body.zip_base64, validate=True)
    except Exception:
        raise HTTPException(400, "the upload could not be read as a ZIP file")
    try:
        intake = ev_service.intake_zip(raw)
    except ValueError as e:
        raise HTTPException(400, f"ZIP not accepted: {e}")
    if not intake["submissions"]:
        raise HTTPException(400, "the ZIP had no files ZeroTape can read (.py, .txt, .md or .ipynb files)")
    out = _store_evidence_job(intake["submissions"], body.created_by)
    out["zip_intake"] = {"files_accepted": len(intake["submissions"]), "files_skipped_unsupported": intake["skipped"],
                         "safety": "Unsafe file paths and zip bombs are rejected; size limits are enforced; submitted code is never run."}
    return out

@app.get("/evidence/jobs")
def list_evidence(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"teacher", "mentor", "dean", "developer"}, "evidence jobs")
    with db.conn() as c: rows = c.execute("SELECT * FROM evidence_jobs ORDER BY created_at").fetchall()
    out = []
    for r in rows:
        stored = db.jload(r["pairs"], {})
        stored_pairs = stored.get("pairs", [])
        out.append({"job_id": r["id"], "created_by": r["created_by"], "status": r["status"],
                    "pairs": len(stored_pairs), "created_at": r["created_at"],
                    # Pair summary for list headlines. Rows stored before the
                    # summary existed carry no pairs_checked (None = unknown,
                    # never invented); their stored pairs list IS the flagged
                    # set, so the flagged count still falls back truthfully.
                    "pairs_checked": stored.get("pairs_checked"),
                    "pairs_flagged": stored.get("pairs_flagged", len(stored_pairs)),
                    "disposition": db.jload(r["disposition"], None)})
    return out

@app.get("/evidence/jobs/{jid}/report")
def evidence_report(jid: str, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"teacher", "mentor", "dean"}, "evidence report")
    with db.conn() as c: r = c.execute("SELECT * FROM evidence_jobs WHERE id=?", (jid,)).fetchone()
    if not r: raise HTTPException(404, "evidence job not found")
    subs = db.jload(r["submissions"], []); result = db.jload(r["pairs"], {})
    return {"job_id": jid, "status": r["status"],
            "inventory": result.get("inventory") or [{"student_alias": s["student_alias"], "kind": s["kind"], "is_starter": s.get("is_starter", False), "parse_status": "ok"} for s in subs],
            "methods_reported_separately": ["how the wording matches (3-word chunks)", "how the code matches (5-part chunks)",
                                             "how the code is built (its structure, ignoring names)", "how the notebook matches (all its cells)"],
            "pairs": result.get("pairs", []), "excluded_starter": result.get("excluded_starter", []),
            "excluded_boilerplate_note": result.get("excluded_boilerplate_note"),
            "disclaimer": ev_service.DISCLAIMER,
            "suggested_next_step": result.get("suggested_next_step", ev_service.SUGGESTED_NEXT_STEP),
            "human_review_required": True, "disposition": db.jload(r["disposition"], None)}

@app.post("/evidence/jobs/{jid}/disposition")
def evidence_disposition(jid: str, body: Disposition, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"teacher", "mentor"}, "record an evidence disposition")
    disp = {"reviewer": body.reviewer, "disposition": body.disposition, "note": body.note, "ts": db.now(),
            "note_on_process": "What the teacher decided is written into the record. The system itself never decides whether work was copied."}
    with db.conn() as c:
        cur = c.execute("UPDATE evidence_jobs SET disposition=?, status='disposition_recorded' WHERE id=?", (db.jdump(disp), jid))
        if cur.rowcount == 0: raise HTTPException(404, "evidence job not found")
    db.audit_append({"kind": "evidence_disposition", "job_id": jid, **disp})
    return {"job_id": jid, "disposition": disp}

# ---------------- assessment checking (beta.44) ----------------
class CheckingSubmission(BaseModel):
    student_alias: str
    kind: str = "text"          # text | code | notebook | image | pdf
    content: str = ""           # text kinds
    content_b64: str = ""       # image / pdf kinds
    filename: str = ""
    media_type: str = ""
    is_starter: bool = False
    days_late: int = 0
    student_id: str | None = None

class CheckingIn(BaseModel):
    created_by: str = "teacher-1"
    title: str
    module: str | None = None
    # beta.48: there is no answer key. The questions come pasted,
    # or as an uploaded question paper, or not at all — then they
    # are read from the students' sheets themselves.
    questions: str = ""
    questions_file: CheckingSubmission | None = None
    criteria: str = ""
    submissions: list[CheckingSubmission] = []

class CheckingConfirmIn(BaseModel):
    student_alias: str
    final_mark: float
    confirmed_by: str = "teacher-1"
    # beta.48: the teaching moment — a correction in the teacher's
    # words, and/or the question whose finding was wrong. Either
    # one (or a changed mark) becomes a remembered lesson.
    correction: str = ""
    wrong_question: str | None = None

class CheckingLessonRetireIn(BaseModel):
    teacher: str

@app.post("/checking/jobs")
def checking_create(body: CheckingIn, x_zt_role: str | None = Header(default=None)):
    """Create a checking job: one assessment, its questions (pasted,
    uploaded as the question paper, or read from the sheets), and
    the class's submissions (text/code as today, plus photographed
    pages and PDFs). No answer key — the AI checks against the
    questions themselves. Teacher/mentor only — parity."""
    role = require(x_zt_role, {"teacher", "mentor"}, "assessment checking")
    try:
        return checking_service.create_job(
            body.created_by, body.title, body.module, body.questions,
            body.criteria, [s.model_dump() for s in body.submissions],
            body.questions_file.model_dump() if body.questions_file else None)
    except ValueError as e:
        raise HTTPException(400, str(e))

@app.get("/checking/jobs")
def checking_list(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"teacher", "mentor", "dean", "developer"}, "assessment checking")
    return {"jobs": checking_service.list_jobs()}

@app.get("/checking/jobs/{jid}")
def checking_get(jid: str, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"teacher", "mentor", "dean"}, "assessment checking")
    job = checking_service.get_job(jid)
    if not job: raise HTTPException(404, "checking job not found")
    return job

@app.post("/checking/jobs/{jid}/confirm")
def checking_confirm(jid: str, body: CheckingConfirmIn,
                     x_zt_role: str | None = Header(default=None)):
    """The teacher's own confirmation — the only door through which
    a final mark enters the record. A correction given with it is
    remembered as a lesson (beta.48). Teacher/mentor only."""
    require(x_zt_role, {"teacher", "mentor"}, "confirming marks")
    try:
        return checking_service.confirm_mark(
            jid, body.student_alias, body.final_mark, body.confirmed_by,
            correction=body.correction, wrong_question=body.wrong_question)
    except ValueError as e:
        raise HTTPException(404, str(e))

@app.get("/checking/lessons")
def checking_lessons(teacher: str, x_zt_role: str | None = Header(default=None)):
    """One teacher's remembered corrections — hers alone. A mentor
    reads her own the same way (parity)."""
    require(x_zt_role, {"teacher", "mentor"}, "your remembered corrections")
    return {"lessons": checking_service.list_lessons(teacher)}

@app.post("/checking/lessons/{lid}/retire")
def checking_lesson_retire(lid: str, body: CheckingLessonRetireIn,
                           x_zt_role: str | None = Header(default=None)):
    """Retire one of your own lessons — it stops applying from
    this moment, and the retirement enters the record."""
    require(x_zt_role, {"teacher", "mentor"}, "retiring a correction")
    try:
        return checking_service.retire_lesson(lid, body.teacher)
    except ValueError as e:
        raise HTTPException(404, str(e))

@app.get("/checking/my-results")
def checking_my_results(x_zt_role: str | None = Header(default=None),
                        x_zt_student_id: str | None = Header(default=None)):
    """A student's own CONFIRMED results only. Suggestions are the
    teacher's working notes and are never shown to students."""
    role = require(x_zt_role, {"student"}, "your checked work")
    sid = x_zt_student_id
    if sid is None:
        loads = _student_loads()
        sid = loads[0]["id"] if loads else None
    return {"results": checking_service.results_for_student(sid or "")}

# ---------------- misconception miner 2.0 ----------------
@app.get("/misconceptions")
def misconceptions(x_zt_role: str | None = Header(default=None),
                   x_zt_student_id: str | None = Header(default=None)):
    role = require(x_zt_role, STAFF, "misconception clusters")
    clusters = mc_service.clusters()
    world = _seat_world(role, x_zt_student_id)
    if world is not None:
        clusters = [cl for cl in clusters if cl.get("module") in world]
    return {"clusters": clusters,
            "method": "Students are grouped by the exact question or topic they got wrong (from the stored per-question results), biggest group first.",
            "next_step": "A teacher can ask for a 5-minute catch-up lesson for any group — it is drafted for a teacher to approve first."}

@app.post("/misconceptions/{cluster_id}/micro-lesson")
def misconception_lesson(cluster_id: str, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"teacher", "mentor", "dean"}, "draft a micro-lesson")
    cluster = mc_service.get_cluster(cluster_id)
    if not cluster: raise HTTPException(404, "misconception cluster not found")
    lesson = mc_service.draft_lesson(cluster)
    telemetry.emit("Mentor", "proposal", f"Short catch-up lesson drafted for a group of students: {lesson['title']}")
    return lesson

@app.get("/misconceptions/lessons")
def misconception_lessons(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, STAFF, "micro-lessons")
    return mc_service.list_lessons()

@app.patch("/misconceptions/lessons/{lesson_id}")
def misconception_lesson_review(lesson_id: str, body: LessonReview, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"teacher", "mentor"}, "review a micro-lesson")
    out = mc_service.review_lesson(lesson_id, body.reviewer, body.disposition, body.edits)
    if out is None: raise HTTPException(404, "micro-lesson not found")
    return out

# ---------------- chaos scoreboard / shadow report / ask ----------------
@app.post("/chaos/run")
def chaos_run(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"developer"}, "run the chaos scoreboard")
    old = os.environ.get("ZT_DB_PATH")
    fd, tmp = tempfile.mkstemp(prefix="zerotape-chaos-", suffix=".db"); os.close(fd); os.remove(tmp)
    try:
        os.environ["ZT_DB_PATH"] = tmp
        db.reset_db(); seed.seed_if_empty()
        summary = chaos_service.run_checks()
    finally:
        if old is None: os.environ.pop("ZT_DB_PATH", None)
        else: os.environ["ZT_DB_PATH"] = old
        for suffix in ("", "-wal", "-shm"):
            try: os.remove(tmp + suffix)
            except FileNotFoundError: pass
    stored = chaos_service.store_run(summary)
    db.audit_append({"kind": "chaos_run", "run_id": stored["run_id"], "score": stored["score"],
                     "passed": stored["passed"], "total": stored["total"]})
    telemetry.emit("Developer", "chaos", f"Stress test: {stored['passed']} of {stored['total']} checks passed (score {stored['score']})")
    return {**stored, "ran_in": "throwaway database — the live database was not touched by the checks"}

@app.get("/chaos/last")
def chaos_last(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, STAFF, "the last chaos run")
    return chaos_service.last_run()

@app.get("/shadow/report")
def shadow_report(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, STAFF, "the shadow report")
    return shadow_service.report()

@app.post("/ask")
def ask(body: AskIn, x_zt_role: str | None = Header(default=None),
        x_zt_student_id: str | None = Header(default=None)):
    role = require(x_zt_role, ALL, "ask ZeroTape")
    # Role + student identity scope the free-form context pack server-side:
    # a student-role caller only ever gets their own records in the pack.
    return ask_service.answer(body.question, role=role, student_id=x_zt_student_id)

# ---------------- the Centre (beta.23) ----------------
class CentreIn(BaseModel):
    text: str = ""
    context: list[dict] = []
    resume: dict | None = None
    # Thread memory (beta.29.2): the person's own recent turns —
    # speaker + text, plus any proposal a ZeroTape turn carried and
    # whether it is still open — so follow-ups ("yes", "booked or
    # no?") bind to the conversation instead of being handled
    # statelessly. The seeded home story is display and never sent.
    history: list[dict] = []

class CentrePendingIn(BaseModel):
    pending: dict

# ---------------- meets (beta.30) ----------------
# Agent-to-agent meeting booking. The Centre creates requests
# through the governed confirm path; these endpoints are the two
# sides' windows onto the same objects — the incoming ask with its
# tap answers, the booked list, and the callback notices. A viewer
# only ever sees the meets their own identity is a side of.
class MeetAnswerIn(BaseModel):
    action: str                # accept | decline | counter
    words: str = ""            # the counter's words, or a note on a no


@app.get("/meets")
def meets_list(x_zt_role: str | None = Header(default=None),
               x_zt_student_id: str | None = Header(default=None)):
    role = require(x_zt_role, ALL, "see meets")
    ident = meets_service.identity_for(role, x_zt_student_id)
    return meets_service.list_for(ident)


@app.post("/meets/{meet_id}/answer")
def meets_answer(meet_id: str, body: MeetAnswerIn,
                 x_zt_role: str | None = Header(default=None),
                 x_zt_student_id: str | None = Header(default=None)):
    role = require(x_zt_role, ALL, "answer a meeting ask")
    ident = meets_service.identity_for(role, x_zt_student_id)
    try:
        return meets_service.answer(meet_id, ident, body.action, body.words)
    except meets_service.MeetError as e:
        raise HTTPException(e.status, e.say)


@app.post("/meets/{meet_id}/nudge")
def meets_nudge(meet_id: str, x_zt_role: str | None = Header(default=None),
                x_zt_student_id: str | None = Header(default=None)):
    role = require(x_zt_role, ALL, "follow up a meeting ask")
    ident = meets_service.identity_for(role, x_zt_student_id)
    try:
        return meets_service.nudge(meet_id, ident)
    except meets_service.MeetError as e:
        raise HTTPException(e.status, e.say)


def _job_plain(job: dict, viewer_key: str) -> dict:
    """The one status language on the spine (fixing pass): a plain
    chip word for THIS viewer, plus what happens next — every open
    job paired with ZeroTape's move, never a bare dead-end status."""
    status = job.get("status") or ""
    mine_owner = job.get("owner_key") == viewer_key
    other = job.get("counterpart_name") if mine_owner else job.get("owner_name")
    history = job.get("history") or []
    last = history[-1] if history else {}
    problem = last.get("action") == "problem" and status == "WAITING"
    if status == "DONE" or status == "BOOKED":
        chip = "Done"
        nxt = (f"Finished — {other} has the news in their home."
               if not mine_owner else
               f"Finished — the news is in your home, and in {other}'s record.")
    elif status == "DECLINED":
        chip = "Said no"
        nxt = "Nothing more needed — the answer is recorded in the proof chain."
    elif status == "CANCELLED":
        chip = "Closed"
        nxt = "Nothing more needed."
    elif problem and mine_owner:
        chip = "Needs you"
        nxt = (f"{other} flagged a problem: \u201c{last.get('words') or ''}\u201d "
               "It is still on their list — a word from you in the thread "
               "unblocks it, or it waits for them.")
    elif problem:
        chip = "Waiting"
        nxt = (f"You flagged a problem — {other} has it in their home and "
               "their ZeroTape is carrying it.")
    elif status in ("WAITING", "COUNTERED"):
        if mine_owner:
            chip = "Waiting"
            nxt = (f"Waiting for {other}. Your ZeroTape owns this job and "
                   "will bring their answer back to your home.")
        else:
            chip = "Needs you"
            nxt = ("It is on your list — when it is done, mark it here and "
                   f"{other} hears it from their own ZeroTape. If something "
                   "blocks it, flag the problem here and it reaches them.")
    else:
        chip = "Waiting"
        nxt = f"With {other} — anything that needs you will appear in your home."
    return {"plain_status": chip, "next_line": nxt}


@app.get("/jobs")
def jobs_list(x_zt_role: str | None = Header(default=None),
              x_zt_student_id: str | None = Header(default=None)):
    """The job spine (docs/JOB_SPINE.md): every job a person's own
    agent owns or answers, in the generic envelope — kind, title,
    owner, counterpart, status, and the state history the callback
    is derived from. Meets are job-type #1; the list is scoped to
    the caller exactly like /meets."""
    role = require(x_zt_role, ALL, "see jobs")
    ident = meets_service.identity_for(role, x_zt_student_id)
    jobs = [{**j, **_job_plain(j, ident["key"])}
            for j in meets_service.jobs_for(ident)]
    # An assignment job rides a task: the row also carries the task's
    # own state (beta.38), so the holder's buttons — Start, Mark done,
    # I am stuck — tell the truth about the work itself, not just the
    # envelope around it.
    for j in jobs:
        if j.get("kind") == "task" and j.get("link_id"):
            r = _task_row(j["link_id"])
            if r:
                t = _task_dict(r)
                j["task_status"] = t["status"]
                j["task_stuck"] = t["stuck"]
    return {"identity": {"role": ident["role"], "name": ident["name"],
                         "key": ident["key"]},
            "jobs": jobs}


class JobNoteIn(BaseModel):
    note: str = ""


@app.post("/jobs/{job_id}/done")
def job_done(job_id: str, x_zt_role: str | None = Header(default=None),
             x_zt_student_id: str | None = Header(default=None)):
    """The assignee marks an assignment done — the task walks to
    Resolved and the assigner's callback is written (fixing pass)."""
    role = require(x_zt_role, ALL, "finish assigned work")
    ident = meets_service.identity_for(role, x_zt_student_id)
    job = assignments_service.get_job(job_id)
    if not job or job.get("kind") != "task":
        raise HTTPException(404, "that assignment is not on the spine")
    try:
        out = assignments_service.complete(job["link_id"], ident)
    except assignments_service.AssignError as e:
        raise HTTPException(403, str(e))
    return {**out, **_job_plain(out, ident["key"])}


@app.post("/jobs/{job_id}/problem")
def job_problem(job_id: str, body: JobNoteIn,
                x_zt_role: str | None = Header(default=None),
                x_zt_student_id: str | None = Header(default=None)):
    """The assignee flags a problem back — it reaches the assigner as
    a callback in their briefing, never as a silent stall."""
    role = require(x_zt_role, ALL, "flag a problem with assigned work")
    ident = meets_service.identity_for(role, x_zt_student_id)
    job = assignments_service.get_job(job_id)
    if not job or job.get("kind") != "task":
        raise HTTPException(404, "that assignment is not on the spine")
    try:
        out = assignments_service.flag_problem(job["link_id"], ident, body.note)
    except assignments_service.AssignError as e:
        raise HTTPException(403, str(e))
    return {**out, **_job_plain(out, ident["key"])}


@app.get("/routine")
def routine_profiles(all: int = 0, x_zt_role: str | None = Header(default=None),
                     x_zt_student_id: str | None = Header(default=None)):
    """Routine profiles (fixing pass) — machinery, served for
    inspection: the Developer view gets every seat's computed
    profile with `all=1`; anyone else gets only their own. The
    computation is shown, never hidden: samples, the pattern found
    (or the honest 'not enough record yet'), the deadline rhythm."""
    role = require(x_zt_role, ALL, "see routine profiles")
    if all and role == "developer":
        profiles = []
        with db.conn() as c:
            people = c.execute("SELECT * FROM people ORDER BY role, id").fetchall()
            students = c.execute("SELECT * FROM students ORDER BY id").fetchall()
        for p in people:
            ident = meets_service.identity_for_person(p["id"])
            if ident:
                profiles.append(routine_service.profile_for(ident))
        for s in students:
            ident = meets_service.identity_for_student(s["id"])
            if ident:
                profiles.append(routine_service.profile_for(ident))
        return {"profiles": profiles}
    ident = meets_service.identity_for(role, x_zt_student_id)
    return {"profiles": [routine_service.profile_for(ident)]}


@app.get("/briefing")
def briefing_home(since: str | None = None, seen: str | None = None,
                  x_zt_role: str | None = Header(default=None),
                  x_zt_student_id: str | None = Header(default=None)):
    """The while-you-were-away briefing (the brain reference,
    2026-11-14): the recorded state changes in the caller's own
    world since the last point their home showed — composed in
    numbers, plus at most one recommendation line. The surface
    keeps the newest timestamp it has shown and sends it back as
    `since` (the same local once-only memory the meet callbacks
    use); with no `since`, the window is the last seven days. An
    empty event list means silence — the home shows nothing."""
    role = require(x_zt_role, ALL, "see the briefing")
    ident = meets_service.identity_for(role, x_zt_student_id)
    return briefing_service.for_home(ident, role=role,
                                     student_id=x_zt_student_id,
                                     since=since, seen=seen)


@app.post("/centre")
def centre(body: CentreIn, x_zt_role: str | None = Header(default=None),
           x_zt_student_id: str | None = Header(default=None)):
    """Ask becomes the Centre: questions AND orders in plain words.
    Understand -> resolve -> authorise -> (confirm) -> execute -> narrate,
    through the same services the buttons use; the spoken instruction
    itself is written into the proof chain as a centre_command."""
    role = require(x_zt_role, ALL, "talk to the Centre")
    return centre_service.handle(body.text, role=role, student_id=x_zt_student_id,
                                 context=body.context or [], resume=body.resume,
                                 history=body.history or [])

@app.post("/centre/confirm")
def centre_confirm(body: CentrePendingIn, x_zt_role: str | None = Header(default=None),
                   x_zt_student_id: str | None = Header(default=None)):
    role = require(x_zt_role, ALL, "confirm a Centre action")
    return centre_service.confirm(body.pending, role=role, student_id=x_zt_student_id)

@app.post("/centre/cancel")
def centre_cancel(body: CentrePendingIn, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, ALL, "cancel a Centre action")
    return centre_service.cancel(body.pending, role=role)

# ---------------- mail (Communication Layer engine beta.26, Gmail transport beta.27) ----------------
# ZeroTape writes to people itself: per-person context packs, a
# fresh-written letter for every person and moment, initiators that
# write when something happens, a discipline tray (kill switch,
# opt-out, quiet hours, daily cap), and replies that walk the
# Centre's governed paths with the replier's own authority. Every
# exchange is in the proof chain. Delivery is REAL Gmail — SMTP
# out, an IMAP poller in — configured only through the backend's
# environment. The in-app mailbox of beta.26 is gone: people read
# and answer in their own email. What stays in the app is
# oversight: the tray and a read-only thread mirror for the Dean,
# the Dean's Assistant and the controller.
class MailSettingsIn(BaseModel):
    kill_switch: bool | None = None; daily_cap: int | None = None
    quiet_start: int | None = None; quiet_end: int | None = None
    test_redirect: str | None = None
class MailOptOutIn(BaseModel): on: bool = True; person_key: str | None = None

@app.get("/mail/threads")
def mail_threads(x_zt_role: str | None = Header(default=None)):
    """The oversight mirror: every thread ZeroTape has opened with
    anyone — what was sent, what came back, what is held and why.
    Oversight only; people's mail lives in their email inbox."""
    require(x_zt_role, {"dean", "assistant", "developer"},
            "the record of what ZeroTape has sent")
    return {"threads": mail_service.list_all_threads()}

@app.get("/mail/threads/{tid}")
def mail_thread(tid: str, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"dean", "assistant", "developer"},
            "the record of what ZeroTape has sent")
    thread = mail_service._thread_row(tid)
    if thread is None:
        raise HTTPException(404, "mail thread not found")
    return mail_service.thread_view(thread)

@app.post("/mail/check")
def mail_check(x_zt_role: str | None = Header(default=None)):
    """Run the watchers once: anything ZeroTape has seen that a person
    should hear about is written to them and put through the tray."""
    require(x_zt_role, {"dean", "assistant", "developer"}, "run the mail watchers")
    return mail_service.run_initiators()

@app.post("/mail/inbox/check")
def mail_inbox_check(x_zt_role: str | None = Header(default=None)):
    """Check the Gmail inbox now: fetch new replies, record them on
    their threads, and answer what is waiting. The background
    poller does the same on its own interval; oversight only."""
    require(x_zt_role, {"dean", "assistant", "developer"}, "check the mail inbox")
    return mail_service.poll_inbox()

@app.get("/mail/outbox")
def mail_outbox(x_zt_role: str | None = Header(default=None)):
    """Oversight: everything in the tray — sent, queued or held, and
    in plain words why anything is held."""
    require(x_zt_role, {"dean", "assistant", "developer"}, "the mail outbox")
    return {"outbox": mail_service.outbox_view(),
            "settings": mail_service.get_settings()}

@app.get("/mail/settings")
def mail_settings(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"dean", "assistant", "developer"}, "the mail settings")
    return mail_service.get_settings()

@app.put("/mail/settings")
def mail_settings_put(body: MailSettingsIn, x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"dean", "assistant", "developer"}, "change the mail settings")
    return mail_service.update_settings(body.model_dump(), by_role=role)

@app.post("/mail/opt-out")
def mail_opt_out(body: MailOptOutIn, x_zt_role: str | None = Header(default=None),
                 x_zt_student_id: str | None = Header(default=None)):
    """Ask ZeroTape to stop writing to you (or let it write again).
    A person can only change their OWN setting."""
    role = require(x_zt_role, ALL, "change your mail opt-out")
    keys = mail_service.viewer_keys(role, x_zt_student_id)
    key = body.person_key or mail_service.primary_key(role, x_zt_student_id)
    if key is None or key not in keys:
        raise HTTPException(403, "You can only change your own mail setting")
    mail_service.set_opt_out(key, body.on, by_role=role)
    return {"person_key": key, "person": mail_service.display_name(key),
            "opted_out": body.on}

@app.get("/mail/opt-out")
def mail_opt_out_state(x_zt_role: str | None = Header(default=None),
                       x_zt_student_id: str | None = Header(default=None)):
    role = require(x_zt_role, ALL, "your mail opt-out state")
    keys = mail_service.viewer_keys(role, x_zt_student_id)
    opted = mail_service.opted_out_keys()
    return {"opted_out": sorted(k for k in keys if k in opted),
            "mailboxes": sorted(keys)}

# ---------------- feedback ----------------
@app.post("/feedback")
def create_feedback(body: FeedbackIn, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "submit feedback")
    fid = f"f-{uuid.uuid4().hex[:6]}"
    with db.conn() as c:
        c.execute("INSERT INTO feedback VALUES(?,?,?,?,?,?,?,?,?,?)",
                  (fid, body.contract_id, body.submitter, body.role, body.text, body.category, "unreviewed", None, 0, db.now()))
    return {"feedback_id": fid, "status": "unreviewed", "affects_agents": False,
            "note": "Feedback nobody has checked yet NEVER changes the agents. It waits in a queue; only a checked, agreed change can alter how the agents behave."}

@app.get("/feedback")
def list_feedback(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, STAFF, "feedback")
    with db.conn() as c: rows = c.execute("SELECT * FROM feedback ORDER BY created_at").fetchall()
    return [{"id": r["id"], "contract_id": r["contract_id"], "submitter": r["submitter"], "role": r["role"], "text": r["text"],
             "category": r["category"], "status": r["status"], "review": db.jload(r["review"], None), "affects_agents": bool(r["affects_agents"])} for r in rows]

@app.post("/feedback/{fid}/review")
def review_feedback(fid: str, body: ReviewIn, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"teacher", "mentor", "dean"}, "review feedback")
    review = {"reviewer": body.reviewer, "disposition": body.disposition, "ts": db.now()}
    with db.conn() as c:
        cur = c.execute("UPDATE feedback SET status='reviewed', review=? WHERE id=?", (db.jdump(review), fid))
        if cur.rowcount == 0: raise HTTPException(404, "feedback not found")
    db.audit_append({"kind": "feedback_reviewed", "feedback_id": fid, **review})
    return {"feedback_id": fid, "status": "reviewed", "review": review, "affects_agents": False,
            "note": "Checking feedback does not retrain or change the agents on its own. It can be used as input for a future agreed change."}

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

@app.get("/audit/verify/{record_hash}")
def audit_verify_record(record_hash: str, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, STAFF, "verify a single audit record")
    out = receipt_service.verify_record(record_hash)
    if out is None: raise HTTPException(404, "no audit record with that hash")
    return out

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
            "real_chain_ok": ok_real, "method": "The change was made on a copy held in memory only; the real records were checked again and are untouched."}

# ---------------- demo / twin / telemetry / dashboards ----------------
SCENARIOS = ["failing-module", "grade-drop", "deadline-collision", "outage-test", "deadlock"]

@app.post("/demo/reset")
def demo_reset(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"developer"}, "reset the demo")
    db.reset_db(); seed.seed_if_empty()
    telemetry.emit("Developer", "thought", "Demo reset: everything was set back to the clean starting data")
    return {"reset": True, "seeded": True}

@app.post("/demo/trigger/{scenario}")
def demo_trigger(scenario: str, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"developer", "dean"}, "trigger a demo scenario")
    if scenario not in SCENARIOS: raise HTTPException(404, f"unknown scenario. Valid: {SCENARIOS}")
    if db.get_control("paused"): raise HTTPException(423, "Swarm is paused")
    if scenario == "failing-module":
        mods = modules("developer")
        mod = next((m for m in mods if m["id"] == "CS201"), mods[0])
        _total = mod.get("students") or 0
        _below = round((mod["fail_rate"] or 0) * _total)
        _reason = (f"Too many students are failing {mod['id']} — "
                   f"{count_words(_below)} of {count_words(_total)} students "
                   f"are under the pass mark, past the failing line"
                   if _total else
                   f"Too many students are failing {mod['id']} — it is past "
                   f"its failing line")
        out = negotiation.run_negotiation("Dean", "request_tas", {"module": mod["id"], "tas": 2, "weeks": 8},
                                          _reason,
                                          contract_id=f"k-demo-{uuid.uuid4().hex[:5]}")
        return {"scenario": scenario, "trigger": f"module_failure_rate_high ({mod['id']} at {mod['fail_rate']})", "contract": out}
    if scenario == "grade-drop":
        out = negotiation.run_negotiation("Student", "request_extension", {"student": "s-003", "module": "CS201", "days": 10},
                                          "Student C's grades dropped 15% and their deadlines are piling up — more time was requested",
                                          contract_id=f"k-demo-{uuid.uuid4().hex[:5]}")
        mentor = negotiation.run_negotiation("Student", "book_mentor", {"student": "s-003", "topic": "CS201 recursion"},
                                             "A mentor meeting was also booked for the same student because of the grade drop",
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
                                              f"{first['alias']} has {len(first['cluster'])} deadlines within 7 days — they are piling up, so more time was requested",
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
                "recovery": "Resolving the incident turns safe mode off again."}
    # deadlock
    out = negotiation.run_negotiation("Dean", "deadlock_test", {"unresolvable": True, "module": "CS201"},
                                      "A test proposal the agents could never agree on — it shows what happens when nobody can agree",
                                      contract_id=f"k-demo-{uuid.uuid4().hex[:5]}")
    return {"scenario": scenario, "contract": out, "expected_status": "ESCALATED"}

@app.post("/digital-twin/simulate")
def digital_twin(body: TwinIn, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"dean", "assistant", "teacher", "mentor", "developer"}, "the digital twin")
    try: return twin_simulate(body.deadline_shift_days, body.module, disparity_threshold=body.disparity_threshold)
    except ValueError as e: raise HTTPException(404, str(e))

@app.get("/telemetry/recent")
def telemetry_recent(limit: int = 100, x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, ALL, "telemetry")
    events = telemetry.recent(limit)
    if (x_zt_role or "").lower() != "developer":
        # beta.29.1: user roles never receive raw provider-failure
        # narration (HTTP codes, error bodies, organisation ids) —
        # the story they read is shaped here, at the surface. The
        # Developer role keeps the raw machinery untouched.
        return telemetry.user_view(events)
    return events

@app.websocket("/ws/telemetry")
async def ws_telemetry(ws: WebSocket):
    if auth_service.auth_enabled():
        # The live feed follows the same door as everything else:
        # no sign-in, no stream.
        if not auth_service.user_from_cookie_header(ws.headers.get("cookie")):
            await ws.close(code=4401)
            return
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
    if role != "controller":
        contracts = negotiation.shape_many(contracts, role)
    base = {"role": role, "generated_at": db.now()}
    if role == "dean":
        return {**base, "panels": {"modules": modules("developer"), "open_contracts": [c for c in contracts if c["status"] not in {"COMMITTED", "REJECTED"}],
                "escalations": [c for c in contracts if c["status"] == "ESCALATED"], "contracts": contracts,
                "policy": POLICY, "collision_warnings": collision_radar(x_zt_role)["warnings"]}}
    if role == "assistant":
        # The Dean's Assistant runs the Dean's OFFICE (truth table,
        # v2.0.0-beta.22 register R3): the Dean's work items, events,
        # paperwork, and routing students to help. Academic decisions are
        # visible to read — never owned, never decided here.
        all_tasks = list_tasks(None, "developer")
        office_tasks = [t for t in all_tasks if t.get("owner_role") == "assistant"]
        dean_tasks = [t for t in all_tasks if t.get("owner_role") == "dean"]
        help_rows = []
        for s in _student_loads():
            if s["load"]["score"] >= 30 or s["grade_drop_pct"] >= 10:
                mentor = departments_service.mentor_for_student(s["id"])
                help_rows.append({"student_id": s["id"], "alias": s["alias"], "cohort": s["cohort"],
                                  "load_score": s["load"]["score"], "grade_drop_pct": s["grade_drop_pct"],
                                  "send_to": (mentor or {}).get("name", "their class mentor")})
        return {**base, "panels": {"office_tasks": office_tasks, "dean_tasks": dean_tasks,
                "tasks": office_tasks, "student_help": help_rows, "contracts": contracts}}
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
                                 "never_used": [trait_words(b) for b in BANNED_FEATURES], "your_student_alias": (me or {}).get("alias"),
                                 "contact_rule": "ZeroTape writes to you by email and text message. It never calls you."},
                "collision_warnings": [w for w in collision_radar(x_zt_role)["warnings"] if w["student_id"] == (me or {}).get("id")]}}
    # developer / controller
    ok, broken = db.audit_verify()
    return {**base, "panels": {"health": health(x_zt_role), "agents": agents(x_zt_role), "incidents": incidents(x_zt_role),
            "audit": {"ok": ok, "first_broken_seq": broken, "records": len(db.audit_list())},
            "telemetry_recent": telemetry.recent(30), "controls": db.controls_dict()}}

# ---------------- brain level-up pack (v1.6.0) ----------------
def _run_on_throwaway(fn, prefix: str):
    """Run fn() against a fresh throwaway DB (Chaos Scoreboard pattern):
    repoint ZT_DB_PATH at a temp file, reset + reseed, run, then restore the
    live path and delete the temp files. The live DB is never touched."""
    old = os.environ.get("ZT_DB_PATH")
    fd, tmp = tempfile.mkstemp(prefix=prefix, suffix=".db"); os.close(fd); os.remove(tmp)
    try:
        os.environ["ZT_DB_PATH"] = tmp
        db.reset_db(); seed.seed_if_empty()
        return fn()
    finally:
        if old is None: os.environ.pop("ZT_DB_PATH", None)
        else: os.environ["ZT_DB_PATH"] = old
        for suffix in ("", "-wal", "-shm"):
            try: os.remove(tmp + suffix)
            except FileNotFoundError: pass

@app.post("/brain/report-card")
def brain_report_card(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"developer"}, "run the brain report card")
    summary = _run_on_throwaway(reportcard_service.run_benchmark, "zerotape-reportcard-")
    summary = {"version": APP_VERSION, **summary}
    stored = reportcard_service.store_run(summary)
    db.audit_append({"kind": "brain_report_card", "run_id": stored["run_id"], "score": stored["score"],
                     "passed": stored["passed"], "total": stored["total"]})
    telemetry.emit("Developer", "report_card",
                   f"Brain report card: {stored['passed']} of {stored['total']} checks passed (score {stored['score']}); "
                   f"the same answers came back {stored['consistency']['consistency_rate']} of the time")
    return {**stored, "ran_in": "throwaway database — the live database was not touched by the benchmark"}

@app.get("/brain/report-card/last")
def brain_report_card_last(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, STAFF, "the last brain report card")
    return reportcard_service.last_run()

@app.get("/brain/shield/cases")
def brain_shield_cases(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, STAFF, "the paraphrase shield cases")
    cases = shield_service.list_cases()
    return {"cases": cases, "total": len(cases),
            "bias_cases": sum(1 for c in cases if c["kind"] == "bias"),
            "control_cases": sum(1 for c in cases if c["kind"] == "control"),
            "about": "The trap cases say a banned thing in roundabout words; the fair cases are ordinary and must never be flagged."}

@app.post("/brain/shield/run")
def brain_shield_run(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"developer"}, "run the paraphrase shield battery")
    out = shield_service.run_battery()
    s = out["summary"]
    db.audit_append({"kind": "shield_run", "mode": out["mode"], "provider": out["provider"], **s})
    telemetry.emit("Auditor", "shield",
                   f"Fairness shield test ({out['mode']}): {s['combined_caught']} of {s['bias_cases']} unfair wordings caught "
                   f"(built-in scan {s['scan_caught']}, AI review {s['provider_caught']}); {s['false_positives']} fair wordings wrongly flagged")
    return out

@app.get("/learning/digest")
def learning_digest(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"dean", "assistant", "developer", "teacher", "mentor"}, "the learning digest")
    return learning_service.digest()


# ---------------- RL Brain Lab (2026-11-25) ----------------
# The learned policy's surfaces — Developer view ONLY. The policy
# itself lives in app/brain/: trained in the twin, reported here,
# observed in shadow. No endpoint here lets it touch a live decision:
# the report card is read-only, and a shadow run only records what
# the policy WOULD have done beside what the rules did.

@app.get("/brain-lab/report-card")
def brain_lab_report_card(x_zt_role: str | None = Header(default=None)):
    """The stored Brain Lab Report Card from the last deliberate
    training run: the learned policy against the rules baseline on
    held-out twin episodes, reward components separately, fairness
    slices by course and by role."""
    require(x_zt_role, {"developer"}, "the Brain Lab report card")
    return brain_lab_evaluate.load_report_card()


@app.get("/brain-lab/shadow")
def brain_lab_shadow_view(x_zt_role: str | None = Header(default=None)):
    """Shadow mode, read: the current live situation with both
    would-be actions (computed, not stored), plus the latest stored
    shadow observations."""
    require(x_zt_role, {"developer"}, "the Brain Lab shadow record")
    return {"current": brain_lab_shadow.preview(),
            "records": brain_lab_shadow.latest(20)}


@app.post("/brain-lab/shadow/run")
def brain_lab_shadow_run(x_zt_role: str | None = Header(default=None)):
    """Record ONE shadow observation of the current live situation.
    Writes only to the shadow store — no job, meet, task or contract
    is created, moved or answered, and the policy is never trained
    on what it sees."""
    require(x_zt_role, {"developer"}, "run a Brain Lab shadow observation")
    return brain_lab_shadow.run_shadow()


# ---------------- the always-on engine (2026-11-27) ----------------
# The watchers act on their own through the governed paths (the
# mail tray, the task list, the proof chain, the job spine's nudge)
# — these endpoints are only their controls and their record: the
# numbers they fire on (the Dean sets them), one sweep run by hand
# (developer), and the log of what has fired. The Dean reads the
# log in plain words; the dedupe keys are the developer's view.

class WatcherSettingsIn(BaseModel):
    failing_count: int | None = None
    deadline_hours: int | None = None
    job_wait_hours: int | None = None


@app.get("/watchers/settings")
def watchers_settings(x_zt_role: str | None = Header(default=None)):
    require(x_zt_role, {"dean", "developer"}, "see the watcher numbers")
    return {"settings": watchers_service.get_settings(),
            "watchers_on": watchers_service.enabled()}


@app.patch("/watchers/settings")
def watchers_settings_patch(body: WatcherSettingsIn,
                            x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"dean", "developer"},
                   "change the watcher numbers")
    updates = {k: v for k, v in body.model_dump().items() if v is not None}
    for key, value in updates.items():
        low, high = watchers_service.SETTING_RANGES[key]
        if not (low <= value <= high):
            raise HTTPException(
                422, f"that number is outside the range the watchers "
                     f"can use ({low} to {high}) — nothing was changed")
    out = watchers_service.update_settings(updates, role)
    return {"settings": out, "watchers_on": watchers_service.enabled()}


@app.post("/watchers/run")
def watchers_run(x_zt_role: str | None = Header(default=None)):
    """Run one sweep pass now and say what fired. When the master
    switch (ZT_WATCHERS) is off, nothing fires and the answer says
    so — the switch is real, not a label."""
    require(x_zt_role, {"developer"}, "run the watchers now")
    out = watchers_service.run_sweeps()
    if not out["enabled"]:
        out["note"] = ("The watchers are switched off "
                        "(ZT_WATCHERS is set to off), so nothing fired.")
    return out


@app.get("/watchers/log")
def watchers_log(x_zt_role: str | None = Header(default=None)):
    role = require(x_zt_role, {"dean", "developer"}, "see the watcher log")
    out = []
    for r in watchers_service.log_rows():
        row = {"kind": r["kind"],
               "kind_words": watchers_service.KIND_WORDS.get(
                   r["kind"], r["kind"]),
               "detail": r["detail"], "fired_at": r["created_at"]}
        if role == "developer":
            row["dedupe_key"] = r["dedupe_key"]
        out.append(row)
    return {"log": out}


# ---------------- real ecosystem: sign-in, keys, claims, consent ----------------
# (2026-11-27 — services/auth.py + services/keys.py hold the rules;
# these endpoints are the doors. Every one of them is inert with
# ZT_AUTH off, except /auth/status, which simply says so.)

class RedeemIn(BaseModel): key: str
class ClaimIn(BaseModel):
    claimed_role: str; department_id: str | None = None
    class_id: str | None = None
class ConsentIn(BaseModel): channels: list[str] = []
class SeatIn(BaseModel): role: str
class DeclineIn(BaseModel): note: str = ""
class KeyIssueIn(BaseModel):
    roles: list[str]; department_id: str | None = None
    class_id: str | None = None; department_name: str | None = None
    person_id: str | None = None; student_id: str | None = None
    modules: list[str] = []; expires_days: int = keys_service.DEFAULT_EXPIRY_DAYS
class KeyUpgradeIn(BaseModel): person_id: str; add_role: str


def _require_user(request: Request) -> dict:
    user = auth_service.user_from_request(request)
    if not user:
        raise HTTPException(401, "Please sign in first.")
    return user


def _session_cookie(response: Response, user_id: str,
                    active_role: str | None) -> None:
    response.set_cookie(
        auth_service.COOKIE_NAME,
        auth_service.make_session_value(user_id, active_role),
        max_age=auth_service.SESSION_DAYS * 24 * 3600, path="/",
        httponly=True,
        samesite="none" if auth_service.cookie_secure() else "lax",
        secure=auth_service.cookie_secure())


def _me_payload(request: Request) -> dict:
    user = auth_service.user_from_request(request)
    if not user:
        return {"auth": "on" if auth_service.auth_enabled() else "off",
                "signed_in": False}
    identity = auth_service.identity_for_user(user)
    sess = auth_service.session_from_request(request) or {}
    active = sess.get("role")
    if active not in identity["roles"]:
        active = identity["roles"][0] if identity["roles"] else None
    claims = keys_service.claims_mine(user)
    return {"auth": "on", "signed_in": True, "user": identity["user"],
            "roles": identity["roles"], "active_role": active,
            "kind": identity["kind"], "person": identity["person"],
            "student": identity["student"],
            "department_id": identity["department_id"],
            "hold": keys_service.access_hold(user["id"]),
            "consent": keys_service.get_consent(user["id"]),
            "claims": claims,
            "waiting_claims": keys_service.waiting_claims_for(identity)}


@app.get("/auth/status")
def auth_status(request: Request):
    """What the console's front door needs to know before anything
    else: is sign-in on here, can it actually run, and — when a
    session cookie rides along — who is signed in."""
    on = auth_service.auth_enabled()
    ready = on and auth_service.session_ready() and (
        auth_service.provider_name() == "test"
        or auth_service.google_configured())
    out = {"auth": "on" if on else "off",
           "provider": auth_service.provider_name(),
           "google_connected": bool(ready),
           "signed_in": False}
    if on and auth_service.user_from_request(request):
        out.update(_me_payload(request))
    return out


@app.get("/auth/google/login")
def auth_google_login(request: Request):
    if not auth_service.auth_enabled():
        raise HTTPException(404, "Sign-in is not switched on here.")
    if not auth_service.session_ready():
        raise HTTPException(503, "Sign-in is not connected yet — "
                                 "the session secret is missing.")
    provider = auth_service.get_provider()
    if provider.name == "google" and not auth_service.google_configured():
        raise HTTPException(503, "Sign-in is not connected yet — "
                                 "the Google keys are not in place.")
    cookie_value, token = auth_service.make_state()
    redirect_uri = str(request.url_for("auth_google_callback"))
    resp = RedirectResponse(provider.authorize_url(token, redirect_uri))
    resp.set_cookie(auth_service.STATE_COOKIE, cookie_value, max_age=600,
                    path="/", httponly=True,
                    samesite="none" if auth_service.cookie_secure() else "lax",
                    secure=auth_service.cookie_secure())
    return resp


@app.get("/auth/test/consent")
def auth_test_consent(request: Request, state: str = "",
                      redirect_uri: str = ""):
    """The test provider's stand-in for Google's account chooser.
    Exists only while ZT_AUTH_PROVIDER=test; on the Google path
    this page is never part of the flow."""
    if not auth_service.auth_enabled() \
            or auth_service.provider_name() != "test":
        raise HTTPException(404, "There is no test sign-in here.")
    try:
        return RedirectResponse(
            auth_service.test_consent(state, redirect_uri))
    except ValueError as e:
        raise HTTPException(503, str(e))


@app.get("/auth/google/callback")
def auth_google_callback(request: Request, code: str = "", state: str = ""):
    if not auth_service.auth_enabled():
        raise HTTPException(404, "Sign-in is not switched on here.")
    if not code or not auth_service.check_state(
            request.cookies.get(auth_service.STATE_COOKIE), state):
        raise HTTPException(400, "That sign-in did not come back "
                                 "cleanly. Please try again.")
    provider = auth_service.get_provider()
    redirect_uri = str(request.url_for("auth_google_callback"))
    try:
        token = provider.exchange(code, redirect_uri)
        profile = provider.profile(token)
    except Exception:
        raise HTTPException(502, "Google did not answer the sign-in "
                                 "cleanly. Please try again.")
    if not profile.get("email"):
        raise HTTPException(502, "Google did not share an email "
                                 "address for that sign-in.")
    user = auth_service.upsert_user(profile["email"], profile["name"],
                                    profile.get("picture"))
    identity = auth_service.identity_for_user(user)
    db.audit_append({"kind": "sign_in", "email": user["email"],
                     "roles": identity["roles"]})
    resp = RedirectResponse(auth_service.console_url() + "/")
    _session_cookie(resp, user["id"],
                    identity["roles"][0] if identity["roles"] else None)
    resp.delete_cookie(auth_service.STATE_COOKIE, path="/")
    return resp


@app.get("/auth/me")
def auth_me(request: Request):
    if not auth_service.auth_enabled():
        return {"auth": "off", "signed_in": False}
    return _me_payload(request)


@app.post("/auth/seat")
def auth_seat(body: SeatIn, request: Request):
    """A person with two parts (teacher + mentor) chooses which one
    they are wearing. The choice is theirs alone — the seat must be
    one of their own parts."""
    user = _require_user(request)
    identity = auth_service.identity_for_user(user)
    if body.role not in identity["roles"]:
        raise HTTPException(403, "That is not one of your parts.")
    resp = JSONResponse({"active_role": body.role})
    _session_cookie(resp, user["id"], body.role)
    return resp


@app.post("/auth/logout")
def auth_logout():
    resp = JSONResponse({"signed_in": False})
    resp.delete_cookie(auth_service.COOKIE_NAME, path="/")
    return resp


@app.post("/auth/redeem")
def auth_redeem(body: RedeemIn, request: Request):
    user = _require_user(request)
    try:
        identity = keys_service.redeem_key(user, body.key)
    except keys_service.AccessError as e:
        raise HTTPException(400, str(e))
    resp = JSONResponse({"roles": identity["roles"],
                         "kind": identity["kind"],
                         "department_id": identity["department_id"]})
    _session_cookie(resp, user["id"],
                    identity["roles"][0] if identity["roles"] else None)
    return resp


@app.get("/auth/directory")
def auth_directory(request: Request):
    """The departments and classes a person may claim into — names
    only, for the claim screen. Signed-in people only."""
    _require_user(request)
    with db.conn() as c:
        depts = c.execute("SELECT id, name FROM departments ORDER BY name").fetchall()
        classes = c.execute("SELECT id, name, department_id FROM classes "
                            "ORDER BY name").fetchall()
    by_dept: dict[str, list] = {}
    for cl in classes:
        by_dept.setdefault(cl["department_id"], []).append(
            {"id": cl["id"], "name": cl["name"]})
    return {"departments": [{"id": d["id"], "name": d["name"],
                             "classes": by_dept.get(d["id"], [])}
                            for d in depts]}


@app.post("/auth/claims")
def auth_claim_create(body: ClaimIn, request: Request):
    user = _require_user(request)
    try:
        return keys_service.submit_claim(user, body.claimed_role,
                                         body.department_id, body.class_id)
    except keys_service.AccessError as e:
        raise HTTPException(400, str(e))


@app.get("/auth/claims/mine")
def auth_claims_mine(request: Request):
    user = _require_user(request)
    return {"claims": keys_service.claims_mine(user)}


@app.get("/auth/claims/waiting")
def auth_claims_waiting(request: Request):
    user = _require_user(request)
    identity = auth_service.identity_for_user(user)
    return {"claims": keys_service.waiting_claims_for(identity)}


@app.post("/auth/claims/{cid}/approve")
def auth_claim_approve(cid: str, request: Request):
    user = _require_user(request)
    identity = auth_service.identity_for_user(user)
    try:
        return keys_service.approve_claim(cid, identity)
    except keys_service.AccessError as e:
        raise HTTPException(403, str(e))


@app.post("/auth/claims/{cid}/decline")
def auth_claim_decline(cid: str, body: DeclineIn, request: Request):
    user = _require_user(request)
    identity = auth_service.identity_for_user(user)
    try:
        return keys_service.decline_claim(cid, identity, body.note)
    except keys_service.AccessError as e:
        raise HTTPException(403, str(e))


@app.get("/auth/consent")
def auth_consent_get(request: Request):
    user = _require_user(request)
    return {"consent": keys_service.get_consent(user["id"])}


@app.post("/auth/consent")
def auth_consent_save(body: ConsentIn, request: Request):
    user = _require_user(request)
    identity = auth_service.identity_for_user(user)
    try:
        return keys_service.save_consent(user, identity, body.channels)
    except keys_service.AccessError as e:
        raise HTTPException(400, str(e))


# ---------------- role keys: the Dean's and Developer's doors ----------------

def _keys_actor(request: Request, x_zt_role: str | None) -> dict:
    """Who is acting on keys: the signed-in identity when sign-in
    is on; the Dean/Developer seat when it is off (the local demo
    keeps its doors)."""
    if auth_service.auth_enabled():
        user = _require_user(request)
        identity = auth_service.identity_for_user(user)
        if identity["kind"] == "developer":
            return identity
        if identity.get("person") and identity["person"]["role"] == "dean":
            return identity
        raise HTTPException(403, "Keys are looked after by the Dean "
                                 "and the Developer.")
    role = require(x_zt_role, {"dean", "developer"}, "look after role keys")
    return {"kind": "seat", "roles": [role],
            "person": ({"id": None, "role": "dean",
                        "department_id": departments_service.DEPARTMENT_ONE_ID}
                       if role == "dean" else None),
            "department_id": (departments_service.DEPARTMENT_ONE_ID
                              if role == "dean" else None),
            "user": None}


def _actor_department(actor: dict) -> str | None:
    if actor["kind"] == "developer":
        return None  # every department
    return actor.get("department_id")


@app.post("/keys")
def keys_issue(body: KeyIssueIn, request: Request,
               x_zt_role: str | None = Header(default=None)):
    """Issue a key. The plain key is returned ONCE, in this answer —
    it is never stored and can never be shown again. A Dean issues
    for her own department only, and never a Dean key; the first
    Dean key of a new department is the Developer's to issue."""
    actor = _keys_actor(request, x_zt_role)
    roles = [r for r in dict.fromkeys(body.roles)]
    if not roles or any(r not in keys_service.KEY_ROLES for r in roles):
        raise HTTPException(422, "A key gives a part: student, "
                                 "teacher, mentor, the Dean's "
                                 "Assistant, or Dean.")
    if actor["kind"] != "developer":
        if "dean" in roles:
            raise HTTPException(403, "A Dean key is issued by the "
                                     "Developer, not by a Dean.")
        if body.department_id != _actor_department(actor):
            raise HTTPException(403, "You can only issue keys for "
                                     "your own department.")
    scope = {}
    if body.department_name:
        scope["department_name"] = body.department_name
    if body.modules:
        scope["modules"] = body.modules
    try:
        row, plain = keys_service.issue_key(
            roles=roles, department_id=body.department_id,
            class_id=body.class_id, scope=scope,
            issued_by=("developer" if actor["kind"] == "developer"
                       else "dean"),
            issued_by_user_id=(actor["user"]["id"]
                               if actor.get("user") else None),
            person_id=body.person_id, student_id=body.student_id,
            expires_days=body.expires_days)
    except keys_service.AccessError as e:
        raise HTTPException(400, str(e))
    return {"key": keys_service.key_view(row), "plain_key": plain,
            "shown_once": True}


@app.get("/keys")
def keys_list(request: Request, department_id: str | None = None,
              x_zt_role: str | None = Header(default=None)):
    actor = _keys_actor(request, x_zt_role)
    dept = _actor_department(actor)
    if dept is not None:
        department_id = dept
    return {"keys": keys_service.list_keys(department_id)}


@app.post("/keys/{kid}/pause")
def keys_pause(kid: str, request: Request,
               x_zt_role: str | None = Header(default=None)):
    actor = _keys_actor(request, x_zt_role)
    row = keys_service.get_key(kid)
    if not row:
        raise HTTPException(404, "That key is not on the list.")
    dept = _actor_department(actor)
    if dept is not None and row["department_id"] != dept:
        raise HTTPException(403, "That key belongs to another department.")
    try:
        return keys_service.pause_key(kid, actor["kind"])
    except keys_service.AccessError as e:
        raise HTTPException(400, str(e))


@app.post("/keys/{kid}/resume")
def keys_resume(kid: str, request: Request,
                x_zt_role: str | None = Header(default=None)):
    actor = _keys_actor(request, x_zt_role)
    row = keys_service.get_key(kid)
    if not row:
        raise HTTPException(404, "That key is not on the list.")
    dept = _actor_department(actor)
    if dept is not None and row["department_id"] != dept:
        raise HTTPException(403, "That key belongs to another department.")
    try:
        return keys_service.resume_key(kid, actor["kind"])
    except keys_service.AccessError as e:
        raise HTTPException(400, str(e))


@app.post("/keys/{kid}/retire")
def keys_retire(kid: str, request: Request,
                x_zt_role: str | None = Header(default=None)):
    actor = _keys_actor(request, x_zt_role)
    row = keys_service.get_key(kid)
    if not row:
        raise HTTPException(404, "That key is not on the list.")
    dept = _actor_department(actor)
    if dept is not None and row["department_id"] != dept:
        raise HTTPException(403, "That key belongs to another department.")
    try:
        return keys_service.retire_key(kid, actor["kind"])
    except keys_service.AccessError as e:
        raise HTTPException(400, str(e))


@app.post("/keys/upgrade")
def keys_upgrade(body: KeyUpgradeIn, request: Request,
                 x_zt_role: str | None = Header(default=None)):
    """Grow a person's part (mentor → teacher + mentor). The Dean
    does this for her own department's people; the Developer for
    anyone."""
    actor = _keys_actor(request, x_zt_role)
    dept = _actor_department(actor)
    if dept is not None:
        with db.conn() as c:
            p = c.execute("SELECT department_id FROM people WHERE id=?",
                          (body.person_id,)).fetchone()
        if not p or p["department_id"] != dept:
            raise HTTPException(403, "That person is in another "
                                     "department.")
    try:
        return keys_service.upgrade_person_parts(
            body.person_id, body.add_role, actor["kind"])
    except keys_service.AccessError as e:
        raise HTTPException(400, str(e))


@app.get("/developer/setup")
def developer_setup(request: Request,
                    x_zt_role: str | None = Header(default=None)):
    """The Developer setup panel's facts: what is connected, what
    is missing, and the state of the doors — never a secret value,
    only whether it is in place."""
    if auth_service.auth_enabled():
        user = _require_user(request)
        identity = auth_service.identity_for_user(user)
        if identity["kind"] != "developer":
            raise HTTPException(403, "Developer setup is for the "
                                     "Developer.")
    else:
        require(x_zt_role, {"developer"}, "developer setup")
    with db.conn() as c:
        counts = {
            "people_signed_in": c.execute("SELECT COUNT(*) n FROM users").fetchone()["n"],
            "departments": c.execute("SELECT COUNT(*) n FROM departments").fetchone()["n"],
            "keys_live": c.execute("SELECT COUNT(*) n FROM role_keys WHERE status='live'").fetchone()["n"],
            "keys_used": c.execute("SELECT COUNT(*) n FROM role_keys WHERE status='used'").fetchone()["n"],
            "keys_paused": c.execute("SELECT COUNT(*) n FROM role_keys WHERE status='paused'").fetchone()["n"],
            "claims_waiting": c.execute("SELECT COUNT(*) n FROM role_claims WHERE status='waiting'").fetchone()["n"],
        }
    mail_cfg = mail_service.gmail_config()
    return {"counts": counts,
            "sign_in": {"on": auth_service.auth_enabled(),
                        "provider": auth_service.provider_name(),
                        "google_connected": auth_service.google_configured(),
                        "session_secret_set": auth_service.session_ready()},
            "mail": {"connected": mail_cfg["configured"]},
            "watchers": {"on": watchers_service.enabled()},
            "next_step": ("Issue the first Dean key below — the Dean "
                          "takes the department from there."
                          if counts["keys_live"] + counts["keys_used"] == 0
                          else "The doors are in use. Keys and claims "
                               "are counted above.")}


# ---------------- D2L (Brightspace) connection (2026-11-27) ----------------
# Read-first: services/d2l.py holds the Valence client and the
# token store, services/d2l_sync.py holds what a sync brings
# across. Each person connects their OWN D2L account, so D2L's
# own permissions bound what a sync can see. Nothing here — or
# anywhere in the D2L build — writes anything back to D2L.
# Until the institution's host and app keys are in the
# environment, every endpoint answers the same honest state:
# D2L is not connected yet (docs/D2L.md).

def _d2l_person(request: Request, role, student_id) -> dict:
    return d2l_sync_service.current_person(request, role, student_id)


@app.get("/d2l/status")
def d2l_status(request: Request,
               x_zt_role: str | None = Header(default=None),
               x_zt_student_id: str | None = Header(default=None)):
    """Where this person stands with D2L: whether the connection
    exists at all, whether THEY are connected, and what their last
    sync brought across."""
    person = _d2l_person(request, x_zt_role, x_zt_student_id)
    return d2l_sync_service.status_for(person)


@app.get("/d2l/connect")
def d2l_connect(request: Request,
                x_zt_role: str | None = Header(default=None),
                x_zt_student_id: str | None = Header(default=None)):
    """The door, for a direct visit: sends the person to D2L's own
    sign-in page. The console uses /d2l/connect-url instead, so it
    can carry the person's seat with the request."""
    if not d2l_service.configured():
        return {"configured": False, "connected": False,
                "message": d2l_service.not_connected_message()}
    person = _d2l_person(request, x_zt_role, x_zt_student_id)
    state = d2l_service.make_state(person["person_key"])
    return RedirectResponse(d2l_service.authorize_url(state))


@app.get("/d2l/connect-url")
def d2l_connect_url(request: Request,
                    x_zt_role: str | None = Header(default=None),
                    x_zt_student_id: str | None = Header(default=None)):
    if not d2l_service.configured():
        return {"configured": False,
                "message": d2l_service.not_connected_message()}
    person = _d2l_person(request, x_zt_role, x_zt_student_id)
    state = d2l_service.make_state(person["person_key"])
    return {"configured": True,
            "authorize_url": d2l_service.authorize_url(state)}


@app.get("/d2l/callback")
def d2l_callback(request: Request, code: str = "", state: str = ""):
    """D2L sends the person back here with a code; the code is
    swapped for tokens, D2L says who they belong to, and the
    tokens are stored under that person's own key."""
    if not d2l_service.configured():
        return {"configured": False, "connected": False,
                "message": d2l_service.not_connected_message()}
    person_key = d2l_service.pop_state(state)
    if not code or not person_key:
        raise HTTPException(400, "That D2L sign-in did not come back "
                                 "cleanly. Please try connecting again.")
    try:
        tokens = d2l_service.exchange_code(code)
        client = d2l_service.D2LClient(tokens["access_token"])
        me = client.whoami()
    except d2l_service.D2LError as e:
        raise HTTPException(502, e.plain)
    name = " ".join(x for x in [me.get("FirstName"),
                                me.get("LastName")] if x).strip() \
        or me.get("UniqueName")
    d2l_service.save_tokens(person_key, tokens,
                            d2l_user_id=str(me.get("UserId") or ""),
                            d2l_name=name)
    db.audit_append({"kind": "d2l_connected", "person_key": person_key,
                     "d2l_name": name})
    return RedirectResponse(
        auth_service.console_url() + "/?d2l=connected")


@app.post("/d2l/sync")
def d2l_sync(request: Request,
             x_zt_role: str | None = Header(default=None),
             x_zt_student_id: str | None = Header(default=None)):
    """Bring this person's D2L world across: courses, deadlines,
    submissions with their evidence reports, and marks — all read
    on their own token, all reported in plain words."""
    if not d2l_service.configured():
        raise HTTPException(503, d2l_service.not_connected_message())
    person = _d2l_person(request, x_zt_role, x_zt_student_id)
    try:
        return d2l_sync_service.run_sync(person)
    except d2l_service.D2LError as e:
        raise HTTPException(502, e.plain)


@app.post("/d2l/disconnect")
def d2l_disconnect(request: Request,
                   x_zt_role: str | None = Header(default=None),
                   x_zt_student_id: str | None = Header(default=None)):
    person = _d2l_person(request, x_zt_role, x_zt_student_id)
    d2l_service.drop_tokens(person["person_key"])
    db.audit_append({"kind": "d2l_disconnected",
                     "person_key": person["person_key"]})
    return {"connected": False}


@app.post("/d2l/import-marks")
async def d2l_import_marks(request: Request,
                           x_zt_role: str | None = Header(default=None),
                           x_zt_student_id: str | None = Header(default=None)):
    """The interim bridge: a gradebook CSV a person exported from
    D2L by hand, read into the same marks record a sync fills. The
    file's own bytes are the request body — no upload machinery,
    no new dependency."""
    person = _d2l_person(request, x_zt_role, x_zt_student_id)
    data = await request.body()
    return d2l_sync_service.import_marks_csv(person, data)
