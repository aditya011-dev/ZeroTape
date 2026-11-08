"""The Centre (v2.0.0-beta.23) — Ask becomes the command centre.

The owner's direction (2026-11-07): "ask is not only ask now, its the
centre, it must be able to do everything on its own as well be like
actual human, about everything literally everything."

So the composer is no longer a question box. A person talks to
ZeroTape in plain words — questions AND orders — and the centre runs
one pipeline for everything:

    understand -> resolve -> authorise -> (confirm) -> execute -> narrate

THE LAW (unchanged since B8): language is advisory. Understanding may
use the LLM when a key exists, but its proposal passes through the same
slot validation, the same truth-table authority checks
(app.core.authority) and the same service functions the buttons call —
a chat order can never do what the button couldn't. Ambiguity never
guesses: it asks (a clarify turn with tap options). Consequential acts
never execute on the first pass: they return a confirm turn, and only
the person's "Yes, do it" — re-validated server-side — runs them.

The spoken instruction itself is part of the proof: every resolved
command (and every refusal, clarification and cancellation) is written
to the hash-chained audit log as kind "centre_command", with the
speaker's role, the words they used, the resolved action and the
outcome. Questions routed to Ask are recorded too — the centre is the
centre.
"""
from __future__ import annotations
import json
import re
import uuid
from datetime import date, timedelta
from fastapi import HTTPException

from .. import db
from ..ai import provider as ai_provider
from ..ai.provider import ProviderError
from ..core.plain import status_word, terms_words
from . import ask as ask_service
from . import deadlines as deadlines_service
from . import departments as departments_service
from . import directives as directives_service
from . import negotiation as negotiation_service
from . import rules as rules_service
from . import policy_compiler

ROLE_LABELS = {"student": "Student", "teacher": "Teacher", "mentor": "Mentor",
               "assistant": "Dean's Assistant", "dean": "Dean", "developer": "Developer"}
# Who "speaks" a contract started from the thread (same mapping the API uses).
AGENT_FOR_ROLE = {"dean": "Dean", "student": "Student", "mentor": "Mentor",
                  "assistant": "Assistant", "developer": "Developer", "teacher": "Mentor"}

# Actions that change the world enough to need a spoken "yes" first.
CONFIRM_ACTIONS = {"move_deadline", "create_deadline", "record_warning",
                   "issue_directive", "set_limit", "answer_directive",
                   "decide_contract", "decide_rule"}

CATALOGUE_WRITERS = {"dean", "teacher", "mentor", "developer"}

LIMIT_WORDS = {
    "max_extension_days": "the most extra time a teacher may give on their own",
    "ta_budget_cap": "the most teaching assistants for one subject in a term",
    "ta_max_weeks": "the most weeks a teaching assistant may stay",
}
RULE_KEY_WORDS = {
    "max_extension_days": "the limit on extra days for one piece of work",
    "ta_budget_cap": "the limit on teaching assistants for one subject in a term",
    "ta_max_weeks": "the limit on weeks a teaching assistant may stay",
    "fail_threshold": "the line for too many students failing a subject",
    "max_rounds": "the limit on rounds of talking before a case goes to a person",
}

NUM_WORDS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6,
             "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12}
WEEKDAYS = {"monday": 0, "tuesday": 1, "wednesday": 2, "thursday": 3,
            "friday": 4, "saturday": 5, "sunday": 6}
MONTHS = ["January", "February", "March", "April", "May", "June", "July",
          "August", "September", "October", "November", "December"]


# ------------------------------------------------------------------ utils

def _dw(iso: str | None) -> str:
    """A date in words: '9 November' (year added when it is not this year)."""
    if not iso:
        return "an unknown date"
    try:
        d = date.fromisoformat(str(iso)[:10])
    except Exception:
        return str(iso)
    out = f"{d.day} {MONTHS[d.month - 1]}"
    if d.year != date.today().year:
        out += f" {d.year}"
    return out


def _num(text: str) -> int | None:
    m = re.search(r"\b(\d{1,3})\b", text or "")
    if m:
        return int(m.group(1))
    m = re.search(r"\b(" + "|".join(NUM_WORDS) + r")\b", text or "")
    return NUM_WORDS[m.group(1)] if m else None


def _course(text: str) -> str | None:
    m = re.search(r"\b([A-Za-z]{2,4})\s?(\d{3,4})\b", text or "")
    return (m.group(1) + m.group(2)).upper() if m else None


def _student(text: str) -> str | None:
    m = re.search(r"\b(s-\d{3})\b", text or "", re.I)
    return m.group(1).lower() if m else None


def _days(text: str) -> int | None:
    m = re.search(r"\b(\d{1,3}|" + "|".join(NUM_WORDS) + r")\s*(?:more\s+)?days?\b", text or "")
    if not m:
        return None
    w = m.group(1)
    return int(w) if w.isdigit() else NUM_WORDS[w]


def _date_slot(text: str) -> tuple[str | None, int | None]:
    """(absolute ISO date, relative shift in days) — one of them, or none."""
    m = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", text or "")
    if m:
        return m.group(1), None
    low = (text or "").lower()
    for name, wd in WEEKDAYS.items():
        if re.search(rf"\b(to|by|until|on)\s+(next\s+)?{name}\b", low):
            delta = (wd - date.today().weekday()) % 7
            if delta == 0:
                delta = 7
            return (date.today() + timedelta(days=delta)).isoformat(), None
    return None, _days(low)


def _record(role: str, utterance: str, action: str, outcome: str, **extra):
    """The spoken instruction enters the proof chain — always."""
    try:
        db.audit_append({"kind": "centre_command", "by_role": role,
                         "text": (utterance or "")[:300], "action": action,
                         "outcome": outcome, **extra})
    except Exception:
        pass


def _turn(kind: str, say: str = "", **extra) -> dict:
    return {"type": kind, "say": say, **extra}


# ------------------------------------------------------------- candidates
# A candidate is one thing in the speaker's world an order might mean:
# a paused case, a deadline, a waiting rule... The client sends the ones
# visible in the thread; the server adds its own from the record, so the
# centre resolves the same way whether or not the client helped.

def _case_words(action: str, params: dict | None) -> str:
    words = terms_words(action, params or {})
    return words[0].upper() + words[1:] if words else (action or "a decision").replace("_", " ")


def _contract_item(c: dict, source: str) -> dict:
    p = c.get("params") or {}
    return {"kind": "contract", "id": c["contract_id"], "source": source,
            "label": _case_words(c["action"], p), "action": c["action"],
            "student": p.get("student"), "module": p.get("module"),
            "days": p.get("days"), "status": c["status"]}


def _server_candidates(kind: str, role: str, student_id: str | None) -> list[dict]:
    out: list[dict] = []
    try:
        if kind == "directive":
            for d in directives_service.list_directives(for_role=role):
                case = d.get("case") or {}
                out.append({"kind": "directive", "id": d["id"], "source": "record",
                            "label": _case_words(case.get("action", ""), case.get("params")),
                            "student": (case.get("params") or {}).get("student"),
                            "module": (case.get("params") or {}).get("module"),
                            "days": (case.get("params") or {}).get("days"),
                            "needs_approval_from": d["needs_approval_from"],
                            "direction": d["direction"], "status": "open"})
        elif kind == "rule":
            for p in rules_service.list_proposals("dean"):
                if p["status"] == "waiting":
                    out.append({"kind": "rule", "id": p["id"], "source": "record",
                                "label": p["text"], "text": p["text"],
                                "proposer_role": p["proposer_role"], "status": "waiting"})
        elif kind == "contract":
            for c in reversed(negotiation_service.list_contracts()):
                out.append(_contract_item(c, "record"))
        elif kind == "deadline":
            for d in deadlines_service.list_deadlines():
                out.append({"kind": "deadline", "id": d["id"], "source": "record",
                            "label": f"{d['title']} for {d['student_id']} in {d['module']}",
                            "title": d["title"], "student": d["student_id"],
                            "module": d["module"], "due_date": d["due_date"]})
        elif kind == "task":
            with db.conn() as c:
                rows = c.execute("SELECT * FROM tasks WHERE status NOT IN ('Resolved','Cancelled') "
                                 "ORDER BY created_at").fetchall()
            for r in rows:
                if role not in ("dean", "developer") and r["owner_role"] != role:
                    continue
                out.append({"kind": "task", "id": r["id"], "source": "record",
                            "label": r["title"], "title": r["title"],
                            "owner_role": r["owner_role"], "status": r["status"]})
        elif kind == "feedback":
            with db.conn() as c:
                rows = c.execute("SELECT * FROM feedback WHERE status='unreviewed' ORDER BY created_at").fetchall()
            for r in rows:
                out.append({"kind": "feedback", "id": r["id"], "source": "record",
                            "label": (r["text"] or "")[:80], "text": r["text"]})
        elif kind == "evidence_job":
            with db.conn() as c:
                rows = c.execute("SELECT * FROM evidence_jobs ORDER BY created_at").fetchall()
            for r in rows:
                stored = db.jload(r["pairs"], {})
                out.append({"kind": "evidence_job", "id": r["id"], "source": "record",
                            "label": f"Comparison {r['id']}", "status": r["status"],
                            "pairs_flagged": stored.get("pairs_flagged", len(stored.get("pairs", []))),
                            "pairs_checked": stored.get("pairs_checked")})
    except Exception:
        pass
    return out


