"""Dean's Directives (v2.0.0-beta.20) — stop a decision, direct the case,
and precedents that get followed.

The owner's design (2026-11-06): a Dean's rejection of an approved
decision is NOT a normal challenge. When the Dean challenges WITH a
direction, there is no Courtroom over her — she is the top authority.
The decision is frozen at once (status ON_HOLD); the named approver
(mentor / teacher / Dean's Assistant) then answers for THAT ONE CASE:
approve -> the decision rests exactly as it was decided; say no -> the
decision is turned down. A directive is a case order, never a rule for
everyone, and it changes nobody else's cases.

Precedent following: while a directive stands (not retired), a later
negotiation that settles with the SAME ACTION is paused the same way
before it can rest — a linked directive instance (kind='precedent') is
created for the new case, the pause is written on the contract and into
the audit chain, and the named approver answers again. Similarity is
deliberately tight: same action type only.

The Dean can retire a directive (stops future following) or promote it
into a universal rule through the beta.19 rules flow — filed as her own
rule, so a mappable promotion is live at once and anything else becomes
her standing guidance. Every step is hash-chained.
"""
from __future__ import annotations
import uuid
from fastapi import HTTPException
from .. import db, telemetry
from . import rules as rules_service

# The named approver of an academic case is the subject's mentor or
# teacher — never the Dean's Assistant (v2.0.0-beta.22, register R6:
# the Assistant runs the Dean's office and answers no academic case).
APPROVER_ROLES = {"mentor", "teacher"}
ROLE_LABELS = {"mentor": "mentor", "teacher": "teacher", "assistant": "Dean's Assistant"}


def _role_label(role: str) -> str:
    return ROLE_LABELS.get(role, role)


def _row(r, followed_count: int = 0) -> dict:
    return {"id": r["id"], "contract_id": r["contract_id"], "action": r["action"],
            "direction": r["direction"], "needs_approval_from": r["needs_approval_from"],
            "issued_by": r["issued_by"], "kind": r["kind"], "precedent_id": r["precedent_id"],
            "previous_status": r["previous_status"], "status": r["status"],
            "answer": r["answer"], "answered_by": r["answered_by"],
            "retired": bool(r["retired"]), "followed_count": followed_count,
            "created_at": r["created_at"], "answered_at": r["answered_at"]}


def _followed_counts() -> dict:
    with db.conn() as c:
        rows = c.execute("SELECT precedent_id, COUNT(*) n FROM directives "
                         "WHERE precedent_id IS NOT NULL GROUP BY precedent_id").fetchall()
    return {r["precedent_id"]: r["n"] for r in rows}


def _get_raw(did: str):
    with db.conn() as c:
        return c.execute("SELECT * FROM directives WHERE id=?", (did,)).fetchone()


def get_directive(did: str) -> dict | None:
    r = _get_raw(did)
    if not r:
        return None
    return _row(r, _followed_counts().get(did, 0))


def _set_contract_status(contract_id: str, status: str, receipt: str | None = None):
    """Mirror of negotiation.update_status (kept local so this service has
    no import cycle with the negotiation engine)."""
    with db.conn() as c:
        c.execute("UPDATE contracts SET status=?, updated_at=? WHERE contract_id=?",
                  (status, db.now(), contract_id))
        if receipt is not None:
            c.execute("UPDATE contracts SET receipt=? WHERE contract_id=?", (receipt, contract_id))


def _contract_receipt(contract_id: str) -> str:
    with db.conn() as c:
        r = c.execute("SELECT receipt FROM contracts WHERE contract_id=?", (contract_id,)).fetchone()
    return (r["receipt"] or "") if r else ""


