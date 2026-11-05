"""Ask ZeroTape (Tier A #6) — natural-language questions over REAL data.

Deterministic intent parsing (keyword rules) over the live contracts,
audit, trust and deadline tables. The summary sentence is a TEMPLATE
filled only from the query results — this module never invents facts
and never calls an LLM to answer. Unknown intents get an honest reply
listing what CAN be asked.
"""
from __future__ import annotations
from datetime import date, timedelta
from .. import db
from ..core.load_score import cognitive_load
from . import trust as trust_service

AGENTS = ["Dean", "Student", "Mentor", "Assistant", "Auditor", "Developer"]
SUPPORTED = [
    "Which decisions did the fairness checker block, and why?",
    "Show decisions suggested by the Dean (or any agent)",
    "How many decisions were approved / turned down / sent to a human?",
    "Who is at risk of falling behind?",
    "Are any deadlines piling up?",
    "Which agents are most trusted?",
    "What has the AI cost so far?",
    "Check that the records have not been changed",
]

def _contracts() -> list[dict]:
    with db.conn() as c:
        rows = c.execute("SELECT * FROM contracts ORDER BY created_at").fetchall()
    return [{"contract_id": r["contract_id"], "proposer": r["proposer"], "action": r["action"],
             "params": db.jload(r["params"], {}), "rationale": r["rationale"], "status": r["status"],
             "objections": db.jload(r["objections"], []), "votes": db.jload(r["votes"], {})} for r in rows]

def _opted_out() -> set[str]:
    try:
        with db.conn() as c:
            return {r["student_id"] for r in c.execute("SELECT student_id FROM student_prefs WHERE analytics_opt_out=1")}
    except Exception:
        return set()

def _at_risk() -> list[dict]:
    today = date.today()
    out_excl = _opted_out()
    with db.conn() as c:
        students = c.execute("SELECT * FROM students ORDER BY id").fetchall()
        deadlines = c.execute("SELECT * FROM deadlines").fetchall()
    by_student: dict[str, list] = {}
    for d in deadlines:
        by_student.setdefault(d["student_id"], []).append(d)
    out = []
    for s in students:
        if s["id"] in out_excl:
            continue
        ds = by_student.get(s["id"], [])
        in7 = [d for d in ds if 0 <= (date.fromisoformat(d["due_date"]) - today).days <= 7]
        load = cognitive_load(len(in7), min(100.0, sum(d["weight_pct"] for d in in7)), s["grade_drop_pct"])
        if load["score"] >= 30 or s["grade_drop_pct"] >= 10:
            out.append({"student_id": s["id"], "alias": s["alias"], "cohort": s["cohort"],
                        "load_score": load["score"], "grade_drop_pct": s["grade_drop_pct"]})
    return sorted(out, key=lambda x: -x["load_score"])

def _collisions() -> list[dict]:
    today = date.today()
    with db.conn() as c:
        deadlines = c.execute("SELECT * FROM deadlines").fetchall()
        students = {r["id"]: r for r in c.execute("SELECT * FROM students").fetchall()}
    by_student: dict[str, list] = {}
    for d in deadlines:
        by_student.setdefault(d["student_id"], []).append(dict(d))
    out = []
    for sid, ds in by_student.items():
        upcoming = [d for d in ds if 0 <= (date.fromisoformat(d["due_date"]) - today).days <= 21]
        for d in upcoming:
            start = date.fromisoformat(d["due_date"])
            window = [x for x in upcoming if 0 <= (date.fromisoformat(x["due_date"]) - start).days <= 7]
            if len(window) >= 3:
                out.append({"student_id": sid, "alias": students[sid]["alias"],
                            "deadlines_in_window": len(window),
                            "modules": sorted({x["module"] for x in window})})
                break
    return out