def _candidates(kind: str, role: str, student_id: str | None,
                context: list[dict] | None) -> list[dict]:
    """What the thread shows first, then the record — de-duplicated."""
    seen, out = set(), []
    for item in (context or []):
        if item.get("kind") == kind and item.get("id") and item["id"] not in seen:
            seen.add(item["id"])
            out.append({**item, "source": "thread"})
    for item in _server_candidates(kind, role, student_id):
        if item["id"] not in seen:
            seen.add(item["id"])
            out.append(item)
    return out


def _filter(cands: list[dict], student: str | None = None,
            module: str | None = None, days: int | None = None) -> list[dict]:
    out = cands
    if student:
        narrowed = [c for c in out if c.get("student") == student]
        if narrowed:
            out = narrowed
    if module:
        narrowed = [c for c in out if c.get("module") == module]
        if narrowed:
            out = narrowed
    if days is not None:
        narrowed = [c for c in out if c.get("days") == days]
        if narrowed:
            out = narrowed
    return out


class _Clarify(Exception):
    def __init__(self, say: str, options: list[dict] | None = None):
        self.say, self.options = say, options or []


class _Refuse(Exception):
    def __init__(self, say: str):
        self.say = say


class _Fail(Exception):
    def __init__(self, say: str):
        self.say = say


def _pick(cands: list[dict], what: str, intent: dict,
          pinned_key: str) -> dict:
    """One candidate or a clarify turn — never a guess."""
    slots = intent["slots"]
    if slots.get(pinned_key):
        for c in cands:
            if c["id"] == slots[pinned_key]:
                return c
        raise _Fail(f"That {what} is no longer there — it may already have been dealt with. "
                    "Nothing was done.")
    if not cands:
        raise _Fail(f"I can't find {what} to act on. Nothing was done.")
    if len(cands) == 1:
        return cands[0]
    options = []
    for c in cands[:4]:
        options.append({"label": c.get("label") or c["id"],
                        "resume": {"action": intent["action"],
                                   "slots": {**slots, pinned_key: c["id"]},
                                   "utterance": intent.get("utterance", "")}})
    raise _Clarify(f"There is more than one {what} this could mean. Which one did you mean?",
                   options)


# -------------------------------------------------------------- authority

def _office_line() -> str:
    return ("That is not office work. The Dean's Assistant runs the Dean's office — the "
            "Dean's tasks, events, paperwork, and helping students find the right person — "
            "and never touches exams, deadlines, courses or academic decisions.")


def _authorise(intent: dict, role: str):
    """The truth table, applied to the speaker — before anything runs.
    Mirrors the endpoint gates exactly; execution below calls the same
    services/endpoints, so this is narration, never the only wall."""
    a = intent["action"]
    tm = {"teacher", "mentor"}
    if a in ("move_deadline", "create_deadline"):
        if role in tm:
            return
        if role == "student":
            raise _Refuse("Deadlines are your teacher's job — I can't move one for you. "
                          "What you can do is ask for more time: say \u201cI need three more "
                          "days for CS201\u201d and the ask goes through the real checks, "
                          "inside your department's limit.")
        if role == "dean":
            raise _Refuse("Deadlines belong to the teacher of each subject — even the Dean "
                          "does not move them. Your part is the department's limits: say "
                          "\u201cset the extra-time limit to five days\u201d and I will do that here.")
        if role == "assistant":
            raise _Refuse(_office_line())
        raise _Refuse("Moving deadlines is the teacher's own job — no other role does it, "
                      "not even from here.")
    if a == "record_note":
        if role in tm:
            return
        if role == "student":
            raise _Refuse("Notes and warnings on your record are written by your teacher or "
                          "your class mentor, in their own words — you cannot write one on "
                          "yourself. Everything recorded about you is on your own record, "
                          "for you to read.")
        if role == "dean":
            raise _Refuse("A note or warning on a student's record is written by the teacher "
                          "of the subject or the student's class mentor, in their own words "
                          "— not by the Dean.")
        if role == "assistant":
            raise _Refuse(_office_line())
        raise _Refuse("Notes on a student's record are a teacher's or mentor's own words — "
                      "no other role writes them.")
    if a == "answer_directive":
        if role in tm or role == "dean":
            return
        if role == "assistant":
            raise _Refuse(_office_line() + " A paused academic case waits for the mentor or "
                          "teacher the Dean named — never for the office.")
        raise _Refuse("A paused case waits for the person the Dean named — its mentor or "
                      "teacher — or for the Dean herself.")
    if a == "suggest_rule":
        if role in tm or role == "dean":
            return
        if role == "student":
            raise _Refuse("Rules are suggested by teachers and mentors and approved by the "
                          "Dean — students cannot suggest one. If an idea matters to you, "
                          "your class mentor is the person who can raise it.")
        if role == "assistant":
            raise _Refuse(_office_line())
        return
    if a == "decide_rule":
        if role == "dean":
            return
        raise _Refuse("Only the Dean decides a suggested rule. It stays on the Rule book "
                      "page, waiting for her word.")
    if a in ("issue_directive", "retire_directive"):
        if role == "dean":
            return
        if role == "assistant":
            raise _Refuse(_office_line())
        raise _Refuse("Stopping a decision with a direction is the Dean's call — she is "
                      "the top authority, and no one sits over her. What you can do is "
                      "challenge the decision: say \u201cchallenge it — because \u2026\u201d "
                      "and the checker reads the whole record and answers on the card.")
    if a == "challenge_decision":
        if role in tm or role in ("student", "dean"):
            return
        if role == "assistant":
            raise _Refuse(_office_line())
        return
    if a in ("add_course", "rename_course"):
        if role in CATALOGUE_WRITERS:
            return
        if role == "assistant":
            raise _Refuse("The course list is kept by the Dean, the teachers and the "
                          "mentors. The Dean's office can read it, but does not write it.")
        raise _Refuse("Courses are added and renamed by staff — the Dean, a teacher or a "
                      "mentor. A student cannot change the course list.")
    if a == "set_limit":
        if role == "dean":
            return
        raise _Refuse("The department's limits are the Dean's to set — they are the lines "
                      "every helper in the department must keep.")
    if a == "decide_contract":
        if role in tm or role == "dean":
            return
        if role == "assistant":
            raise _Refuse(_office_line() + " The final call on an academic case belongs to "
                          "the Dean or to a teacher or mentor.")
        raise _Refuse("The final call on a case like this belongs to the Dean, or to a "
                      "teacher or mentor — not to a student.")
    if a == "mark_feedback_read":
        if role in tm or role == "dean":
            return
        if role == "assistant":
            raise _Refuse(_office_line())
        return
    if a == "evidence_state":
        if role in tm or role in ("dean", "developer"):
            return
        if role == "student":
            raise _Refuse("Comparing students' work is a teacher's desk: a person looks at "
                          "the pair side by side and decides. Nothing about it is decided "
                          "by the system, and your own results live on your record.")
        if role == "assistant":
            raise _Refuse(_office_line())
        return
    # start_extension, create_task, complete_task: open to every role at
    # the endpoint; their scoping lives in resolution (a student extends
    # only themselves, tasks resolve inside the speaker's own world).


