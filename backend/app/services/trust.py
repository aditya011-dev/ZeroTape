"""Agent Trust Scores — full calibration (Tier A #2).

Every number here is COMPUTED from real contract / audit / AI-trace data,
never asserted: proposals, % committed, % hard-vetoed (of contracts the
agent reviewed), appeals against the agent's contracts + % overturned,
provider fallback rate, average cost and latency per AI call. The simple
counter-based trust_score from GET /agents is kept alongside, unchanged.
Learning notes (from Courtroom appeals) are informational only — they are
listed here for humans to review and NEVER auto-applied to behaviour.
"""
from __future__ import annotations
from .. import db
from . import caps

def agent_trust() -> dict:
    contracts = []
    with db.conn() as c:
        rows = c.execute("SELECT * FROM contracts").fetchall()
    for r in rows:
        contracts.append({"contract_id": r["contract_id"], "proposer": r["proposer"],
                          "affected_agents": db.jload(r["affected"], []), "status": r["status"],
                          "objections": db.jload(r["objections"], [])})
    audit = db.audit_list()
    traces = [r["payload"] for r in audit if r["payload"].get("kind") == "ai_trace"]
    fallbacks = [t for t in traces if t.get("event") == "fallback"]
    appeals = []
    with db.conn() as c:
        try:
            appeals = [dict(r) for r in c.execute("SELECT * FROM appeals").fetchall()]
        except Exception:
            appeals = []
    counters = {r["name"]: r for r in db.agent_rows()}
    out = []
    for name in db.AGENT_NAMES:
        mine = [c for c in contracts if c["proposer"] == name]
        reviewed = [c for c in contracts if name in c["affected_agents"] or name == "Auditor"]
        hard_vetoes = sum(1 for c in contracts for o in c["objections"] if o.get("hard_veto") and o.get("by") == name)
        my_appeals = [a for a in appeals if a["contract_id"] in {c["contract_id"] for c in mine}]
        overturned = [a for a in my_appeals if a["outcome"] == "overturned"]
        my_traces = [t for t in traces if t.get("agent") == name and t.get("step") != "negotiation_total" and t.get("event") != "fallback"]
        costs = [float(t.get("cost_usd") or 0.0) for t in my_traces]
        lat = [float(t["latency_ms"]) for t in my_traces if t.get("latency_ms") is not None]
        ctr = counters.get(name, {})
        fb = int(ctr.get("fallbacks", 0) or 0)
        denom = int(ctr.get("proposals", 0) or 0) + fb
        notes = [{"appeal_id": a["id"], "contract_id": a["contract_id"], "note": a["learning_note"], "ts": a["created_at"]}
                 for a in appeals if a.get("attached_to") == name and a.get("learning_note")]
        out.append({
            "agent": name,
            "proposals": len(mine),
            "committed": sum(1 for c in mine if c["status"] == "COMMITTED"),
            "pct_committed": round(100.0 * sum(1 for c in mine if c["status"] == "COMMITTED") / len(mine), 1) if mine else None,
            "contracts_reviewed": len(reviewed),
            "hard_vetoes": hard_vetoes,
            "pct_vetoed": round(100.0 * hard_vetoes / len(reviewed), 1) if reviewed else None,
            "appeals_against": len(my_appeals),
            "appeals_overturned": len(overturned),
            "pct_overturned": round(100.0 * len(overturned) / len(my_appeals), 1) if my_appeals else None,
            "provider_fallbacks": fb,
            "provider_fallback_rate": round(fb / denom, 3) if denom else 0.0,
            "ai_calls": len(my_traces),
            "avg_cost_per_call_usd": round(sum(costs) / len(costs), 6) if costs else 0.0,
            "total_cost_usd": round(sum(costs), 6),
            "avg_latency_ms": round(sum(lat) / len(lat), 2) if lat else None,
            "trust_score": ctr.get("trust_score"),
            "trust_note": ctr.get("trust_note"),
            "cost_cap": caps.summary().get(name),
            "learning_notes": notes,
            "learning_notes_policy": "Reviewed by humans only. Notes are NEVER auto-applied to agent behaviour.",
        })
    return {"agents": out,
            "global": {"total_contracts": len(contracts), "total_ai_calls": len([t for t in traces if t.get('event') != 'fallback']),
                       "total_fallback_events": len(fallbacks),
                       "total_cost_usd": round(sum(float(t.get("cost_usd") or 0.0) for t in traces), 6)},
            "computed_from": "contracts table + audit chain (appeals, ai_traces) — live data, not claims"}
