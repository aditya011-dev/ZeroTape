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
from ..core.plain import (action_words, status_word, terms_words, votes_words,
                          contract_chip, date_words, fixing_block,
                          proposer_words, veto_happened)
from ..core.policy import find_banned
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

# ------------------------------------------- fixing pass (2026-11-25)
# User-view shaping + the genuine rework. The stored record keeps its
# exact developer-grade words forever; what a Dean / teacher / mentor /
# student / assistant SEES is shaped here, once, so every surface that
# consumes these payloads agrees. A caught (hard-vetoed) case reads as
# ZeroTape actively fixing it — and that claim is only made when a
# real cleaned proposal object has actually been prepared below.

_KEPT_KEYS = ("student", "module", "days", "tas", "weeks", "amount",
              "topic", "cohort", "deadline_id")

REWORK_RATIONALE = ("A fresh version of the same ask, decided on the work "
                    "record alone — marks, deadlines and the help already "
                    "given. No personal background information is used.")


def _clean_banned(obj):
    """A copy of params with every banned-feature key/value removed."""
    if isinstance(obj, dict):
        out = {}
        for k, v in obj.items():
            if find_banned(str(k)):
                continue
            if isinstance(v, str) and find_banned(v):
                continue
            out[k] = _clean_banned(v)
        return out
    if isinstance(obj, list):
        return [_clean_banned(x) for x in obj
                if not (isinstance(x, str) and find_banned(x))]
    return obj


def prepare_rework(c: dict) -> dict | None:
    """The genuine rework behind 'We're fixing this': a fresh proposal
    for the same ask with the personal information mechanically left
    out. Returns None when the contamination cannot be removed without
    changing what the proposal IS (a kept key would be lost) — then the
    honest words name whose move it is instead. Pure: prepares the
    object; sending it is a separate, confirmed act."""
    if (c.get("status") or "") != "REJECTED":
        return None
    hard = next((o for o in c.get("objections") or [] if o.get("hard_veto")), None)
    if not hard:
        return None
    params = c.get("params") or {}
    cleaned = _clean_banned(params)
    for key in _KEPT_KEYS:
        if params.get(key) is not None and cleaned.get(key) is None:
            return None
    if find_banned({"params": cleaned, "rationale": REWORK_RATIONALE}):
        return None
    return {"action": c["action"], "params": cleaned,
            "rationale": REWORK_RATIONALE,
            "note": ("Prepared from the stopped proposal with the personal "
                     "information left out. Sending it runs the usual "
                     "checks again, like any new proposal.")}


def _alias_for(student_id: str | None) -> str | None:
    if not student_id:
        return None
    try:
        with db.conn() as conn:
            r = conn.execute("SELECT alias FROM students WHERE id=?",
                             (student_id,)).fetchone()
        return r["alias"] if r else None
    except Exception:
        return None


def _case_line(c: dict) -> str:
    """'7 extra days for Student C in CS201' — the case in plain words."""
    p = c.get("params") or {}
    sid = p.get("student")
    alias = _alias_for(sid)
    if c.get("action") == "request_extension" and p.get("days") and \
            (alias or sid) and p.get("module"):
        d = p["days"]
        return (f"{d} extra day{'s' if d != 1 else ''} for "
                f"{alias or sid} in {p['module']}")
    words = terms_words(c.get("action"), p)
    if sid and alias:
        words = words.replace(f"student {sid}", alias)
    return words or action_words(c.get("action"))