def issue(contract: dict, direction: str, needs_approval_from: str, issued_by: str) -> dict:
    """The Dean stops ONE decided case and directs it. The contract is
    frozen at once — no Courtroom sits over the Dean."""
    did = f"dir-{uuid.uuid4().hex[:6]}"
    cid = contract["contract_id"]
    with db.conn() as c:
        c.execute("INSERT INTO directives VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                  (did, cid, contract["action"], direction, needs_approval_from, issued_by,
                   "direct", None, contract["status"], "open", None, None, 0, db.now(), None))
    note = (f" Paused by the Dean — she stopped this decision and gave a direction: "
            f"\"{direction}\". This one case now waits for the {_role_label(needs_approval_from)}'s "
            f"approval before it can rest. No other case changes.")
    _set_contract_status(cid, "ON_HOLD", (contract.get("receipt") or "") + note)
    db.audit_append({"kind": "dean_directive", "contract_id": cid, "directive_id": did,
                     "action": contract["action"], "direction": direction,
                     "needs_approval_from": needs_approval_from, "by": issued_by})
    telemetry.emit("Dean", "escalate",
                   f"The Dean stopped decision {cid} and directed: {direction}", contract_id=cid)
    return get_directive(did)


def route_if_precedent(contract: dict) -> dict | None:
    """Precedent following, called as a negotiation settles: if a Dean's
    directive stands (kind='direct', not retired) for this contract's
    action, pause the new case the same way BEFORE it can rest as
    COMMITTED, through a linked instance. Same action type only."""
    if contract.get("status") != "COMMITTED":
        return None
    with db.conn() as c:
        src = c.execute("SELECT * FROM directives WHERE kind='direct' AND retired=0 AND action=? "
                        "AND contract_id<>? ORDER BY created_at DESC, rowid DESC LIMIT 1",
                        (contract["action"], contract["contract_id"])).fetchone()
    if not src:
        return None
    did = f"dir-{uuid.uuid4().hex[:6]}"
    cid = contract["contract_id"]
    with db.conn() as c:
        c.execute("INSERT INTO directives VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                  (did, cid, contract["action"], src["direction"], src["needs_approval_from"],
                   src["issued_by"], "precedent", src["id"], contract["status"], "open",
                   None, None, 0, db.now(), None))
    note = (f" Paused before it could rest: this case follows the Dean's direction from "
            f"{src['created_at'][:10]} on an earlier, similar case — \"{src['direction']}\". "
            f"It waits for the {_role_label(src['needs_approval_from'])}'s approval first.")
    _set_contract_status(cid, "ON_HOLD", (contract.get("receipt") or "") + note)
    db.audit_append({"kind": "precedent_followed", "contract_id": cid, "directive_id": did,
                     "source_directive_id": src["id"], "source_contract_id": src["contract_id"],
                     "action": contract["action"], "direction": src["direction"],
                     "needs_approval_from": src["needs_approval_from"]})
    telemetry.emit("System", "escalate",
                   f"Decision {cid} paused — it follows the Dean's direction on an earlier case",
                   contract_id=cid)
    return get_directive(did)


def answer(did: str, approve: bool, by: str) -> dict:
    """The named approver (or the Dean) answers for the paused case.
    Approve -> the contract returns to its decided status and rests.
    Say no -> the contract is turned down, on the record of the Dean's
    direction plus this answer."""
    d = get_directive(did)
    if not d:
        raise HTTPException(404, "direction not found")
    if d["status"] != "open":
        raise HTTPException(409, "this case has already been answered")
    cid = d["contract_id"]
    receipt = _contract_receipt(cid)
    role_label = _role_label(d["needs_approval_from"])
    if approve:
        new_status = d["previous_status"] or "COMMITTED"
        note = (f" The Dean's pause on this case is over: the {role_label} approved this case, "
                f"so the decision rests as it was decided.")
        answer_text = "approved this case"
    else:
        new_status = "REJECTED"
        note = (f" This decision was stopped by the Dean's direction (\"{d['direction']}\") and "
                f"the {role_label} said no for this case, so it was turned down.")
        answer_text = "said no for this case"
    _set_contract_status(cid, new_status, receipt + note)
    if new_status == "COMMITTED":
        # The case now rests as approved — an extension it carries moves
        # the student's real deadline row here (truth fix R2; the shift
        # is guarded by the record, so it can never happen twice).
        from . import deadlines as deadlines_service
        from . import negotiation as negotiation_service
        deadlines_service.apply_extension_shift(negotiation_service.get(cid))
    with db.conn() as c:
        c.execute("UPDATE directives SET status=?, answer=?, answered_by=?, answered_at=? WHERE id=?",
                  ("satisfied" if approve else "declined", answer_text, by, db.now(), did))
    db.audit_append({"kind": "directive_answered", "contract_id": cid, "directive_id": did,
                     "approve": approve, "by": by, "new_status": new_status})
    telemetry.emit("Dean" if by == "dean" else "Mentor", "commit" if approve else "reject",
                   f"Case {cid}: {by} {answer_text} — the decision now rests as {new_status}",
                   contract_id=cid)
    out = get_directive(did)
    out["contract_status"] = new_status
    return out


