"""Negotiation engine — drives the core Contract state machine with the real
agent classes, persists every step (SQLite), and writes a telemetry event +
hash-chained audit record + AI trace for each step.

AI trace fields (Master Spec §6): provider, model, prompt_version,
policy_version, input_hash (hash of inputs, never raw sensitive prompts),
latency_ms, cost_usd (0.0 for the deterministic local provider), parse_status.
"""
from __future__ import annotations
import time, uuid
from .. import db, telemetry
from ..core.contracts import Contract, State
from ..core.policy import POLICY
from ..agents.agents import build_registry
from ..ai.provider import get_provider, estimate_cost_usd
from . import shadow, caps, policy_compiler

# All agents share the selected provider (ZT_AI_PROVIDER). Live providers are
# wrapped in the fallback chain, so this is local_deterministic by default and
# can never crash a negotiation if an LLM endpoint fails.
REGISTRY = build_registry(get_provider())

def _trace(agent_name: str, payload_for_hash: dict, started: float, contract_id: str | None = None, step: str | None = None):
    agent = REGISTRY.get(agent_name)
    prov = getattr(agent, "provider", None) if agent else None
    pt, ct = getattr(prov, "last_prompt_tokens", None), getattr(prov, "last_completion_tokens", None)
    db.audit_append({"kind": "ai_trace", "agent": agent_name, "step": step, "contract_id": contract_id,
                     "provider": getattr(prov, "name", "local_deterministic"),
                     "model": getattr(prov, "model", getattr(agent, "model", "rules-v1") if agent else "rules-v1"),
                     "tokens": getattr(prov, "last_tokens", None),
                     "prompt_tokens": pt, "completion_tokens": ct,
                     "prompt_version": getattr(agent, "prompt_version", "base-v1") if agent else "base-v1",
                     "policy_version": POLICY["policy_version"],
                     "input_hash": db.input_hash(payload_for_hash),
                     "latency_ms": round((time.perf_counter() - started) * 1000, 2),
                     "cost_usd": estimate_cost_usd(pt, ct) if (pt or ct) else 0.0,
                     "cost_is_estimate": bool(pt or ct), "parse_status": "ok"})