# ------------------------------------------------------------- the grammar
# Deterministic understanding: patterns + slot filling. Works with no
# AI key at all. Each matcher reads ONE segment of the message and
# returns an intent or None. Priority order matters: the matchers run
# in list order and the first hit wins.

def _seg_slots(seg: str, low: str) -> dict:
    return {"module": _course(seg), "student": _student(seg)}


def _m_rule_decide(seg, low, role):
    if "rule" not in low:
        return None
    no = re.search(r"\b(say no|reject|refuse|turn (it|the rule) down)\b", low)
    yes = re.search(r"\b(approve|accept|make it live|pass)\b", low)
    if not (no or yes):
        return None
    reason = None
    m = re.search(r"because\s+(.+)$", seg, re.I)
    if m:
        reason = m.group(1).strip(" .")
    return {"action": "decide_rule",
            "slots": {**_seg_slots(seg, low), "approve": bool(yes and not no),
                      "reason": reason, "keywords": low}}


def _m_directive_retire(seg, low, role):
    if not re.search(r"\b(direction|directive)\b", low):
        return None
    if not re.search(r"\b(retire|end|withdraw|stop following|take back|cancel)\b", low):
        return None
    return {"action": "retire_directive", "slots": _seg_slots(seg, low)}


def _m_directive_issue(seg, low, role):
    if not re.search(r"\b(stop|pause|hold|freeze)\b", low):
        return None
    if not re.search(r"\b(case|decision|it|this|that)\b", low):
        return None
    approver = "teacher" if re.search(r"\bteacher\b", low) else "mentor"
    direction = re.sub(r"^\s*(please\s+)?(stop|pause|hold|freeze)\s+(the\s+|this\s+|that\s+)?"
                       r"(case|decision)\s*[-—:,]?\s*", "", seg, flags=re.I).strip()
    if len(direction) < 4:
        direction = seg.strip()
    return {"action": "issue_directive",
            "slots": {**_seg_slots(seg, low), "direction": direction,
                      "needs_approval_from": approver, "days_hint": _days(low)}}


def _m_challenge(seg, low, role):
    if not re.search(r"\b(challenge|appeal|dispute)\b", low):
        return None
    if "rule" in low and "decision" not in low and "case" not in low:
        return None
    reason = None
    for pat in (r"because\s+(.+)$", r"[-—:]\s*(.+)$", r"\bfor\s+(.+)$"):
        m = re.search(pat, seg, re.I)
        if m and len(m.group(1).strip()) > 3:
            reason = m.group(1).strip(" .")
            break
    return {"action": "challenge_decision",
            "slots": {**_seg_slots(seg, low), "reason": reason, "days_hint": _days(low)}}


def _m_note(seg, low, role):
    hit = (re.search(r"\bmark (this|it|that) as\b", low)
           or re.search(r"\b(record|write|add|put|make)\b.{0,24}\b(final warning|warning|note)\b", low)
           or re.search(r"\b(final warning|warning|note) for s-\d{3}\b", low))
    if not hit:
        return None
    kind = "final warning" if "final warning" in low else \
        "warning" if re.search(r"\bwarning\b", low) else "note"
    text = None
    m = re.search(r"[:]\s*(.+)$", seg) or re.search(r"\bsaying\s+(.+)$", seg, re.I)
    if m and "warning" not in m.group(1).lower()[:20]:
        text = m.group(1).strip()
    return {"action": "record_note",
            "slots": {**_seg_slots(seg, low), "kind": kind, "text": text}}


def _m_feedback_read(seg, low, role):
    if "feedback" in low and re.search(r"\b(read|review|seen|checked)\b", low):
        return {"action": "mark_feedback_read", "slots": _seg_slots(seg, low)}
    if re.search(r"\bmark it (as )?read\b", low):
        return {"action": "mark_feedback_read", "slots": _seg_slots(seg, low)}
    return None


def _m_deadline(seg, low, role):
    if "deadline" not in low:
        return None
    new_date, shift = _date_slot(seg)
    if re.search(r"\b(set|add|create|new)\b.{0,18}\bdeadline\b", low) and \
            not re.search(r"\bfor s-\d{3}\b.{0,30}\bto\b", low):
        title = None
        m = re.search(r"(?:called|titled)\s+\"?([^\".;]+)\"?", seg, re.I)
        if m:
            title = m.group(1).strip()
        return {"action": "create_deadline",
                "slots": {**_seg_slots(seg, low), "title": title,
                          "new_date": new_date, "shift_days": shift}}
    if re.search(r"\b(move|change|shift|push|bring|set)\b", low) or new_date or shift:
        return {"action": "move_deadline",
                "slots": {**_seg_slots(seg, low), "new_date": new_date,
                          "shift_days": shift}}
    return None


def _m_extension(seg, low, role):
    days = _days(low)
    if re.search(r"\b(more time|extra time|extension)\b", low) or \
            (days and re.search(r"\b(more days|extra days)\b", low)) or \
            re.search(r"\bextend\b", low):
        return {"action": "start_extension",
                "slots": {**_seg_slots(seg, low), "days": days}}
    return None


def _m_rule_suggest(seg, low, role):
    m = re.search(r"\b(?:suggest|propose|add|make|create|new)\s+(?:a\s+)?rule\b\s*[:\-—]?\s*(.*)$",
                  seg, re.I)
    if m:
        text = (m.group(1) or seg).strip() or seg.strip()
        own = bool(re.search(r"\b(my|own)\s+(subject|course|class)\b", low))
        return {"action": "suggest_rule",
                "slots": {**_seg_slots(seg, low), "text": text,
                          "scope": "own" if own else "department"}}
    # A bare limit sentence can BE the suggestion ("don't give more than
    # three extra days") — only when the compiler can read a number in
    # it and it is spoken as an instruction, never as a question.
    if role in ("teacher", "mentor", "dean") and not low.rstrip().endswith("?"):
        if re.match(r"^\s*(don'?t|do not|no more than|at most|never|always|limit|cap)\b", low) \
                or re.search(r"\bshould\b", low):
            found = policy_compiler.understand(seg)
            if found["rules"] and not found["contradictions"]:
                own = bool(re.search(r"\b(my|own)\s+(subject|course|class)\b", low))
                return {"action": "suggest_rule",
                        "slots": {**_seg_slots(seg, low), "text": seg.strip(),
                                  "scope": "own" if own else "department"}}
    return None


def _m_course(seg, low, role):
    m = re.search(r"\brename\s+([A-Za-z]{2,4}\s?\d{3,4})\s+to\s+(.+)$", seg, re.I)
    if m:
        return {"action": "rename_course",
                "slots": {"module": (m.group(1).replace(" ", "")).upper(),
                          "name": m.group(2).strip(" .\"")}}
    if re.search(r"\b(add|create|new)\b.{0,14}\b(course|subject|module)\b", low):
        code = _course(seg)
        name = None
        m = re.search(r"(?:called|named)\s+\"?([^\".;]+)\"?", seg, re.I)
        if m:
            name = m.group(1).strip()
        elif code:
            rest = re.sub(r"\b(add|create|new)\b.{0,14}\b(course|subject|module)\b", "", seg, flags=re.I)
            rest = rest.replace(code, "").replace(code.lower(), "").strip(" :—-\"")
            if len(rest) > 2:
                name = rest
        return {"action": "add_course", "slots": {"module": code, "name": name}}
    return None


def _m_limit(seg, low, role):
    if not re.search(r"\b(limit|cap|ceiling)\b", low) and "extra time" not in low \
            and "extra days" not in low:
        return None
    if not re.search(r"\b(set|change|make|lower|raise|put)\b", low):
        return None
    value = _num(low)
    if value is None:
        return None
    if re.search(r"\b(weeks?|stay)\b", low) and "helper" in low:
        key = "ta_max_weeks"
    elif "teaching assistant" in low:
        key = "ta_budget_cap"
    elif re.search(r"\b(extra|extension)\b", low) or "deadline" in low:
        key = "max_extension_days"
    else:
        return None
    return {"action": "set_limit", "slots": {"key": key, "value": value}}


