"""Deadlines as a teacher's own job (v2.0.0-beta.22 — register R2).

Until this pack, deadline rows were written only by the seed: nobody in
the product could set or move one, and a committed extension decision
never touched the student's actual deadline. Now:

- a teacher (or mentor, by parity) sets and moves deadlines for their
  subjects directly — no Dean, no Assistant in the path — and every
  change is written into the hash-chained record with the old and new
  dates kept;
- when an extension decision is approved and rests, the student's real
  deadline row moves by the approved number of days (exactly once per
  decision — the record itself is the guard).
"""
from __future__ import annotations
import uuid
from datetime import date, timedelta
from fastapi import HTTPException
from .. import db, telemetry


def _row(r) -> dict:
    return {"id": r["id"], "student_id": r["student_id"], "module": r["module"],
            "title": r["title"], "due_date": r["due_date"], "weight_pct": r["weight_pct"]}


def _check_date(value: str) -> str:
    try:
        return date.fromisoformat((value or "").strip()).isoformat()
    except Exception:
        raise HTTPException(422, "the date must be a real calendar date, written like 2026-11-20")


def list_deadlines(module: str | None = None, student_id: str | None = None) -> list[dict]:
    sql, args = "SELECT * FROM deadlines", []
    where = []
    if module:
        where.append("module=?"); args.append(module)
    if student_id:
        where.append("student_id=?"); args.append(student_id)
    if where:
        sql += " WHERE " + " AND ".join(where)
    sql += " ORDER BY due_date, id"
    with db.conn() as c:
        rows = c.execute(sql, args).fetchall()
    return [_row(r) for r in rows]


def create_deadline(student_id: str, module: str, title: str, due_date: str,
                    weight_pct: float, by_role: str) -> dict:
    due = _check_date(due_date)
    with db.conn() as c:
        s = c.execute("SELECT * FROM students WHERE id=?", (student_id,)).fetchone()
        if not s:
            raise HTTPException(404, "student not found")
        if not c.execute("SELECT id FROM modules WHERE id=?", (module,)).fetchone():
            raise HTTPException(404, "course not found")
        did = f"d-{uuid.uuid4().hex[:6]}"
        c.execute("INSERT INTO deadlines VALUES(?,?,?,?,?,?,?)",
                  (did, student_id, s["cohort"], module, title.strip(), due, weight_pct))
        r = c.execute("SELECT * FROM deadlines WHERE id=?", (did,)).fetchone()
    out = _row(r)
    db.audit_append({"kind": "deadline_set", "deadline_id": did, "student_id": student_id,
                     "module": module, "title": title.strip(), "due_date": due, "by_role": by_role})
    telemetry.emit("Mentor", "commit",
                   f"A deadline was set: {title.strip()} for {student_id} in {module}, due {due}")
    return out


def move_deadline(deadline_id: str, new_due_date: str, by_role: str) -> dict:
    due = _check_date(new_due_date)
    with db.conn() as c:
        r = c.execute("SELECT * FROM deadlines WHERE id=?", (deadline_id,)).fetchone()
        if not r:
            raise HTTPException(404, "deadline not found")
        old = r["due_date"]
        c.execute("UPDATE deadlines SET due_date=? WHERE id=?", (due, deadline_id))
        r = c.execute("SELECT * FROM deadlines WHERE id=?", (deadline_id,)).fetchone()
    out = _row(r)
    db.audit_append({"kind": "deadline_moved", "deadline_id": deadline_id,
                     "student_id": out["student_id"], "module": out["module"],
                     "old_due_date": old, "new_due_date": due, "by_role": by_role})
    telemetry.emit("Mentor", "commit",
                   f"A deadline moved: {out['title']} for {out['student_id']} in {out['module']} "
                   f"— was due {old}, now due {due}")
    return {**out, "old_due_date": old}


def apply_extension_shift(contract: dict) -> dict | None:
    """A rested extension decision moves the student's real deadline.

    Called when a request_extension contract comes to rest as COMMITTED
    (at settle time, or later when a Dean's-direction answer lets it
    rest). Moves the student's earliest upcoming deadline in that
    subject by the approved number of days. Idempotent: the audit chain
    is checked for this contract's own record first, so a decision can
    never move a deadline twice."""
    if contract.get("action") != "request_extension":
        return None
    params = contract.get("params") or {}
    student, module = params.get("student"), params.get("module")
    try:
        days = int(params.get("days") or 0)
    except Exception:
        days = 0
    if not student or not module or days <= 0:
        return None
    cid = contract.get("contract_id")
    for rec in db.audit_list():
        p = rec["payload"]
        if p.get("kind") == "extension_applied" and p.get("contract_id") == cid:
            return None
    today = date.today().isoformat()
    with db.conn() as c:
        rows = c.execute("SELECT * FROM deadlines WHERE student_id=? AND module=? ORDER BY due_date",
                         (student, module)).fetchall()
        if not rows:
            return None
        target = next((r for r in rows if r["due_date"] >= today), rows[0])
        old = target["due_date"]
        new = (date.fromisoformat(old) + timedelta(days=days)).isoformat()
        c.execute("UPDATE deadlines SET due_date=? WHERE id=?", (new, target["id"]))
    db.audit_append({"kind": "extension_applied", "contract_id": cid, "deadline_id": target["id"],
                     "student_id": student, "module": module, "days": days,
                     "old_due_date": old, "new_due_date": new})
    from ..core.plain import date_words, student_alias
    telemetry.emit("System", "commit",
                   f"An approved decision moved a deadline: {target['title']} for "
                   f"{student_alias(student)} in {module} — was due "
                   f"{date_words(old)}, now due {date_words(new)}",
                   contract_id=cid)
    return {"deadline_id": target["id"], "old_due_date": old, "new_due_date": new, "days": days}