def retire(did: str, by: str) -> dict:
    d = get_directive(did)
    if not d:
        raise HTTPException(404, "direction not found")
    with db.conn() as c:
        c.execute("UPDATE directives SET retired=1 WHERE id=?", (did,))
    db.audit_append({"kind": "directive_retired", "directive_id": did,
                     "contract_id": d["contract_id"], "by": by})
    telemetry.emit("Dean", "thought", f"The Dean retired a direction ({did}) — later cases will no longer follow it")
    return get_directive(did)


def promote(did: str, by: str) -> dict:
    """Make it a rule for everyone: the direction's words are filed as the
    Dean's OWN rule suggestion (beta.19 flow — live at once when they map
    to a numbered limit, standing guidance when they do not), and the
    directive itself is retired so cases stop being paused one by one."""
    d = get_directive(did)
    if not d:
        raise HTTPException(404, "direction not found")
    out = rules_service.propose(d["direction"], by or "dean", "dean")
    retire(did, by)
    db.audit_append({"kind": "directive_promoted", "directive_id": did,
                     "proposal_id": out["proposal"]["id"], "by": by})
    return {"directive": get_directive(did), "proposal": out["proposal"],
            "understood": out["understood"], "understood_nothing": out["understood_nothing"]}


def for_contract(contract_id: str) -> dict | None:
    """The latest directive touching a contract, enriched with its source
    when it is a precedent instance — what the contract card renders."""
    with db.conn() as c:
        r = c.execute("SELECT * FROM directives WHERE contract_id=? "
                      "ORDER BY created_at DESC, rowid DESC LIMIT 1", (contract_id,)).fetchone()
    if not r:
        return None
    d = _row(r, _followed_counts().get(r["id"], 0))
    if d["kind"] == "precedent" and d["precedent_id"]:
        src = _get_raw(d["precedent_id"])
        if src:
            with db.conn() as c:
                sc = c.execute("SELECT status FROM contracts WHERE contract_id=?",
                               (src["contract_id"],)).fetchone()
            d["source"] = {"id": src["id"], "contract_id": src["contract_id"],
                           "created_at": src["created_at"], "direction": src["direction"],
                           "contract_status": sc["status"] if sc else None}
    return d


def list_directives(for_role: str | None = None) -> list[dict]:
    """All directives (sources + instances), oldest first, each enriched
    with its case. for_role narrows to the cases still waiting for that
    role's answer (the Dean sees every open case — she can answer any)."""
    counts = _followed_counts()
    with db.conn() as c:
        if for_role:
            if for_role == "dean":
                rows = c.execute("SELECT * FROM directives WHERE status='open' ORDER BY created_at").fetchall()
            else:
                rows = c.execute("SELECT * FROM directives WHERE status='open' AND needs_approval_from=? "
                                 "ORDER BY created_at", (for_role,)).fetchall()
        else:
            rows = c.execute("SELECT * FROM directives ORDER BY created_at").fetchall()
        contracts = {r["contract_id"]: r for r in c.execute("SELECT * FROM contracts").fetchall()}
    out = []
    for r in rows:
        d = _row(r, counts.get(r["id"], 0))
        ct = contracts.get(r["contract_id"])
        if ct:
            d["case"] = {"contract_id": ct["contract_id"], "action": ct["action"],
                         "params": db.jload(ct["params"], {}), "proposer": ct["proposer"],
                         "status": ct["status"]}
        out.append(d)
    return out