def _m_task(seg, low, role):
    if re.search(r"\b(mark|finish|complete|close|done)\b", low) and "task" in low:
        return {"action": "complete_task", "slots": {**_seg_slots(seg, low), "keywords": low}}
    if re.search(r"\b(add|create|make|new)\b.{0,12}\btask\b", low):
        title = None
        m = re.search(r"task\b\s*[:\-—]?\s*(?:to\s+)?(.+)$", seg, re.I)
        if m:
            title = m.group(1).strip(" .")
        owner = role
        if "for the assistant" in low or "for the dean's assistant" in low:
            owner = "assistant"
        elif "for the dean" in low:
            owner = "dean"
        return {"action": "create_task", "slots": {"title": title, "owner_role": owner}}
    if re.search(r"\bthe\s+\w+\s+task\s+is\s+done\b", low) or low.rstrip().endswith("task is done"):
        return {"action": "complete_task", "slots": {**_seg_slots(seg, low), "keywords": low}}
    return None


def _m_evidence(seg, low, role):
    if not re.search(r"\b(evidence|check work|compar\w+|look alike|look-alike|similar work|copied|pair)\b", low):
        return None
    return {"action": "evidence_state",
            "slots": {**_seg_slots(seg, low),
                      "compare": bool(re.search(r"\bcompare\b", low)
                                      and not re.search(r"\b(how|what|status|find|found|say)\b", low))}}


def _m_case_answer(seg, low, role):
    no = re.search(r"\b(say no|turn (it|this|the case|the decision) down|decline|do not approve)\b", low)
    yes = re.search(r"\b(approve|accept|let it rest|say yes)\b", low)
    if not (yes or no):
        return None
    if not re.search(r"\b(case|decision|paused|escalated|final call|it|this)\b", low):
        return None
    # Which pool: a paused case (a Dean's direction waits) first; an
    # escalated case needing the final human call is the other pool.
    # The intent is resolved against both at resolve time.
    return {"action": "answer_directive",
            "slots": {**_seg_slots(seg, low), "approve": bool(yes and not no),
                      "days_hint": _days(low), "escalated": "escalated" in low
                      or "final call" in low}}


_MATCHERS = [_m_rule_decide, _m_directive_retire, _m_directive_issue,
             _m_challenge, _m_note, _m_feedback_read, _m_deadline,
             _m_extension, _m_rule_suggest, _m_course, _m_limit,
             _m_task, _m_evidence, _m_case_answer]

_QUESTION_START = re.compile(
    r"^\s*(who|what|when|where|why|how|which|can|could|do|does|did|is|are|was|were|"
    r"show|tell|list|give me a|check)\b")


def _split(text: str) -> list[str]:
    parts = [text.strip()]
    for pat in (r"\s+and also\s+", r"(?<=\?)\s+", r";\s*",
                r",\s*(?=(?:please\s+)?(?:change|move|mark|record|approve|say no|set|add|give|ask|stop|pause|create|make|retire|challenge|rename|finish|complete)\b)"):
        parts = [q for p in parts for q in re.split(pat, p, flags=re.I)]
    return [p.strip(" ,") for p in parts if p.strip(" ,")]


def _match_segment(seg: str, role: str) -> dict | None:
    low = " " + seg.lower() + " "
    for matcher in _MATCHERS:
        try:
            intent = matcher(seg, low, role)
        except Exception:
            intent = None
        if intent:
            intent.setdefault("slots", {})
            intent["segment"] = seg
            return intent
    return None


# ------------------------------------------------------- LLM interpretation
# Advisory only: the model may PROPOSE {action, slots}; the proposal
# then walks the exact same resolve/authorise/confirm path as a
# deterministic reading. With no key (the local provider) there is no
# interpretation at all — the deterministic grammar is the floor.

_LLM_ACTIONS = {"move_deadline", "record_note", "start_extension",
                "answer_directive", "suggest_rule", "issue_directive",
                "challenge_decision", "set_limit", "create_task",
                "decide_rule"}

_LLM_SYSTEM = """You are the understanding step of ZeroTape, a university admin assistant. A person is speaking to ZeroTape in a conversation. If their message is an ORDER to do one of the listed actions, answer with ONLY a JSON object: {"action": <name>, "slots": {...}}. If it is a question, small talk, or you are not sure it is an order, answer with {"action": null}.

Actions and the slots each may carry (use only these slot names):
- move_deadline: {student, module, shift_days or new_date ("YYYY-MM-DD")}
- record_note: {student, module, kind: "note" | "warning" | "final warning", text}
- start_extension: {student, module, days}
- answer_directive: {approve: true or false}
- suggest_rule: {text — the rule in the person's own words}
- issue_directive: {direction, needs_approval_from: "mentor" or "teacher"}
- challenge_decision: {reason}
- set_limit: {key: "max_extension_days" | "ta_budget_cap" | "ta_max_weeks", value}
- create_task: {title}
- decide_rule: {approve: true or false}

Never invent student ids or course codes: use only ones that appear in the message or in the CONTEXT list. Student ids look like s-003; course codes look like CS201."""


def _interpret_llm(text: str, role: str, context: list[dict] | None) -> dict | None:
    provider = ai_provider.get_provider()
    if getattr(provider, "name", "") == "local_deterministic":
        return None
    ctx_lines = []
    for item in (context or [])[:12]:
        ctx_lines.append(f"- {item.get('kind')}: {item.get('label') or item.get('id')}")
    ctx = "\n".join(ctx_lines) or "(nothing special on screen)"
    try:
        raw = provider.chat(_LLM_SYSTEM,
                            f"The speaker's role: {role}.\nCONTEXT (what is on their screen):\n{ctx}\n\nMESSAGE: {text}")
    except (ProviderError, Exception):
        return None
    if not raw:
        return None
    m = re.search(r"\{.*\}", raw, re.S)
    if not m:
        return None
    try:
        parsed = json.loads(m.group(0))
    except Exception:
        return None
    action = parsed.get("action")
    if action not in _LLM_ACTIONS:
        return None
    slots = parsed.get("slots") or {}
    if not isinstance(slots, dict):
        return None
    allowed = {"student", "module", "days", "shift_days", "new_date", "kind", "text",
               "approve", "direction", "needs_approval_from", "reason", "key", "value",
               "title", "scope"}
    clean = {k: v for k, v in slots.items() if k in allowed}
    if isinstance(clean.get("module"), str):
        clean["module"] = clean["module"].replace(" ", "").upper()
    return {"action": action, "slots": clean, "segment": text, "interpreted": True}


# -------------------------------------------------------------- resolution
# Resolve an intent's references against the thread context and the
# record. Returns (action, slots) — the action can switch (a paused
# case that turns out to be an escalated case needing the final call).
# Raises _Clarify / _Refuse / _Fail — never guesses.

def _pool_students(role, student_id, context) -> list[str]:
    """Students named by the THREAD itself — never the whole record.
    "The student" means the student of the case on the screen; pulling
    every student in the system into the pool would make the centre ask
    a pointless question (or worse, guess)."""
    out = []
    for item in (context or []):
        if item.get("kind") in ("contract", "deadline") and item.get("student"):
            if item["student"] not in out:
                out.append(item["student"])
    return out


def _best_by_words(cands: list[dict], segment: str, field: str) -> list[dict]:
    """Narrow candidates by how much of the speaker's wording they
    share. A unique best match wins; a tie stays tied (the caller then
    asks) — closeness is evidence, never a guess."""
    words = {w for w in re.findall(r"[a-z]{4,}", (segment or "").lower())}
    if not words or not cands:
        return cands
    scored = [(len(words & set(re.findall(r"[a-z]{4,}", (c.get(field) or "").lower()))), c)
              for c in cands]
    best = max(score for score, _ in scored)
    if best == 0:
        return cands
    return [c for score, c in scored if score == best]


