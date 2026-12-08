"""Teacher rules — the scoped tier (v2.0.0-beta.46).

The owner's order: rules must be LITERALLY enforced, and a teacher
must be able to add one for her own classes from inside the chat.
Two tiers, kept apart on purpose:

  CORE rules — the compiled policy (core/policy.py + the handbook
  compilation in policy_compiler). Changeable only by the Dean or
  the Developer, exactly as before. This module never writes there.

  TEACHER rules — this tier. A rule owned by one teacher (or
  mentor, parity), bound to the classes that teacher teaches,
  stored with its EXACT words. The lifecycle amends beta.19 for
  this tier only: the teacher proposes → the DEAN AGENT checks it
  deterministically (fairness scan, validity, no conflict with
  core) → on a pass it is live PROVISIONALLY at once, for her
  classes only, and the human Dean is told at that instant in her
  console; she can retire it at any time (enforcement stops from
  that moment) or promote it toward the core through the existing
  core path. Every step is audit-chained.

Literal enforcement, in three parts: (a) where the rule matches a
compiler template (including the beta.44 checking templates and
the pass-mark template), the compiled value binds deterministically
in her classes — below-line counts, the watcher sweep, course
state words and checking reports all read the pass mark through
`pass_mark_for`; (b) the rule's exact text is carried word-for-word
into the AI evaluation instructions for her classes and cited
verbatim in every report it shaped (services/checking reads
`live_texts_for_module` / `compiled_for_module`); (c) it never
reaches another teacher's classes or the core — the tier lives in
its own table and is merged per-module, per-teacher, at read time.

Authority order, enforced by the Dean-agent check: Fairness
Firewall first (a rule naming a banned trait never goes live),
core policy second (a teacher rule may tighten a core cap for her
classes, never widen it, and never set a pass mark below the
university's own line), the teacher's rule third.
"""
from __future__ import annotations

import json
import re
import uuid

from .. import db
from ..core import policy as core_policy
from . import policy_compiler

# The university's own pass line, in percent — the line the record
# has always used (watchers.PASS_LINE = 0.5). A teacher may raise
# the bar for her classes; she may not lower it below this.
BUILTIN_PASS_MARK = 50.0

# Core keys that are CAPS: a teacher value above the core value
# would widen the core limit, which the tier may never do.
_CAP_KEYS = {"max_extension_days", "ta_budget_cap", "ta_max_weeks",
             "budget_threshold_escalate", "max_rounds",
             "fail_threshold"}


def _banned_hits(text: str) -> list[str]:
    """Does the text name a Fairness Firewall trait? Both spellings
    (mental_health / mental health) are scanned."""
    low = " " + re.sub(r"[^a-z ]+", " ", text.lower()) + " "
    hits = []
    for trait in core_policy.BANNED_FEATURES:
        words = trait.replace("_", " ")
        if f" {words} " in low or f" {trait} " in low.replace(" ", "_"):
            hits.append(words)
    return hits


def teacher_modules(teacher_id: str) -> list[str]:
    """The classes this teacher teaches — the rule's scope. Read
    from the same subject_teachers truth the seat worlds use."""
    with db.conn() as c:
        rows = c.execute(
            "SELECT module_id FROM subject_teachers WHERE person_id=? "
            "ORDER BY module_id", (teacher_id,)).fetchall()
    return [r["module_id"] for r in rows]


def _core_value(key: str):
    """The core's current value for a key: the compiled set first,
    then the built-in POLICY defaults."""
    _version, compiled = policy_compiler.active_rules()
    entry = compiled.get(key)
    if entry:
        return entry["value"]
    return core_policy.POLICY.get(key)


