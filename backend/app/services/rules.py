"""Rules system (v2.0.0-beta.19) — suggest -> Dean approves -> live.

The owner's design (2026-11-06): any teacher (and, by parity, any mentor)
can suggest a rule in their own simple words; the Dean approves it and only
then does it become a live rule the helpers obey; the Dean can say no, with
a reason the suggester can read. A rule the Dean adds herself is approved
automatically — live at once. Students can never suggest rules (the
endpoints refuse them before this service is reached).

Enforcement honesty: a suggestion the policy compiler can turn into a
numbered limit is applied — on approval, or at once for the Dean — through
the compiler's own version machinery (apply_rule_values), so it merges
into the ONE live policy the negotiations read. A suggestion the compiler
cannot turn into a numbered limit is NEVER fake-enforced: it travels as a
plainly-labelled guidance note for the Dean, and is listed as guidance.
Every transition (proposed / approved / rejected) is written to the
hash-chained audit log.
"""
from __future__ import annotations
import uuid
from fastapi import HTTPException
from .. import db
from ..core.policy import POLICY, BANNED_FEATURES
from . import policy_compiler

PROPOSER_ROLES = {"teacher", "mentor", "dean"}


def _scope_note(r, scope: str | None, module: str | None, status: str,
                mapped: dict | None) -> str | None:
    """Why an own-subject suggestion landed where it did (register R5),
    in words the suggester can read. Computed from the stored row so it
    can never disagree with the decision."""
    if scope != "own":
        return None
    if status == "active-by-teacher":
        return (f"Your own working rule for {module} — live now. It sits inside "
                "your department's limit, so it did not need the Dean.")
    if status == "waiting":
        if mapped and set(mapped) == {"max_extension_days"}:
            return ("This asks for more than your department's limit on extra "
                    "days, so it has gone to the Dean to decide.")
        return ("Only the limit on extra days can be a teacher's own working "
                "rule. This has gone to the Dean to decide for the whole department.")
    return None


def _row(r) -> dict:
    keys = r.keys()
    scope = r["scope"] if "scope" in keys else None
    module = r["module"] if "module" in keys else None
    mapped = db.jload(r["mapped_rule"], None)
    return {"id": r["id"], "text": r["text"], "proposer": r["proposer"],
            "proposer_role": r["proposer_role"], "kind": r["kind"],
            "mapped_rule": mapped,
            "status": r["status"], "decider": r["decider"],
            "decision_reason": r["decision_reason"],
            "policy_version": r["policy_version"],
            "created_at": r["created_at"], "decided_at": r["decided_at"],
            "scope": scope, "module": module,
            "scope_note": _scope_note(r, scope, module, r["status"], mapped)}


def _source_text(proposer: str, role: str) -> str:
    """Citation text stored with each applied rule, so contracts and the
    Rule book can say where a live rule came from."""
    if role == "dean":
        return f"Rule by the Dean ({proposer})"
    return f"Suggested by {proposer} ({role}), approved by the Dean"


def propose(text: str, proposer: str, role: str,
            scope: str = "department", module: str | None = None) -> dict:
    """File a rule suggestion. Returns the stored proposal plus what the
    system understood, so the suggester sees the reading before it counts.

    Scope (v2.0.0-beta.22, register R5 — the truth-table reading): a
    teacher suggesting for THEIR OWN subject (scope="own") whose rule is
    the extra-days limit and sits inside their department's ceiling gets
    a working rule that is live at once for that subject — deadlines are
    the teacher's own job. Anything wider, or above the ceiling, waits
    for the Dean like every department rule."""
    found = policy_compiler.understand(text)
    # A self-contradicting suggestion cannot become a numbered limit — the
    # Dean sees the words themselves, as a note, and resolves it as a person.
    mapped = {}
    if not found["contradictions"]:
        mapped = {k: e["value"] for k, e in found["rules"].items()}
    kind = "limit" if mapped else "note"
    pid = f"rp-{uuid.uuid4().hex[:6]}"
    status, version = "waiting", None
    decider = None
    own_scope = scope == "own" and role in {"teacher", "mentor"} and bool(module)
    if role == "dean":
        # The Dean's own rules are approved automatically — live at once
        # when they map to a numbered limit; standing guidance when they
        # do not. Either way they are never left "waiting".
        status = "active-by-dean"
        decider = "dean"
        if kind == "limit":
            src = _source_text(proposer, role)
            out = policy_compiler.apply_rule_values(
                mapped, text, applied_by=proposer,
                sources={k: src for k in mapped})
            version = out["version"]
    elif own_scope and kind == "limit" and set(mapped) == {"max_extension_days"}:
        from . import departments as dept_service
        dept_ceiling = dept_service.policy_value(
            dept_service.department_of_module(module), "max_extension_days")
        ceiling = dept_ceiling if dept_ceiling is not None else POLICY["max_extension_days"]
        if mapped["max_extension_days"] <= ceiling:
            status = "active-by-teacher"
            decider = proposer
    with db.conn() as c:
        c.execute("INSERT INTO rule_proposals(id, text, proposer, proposer_role, kind, "
                  "mapped_rule, status, decider, decision_reason, policy_version, "
                  "created_at, decided_at, scope, module) "
                  "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                  (pid, text, proposer, role, kind, db.jdump(mapped) if mapped else None,
                   status, decider,
                   None, version, db.now(),
                   db.now() if status in {"active-by-dean", "active-by-teacher"} else None,
                   scope if own_scope or scope == "own" else "department",
                   module if own_scope else None))
    db.audit_append({"kind": "rule_proposed", "proposal_id": pid, "by": proposer,
                     "role": role, "rule_kind": kind, "mapped_rule": mapped or None,
                     "status": status, "text": text,
                     "scope": scope, "module": module if own_scope else None})
    return {"proposal": _get(pid),
            "understood": mapped or None,
            "understood_nothing": not mapped,
            "contradictions": found["contradictions"],
            # Typo safeguard (beta.44): lines no template understood
            # but that sit close to a known phrasing come back as a
            # "Did you mean" reading for the suggester to confirm or
            # reject. Advisory only — a near-match is never filed,
            # never applied, and keeps the suggester's own number.
            "near_matches": policy_compiler.near_matches(text)}