def _clarify_student(intent: dict, students: list[str], say: str):
    options = [{"label": f"For {s}",
                "resume": {"action": intent["action"],
                           "slots": {**intent["slots"], "student": s},
                           "utterance": intent.get("utterance", "")}}
               for s in students[:4]]
    raise _Clarify(say, options)


def _pick_deadline(intent, role, student_id, context) -> dict:
    s = intent["slots"]
    cands = _candidates("deadline", role, student_id, context)
    if s.get("deadline_id"):
        return _pick(cands, "deadline", intent, "deadline_id")
    cands = _filter(cands, s.get("student"), s.get("module"))
    if len(cands) > 1:
        # A case on the screen names its student and course — the
        # deadline of THAT case is what "the deadline" means here.
        for c in _candidates("contract", role, student_id, context):
            if c.get("student") and c.get("module"):
                narrowed = [d for d in cands
                            if d["student"] == c["student"] and d["module"] == c["module"]]
                if narrowed:
                    cands = narrowed
                    break
    if len(cands) > 1:
        pairs = {(d["student"], d["module"]) for d in cands}
        if len(pairs) == 1:
            today = date.today().isoformat()
            upcoming = [d for d in cands if (d.get("due_date") or "") >= today]
            return sorted(upcoming or cands, key=lambda d: d.get("due_date") or "")[0]
    return _pick(cands, "deadline", intent, "deadline_id")


def _prepare(intent, role, student_id, context):
    a, s = intent["action"], dict(intent["slots"])

    if a == "move_deadline":
        if not s.get("new_date") and not s.get("shift_days"):
            raise _Clarify("To when? Say the new date, or how many days later — for "
                           "example: \u201cmove the CS201 deadline to Friday\u201d or "
                           "\u201cmove it three days later\u201d.")
        d = _pick_deadline(intent, role, student_id, context)
        old = d["due_date"]
        if s.get("deadline_id") and s.get("old_due") and s["old_due"] != old:
            raise _Fail(f"That deadline has moved since you asked — it is now due "
                        f"{_dw(old)}. Nothing was done; ask me again and I will work "
                        "from the date as it stands.")
        new = s.get("new_date") or (date.fromisoformat(old)
                                    + timedelta(days=int(s["shift_days"]))).isoformat()
        if new == old:
            raise _Fail(f"That deadline is already on {_dw(old)} — nothing to move.")
        return a, {**s, "deadline_id": d["id"], "title": d.get("title") or d.get("label"),
                   "student": d["student"], "module": d["module"],
                   "old_due": old, "new_due": new}

    if a == "create_deadline":
        if not s.get("student") or not s.get("module"):
            raise _Clarify("For which student, in which course? Say it like: \u201cset a "
                           "deadline for s-003 in CS201 called Lab Report, due 2026-12-01\u201d.")
        if not s.get("title"):
            raise _Clarify("What is the deadline called? Say it like: \u201cset a deadline "
                           "for s-003 in CS201 called Lab Report, due 2026-12-01\u201d.")
        if not s.get("new_date"):
            raise _Clarify("When is it due? Give the date — for example \u201cdue 2026-12-01\u201d.")
        return a, s

    if a == "record_note":
        kind = s.get("kind") or "note"
        if not s.get("student"):
            students = _pool_students(role, student_id, context)
            if len(students) == 1:
                s["student"] = students[0]
            elif len(students) > 1:
                _clarify_student(intent, students,
                                 "Which student's record should it go on?")
            else:
                raise _Fail("Tell me which student — say their id, like s-003 — and I "
                            "will record it on their record.")
        if not s.get("module"):
            hit = next((c for c in (context or [])
                        if c.get("kind") in ("contract", "deadline")
                        and c.get("student") == s["student"] and c.get("module")), None)
            if hit:
                s["module"] = hit["module"]
        if not s.get("text"):
            if kind == "note":
                raise _Clarify("What should the note say? Say it like: \u201crecord a note "
                               "for s-003: your words here\u201d.")
            s["text"] = (f"Marked as a {kind} in the conversation by the "
                         f"{ROLE_LABELS[role]}.")
        return a, {**s, "kind": kind}

    if a == "start_extension":
        if role == "student":
            own = student_id or ask_service._resolve_student_id(None)
            if s.get("student") and s["student"] != own:
                raise _Refuse("You can only ask for more time for yourself. For your own "
                              "work, say \u201cI need three more days for CS201\u201d and "
                              "the ask goes through the real checks.")
            s["student"] = own
        if not s.get("student"):
            students = _pool_students(role, student_id, context)
            if len(students) == 1:
                s["student"] = students[0]
            elif len(students) > 1:
                _clarify_student(intent, students, "More time for which student?")
            else:
                raise _Clarify("More time for which student? Say their id — like s-003.")
        if not s.get("module"):
            mods = []
            for d in _candidates("deadline", role, student_id, context):
                if d.get("student") == s["student"] and d.get("module") not in mods:
                    mods.append(d["module"])
            if len(mods) == 1:
                s["module"] = mods[0]
            elif len(mods) > 1:
                options = [{"label": f"In {m}",
                            "resume": {"action": a, "slots": {**s, "module": m},
                                       "utterance": intent.get("utterance", "")}}
                           for m in mods[:4]]
                raise _Clarify(f"More time in which course for {s['student']}?", options)
            else:
                raise _Clarify("In which course? Say its code — like CS201.")
        if not s.get("days"):
            options = [{"label": f"{n} more days",
                        "resume": {"action": a, "slots": {**s, "days": n},
                                   "utterance": intent.get("utterance", "")}}
                       for n in (3, 5, 7)]
            raise _Clarify(f"How many more days for {s['student']} in {s['module']}?", options)
        return a, s

    if a == "answer_directive":
        cands = _candidates("directive", role, student_id, context)
        cands = [c for c in cands if role == "dean" or c.get("needs_approval_from") == role]
        cands = _filter(cands, s.get("student"), s.get("module"), s.get("days_hint"))
        if cands:
            d = _pick(cands, "paused case", intent, "directive_id")
            return a, {**s, "directive_id": d["id"], "label": d.get("label"),
                       "direction": d.get("direction")}
        esc = [c for c in _candidates("contract", role, student_id, context)
               if c.get("status") == "ESCALATED"]
        esc = _filter(esc, s.get("student"), s.get("module"), s.get("days_hint"))
        if esc:
            c = _pick(esc, "case waiting for the final call",
                      {**intent, "action": "decide_contract"}, "contract_id")
            return "decide_contract", {**s, "contract_id": c["id"],
                                       "decision": "approve" if s.get("approve") else "reject",
                                       "label": c.get("label")}
        raise _Fail("There is no paused case waiting for your answer right now — "
                    "nothing was done.")

    if a == "decide_contract":
        cands = [c for c in _candidates("contract", role, student_id, context)
                 if c.get("status") == "ESCALATED"]
        if s.get("contract_id"):
            hit = next((c for c in cands if c["id"] == s["contract_id"]), None)
            if not hit:
                raise _Fail("That case is no longer waiting for the final call — "
                            "nothing was done.")
            return a, {**s, "label": hit.get("label")}
        cands = _filter(cands, s.get("student"), s.get("module"))
        c = _pick(cands, "case waiting for the final call", intent, "contract_id")
        return a, {**s, "contract_id": c["id"], "label": c.get("label")}

    if a == "mark_feedback_read":
        cands = _candidates("feedback", role, student_id, context)
        if s.get("feedback_id"):
            return a, s
        cands = _best_by_words(cands, intent.get("segment", ""), "text")
        f = _pick(cands, "piece of unread feedback", intent, "feedback_id")
        return a, {**s, "feedback_id": f["id"], "label": f.get("label")}

    if a == "suggest_rule":
        if not (s.get("text") or "").strip():
            raise _Clarify("What is the rule, in your words? Say it like: \u201csuggest a "
                           "rule: do not give more than three extra days\u201d.")
        if s.get("scope") == "own" and not s.get("module"):
            s["scope"] = "department"
        return a, s

    if a == "decide_rule":
        cands = _candidates("rule", role, student_id, context)
        if not s.get("proposal_id"):
            words = {w for w in re.findall(r"[a-z]{4,}", intent.get("segment", "").lower())}
            narrowed = [c for c in cands
                        if words & set(re.findall(r"[a-z]{4,}", (c.get("text") or "").lower()))]
            if narrowed:
                cands = narrowed
        p = _pick(cands, "suggested rule waiting for the Dean", intent, "proposal_id")
        if not s.get("approve") and not (s.get("reason") or "").strip():
            raise _Clarify("Saying no needs a reason the suggester can read. Say it like: "
                           "\u201csay no to the rule — because it would clash with the "
                           "lab timetable\u201d.")
        full = next((x for x in rules_service.list_proposals("dean")
                     if x["id"] == p["id"]), None)
        return a, {**s, "proposal_id": p["id"], "text": p.get("text") or p.get("label"),
                   "mapped": (full or {}).get("mapped_rule")}

    if a == "issue_directive":
        decided = {"COMMITTED", "REJECTED", "ESCALATED"}
        cands = [c for c in _candidates("contract", role, student_id, context)
                 if c.get("status") in decided]
        cands = _filter(cands, s.get("student"), s.get("module"), s.get("days_hint"))
        c = _pick(cands, "decided case", intent, "contract_id")
        existing = directives_service.for_contract(c["id"])
        if existing and existing["status"] == "open":
            raise _Fail("That case is already paused by a direction and is waiting for "
                        "its answer — it cannot be stopped twice.")
        return a, {**s, "contract_id": c["id"], "label": c.get("label")}

    if a == "retire_directive":
        all_dirs = directives_service.list_directives()
        cands = []
        for d in all_dirs:
            if d["kind"] == "direct" and not d["retired"]:
                case = d.get("case") or {}
                cands.append({"kind": "directive", "id": d["id"],
                              "label": f"\u201c{d['direction']}\u201d — on {_case_words(case.get('action', ''), case.get('params'))}",
                              "student": (case.get("params") or {}).get("student"),
                              "module": (case.get("params") or {}).get("module"),
                              "direction": d["direction"]})
        cands = _filter(cands, s.get("student"), s.get("module"))
        d = _pick(cands, "standing direction", intent, "directive_id")
        return a, {**s, "directive_id": d["id"], "direction": d.get("direction")}

    if a == "challenge_decision":
        if not (s.get("reason") or "").strip():
            raise _Clarify("What looks wrong about it? Say it like: \u201cchallenge it — "
                           "because the votes were counted before the mentor had spoken\u201d.")
        decided = {"COMMITTED", "REJECTED", "ESCALATED"}
        cands = [c for c in _candidates("contract", role, student_id, context)
                 if c.get("status") in decided]
        cands = _filter(cands, s.get("student"), s.get("module"), s.get("days_hint"))
        c = _pick(cands, "decided case", intent, "contract_id")
        return a, {**s, "contract_id": c["id"], "label": c.get("label")}

    if a == "add_course":
        if not s.get("module"):
            raise _Clarify("What is the new course's code — like CS305?")
        if not s.get("name"):
            raise _Clarify(f"What is {s['module']} called? Say it like: \u201cadd course "
                           f"{s['module']} called Databases\u201d.")
        return a, s

    if a == "set_limit":
        current = departments_service.policy_value(
            departments_service.DEPARTMENT_ONE_ID, s["key"])
        return a, {**s, "current": current}

    if a == "create_task":
        if not (s.get("title") or "").strip():
            raise _Clarify("What is the task? Say it like: \u201cadd a task: print the "
                           "Dean's briefing pack\u201d.")
        return a, s

    if a == "complete_task":
        cands = _candidates("task", role, student_id, context)
        if not s.get("task_id"):
            cands = _best_by_words(cands, intent.get("segment", ""), "title")
        t = _pick(cands, "open task", intent, "task_id")
        return a, {**s, "task_id": t["id"], "title": t.get("title") or t.get("label"),
                   "status": t.get("status")}

    return a, s  # rename_course, evidence_state: slots are already complete