def answer(question: str) -> dict:
    q = (question or "").lower()
    base = {"question": question, "data_source": "Worked out from ZeroTape's real decisions, records and student data — nothing is made up."}

    if "veto" in q or "block" in q:
        vetoed = [{"contract_id": c["contract_id"], "proposer": c["proposer"], "action": c["action"],
                   "status": c["status"],
                   "reasons": [o["reason"] for o in c["objections"] if o.get("hard_veto")]}
                  for c in _contracts() if any(o.get("hard_veto") for o in c["objections"])]
        return {**base, "intent": "vetoed_contracts", "results": {"vetoed": vetoed},
                "summary": (f"{len(vetoed)} decision(s) were blocked by the fairness checker before any vote. "
                            + ("The reason is listed with each decision." if vetoed else "Nothing has been blocked so far."))}

    agent_hit = next((a for a in AGENTS if a.lower() in q), None)
    if agent_hit and ("contract" in q or "decision" in q or "propos" in q or "suggest" in q or "show" in q or "list" in q):
        mine = [{"contract_id": c["contract_id"], "action": c["action"], "status": c["status"]} for c in _contracts() if c["proposer"] == agent_hit]
        return {**base, "intent": "contracts_by_agent", "agent": agent_hit,
                "results": {"contracts": mine},
                "summary": f"The {agent_hit} agent has suggested {len(mine)} decision(s)."}

    if "risk" in q:
        rows = _at_risk()
        names = ", ".join(r["alias"] for r in rows) or "none"
        return {**base, "intent": "at_risk", "results": {"at_risk": rows},
                "summary": f"{len(rows)} student(s) look at risk of falling behind, going by the workload score: {names}. Students who asked not to be counted are left out."}

    if "collision" in q or "deadline" in q and "clash" in q or "piling" in q:
        rows = _collisions()
        return {**base, "intent": "collisions", "results": {"collisions": rows},
                "summary": f"{len(rows)} student(s) have deadlines piling up (3 or more within 7 days) in the next 21 days."}

    if "trust" in q or "best agent" in q or "rank" in q:
        t = trust_service.agent_trust()
        ranked = sorted(t["agents"], key=lambda a: (-(a["pct_committed"] if a["pct_committed"] is not None else -1), a["agent"]))
        return {**base, "intent": "trust_ranking", "results": {"ranking": ranked},
                "summary": "Agents ranked by how many of their suggestions were approved: "
                           + ", ".join(f"{a['agent']} ({a['pct_committed']}%)" if a["pct_committed"] is not None else f"{a['agent']} (no suggestions yet)" for a in ranked) + "."}

    if "cost" in q or "spend" in q or "token" in q:
        t = trust_service.agent_trust()
        per = {a["agent"]: a["total_cost_usd"] for a in t["agents"]}
        return {**base, "intent": "cost_so_far", "results": {"per_agent_usd": per, "global": t["global"]},
                "summary": f"Total AI cost so far is ${t['global']['total_cost_usd']} (worked out from how much the AI was used; the built-in rules and free plans cost $0) across {t['global']['total_ai_calls']} AI calls. The AI fell back to the built-in rules {t['global']['total_fallback_events']} time(s)."}

    if "audit" in q and ("verify" in q or "chain" in q or "intact" in q) or "changed" in q and ("record" in q or "audit" in q):
        ok, broken = db.audit_verify()
        return {**base, "intent": "audit_verify", "results": {"ok": ok, "first_broken_seq": broken, "records": len(db.audit_list())},
                "summary": "The record chain checks out — nothing has been changed." if ok else f"The record chain is BROKEN at record {broken} — something was changed."}

    if "how many" in q or "count" in q or "committed" in q or "rejected" in q or "escalated" in q or "approved" in q or "turned down" in q:
        counts: dict[str, int] = {}
        for c in _contracts():
            counts[c["status"]] = counts.get(c["status"], 0) + 1
        from ..core.plain import status_word
        return {**base, "intent": "contract_counts", "results": {"counts_by_status": counts},
                "summary": "Decisions so far: " + ", ".join(f"{v} {status_word(k)}" for k, v in sorted(counts.items())) + "."}

    return {**base, "intent": "unknown", "results": {},
            "summary": "I can't answer that yet — I only answer from ZeroTape's real decisions, records and student data. You can ask things like:",
            "supported_questions": SUPPORTED}