def dean_agent_check(text: str, mapped: dict,
                     contradictions: list) -> tuple[bool, str]:
    """The Dean agent's deterministic check. Returns (passed, note)
    — the note is plain and, on a fail, says what to fix, in the
    standing fixing language (never a cold verdict)."""
    hits = _banned_hits(text)
    if hits:
        return False, (
            "This rule speaks about " + " and ".join(hits) + ", and "
            "ZeroTape never judges or treats a student by that — the "
            "fairness wall stops it before anything else is read. "
            "Write the rule about the work itself and it will be "
            "checked again at once.")
    if contradictions:
        return False, (
            "These words pull in two directions at once, so they "
            "cannot be read as one clear rule. Say it in one plain "
            "sentence and it will be checked again at once.")
    words = re.findall(r"[a-zA-Z]{2,}", text)
    if not mapped and len(words) < 3:
        return False, (
            "There is not enough of a rule here to follow — a few "
            "more words about what should happen, and it will be "
            "checked again at once.")
    for key, value in (mapped or {}).items():
        if key in _CAP_KEYS:
            core = _core_value(key)
            if core is not None and isinstance(value, (int, float)) \
                    and value > core:
                return False, (
                    "This would loosen a limit the university itself "
                    f"sets ({key.replace('_', ' ')} is {core} in the "
                    "core rules). A teacher's rule can make a limit "
                    "stricter for her own classes, never looser — "
                    "lower the number and it will be checked again "
                    "at once.")
        if key == "pass_mark_pct":
            if value < BUILTIN_PASS_MARK:
                return False, (
                    "That pass mark sits below the university's own "
                    f"pass line of {int(BUILTIN_PASS_MARK)}%. A "
                    "teacher's rule can raise the bar for her "
                    "classes, never lower it below the university's "
                    "line — set it at or above that and it will be "
                    "checked again at once.")
            if value > 100:
                return False, (
                    "A pass mark cannot be above 100%. Bring it "
                    "within the marks a student can score and it "
                    "will be checked again at once.")
    return True, ("Checked by the Dean's helper: fair, readable, and "
                  "inside the core rules — live for the time being.")


def _row(r) -> dict:
    return {"id": r["id"], "teacher_id": r["teacher_id"],
            "teacher_name": r["teacher_name"], "text": r["text"],
            "modules": json.loads(r["modules"] or "[]"),
            "mapped": json.loads(r["mapped"] or "{}"),
            "status": r["status"], "check_note": r["check_note"],
            "created_at": r["created_at"],
            "decided_at": r["decided_at"]}


def propose(text: str, *, teacher_id: str, teacher_name: str) -> dict:
    """One proposal through the whole lifecycle: understood →
    Dean-agent check → live provisionally, or not live with the
    reason. Audit-chained at every step."""
    text = (text or "").strip()
    modules = teacher_modules(teacher_id)
    found = policy_compiler.understand(text)
    mapped = {}
    if not found["contradictions"]:
        mapped = {k: e["value"] for k, e in found["rules"].items()}
    rid = f"tr-{uuid.uuid4().hex[:6]}"
    db.audit_append({"kind": "teacher_rule_proposed", "rule_id": rid,
                     "teacher": teacher_name, "modules": modules,
                     "text": text})
    if not modules:
        ok, note = False, (
            "ZeroTape holds no classes in your name yet, so there "
            "is nothing for this rule to cover. Once your classes "
            "are on the record, add it again and it will be checked "
            "at once.")
    else:
        ok, note = dean_agent_check(text, mapped,
                                    found["contradictions"])
    status = "live" if ok else "not passed"
    with db.conn() as c:
        c.execute(
            "INSERT INTO teacher_rules VALUES(?,?,?,?,?,?,?,?,?,?)",
            (rid, teacher_id, teacher_name, text, db.jdump(modules),
             db.jdump(mapped), status, note, db.now(),
             db.now() if ok else None))
    db.audit_append({
        "kind": "teacher_rule_checked", "rule_id": rid,
        "teacher": teacher_name, "modules": modules,
        "passed": ok, "note": note})
    if ok:
        # The Dean is told at this very instant: her console reads
        # this same table on its home feed (GET /teacher-rules).
        db.audit_append({
            "kind": "teacher_rule_dean_notified", "rule_id": rid,
            "teacher": teacher_name, "modules": modules,
            "text": text})
    return {"id": rid, "teacher_id": teacher_id,
            "teacher_name": teacher_name, "text": text,
            "modules": modules, "mapped": mapped, "status": status,
            "check_note": note}


def list_rules(teacher_id: str | None = None) -> list[dict]:
    with db.conn() as c:
        if teacher_id:
            rows = c.execute(
                "SELECT * FROM teacher_rules WHERE teacher_id=? "
                "ORDER BY created_at DESC", (teacher_id,)).fetchall()
        else:
            rows = c.execute(
                "SELECT * FROM teacher_rules ORDER BY created_at DESC"
            ).fetchall()
    return [_row(r) for r in rows]


def get(rule_id: str) -> dict | None:
    with db.conn() as c:
        r = c.execute("SELECT * FROM teacher_rules WHERE id=?",
                      (rule_id,)).fetchone()
    return _row(r) if r else None