def _needs_confirm(action: str, slots: dict) -> bool:
    if action == "record_note":
        return slots.get("kind") in ("warning", "final warning")
    return action in CONFIRM_ACTIONS


def _understood_words(mapped: dict | None) -> str:
    if not mapped:
        return ""
    bits = [f"{RULE_KEY_WORDS.get(k, k.replace('_', ' '))} — {v}"
            for k, v in mapped.items()]
    return " Understood as: " + "; ".join(bits) + "."


def _confirm_say(action: str, s: dict) -> str:
    if action == "move_deadline":
        return (f"Move {s['title']} for {s['student']} in {s['module']} — due "
                f"{_dw(s['old_due'])}, to {_dw(s['new_due'])}?")
    if action == "create_deadline":
        return (f"Set a new deadline — {s['title']} for {s['student']} in {s['module']}, "
                f"due {_dw(s['new_date'])}?")
    if action == "record_note":
        where = f" for {s['module']}" if s.get("module") else ""
        return (f"Record a {s['kind']} on {s['student']}'s record{where}? The words on "
                f"the record will be: \u201c{s['text']}\u201d The student will see it on "
                "their own record. It changes no mark by itself.")
    if action == "answer_directive":
        if s.get("approve"):
            return (f"Approve the paused case — {s['label']}? It will rest exactly as it "
                    "was decided, and the pause will be over.")
        return (f"Say no to the paused case — {s['label']}? That one case will be turned "
                "down. No other case changes.")
    if action == "decide_contract":
        word = "approve it, so it rests as approved" if s.get("decision") == "approve" \
            else "turn it down"
        return f"Make the final call on {s['label']} — {word}?"
    if action == "decide_rule":
        if s.get("approve"):
            return (f"Approve this suggested rule and make it live: \u201c{s['text']}\u201d"
                    + _understood_words(s.get("mapped")))
        return (f"Say no to this suggested rule: \u201c{s['text']}\u201d — with your "
                f"reason: \u201c{s.get('reason')}\u201d The suggester will read the reason.")
    if action == "issue_directive":
        return (f"Stop this decision — {s['label']} — and direct it? Your direction: "
                f"\u201c{s['direction']}\u201d. The case freezes at once and waits for "
                f"the {s['needs_approval_from']}'s answer. It changes this one case only.")
    if action == "set_limit":
        now = f" It is {s['current']} now." if s.get("current") is not None else ""
        return (f"Set the department's limit — {LIMIT_WORDS[s['key']]} — to "
                f"{s['value']}?{now} Every helper in the department keeps to the new "
                "line from now on.")
    return "Shall I do that?"


# -------------------------------------------------------------- execution
# Every executor calls the SAME service function or endpoint function
# the buttons call. HTTPExceptions from those paths become honest
# failure turns — the centre never papers over a refusal from below.

def _main():
    from .. import main as m  # deferred: main imports the services
    return m