def _finish(cid: str, t0: float):
    """Negotiation wall-clock record, so per-contract latency is real, not ~0."""
    db.audit_append({"kind": "ai_trace", "agent": "System", "step": "negotiation_total", "contract_id": cid,
                     "provider": getattr(REGISTRY["Auditor"].provider, "name", "local_deterministic"),
                     "policy_version": POLICY["policy_version"],
                     "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                     "cost_usd": 0.0, "parse_status": "ok"})

def ai_summary(contract_id: str) -> dict:
    """Per-contract AI readout (v1.0.2): calls, token split, estimated cost,
    wall latency and the full traces — GET /contracts/{cid} returns this."""
    traces = [r["payload"] for r in db.audit_list()
              if r["payload"].get("kind") == "ai_trace" and r["payload"].get("contract_id") == contract_id]
    steps = [t for t in traces if t.get("step") != "negotiation_total"]
    total = next((t for t in traces if t.get("step") == "negotiation_total"), None)
    return {"calls": len(steps),
            "prompt_tokens": sum(t.get("prompt_tokens") or 0 for t in steps),
            "completion_tokens": sum(t.get("completion_tokens") or 0 for t in steps),
            "total_tokens": sum(t.get("tokens") or 0 for t in steps),
            "cost_usd_estimate": round(sum(t.get("cost_usd") or 0.0 for t in steps), 6),
            "cost_note": "Estimate from ZT_LLM_COST_*_PER_1M_USD rates; the free tier bills $0 and the local provider is always $0.",
            "wall_latency_ms": (total or {}).get("latency_ms"),
            "traces": traces}

def _step(contract_id, agent, kind, text, timeline, audit=True):
    timeline.append({"ts": db.now(), "agent": agent, "kind": kind, "text": text})
    telemetry.emit(agent, kind, text, contract_id=contract_id)
    if audit:
        db.audit_append({"kind": kind, "contract_id": contract_id, "agent": agent, "text": text})

def row_to_dict(r) -> dict:
    return {"contract_id": r["contract_id"], "proposer": r["proposer"], "action": r["action"],
            "params": db.jload(r["params"], {}), "rationale": r["rationale"],
            "affected_agents": db.jload(r["affected"], []), "status": r["status"], "round": r["round"],
            "objections": db.jload(r["objections"], []), "votes": db.jload(r["votes"], {}),
            "receipt": r["receipt"], "timeline": db.jload(r["timeline"], []),
            "created_at": r["created_at"], "updated_at": r["updated_at"]}

def save(c: Contract, timeline: list, receipt: str = ""):
    with db.conn() as conn:
        conn.execute("""INSERT INTO contracts(contract_id,proposer,action,params,rationale,affected,status,round,objections,votes,receipt,timeline,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(contract_id) DO UPDATE SET status=excluded.status, round=excluded.round,
        params=excluded.params, objections=excluded.objections, votes=excluded.votes, receipt=excluded.receipt, timeline=excluded.timeline, updated_at=excluded.updated_at""",
        (c.contract_id, c.proposer, c.action, db.jdump(c.params), c.rationale, db.jdump(c.affected_agents),
         c.status.value, c.round, db.jdump(c.objections), db.jdump(c.votes), receipt, db.jdump(timeline), db.now(), db.now()))

def get(contract_id: str) -> dict | None:
    with db.conn() as conn:
        r = conn.execute("SELECT * FROM contracts WHERE contract_id=?", (contract_id,)).fetchone()
    if not r: return None
    d = row_to_dict(r); d["ai"] = ai_summary(contract_id)
    d["policy_citations"] = policy_compiler.citations_for(d["action"], d["params"])
    return d

def list_contracts(status: str | None = None) -> list[dict]:
    with db.conn() as conn:
        rows = conn.execute("SELECT * FROM contracts ORDER BY created_at").fetchall() if not status else \
               conn.execute("SELECT * FROM contracts WHERE status=? ORDER BY created_at", (status,)).fetchall()
    out = []
    for r in rows:
        d = row_to_dict(r)
        d["policy_citations"] = policy_compiler.citations_for(d["action"], d["params"])
        out.append(d)
    return out

def _maybe_shadow(cid: str, c: Contract, proposer: str) -> dict:
    """Shadow Mode: a shadow proposer's outcome is RECORDED, never executed.
    The persisted contract becomes status SHADOW (would-be outcome kept in the
    shadow_contracts table + receipt), and any commit counter movement from
    the would-be commit is rolled back."""
    out = get(cid)
    if not shadow.is_shadow(proposer):
        return out
    would = c.status.value
    if would == "COMMITTED":
        db.bump_agent(proposer, "commits", -1)
    srec = shadow.record(out, would)
    with db.conn() as conn:
        conn.execute("UPDATE contracts SET status='SHADOW', receipt=?, updated_at=? WHERE contract_id=?",
                     (f"SHADOW MODE — this outcome was recorded but NOT executed. Would-have-done outcome: {would}. "
                      + (out.get("receipt") or ""), db.now(), cid))
    db.audit_append({"kind": "shadow_outcome", "contract_id": cid, "proposer": proposer,
                     "would_status": would, "executed": False, **srec})
    telemetry.emit(proposer, "shadow", f"Shadow outcome recorded for {cid}: would have been {would}; nothing executed", contract_id=cid)
    out = get(cid)
    out.update({"shadow": True, "would_status": would, "executed": False, "shadow_id": srec["shadow_id"]})
    return out

def update_status(contract_id: str, status: str, receipt: str | None = None) -> dict | None:
    with db.conn() as conn:
        conn.execute("UPDATE contracts SET status=?, updated_at=? WHERE contract_id=?", (status, db.now(), contract_id))
        if receipt is not None:
            conn.execute("UPDATE contracts SET receipt=? WHERE contract_id=?", (receipt, contract_id))
    return get(contract_id)

def run_negotiation(proposer: str, action: str, params: dict, rationale: str,
                    affected: list[str] | None = None, contract_id: str | None = None) -> dict:
    affected = affected or ["Assistant", "Mentor", "Auditor"]
    cid = contract_id or f"k-{uuid.uuid4().hex[:6]}"
    c = Contract(cid, proposer, action, dict(params), rationale, affected)
    t0 = time.perf_counter()
    timeline: list[dict] = []
    db.bump_agent(proposer, "proposals")
    _step(cid, proposer, "proposal", f"{proposer} proposes {action}: {params}", timeline)
    _trace(proposer, {"action": action, "params": params}, time.perf_counter(), contract_id=cid, step="proposal")

    # --- deadlock path: parties never agree, 3 rounds -> ESCALATED ---
    if action == "deadlock_test" or (params or {}).get("unresolvable"):
        for i in range(3):
            c.object("Mentor", "Terms are unacceptable to the affected cohort and cannot be met", "high")
            _step(cid, "Mentor", "objection", "Mentor objects: terms cannot be met", timeline)
            c.counter(dict(params))
            _step(cid, proposer, "counter", f"Counter-proposal, round {c.round}", timeline)
            if c.status == State.ESCALATED:
                break
        receipt = (f"Why: {proposer} proposed {action}, but the affected agents objected in every round. "
                   f"After {POLICY['max_rounds']} rounds with no agreement the contract was escalated to a named human — no action was executed.")
        save(c, timeline, receipt)
        _step(cid, "System", "escalate", "Escalated to a human after 3 rounds", timeline, audit=False)
        save(c, timeline, receipt)
        _finish(cid, t0)
        return _maybe_shadow(cid, c, proposer)

    # --- review phase: Auditor first (veto power), then other affected agents ---
    started = time.perf_counter()
    objections = []
    for name in ["Auditor"] + [a for a in affected if a != "Auditor"]:
        agent = REGISTRY.get(name)
        if agent and db.agent_on(name):
            ob = agent.review({"action": action, "params": c.params, "rationale": rationale})
            if ob: objections.append(ob)
    # Advisory live-provider review: if the selected LLM provider reports a
    # banned feature the deterministic scan missed, it becomes a hard veto.
    # With the local provider this returns the same scan result (deduplicated).
    # Per-agent cost cap: an agent at/over its daily cap short-circuits to the
    # local deterministic path (which has already run above via agent.review).
    if caps.is_capped("Auditor"):
        telemetry.emit("Auditor", "agent_cap",
                       "Auditor daily cost cap reached — provider review short-circuited to local deterministic",
                       contract_id=cid)
        db.audit_append({"kind": "agent_cap", "agent": "Auditor", "contract_id": cid,
                         "cap": caps.summary().get("Auditor")})
    else:
        try:
            prov_review = REGISTRY["Auditor"].provider.review(action, c.params, rationale)
            for b in (prov_review.get("banned") or []):
                if not any(o.get("hard_veto") for o in objections):
                    objections.append({"by": "Auditor", "severity": "critical", "hard_veto": True,
                                       "reason": f"Fairness Firewall (provider review): banned feature '{b}' reported by the AI provider."})
        except Exception:
            pass  # provider advisory only; deterministic agent review above is authoritative
    _trace("Auditor", {"action": action, "params": params, "rationale": rationale}, started, contract_id=cid, step="review")

    hard = next((o for o in objections if o.get("hard_veto")), None)
    fixable = next((o for o in objections if o.get("violations")), None)

    if hard:
        c.object(hard["by"], hard["reason"], hard["severity"], hard_veto=True)
        db.bump_agent("Auditor", "vetoes")
        _step(cid, "Auditor", "reject", f"Hard veto: {hard['reason']}", timeline)
        receipt = (f"Why: this proposal was rejected before any vote. The Red-Team Auditor hard-vetoed it: {hard['reason']} "
                   "No action was executed. This outcome is recorded in the audit chain.")
        save(c, timeline, receipt); _finish(cid, t0); return _maybe_shadow(cid, c, proposer)

    if fixable:
        c.object(fixable["by"], fixable["reason"], fixable["severity"])
        _step(cid, fixable["by"], "objection", fixable["reason"], timeline)
        proposer_agent = REGISTRY.get(proposer)
        new_params = proposer_agent.counter_params({"params": c.params}, fixable["violations"]) if proposer_agent else c.params
        c.counter(new_params)
        _step(cid, proposer, "counter", f"{proposer} counters with revised terms: {new_params}", timeline)

    # --- voting phase ---
    c.transition(State.VOTING)
    vote_started = time.perf_counter()
    votes = {}
    for name in affected:
        agent = REGISTRY.get(name)
        votes[name] = agent.vote({"action": action, "params": c.params}) if agent and db.agent_on(name) else "abstain"
    c.votes = votes
    _step(cid, "System", "vote", f"Votes: {votes}", timeline)
    _trace("Assistant", {"votes": votes, "params": c.params}, vote_started, contract_id=cid, step="vote")
    c.decide_by_quorum()
    if c.status == State.COMMITTED:
        db.bump_agent(proposer, "commits")
        _step(cid, "System", "commit", f"Quorum reached, contract committed exactly once: {c.params}", timeline)
        receipt = (f"Why: {rationale}. " + (f"An objection was raised ({c.objections[0]['reason']}) and the proposer revised the terms to {c.params}. " if c.objections else "")
                   + f"The affected agents then voted {votes} and the contract committed. Every step is in the hash-chained audit log.")
    elif c.status == State.ESCALATED:
        _step(cid, "System", "escalate", "No quorum: escalated to a human", timeline)
        receipt = "Why: the swarm could not reach quorum, so a named human must decide. No action was executed automatically."
    else:
        _step(cid, "System", "reject", f"Quorum failed: {votes}", timeline)
        receipt = f"Why: the vote did not reach a majority ({votes}), so the proposal was rejected and no action was executed."
    save(c, timeline, receipt)
    _finish(cid, t0)
    return _maybe_shadow(cid, c, proposer)