def retire(rule_id: str, by: str) -> dict | None:
    """The Dean retires a rule: enforcement stops from this moment,
    and the retirement is on the proof chain."""
    rule = get(rule_id)
    if not rule:
        return None
    with db.conn() as c:
        c.execute("UPDATE teacher_rules SET status='retired', "
                  "decided_at=? WHERE id=?", (db.now(), rule_id))
    db.audit_append({"kind": "teacher_rule_retired", "rule_id": rule_id,
                     "teacher": rule["teacher_name"], "by": by,
                     "text": rule["text"]})
    return get(rule_id)


def mark_promoted(rule_id: str, by: str) -> dict | None:
    rule = get(rule_id)
    if not rule:
        return None
    with db.conn() as c:
        c.execute("UPDATE teacher_rules SET status='promoted', "
                  "decided_at=? WHERE id=?", (db.now(), rule_id))
    db.audit_append({"kind": "teacher_rule_promoted", "rule_id": rule_id,
                     "teacher": rule["teacher_name"], "by": by,
                     "text": rule["text"]})
    return get(rule_id)


# ------------------------------------------------------- enforcement reads

def _live() -> list[dict]:
    with db.conn() as c:
        rows = c.execute(
            "SELECT * FROM teacher_rules WHERE status='live' "
            "ORDER BY created_at").fetchall()
    return [_row(r) for r in rows]


def live_for_module(module: str) -> list[dict]:
    return [r for r in _live() if module in r["modules"]]


def live_for_teacher(teacher_id: str) -> list[dict]:
    return [r for r in _live() if r["teacher_id"] == teacher_id]


def compiled_for_module(module: str) -> dict:
    """{key: {value, source, line, teacher_rule_id}} — the compiled
    teacher-tier values binding in this module, in the same entry
    shape the core's parse_rules returns, so consumers (checking)
    can overlay them per key. The newest live rule wins per key."""
    out: dict = {}
    for r in live_for_module(module):
        for key, value in (r["mapped"] or {}).items():
            out[key] = {"value": value,
                        "source": f"Teacher's rule by {r['teacher_name']}",
                        "line": r["text"], "exact_text": r["text"],
                        "teacher_rule_id": r["id"]}
    return out


def live_texts_for_module(module: str) -> list[dict]:
    """Every live teacher rule for this module, exact words — what
    rides word-for-word into AI instructions and citations."""
    return [{"text": r["text"], "teacher_name": r["teacher_name"],
             "id": r["id"]} for r in live_for_module(module)]


def pass_mark_for(module: str) -> float | None:
    """The pass mark binding in this module, if a teacher's live
    rule sets one — else None (the built-in line applies)."""
    entry = compiled_for_module(module).get("pass_mark_pct")
    return float(entry["value"]) if entry else None


# ------------------------------------------------------------- the preview

_PLAIN = {
    "pass_mark_pct": lambda v: f"Pass mark for your classes: {int(v) if float(v) == int(v) else v}%",
    "checking_marks_per_question": lambda v: f"Marks per question for your classes: {v}",
    "checking_late_deduction_pct_per_day": lambda v: f"Late work in your classes loses {v}% of its mark for each day late",
    "checking_missing_working_deduction": lambda v: f"Work without its working shown loses {v} marks in your classes",
    "checking_word_limit": lambda v: f"Word limit for your classes: {v} words",
    "max_extension_days": lambda v: f"Extra days limit for your classes: at most {v}",
    "fail_threshold": lambda v: f"Your classes get a closer look when more than {round(v * 100)}% of students fall below the line",
}


def plain_lines(mapped: dict, text: str) -> list[str]:
    """The understood reading, in plain words, scoped to the
    teacher's classes — what she sees BEFORE she confirms. The
    pass-mark line is pinned by the owner's example."""
    lines = []
    for key, value in (mapped or {}).items():
        make = _PLAIN.get(key)
        lines.append(make(value) if make else
                     f"{key.replace('_', ' ')}: {value} (for your classes)")
    if not lines:
        lines.append(
            "ZeroTape will carry these exact words into the AI "
            "checking instructions for your classes, and cite them "
            "in every report they shape: \u201c" + text + "\u201d")
    return lines


def preview(text: str, *, teacher_id: str) -> dict:
    """What ZeroTape understood — before anything is filed. The
    same reading the proposal will use, plus the typo near-match
    suggestions (beta.44) and the classes the rule would cover."""
    text = (text or "").strip()
    found = policy_compiler.understand(text)
    mapped = {}
    if not found["contradictions"]:
        mapped = {k: e["value"] for k, e in found["rules"].items()}
    near = [] if mapped else policy_compiler.near_matches(text)
    return {"understood": mapped,
            "lines": plain_lines(mapped, text),
            "near_matches": near,
            "contradictions": found["contradictions"],
            "modules": teacher_modules(teacher_id)}