def _exec(action: str, s: dict, role: str, student_id: str | None):
    """Returns (say, link) — link is a frontend view key or None."""
    if action == "move_deadline":
        out = deadlines_service.move_deadline(s["deadline_id"], s["new_due"], role)
        return (f"Done. {out['title']} for {out['student_id']} in {out['module']} now "
                f"falls on {_dw(out['due_date'])} — it was {_dw(out['old_due_date'])}. "
                "The change is on the record, with its receipt.", "deadlines")

    if action == "create_deadline":
        out = deadlines_service.create_deadline(s["student"], s["module"], s["title"],
                                                s["new_date"], 0, role)
        return (f"Done. {out['title']} for {out['student_id']} in {out['module']} is set, "
                f"due {_dw(out['due_date'])}.", "deadlines")

    if action == "record_note":
        m = _main()
        note = m.student_note_create(
            s["student"],
            m.NoteIn(kind=s["kind"], text=s["text"], module=s.get("module")),
            x_zt_role=role)
        where = f" in {s['module']}" if s.get("module") else ""
        return (f"Done. A {s['kind']} is on {s['student']}'s record{where}: "
                f"\u201c{note['text']}\u201d It is written in the proof chain, and the "
                "student can read it on their own record. It changes no mark by itself.",
                "students")

    if action == "start_extension":
        agent = AGENT_FOR_ROLE.get(role, "Mentor")
        result = negotiation_service.run_negotiation(
            agent, "request_extension",
            {"student": s["student"], "module": s["module"], "days": int(s["days"])},
            f"Asked in the conversation by the {ROLE_LABELS[role].lower()}.")
        status = result["status"]
        if status == "COMMITTED":
            moved = deadlines_service.apply_extension_shift(result)
            tail = (f" The real deadline moved with it — {moved['title']} is now due "
                    f"{_dw(moved['due_date'])}." if moved else "")
            return (f"Done — the ask was approved. {s['student']} gets {s['days']} more "
                    f"days for {s['module']}.{tail}", "home")
        if status == "REJECTED":
            return (f"The ask was made and the answer is no: {s['student']} does not get "
                    f"{s['days']} more days for {s['module']} — the reasons are on the "
                    "case card, in plain words.", "home")
        owner = departments_service.escalation_owner(result.get("params") or {})
        return (f"The ask is in and being weighed. If the helpers cannot settle it, it "
                f"goes to {owner.get('label') or 'the named person'} for the final call — "
                "you will see the outcome on the case card.", "home")

    if action == "answer_directive":
        directives_service.answer(s["directive_id"], bool(s.get("approve")),
                                  ROLE_LABELS[role])
        if s.get("approve"):
            return (f"Done. The paused case — {s['label']} — rests as it was decided. "
                    "The Dean's pause is over, and your answer is on the record.", "home")
        return (f"Done. The paused case — {s['label']} — is turned down, on the Dean's "
                "direction and your answer. Only this one case changed.", "home")

    if action == "decide_contract":
        m = _main()
        human = "approve" if s.get("decision") == "approve" else "reject"
        out = m.decide(s["contract_id"],
                       m.Decision(decision=human, by=ROLE_LABELS[role]),
                       x_zt_role=role)
        word = "approved — it rests" if human == "approve" else "turned down"
        return (f"Done. The final call is made: {s['label']} is {word}. "
                f"The case now stands as {status_word(out['status'])}.", "home")

    if action == "mark_feedback_read":
        m = _main()
        m.review_feedback(s["feedback_id"],
                          m.ReviewIn(reviewer=ROLE_LABELS[role],
                                     disposition="read_and_noted"),
                          x_zt_role=role)
        return ("Done. That feedback is marked as read. Checking feedback does not "
                "change the helpers on its own — it is on the record for a future "
                "agreed change.", "home")

    if action == "suggest_rule":
        out = rules_service.propose(s["text"], ROLE_LABELS[role], role,
                                    scope=s.get("scope") or "department",
                                    module=s.get("module"))
        p = out["proposal"]
        understood = _understood_words(out.get("understood"))
        if p["status"] == "active-by-dean":
            return (f"Done — and as the Dean's own rule it is live at once: "
                    f"\u201c{p['text']}\u201d{understood} {p.get('scope_note') or ''}".strip(),
                    "rules")
        if p["status"] == "active-by-teacher":
            return (f"Done — this is your own subject's rule, inside your department's "
                    f"limit, so it is live at once for {p.get('module')}: "
                    f"\u201c{p['text']}\u201d{understood}", "rules")
        if out.get("understood_nothing"):
            return (f"Filed for the Dean: \u201c{p['text']}\u201d I could not turn those "
                    "words into a numbered limit, so it goes to the Dean as a note in "
                    "your own words — nothing is enforced from it until a person acts. "
                    "The Dean decides it on the Rule book page.", "rules")
        return (f"Filed for the Dean: \u201c{p['text']}\u201d{understood} It becomes a "
                "live rule only when the Dean approves it — until then it waits on the "
                "Rule book page.", "rules")

    if action == "decide_rule":
        out = rules_service.decide(s["proposal_id"], bool(s.get("approve")),
                                   s.get("reason") or "", "dean")
        if out["status"] == "approved":
            ver = f" It is now part of the live rules (version {out['policy_version']})." \
                if out.get("policy_version") else ""
            return (f"Done. The rule is approved and live: \u201c{out['text']}\u201d{ver}",
                    "rules")
        return (f"Done. The rule is turned down: \u201c{out['text']}\u201d Your reason "
                f"is on the record for the suggester: \u201c{out.get('decision_reason')}\u201d",
                "rules")

    if action == "issue_directive":
        contract = negotiation_service.get(s["contract_id"])
        if not contract:
            raise _Fail("That case is no longer there — nothing was stopped.")
        directives_service.issue(contract, s["direction"], s["needs_approval_from"], "dean")
        return (f"Done. The decision is stopped: {s['label']}. Your direction — "
                f"\u201c{s['direction']}\u201d — is on the case card, and it waits for "
                f"the {s['needs_approval_from']} to answer for this one case only.", "home")

    if action == "retire_directive":
        directives_service.retire(s["directive_id"], "dean")
        return (f"Done. The standing direction \u201c{s.get('direction')}\u201d is "
                "retired — the helpers will no longer follow it for new cases. Cases "
                "already paused by it keep waiting for their answer.", "rules")

    if action == "challenge_decision":
        m = _main()
        body = m.Appeal(by=ROLE_LABELS[role], reason=s["reason"])
        out = m.appeal(s["contract_id"], body, x_zt_role=role)
        if role == "dean":
            return ("Done. Your challenge is on the record and the case was read again; "
                    "the answer stands on the case card.", "home")
        return ("Done. Your challenge is filed — the checker reads the whole record and "
                "answers on the case card, in plain words, with what was learned.", "home")

    if action == "add_course":
        m = _main()
        out = m.create_module(m.ModuleIn(code=s["module"], name=s["name"]),
                              x_zt_role=role)
        return (f"Done. {out['id']} — {out['name']} — is on the course list now.",
                "courses")

    if action == "rename_course":
        m = _main()
        out = m.update_module(s["module"], m.ModulePatch(name=s["name"]),
                              x_zt_role=role)
        return (f"Done. {s['module']} is now called \u201c{out['name']}\u201d. "
                "The code stays the same — students and deadlines still point at it.",
                "courses")

    if action == "set_limit":
        m = _main()
        m.department_policy_set(departments_service.DEPARTMENT_ONE_ID,
                                m.CeilingsIn(ceilings={s["key"]: s["value"]}),
                                x_zt_role="dean")
        return (f"Done. The department's limit — {LIMIT_WORDS[s['key']]} — is now "
                f"{s['value']}. Every helper in the department keeps to the new line "
                "from now on.", "setup")

    if action == "create_task":
        m = _main()
        out = m.create_task(m.TaskIn(title=s["title"],
                                     owner_role=s.get("owner_role") or role),
                            x_zt_role=role)
        whose = "your" if out["owner_role"] == role else \
            f"the {ROLE_LABELS.get(out['owner_role'], out['owner_role'])}'s"
        return (f"Done. The task is on {whose} list: \u201c{out['title']}\u201d", "tasks")

    if action == "complete_task":
        m = _main()
        flow = m.TASK_FLOW
        current = s.get("status") or "New"
        if current == "Resolved":
            return (f"\u201c{s['title']}\u201d is already finished — nothing to do.", "tasks")
        # Walk the legal path to Resolved, one honest step at a time.
        from collections import deque
        prev, queue = {current: None}, deque([current])
        while queue and "Resolved" not in prev:
            node = queue.popleft()
            for nxt in sorted(flow.get(node, ())):
                if nxt not in prev:
                    prev[nxt] = node
                    queue.append(nxt)
        if "Resolved" not in prev:
            raise _Fail(f"\u201c{s['title']}\u201d cannot be finished from where it "
                        f"stands ({current}) — its path is blocked. Open the task to see why.")
        path, node = [], "Resolved"
        while node != current:
            path.append(node)
            node = prev[node]
        for step_state in reversed(path):
            m.transition_task(s["task_id"], m.Transition(to=step_state, by=ROLE_LABELS[role]),
                              x_zt_role=role)
        return (f"Done. \u201c{s['title']}\u201d is finished and marked resolved.", "tasks")

    if action == "evidence_state":
        jobs = _server_candidates("evidence_job", role, student_id)
        if s.get("compare"):
            if not jobs:
                return ("There are no comparisons yet. Files are added on the Check work "
                        "page — that is where the work is uploaded and compared; I can "
                        "read you any result from here once it exists.", "evidence")
            latest = jobs[-1]
            return (f"The newest comparison is {latest['status']}. Files themselves are "
                    "added on the Check work page — that is where work is uploaded; from "
                    "here I can tell you any result in words.", "evidence")
        if not jobs:
            return ("No work has been compared yet. When a teacher adds files on the "
                    "Check work page, the pairs appear there — and I can read any "
                    "result to you here, in words.", "evidence")
        open_jobs = [j for j in jobs if j["status"] not in ("done", "complete", "completed")]
        lines = [f"There are {len(jobs)} comparisons on record."]
        flagged = sum(int(j.get("pairs_flagged") or 0) for j in jobs)
        lines.append(f"Across them, {flagged} pair{'s' if flagged != 1 else ''} crossed "
                     "the line and wait for a person's eyes.")
        if open_jobs:
            lines.append(f"{len(open_jobs)} are still running.")
        latest = jobs[-1]
        if latest.get("pairs_flagged"):
            m = _main()
            report = m.evidence_report(latest["id"], x_zt_role=role)
            step = report.get("suggested_next_step")
            if step:
                lines.append(f"For the newest one, the suggested next step is: {step}")
        lines.append("Similar work is not proof of copying — a person looks at the pair "
                     "side by side and decides.")
        return (" ".join(lines), "evidence")

    raise _Fail(f"I don't know how to do \u201c{action}\u201d yet.")


