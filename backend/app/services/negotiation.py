"""Negotiation engine — drives the core Contract state machine with the real
agent classes, persists every step (SQLite), and writes a telemetry event +
hash-chained audit record + AI trace for each step.

AI trace fields (Master Spec §6): provider, model, prompt_version,
policy_version, input_hash (hash of inputs, never raw sensitive prompts),
latency_ms, cost_usd (0.0 for the deterministic local provider), parse_status.
"""
from __future__ import annotations
import os, time, uuid
from .. import db, telemetry
from ..core.contracts import Contract, State
from ..core.policy import POLICY
from ..core.plain import action_words, status_word, terms_words, votes_words
from ..agents.agents import build_registry
from ..ai.provider import get_provider, estimate_cost_usd
from . import shadow, caps, policy_compiler
from . import directives as directives_service
from . import departments as departments_service
from . import deadlines as deadlines_service

# All agents share the selected provider (ZT_AI_PROVIDER). Live providers are
# wrapped in the fallback chain, so this is local_deterministic by default and
# can never crash a negotiation if an LLM endpoint fails.
REGISTRY = build_registry(get_provider())

def second_referee_enabled() -> bool:
    """Second Referee (v1.6.0): ZT_SECOND_REFEREE=gemini enables an independent
    Gemini fairness review alongside the primary provider review. Unset or any
    other value = disabled, which is exactly the v1.5.0 behaviour."""
    return os.environ.get("ZT_SECOND_REFEREE", "").strip().lower() == "gemini"

def _second_referee_banned(action: str, params: dict, rationale: str, contract_id: str) -> list[str]:
    """Ask the second referee (Gemini) for banned features. Advisory-only,
    like the primary review: the worst it can do is contribute to a veto.
    ANY failure (no key, network, ProviderError) is logged as telemetry
    kind=second_referee_unavailable and reported as 'no flags' — a missing
    referee must never crash or block a negotiation."""
    if not second_referee_enabled():
        return []
    try:
        from ..ai.provider import GeminiProvider
        out = GeminiProvider().review(action, params, rationale)
        return list((out or {}).get("banned") or [])
    except Exception as e:
        telemetry.emit("Auditor", "second_referee_unavailable",
                       f"The second fairness checker (Gemini) could not be reached: {str(e)[:120]} — the main fairness review still ran",
                       contract_id=contract_id)
        db.audit_append({"kind": "second_referee_unavailable", "agent": "Auditor",
                         "contract_id": contract_id, "reason": str(e)[:300]})
        return []

def _precedents_for(contract_id: str, action: str) -> tuple[list[dict], str]:
    """Precedent lookup (v1.6.0): previously DECIDED contracts with the same
    action, most recent first, max 3, excluding the current contract.
    INFORMATIONAL ONLY — attached to the returned contract dict for humans
    to read; it never feeds votes, outcomes, rounds or vetoes."""
    with db.conn() as conn:
        rows = conn.execute(
            "SELECT contract_id, proposer, action, status, round FROM contracts "
            "WHERE action=? AND contract_id<>? AND status IN ('COMMITTED','REJECTED','ESCALATED') "
            "ORDER BY created_at DESC, rowid DESC LIMIT 3", (action, contract_id)).fetchall()
    prec = [{"contract_id": r["contract_id"], "proposer": r["proposer"], "action": r["action"],
             "status": r["status"], "rounds": r["round"]} for r in rows]
    if not prec:
        return prec, "No similar past contracts"
    counts: dict[str, int] = {}
    for p in prec:
        key = p["status"].lower()
        counts[key] = counts.get(key, 0) + 1
    words = {"committed": "approved", "rejected": "turned down", "escalated": "sent to a human"}
    parts = ", ".join(f"{counts[s]} {words[s]}" for s in ("committed", "rejected", "escalated") if counts.get(s))
    noun = "contract" if len(prec) == 1 else "contracts"
    return prec, f"{len(prec)} similar past {noun}: {parts}"