def shape_for_user(d: dict, role: str | None) -> dict:
    """Shape one contract payload for a user role. Developer keeps the
    raw record untouched. Adds the `plain` block every surface renders:
    chip word, decisions line 1 + line 2, the fixing block and the
    prepared rework when a case was caught."""
    if not d or role == "developer":
        return d
    out = dict(d)
    out.pop("ai", None)
    objections = d.get("objections") or []
    hard = next((o for o in objections if o.get("hard_veto")), None)
    rework = prepare_rework(d) if hard else None
    fixing = None
    if hard:
        fixing = fixing_block(hard.get("reason"), d.get("proposer"),
                              rework is not None,
                              person_key=f"role:{role}",
                              entity=d.get("contract_id", ""),
                              day=str(d.get("created_at") or "")[:10])
        happened = fixing["happened"]
        out["objections"] = [
            {**o, "reason": happened} if o.get("hard_veto") else o
            for o in objections]
        timeline = []
        for step in d.get("timeline") or []:
            s = dict(step)
            text = s.get("text") or ""
            if "Blocked before any vote" in text:
                s["text"] = fixing["say"]
            elif hard.get("reason") and hard["reason"] in text:
                s["text"] = text.replace(hard["reason"], happened)
            timeline.append(s)
        out["timeline"] = timeline
        out["receipt"] = fixing["say"] + " Nothing was carried out."
    if find_banned(d.get("rationale") or ""):
        out["rationale"] = ("The proposer's own words leaned on personal "
                            "background information, so the exact words are "
                            "kept in the developer record only.")
    if find_banned(d.get("params") or {}):
        out["params"] = _clean_banned(d.get("params") or {})
    # Precedents and the followed-direction block keep their ids:
    # they are functional cross-references the surfaces act on (the
    # same standing exception as meet/job ids) and are never rendered
    # as text. What shaping removes is machinery TEXT — reasons,
    # hashes, provider traces — not the record's own links.
    if isinstance(d.get("directive"), dict) and isinstance(d["directive"].get("case"), dict):
        out["directive"] = {**d["directive"],
                            "case": shape_for_user(d["directive"]["case"], role)}
    status = d.get("status") or ""
    chip = contract_chip(status, has_hard_veto=bool(hard))
    case = _case_line(out)
    # beta.33 — no two rows share one line: every line 2 carries the
    # case's own facts (what it settled into, when, who asked), so
    # the Decisions tab reads as live work, not a repeated ledger.
    # The pinned openings stay ("Nothing more needed", "prepared a
    # fresh version") — the distinguishing fact follows them.
    settled_when = date_words(d.get("updated_at") or d.get("created_at"))
    if hard:
        if rework is not None and case:
            line2 = (f"I have prepared a fresh version of the {case} — "
                     "it leaves the personal information out, and it is "
                     "ready to send from the case below.")
        else:
            line2 = fixing["next"]
    elif status == "COMMITTED":
        line2 = ("Nothing more needed. It is recorded in the proof chain."
                 if not (settled_when and case) else
                 f"Nothing more needed. Settled {settled_when} — {case}.")
    elif status == "REJECTED":
        line2 = ("Nothing more needed — the vote did not pass, and nothing "
                 "was carried out." if not settled_when else
                 f"Nothing more needed — said no {settled_when}; the vote "
                 "did not pass, and nothing was carried out.")
    elif status == "ESCALATED":
        w = d.get("waiting_on") or {}
        who = w.get("name") or "a person"
        line2 = (f"Waiting for {who} to decide — the case is in their home, "
                 "and their answer comes back here.")
    elif status == "ON_HOLD":
        line2 = ("Paused by the Dean's direction — waiting for the person the "
                 "Dean named to answer. The case sits in their home.")
    elif status == "SHADOW":
        line2 = "Test only — nothing was carried out, and nothing is needed."
    else:
        line2 = (f"Asked by {proposer_words(d.get('proposer'))} — the "
                 "helpers are still talking it through. Anything that "
                 "needs you will appear in your home.")
    p = out.get("params") or {}
    who = _alias_for(p.get("student")) or "the student"
    if d.get("action") == "request_extension" and p.get("days") is not None:
        title = (f"Asked for {p['days']} more days for "
                 f"{who} in {p.get('module')}")
    elif d.get("action") == "schedule_intervention":
        title = f"Suggested extra help for {who} in {p.get('module')}"
    elif case:
        title = f"Asked for {case[0].lower() + case[1:]}"
    else:
        title = case
    out["plain"] = {"chip": chip, "case": case, "title": title,
                    "when": date_words(d.get("created_at")),
                    "line1": f"{chip} — {case}" if case else chip,
                    "line2": line2, "fixing": fixing, "rework": rework}
    return out


def shape_many(items: list[dict], role: str | None) -> list[dict]:
    return [shape_for_user(d, role) for d in items]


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
