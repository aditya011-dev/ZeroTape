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


def _row(r) -> dict:
    return {"id": r["id"], "text": r["text"], "proposer": r["proposer"],
            "proposer_role": r["proposer_role"], "kind": r["kind"],
            "mapped_rule": db.jload(r["mapped_rule"], None),
            "status": r["status"], "decider": r["decider"],
            "decision_reason": r["decision_reason"],
            "policy_version": r["policy_version"],
            "created_at": r["created_at"], "decided_at": r["decided_at"]}


def _source_text(proposer: str, role: str) -> str:
    """Citation text stored with each applied rule, so contracts and the
    Rule book can say where a live rule came from."""
    if role == "dean":
        return f"Rule by the Dean ({proposer})"
    return f"Suggested by {proposer} ({role}), approved by the Dean"


def propose(text: str, proposer: str, role: str) -> dict:
    """File a rule suggestion. Returns the stored proposal plus what the
    system understood, so the suggester sees the reading before it counts."""
    found = policy_compiler.understand(text)
    # A self-contradicting suggestion cannot become a numbered limit — the
    # Dean sees the words themselves, as a note, and resolves it as a person.
    mapped = {}
    if not found["contradictions"]:
        mapped = {k: e["value"] for k, e in found["rules"].items()}
    kind = "limit" if mapped else "note"
    pid = f"rp-{uuid.uuid4().hex[:6]}"
    status, version = "waiting", None
    if role == "dean":
        # The Dean's own rules are approved automatically — live at once
        # when they map to a numbered limit; standing guidance when they
        # do not. Either way they are never left "waiting".
        status = "active-by-dean"
        if kind == "limit":
            src = _source_text(proposer, role)
            out = policy_compiler.apply_rule_values(
                mapped, text, applied_by=proposer,
                sources={k: src for k in mapped})
            version = out["version"]
    with db.conn() as c:
        c.execute("INSERT INTO rule_proposals VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                  (pid, text, proposer, role, kind, db.jdump(mapped) if mapped else None,
                   status, "dean" if role == "dean" else None,
                   None, version, db.now(), db.now() if role == "dean" else None))
    db.audit_append({"kind": "rule_proposed", "proposal_id": pid, "by": proposer,
                     "role": role, "rule_kind": kind, "mapped_rule": mapped or None,
                     "status": status, "text": text})
    return {"proposal": _get(pid),
            "understood": mapped or None,
            "understood_nothing": not mapped,
            "contradictions": found["contradictions"]}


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
    return {"rules": rules, "guidance": guidance,
            "banned_features": BANNED_FEATURES,
            "active_compiled_version": version}