def _attach_directive(out: dict) -> dict:
    """Dean's Directives (beta.20): attach the directive touching this
    contract, if any. For a precedent instance, the followed direction is
    ALSO recorded on the precedents list (additively, as a trailing entry
    carrying `followed_direction`) and as `precedent_followed` — the card
    banner and the Challenges page read these; the plain precedents above
    stay informational, exactly as before."""
    d = directives_service.for_contract(out["contract_id"])
    if d:
        out["directive"] = d
        if d.get("kind") == "precedent" and d.get("source"):
            src = d["source"]
            followed = {"directive_id": d["id"], "source_directive_id": src["id"],
                        "direction": d["direction"],
                        "needs_approval_from": d["needs_approval_from"],
                        "since": src["created_at"]}
            out.setdefault("precedents", []).append(
                {"contract_id": src["contract_id"], "proposer": "Dean",
                 "action": out["action"], "status": src.get("contract_status"),
                 "rounds": None, "followed_direction": followed})
            out["precedent_followed"] = followed
    return out

def _attach_ownership(out: dict) -> dict:
    """Truth table on the record (v2.0.0-beta.22): a decision about a
    subject carries the seat of that subject's teacher, and a case that
    was sent to a person names who it is waiting on — the subject's
    teacher first, then the Dean (register R7) — resolved from the
    department setup, never guessed."""
    params = out.get("params") or {}
    module = params.get("module")
    if module:
        teacher = departments_service.teacher_of(module)
        if teacher:
            out["teacher_seat"] = {"module": module, "teacher": teacher["name"],
                                   "note": "Decisions about this subject sit with its teacher."}
    if out.get("status") == "ESCALATED":
        out["waiting_on"] = departments_service.escalation_owner(params)
    return out

def _attach_precedents(out: dict) -> dict:
    prec, note = _precedents_for(out["contract_id"], out["action"])
    out["precedents"] = prec
    out["precedent_note"] = note
    return _attach_ownership(_attach_directive(out))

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
    return _attach_precedents(d)

def list_contracts(status: str | None = None) -> list[dict]:
    with db.conn() as conn:
        rows = conn.execute("SELECT * FROM contracts ORDER BY created_at").fetchall() if not status else \
               conn.execute("SELECT * FROM contracts WHERE status=? ORDER BY created_at", (status,)).fetchall()
    out = []
    for r in rows:
        d = row_to_dict(r)
        d["policy_citations"] = policy_compiler.citations_for(d["action"], d["params"])
        out.append(_attach_precedents(d))
    return out

def _maybe_shadow(cid: str, c: Contract, proposer: str) -> dict:
    """Shadow Mode: a shadow proposer's outcome is RECORDED, never executed.
    The persisted contract becomes status SHADOW (would-be outcome kept in the
    shadow_contracts table + receipt), and any commit counter movement from
    the would-be commit is rolled back."""
    out = get(cid)
    if not shadow.is_shadow(proposer):
        return _attach_precedents(out)
    would = c.status.value
    if would == "COMMITTED":
        db.bump_agent(proposer, "commits", -1)
    srec = shadow.record(out, would)
    with db.conn() as conn:
        conn.execute("UPDATE contracts SET status='SHADOW', receipt=?, updated_at=? WHERE contract_id=?",
                     (f"TEST ONLY (shadow mode) — this was written down but NOT carried out. It would have ended as: {status_word(would)}. "
                      + (out.get("receipt") or ""), db.now(), cid))
    db.audit_append({"kind": "shadow_outcome", "contract_id": cid, "proposer": proposer,
                     "would_status": would, "executed": False, **srec})
    telemetry.emit(proposer, "shadow", f"Test-only outcome recorded for {cid}: it would have been {status_word(would)}; nothing was carried out", contract_id=cid)
    out = get(cid)
    out.update({"shadow": True, "would_status": would, "executed": False, "shadow_id": srec["shadow_id"]})
    return _attach_precedents(out)