def _get(pid: str) -> dict | None:
    with db.conn() as c:
        r = c.execute("SELECT * FROM rule_proposals WHERE id=?", (pid,)).fetchone()
    return _row(r) if r else None


def list_proposals(role: str, proposer_role: str | None = None) -> list[dict]:
    with db.conn() as c:
        if proposer_role:
            rows = c.execute("SELECT * FROM rule_proposals WHERE proposer_role=? ORDER BY created_at",
                             (proposer_role,)).fetchall()
        else:
            rows = c.execute("SELECT * FROM rule_proposals ORDER BY created_at").fetchall()
    return [_row(r) for r in rows]


def decide(pid: str, approve: bool, reason: str, decider: str) -> dict:
    p = _get(pid)
    if not p:
        raise HTTPException(404, "rule suggestion not found")
    if p["status"] != "waiting":
        raise HTTPException(409, "this suggestion has already been decided")
    if not approve and not (reason or "").strip():
        raise HTTPException(400, "saying no needs a reason the suggester can read")
    version = None
    if approve and p["kind"] == "limit" and p["mapped_rule"]:
        src = _source_text(p["proposer"], p["proposer_role"])
        out = policy_compiler.apply_rule_values(
            p["mapped_rule"], p["text"], applied_by=decider,
            sources={k: src for k in p["mapped_rule"]})
        version = out["version"]
    status = "approved" if approve else "rejected"
    with db.conn() as c:
        c.execute("UPDATE rule_proposals SET status=?, decider=?, decision_reason=?, "
                  "policy_version=?, decided_at=? WHERE id=?",
                  (status, decider, (reason or "").strip() or None, version, db.now(), pid))
    db.audit_append({"kind": "rule_decided", "proposal_id": pid, "by": decider,
                     "approved": approve, "reason": (reason or "").strip() or None,
                     "rule_kind": p["kind"], "policy_version": version})
    return _get(pid)


def active() -> dict:
    """The running rules in plain data, each with where it came from, plus
    the standing guidance notes. Consumed by the Rule book page."""
    version, compiled = policy_compiler.active_rules()
    proposals = list_proposals("dean")
    rules = []
    for key, value in POLICY.items():
        if key == "policy_version":
            continue
        tag, source = "built-in", "Built-in policy v1 (core/policy.py)"
        # The newest decided limit-proposal carrying this key at the live
        # value is the rule's origin; otherwise a compiled handbook rule;
        # otherwise the built-in floor.
        origin = None
        for p in proposals:
            if (p["kind"] == "limit" and p["status"] in {"approved", "active-by-dean"}
                    and p["mapped_rule"] and p["mapped_rule"].get(key) == value):
                origin = p  # list is chronological — the last match wins
        if origin is not None:
            if origin["status"] == "active-by-dean":
                tag = "by the Dean"
            else:
                tag = f"suggested by {origin['proposer_role']} · approved by the Dean"
            source = origin["text"]
        elif key in compiled:
            tag = "from the handbook rule book"
            source = compiled[key]["source"]
        rules.append({"key": key, "value": value, "tag": tag, "source": source})
    guidance = [{"id": p["id"], "text": p["text"], "proposer": p["proposer"],
                 "proposer_role": p["proposer_role"],
                 "tag": "by the Dean" if p["status"] == "active-by-dean"
                        else f"suggested by {p['proposer_role']} · approved by the Dean"}
                for p in proposals
                if p["kind"] == "note" and p["status"] in {"approved", "active-by-dean"}]
    # Teachers' own working rules (register R5): live at once, scoped to
    # one subject, read by the policy layer when that subject is judged.
    teacher_rules = [{"id": p["id"], "key": "max_extension_days",
                      "value": (p["mapped_rule"] or {}).get("max_extension_days"),
                      "module": p["module"], "text": p["text"],
                      "proposer": p["proposer"], "proposer_role": p["proposer_role"],
                      "tag": "a teacher's own working rule for their subject"}
                     for p in proposals if p["status"] == "active-by-teacher"]
    return {"rules": rules, "guidance": guidance, "teacher_rules": teacher_rules,
            "banned_features": BANNED_FEATURES,
            "active_compiled_version": version}