# --------------------------------------------------------------- pipeline

def _process(intent: dict, role: str, student_id: str | None,
             context: list[dict] | None, shared: dict | None = None) -> list[dict]:
    action = intent["action"]
    utterance = intent.get("utterance", "")
    if shared:
        # One message, one story: "change the deadline ... and also mark
        # this as final warning for THE student" — the second clause's
        # student is the first clause's student. References resolved by
        # an earlier clause of the SAME message carry into later ones;
        # nothing is carried across messages.
        slots = dict(intent.get("slots") or {})
        for key in ("student", "module"):
            if not slots.get(key) and shared.get(key):
                slots[key] = shared[key]
        intent = {**intent, "slots": slots}
    try:
        _authorise(intent, role)
        action, slots = _prepare(intent, role, student_id, context)
        if shared is not None:
            for key in ("student", "module"):
                if slots.get(key):
                    shared[key] = slots[key]
    except _Refuse as r:
        _record(role, utterance, action, "refused")
        return [_turn("refusal", r.say)]
    except _Clarify as c:
        _record(role, utterance, action, "clarified")
        return [_turn("clarify", c.say, options=c.options)]
    except _Fail as f:
        _record(role, utterance, action, "failed")
        return [_turn("refusal", f.say)]
    except HTTPException as e:
        _record(role, utterance, action, "failed")
        return [_turn("refusal", f"I couldn't do that: {e.detail}")]
    intent = {**intent, "action": action, "slots": slots}
    if _needs_confirm(action, slots):
        pending = {"action": action, "slots": slots,
                   "say": _confirm_say(action, slots), "utterance": utterance,
                   "interpreted": bool(intent.get("interpreted"))}
        _record(role, utterance, action, "awaiting_confirmation")
        return [_turn("confirm", pending["say"], actions=[pending])]
    return [_execute_turn(intent, role)]


def _execute_turn(intent: dict, role: str) -> dict:
    action, slots = intent["action"], intent["slots"]
    utterance = intent.get("utterance", "")
    try:
        say, link = _exec(action, slots, role, slots.get("_student_id"))
    except _Fail as f:
        _record(role, utterance, action, "failed")
        return _turn("refusal", f.say)
    except HTTPException as e:
        _record(role, utterance, action, "failed")
        return _turn("refusal", f"I couldn't do that: {e.detail}")
    _record(role, utterance, action, "executed")
    turn = _turn("done", say)
    if link:
        turn["link"] = link
    if intent.get("interpreted"):
        turn["interpreted"] = True
    return turn


def _question_turns(text: str, role: str, student_id: str | None,
                    utterance: str) -> list[dict]:
    ans = ask_service.answer(text, role=role, student_id=student_id)
    _record(role, utterance, "question", "answered", intent=ans.get("intent"))
    return [_turn("answer", ans.get("summary") or ans.get("say") or "", answer=ans)]


def handle(text: str, role: str, student_id: str | None = None,
           context: list[dict] | None = None, resume: dict | None = None) -> dict:
    """One message in, a list of conversation turns out."""
    role = (role or "developer").lower()
    text = (text or "").strip()
    command_id = f"cc-{uuid.uuid4().hex[:8]}"
    turns: list[dict] = []

    if resume:
        intent = {"action": resume.get("action"), "slots": resume.get("slots") or {},
                  "segment": text, "utterance": resume.get("utterance") or text,
                  "interpreted": bool(resume.get("interpreted"))}
        if intent["action"]:
            turns.extend(_process(intent, role, student_id, context))
            return {"turns": turns, "command_id": command_id}

    segments = _split(text)
    intents, questions = [], []
    for seg in segments:
        intent = _match_segment(seg, role)
        if intent:
            intent["utterance"] = text
            intents.append(intent)
        elif _QUESTION_START.match(seg) or seg.rstrip().endswith("?"):
            questions.append(seg)

    if not intents:
        looks_like_question = ("?" in text) or bool(segments and _QUESTION_START.match(segments[0]))
        if not looks_like_question:
            guess = _interpret_llm(text, role, context)
            if guess:
                guess["utterance"] = text
                intents.append(guess)
    if not intents:
        return {"turns": _question_turns(" ".join(questions) if questions else text,
                                         role, student_id, text),
                "command_id": command_id}

    if questions:
        turns.extend(_question_turns(" ".join(questions), role, student_id, text))
    confirm_turns = []
    shared: dict = {}
    for intent in intents:
        for t in _process(intent, role, student_id, context, shared):
            if t["type"] == "confirm":
                confirm_turns.append(t)
            else:
                turns.append(t)
    if len(confirm_turns) == 1:
        turns.append(confirm_turns[0])
    elif confirm_turns:
        merged = {"type": "confirm",
                  "say": (f"There are {len(confirm_turns)} things there — each one "
                          "needs your yes before it happens."),
                  "actions": [a for t in confirm_turns for a in t.get("actions", [])]}
        turns.append(merged)
    return {"turns": turns, "command_id": command_id}


def confirm(pending: dict, role: str, student_id: str | None = None) -> dict:
    """The person's yes. The pending act is re-authorised and its target
    state re-checked server-side before anything runs — a tampered or
    stale descriptor simply fails, honestly."""
    role = (role or "developer").lower()
    intent = {"action": pending.get("action"), "slots": pending.get("slots") or {},
              "segment": "", "utterance": pending.get("utterance", ""),
              "interpreted": bool(pending.get("interpreted"))}
    command_id = f"cc-{uuid.uuid4().hex[:8]}"
    if not intent["action"]:
        return {"turns": [_turn("refusal", "That yes does not point at anything I can "
                                "still do — nothing was done.")],
                "command_id": command_id}
    try:
        _authorise(intent, role)
        action, slots = _prepare(intent, role, student_id, None)
    except _Refuse as r:
        _record(role, intent["utterance"], intent["action"], "refused")
        return {"turns": [_turn("refusal", r.say)], "command_id": command_id}
    except (_Clarify, _Fail) as f:
        _record(role, intent["utterance"], intent["action"], "failed")
        return {"turns": [_turn("refusal", f.say)], "command_id": command_id}
    except HTTPException as e:
        _record(role, intent["utterance"], intent["action"], "failed")
        return {"turns": [_turn("refusal", f"I couldn't do that: {e.detail}")],
                "command_id": command_id}
    intent = {**intent, "action": action, "slots": slots}
    return {"turns": [_execute_turn(intent, role)], "command_id": command_id}


def cancel(pending: dict, role: str) -> dict:
    role = (role or "developer").lower()
    _record(role, pending.get("utterance", ""), pending.get("action") or "unknown",
            "cancelled")
    return {"turns": [_turn("note", "Understood — not done. Nothing was changed.")],
            "command_id": f"cc-{uuid.uuid4().hex[:8]}"}