def _settle(cid: str, c: Contract, proposer: str) -> dict:
    """Final gate for every negotiation outcome. Shadow bookkeeping first
    (a test-only outcome is never executed, so it is never paused either),
    then Dean's-directive precedent routing (beta.20): a contract that
    would rest as COMMITTED while a Dean's direction stands for its
    action is paused (ON_HOLD) until the named approver answers for
    that one case."""
    out = _maybe_shadow(cid, c, proposer)
    if out and out.get("status") == "COMMITTED":
        if directives_service.route_if_precedent(out):
            out = get(cid)
    # Truth fix (R2): an extension decision that has come to REST as
    # approved moves the student's real deadline row — once, guarded by
    # the record itself. A case paused by a Dean's direction has not
    # rested yet; its shift happens when the answer lets it rest.
    if out and out.get("status") == "COMMITTED":
        deadlines_service.apply_extension_shift(out)
    return out

def update_status(contract_id: str, status: str, receipt: str | None = None) -> dict | None:
    with db.conn() as conn:
        conn.execute("UPDATE contracts SET status=?, updated_at=? WHERE contract_id=?", (status, db.now(), contract_id))
        if receipt is not None:
            conn.execute("UPDATE contracts SET receipt=? WHERE contract_id=?", (receipt, contract_id))
    return get(contract_id)

def run_negotiation(proposer: str, action: str, params: dict, rationale: str,
                    affected: list[str] | None = None, contract_id: str | None = None) -> dict:
    # Default deciding set (v2.0.0-beta.22, register R3): the Mentor, the
    # Student voice and the Auditor. The Dean's Assistant is NOT a voter
    # on academic decisions — it runs the Dean's office; it may still be
    # named explicitly as a reviewer, where its note is a summary only.
    affected = affected or ["Mentor", "Student", "Auditor"]
    cid = contract_id or f"k-{uuid.uuid4().hex[:6]}"
    c = Contract(cid, proposer, action, dict(params), rationale, affected)
    t0 = time.perf_counter()
    timeline: list[dict] = []
    db.bump_agent(proposer, "proposals")
    _terms = terms_words(action, params)
    _ask = action_words(action)
    _step(cid, proposer, "proposal",
          f"{proposer} proposed {_ask if _ask.startswith('a ') else 'to ' + _ask}"
          + (f": {_terms}" if _terms else ""), timeline)
    _trace(proposer, {"action": action, "params": params}, time.perf_counter(), contract_id=cid, step="proposal")

    # --- deadlock path: parties never agree, 3 rounds -> ESCALATED ---
    if action == "deadlock_test" or (params or {}).get("unresolvable"):
        for i in range(3):
            c.object("Mentor", "The terms cannot be met for the students this affects", "high")
            _step(cid, "Mentor", "objection", "Mentor objected: the terms cannot be met", timeline)
            c.counter(dict(params))
            _step(cid, proposer, "counter", f"{proposer} suggested changed terms (round {c.round})", timeline)
            if c.status == State.ESCALATED:
                break
        _owner = departments_service.escalation_owner(params)
        receipt = (f"Why: {proposer} proposed {action_words(action)}, but the other agents objected in every round. "
                   f"After {POLICY['max_rounds']} rounds with no agreement, this was sent to {_owner['words']} "
                   f"({_owner['name']}) to decide — nothing was carried out.")
        save(c, timeline, receipt)
        _step(cid, "System", "escalate", "Sent to a human to decide after 3 rounds with no agreement", timeline, audit=False)
        save(c, timeline, receipt)
        _finish(cid, t0)
        return _settle(cid, c, proposer)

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
                       "The Auditor's daily AI cost limit was reached — the fairness review used the built-in rules instead",
                       contract_id=cid)
        db.audit_append({"kind": "agent_cap", "agent": "Auditor", "contract_id": cid,
                         "cap": caps.summary().get("Auditor")})
    else:
        primary_banned: list[str] = []
        try:
            prov_review = REGISTRY["Auditor"].provider.review(action, c.params, rationale)
            primary_banned = list(prov_review.get("banned") or [])
        except Exception:
            pass  # provider advisory only; deterministic agent review above is authoritative
        # Second Referee (v1.6.0): when ZT_SECOND_REFEREE=gemini, an
        # independent Gemini review runs alongside the primary. EITHER
        # referee reporting a banned feature triggers the Auditor's hard
        # veto, and the objection names its source. Referees stay
        # advisory-only: they can add vetoes, never votes or approvals.
        second_banned = _second_referee_banned(action, c.params, rationale, cid)
        for b in dict.fromkeys(primary_banned + second_banned):
            if any(o.get("hard_veto") for o in objections):
                break
            in_primary, in_second = b in primary_banned, b in second_banned
            if in_primary and in_second:
                reason = (f"Fairness check (AI review + second referee review): banned feature '{b}' "
                          "was reported by both the AI reviewer and the second referee (Gemini).")
            elif in_second:
                reason = (f"Fairness check (second referee review): banned feature '{b}' "
                          "was reported by the second referee (Gemini).")
            else:
                reason = f"Fairness check (AI review): banned feature '{b}' was reported by the AI reviewer."
            objections.append({"by": "Auditor", "severity": "critical", "hard_veto": True, "reason": reason})
    _trace("Auditor", {"action": action, "params": params, "rationale": rationale}, started, contract_id=cid, step="review")

    hard = next((o for o in objections if o.get("hard_veto")), None)
    fixable = next((o for o in objections if o.get("violations")), None)

    if hard:
        c.object(hard["by"], hard["reason"], hard["severity"], hard_veto=True)
        db.bump_agent("Auditor", "vetoes")
        _step(cid, "Auditor", "reject", f"Blocked before any vote: {hard['reason']}", timeline)
        receipt = (f"Why: this proposal was blocked before any vote. The Auditor — whose job is to challenge "
                   f"every proposal — stopped it: {hard['reason']} Nothing was carried out. "
                   "This outcome is written in the record log.")
        save(c, timeline, receipt); _finish(cid, t0); return _settle(cid, c, proposer)

    if fixable:
        c.object(fixable["by"], fixable["reason"], fixable["severity"])
        _step(cid, fixable["by"], "objection", fixable["reason"], timeline)
        proposer_agent = REGISTRY.get(proposer)
        new_params = proposer_agent.counter_params({"params": c.params}, fixable["violations"]) if proposer_agent else c.params
        c.counter(new_params)
        _new_terms = terms_words(action, new_params)
        _step(cid, proposer, "counter",
              f"{proposer} changed the ask" + (f": {_new_terms}" if _new_terms else ""), timeline)

    # --- voting phase ---
    c.transition(State.VOTING)
    vote_started = time.perf_counter()
    votes = {}
    for name in affected:
        agent = REGISTRY.get(name)
        votes[name] = agent.vote({"action": action, "params": c.params}) if agent and db.agent_on(name) else "abstain"
    c.votes = votes
    _step(cid, "System", "vote", f"How they voted — {votes_words(votes)}", timeline)
    _trace("Assistant", {"votes": votes, "params": c.params}, vote_started, contract_id=cid, step="vote")
    c.decide_by_quorum()
    if c.status == State.COMMITTED:
        db.bump_agent(proposer, "commits")
        _final_terms = terms_words(action, c.params)
        _step(cid, "System", "commit",
              "Enough agents said yes, so this was carried out (once)"
              + (f": {_final_terms}" if _final_terms else ""), timeline)
        _why = (rationale or "").rstrip()
        if _why and not _why.endswith("."):
            _why += "."
        receipt = ((f"Why: {_why} " if _why else "Why: ")
                   + (f"One concern was raised ({c.objections[0]['reason']}) and {proposer} changed the ask"
                      + (f" to: {_final_terms}. " if _final_terms else ". ") if c.objections else "")
                   + f"The agents then voted — {votes_words(votes)}. Enough said yes, so it was carried out. "
                     "Every step is written in the record log, which cannot be quietly changed.")
    elif c.status == State.ESCALATED:
        _step(cid, "System", "escalate", "Not enough agreement — sent to a human to decide", timeline)
        _owner = departments_service.escalation_owner(params)
        receipt = (f"Why: the agents could not agree — not enough of them said yes — so this was sent to "
                   f"{_owner['words']} ({_owner['name']}) to decide. Nothing was carried out on its own.")
    else:
        _step(cid, "System", "reject", f"The vote did not pass — {votes_words(votes)}", timeline)
        receipt = f"Why: the vote did not get enough yes votes ({votes_words(votes)}), so the proposal was turned down and nothing was carried out."
    save(c, timeline, receipt)
    _finish(cid, t0)
    return _settle(cid, c, proposer)
