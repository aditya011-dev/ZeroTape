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

beta.25 (owner direction, 2026-11-08): "the system must be casual,
able to talk normally and all as well, while keeping its core as prime
goal… this needs to be a full blown ai" — and, an hour later, "they
must be able to do every thing like literally every not only
contrained to what i say." So conversation is a FIRST-CLASS path here
(app.services.converse): casual talk and general knowledge are
answered naturally; the record-grounding guard now binds RECORD facts
only. And the fall-through is a LADDER, never a refusal: answer it ->
do it through a governed action -> make it in the thread (drafts are
always allowed) -> ask a person inside the system (an in-system ask;
real email itself works since beta.27 — only sending by name from
this conversation is unbuilt, beta.30, and is never fake-claimed) ->
honest not-yet, with
the closest real thing done instead. The governed machinery above the
ladder — authority, confirms, audit — is untouched.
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
from . import converse
from . import deadlines as deadlines_service
from . import departments as departments_service
from . import directives as directives_service
from . import negotiation as negotiation_service
from . import rules as rules_service
from . import policy_compiler
from . import meets as meets_service
from . import assignments as assignments_service

ROLE_LABELS = {"student": "Student", "teacher": "Teacher", "mentor": "Mentor",
               "assistant": "Dean's Assistant", "dean": "Dean", "developer": "Developer"}
# Who "speaks" a contract started from the thread (same mapping the API uses).
AGENT_FOR_ROLE = {"dean": "Dean", "student": "Student", "mentor": "Mentor",
                  "assistant": "Assistant", "developer": "Developer", "teacher": "Mentor"}

# Actions that change the world enough to need a spoken "yes" first.
CONFIRM_ACTIONS = {"move_deadline", "create_deadline", "record_warning",
                   "issue_directive", "set_limit", "answer_directive",
                   "decide_contract", "decide_rule", "ask_person",
                   "create_meet", "nudge_meet", "assign_task"}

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
                rows = c.execute("SELECT * FROM tasks WHERE status NOT IN ('Done','Cancelled') "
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
    if a in ("create_meet", "nudge_meet"):
        return  # a meet is a request, never an order: anyone may ask
        # anyone for one, and only the asker may follow their own up
        # (checked again where it runs)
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
    if a == "ask_person":
        # An in-system ask is a message, not a decision — open to every
        # role. It creates a task on the named person's list, nothing
        # more; the person asked still decides for themselves.
        return
    if a == "assign_task":
        # An assignment gives work to a person (fixing pass): the
        # authority table decides who may — students never assign
        # staff. The course-level check runs again in _prepare and
        # again at creation; this is the first, plain refusal.
        if role == "student":
            raise _Refuse("Students can ask for help, but assignments are "
                          "set by staff. What you can do is ask your "
                          "teacher or your class mentor — say \u201cask "
                          "the teacher about\u2026\u201d and the ask lands "
                          "on their list.")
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


_ASK_TARGET = re.compile(
    r"\bask\s+(?:the\s+|my\s+)?(dean's assistant|assistant|dean|teacher|"
    r"mentor|student|developer)\b", re.I)


def _topic_from(seg: str, rest: str = "") -> str:
    """What an ask (or a not-yet request) is ABOUT, in the speaker's own
    words: the words after the person's name, or after "about"."""
    rest = (rest or "").strip()
    if rest.lower().startswith("about "):
        rest = rest[6:]
    elif rest.lower().startswith("to "):
        rest = rest[3:]
    rest = rest.strip(" .?")
    if rest:
        return rest
    m = re.search(r"\babout\s+(.+)$", seg or "", re.I)
    return m.group(1).strip(" .?") if m else ""


def _m_ask_person(seg, low, role):
    """"ask the dean about the coming planner" — an in-system ask: a
    real task addressed to that person, drafted here, confirmed first
    (beta.25, the agency ladder's fourth rung). Runs before the
    deadline/task matchers on purpose: asking a person to do a thing
    is not doing the thing yourself."""
    m = _ASK_TARGET.search(seg)
    if not m:
        return None
    target = m.group(1).lower()
    if target == "dean's assistant":
        target = "assistant"
    return {"action": "ask_person",
            "slots": {"target_role": target,
                      "topic": _topic_from(seg, seg[m.end():])}}


def _question_about_people(low: str) -> bool:
    """A question about WHO may do a thing is for the authority
    answer, never an order (beta.49): "who can change a deadline"
    was read as a deadline move missing its date and answered
    "To when?", and "can the assistant change deadlines" the same.
    Governed matchers for deadline and extension work defer to it."""
    return bool(re.search(r"\bwho\b", low)
                or re.search(r"\bcan the (dean's assistant|dean|"
                             r"assistant|mentor|teacher|student)\b", low))


def _m_deadline(seg, low, role):
    if "deadline" not in low:
        return None
    if _question_about_people(low):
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
    if _question_about_people(low):
        return None
    days = _days(low)
    if re.search(r"\b(more time|extra time|extension)\b", low) or \
            (days and re.search(r"\b(more days|extra days)\b", low)) or \
            re.search(r"\bextend\b", low):
        return {"action": "start_extension",
                "slots": {**_seg_slots(seg, low), "days": days}}
    return None


def _m_rule_card(seg, low, role):
    """beta.46: a BARE "add a rule" / "new rule" from a teacher or
    mentor opens the in-chat rule card — the front door for the
    teacher-rule tier. (A rule WITH its words still files through
    suggest_rule, as before.) Students and other seats never get
    the card: teacher rules are teachers' to propose."""
    if role not in ("teacher", "mentor"):
        return None
    if re.fullmatch(r"\s*(please\s+)?(add|new|make|create|set)\s+"
                    r"(a\s+)?(new\s+)?rule\s*[.!]?\s*", seg, re.I) \
            or re.fullmatch(r"\s*rule\s+card\s*[.!]?\s*", seg, re.I):
        return {"action": "rule_card", "slots": {}}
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


_ASSIGN_TARGET = re.compile(
    r"\bassign\s+(?:the\s+|my\s+)?(?:([A-Za-z]{2,4})\s?(\d{3,4})\s+)?"
    r"(dean's assistant|assistant|dean|teacher|mentor|student)\b", re.I)


def _m_assign(seg, low, role):
    """"assign the CS205 teacher to prepare a support plan by Friday"
    — a real assignment on the job spine (fixing pass): proposed
    here, confirmed before anything exists, authority-checked, and
    owned end-to-end by the assigner's agent. Only the explicit
    'assign' verb lands here — 'ask the teacher to…' stays the
    lighter ask_person it has always been."""
    m = _ASSIGN_TARGET.search(seg)
    if not m:
        return None
    target = m.group(3).lower()
    if target == "dean's assistant":
        target = "assistant"
    module = (m.group(1) + m.group(2)).upper() if m.group(1) else _course(seg)
    rest = seg[m.end():]
    title = None
    tm = re.search(r"\bto\s+(.+)$", rest, re.I)
    if tm:
        title = tm.group(1).strip(" .")
        title = re.sub(r"\s+by\s+(next\s+)?(monday|tuesday|wednesday|"
                       r"thursday|friday|saturday|sunday|tomorrow|today|"
                       r"\d{4}-\d{2}-\d{2})\s*$", "", title, flags=re.I).strip(" .")
    new_date, shift = _date_slot(seg)
    due = new_date
    if not due and shift:
        due = (date.today() + timedelta(days=shift)).isoformat()
    if not due and "tomorrow" in low:
        due = (date.today() + timedelta(days=1)).isoformat()
    return {"action": "assign_task",
            "slots": {"target_role": target, "module": module,
                      "title": title, "due_date": due}}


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
             _m_challenge, _m_note, _m_feedback_read, _m_ask_person,
             _m_deadline, _m_extension, _m_rule_card, _m_rule_suggest,
             _m_course,
             _m_limit, _m_assign, _m_task, _m_evidence, _m_case_answer]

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
                "decide_rule", "ask_person", "assign_task"}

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
- ask_person: {target_role: "dean" | "assistant" | "teacher" | "mentor" | "student" | "developer", topic — what to ask them about, in the speaker's words}
- assign_task: {title — the work, in the speaker's words, target_role: "dean" | "assistant" | "teacher" | "mentor", module, due_date ("YYYY-MM-DD") if a day was named}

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
               "title", "scope", "target_role", "topic"}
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

    if a == "ask_person":
        topic = (s.get("topic") or "").strip()
        if not topic:
            raise _Clarify("Ask them what? Say it like: \u201cask the dean "
                           "about the coming planner\u201d.")
        s["topic"] = topic
        # A caller may carry its own drafted words; they are the ask's
        # title, so they survive preparation.
        s["draft"] = (s.get("draft") or "").strip() or _ask_draft(topic)
        s["target_label"] = ROLE_LABELS.get(s.get("target_role") or "",
                                            s.get("target_role") or "")
        return a, s

    if a == "assign_task":
        title = (s.get("title") or "").strip()
        if not title:
            raise _Clarify("What should they do? Say it like: \u201cassign "
                           "the CS205 teacher to prepare the quiz answers "
                           "by Friday\u201d.")
        s["title"] = title[0].upper() + title[1:]
        module = s.get("module")
        # The assigner is the SPEAKER's own seat (no module — the
        # module resolves the assignee, never the speaker).
        assigner = meets_service.identity_for(role, student_id)
        assignee = meets_service.identity_for(
            s.get("target_role") or "teacher", None, module)
        if assigner["key"] == assignee["key"]:
            raise _Refuse("That assignment would go to your own seat — "
                          "work is assigned to another person. Name who "
                          "should do it and I will set it up.")
        ok, reason = assignments_service.authority(assigner, module)
        if not ok:
            raise _Refuse(reason)
        s["assigner_identity"] = assigner
        s["assignee_identity"] = assignee
        s["assignee_label"] = meets_service.short_label(
            {"target_role": assignee["role"], "target_name": assignee["name"],
             "module": module, "course_name": s.get("course_name")}, "target")
        s["clash"] = assignments_service.clash_picture(
            assignee, s.get("due_date"))
        return a, s

    if a == "create_meet":
        # The identities are resolved HERE, at the moment of the yes,
        # from the speaker's own seat and the ask's target — the
        # stored proposal describes the meet, the seats are live.
        tident = s.get("target_identity") or {}
        if not tident.get("key"):
            tident = meets_service.identity_for(
                s.get("target_role") or "mentor", None, s.get("module"))
        s["target_identity"] = tident
        s["target_label"] = meets_service.short_label(
            {"target_role": tident["role"], "target_name": tident["name"],
             "module": s.get("module"),
             "course_name": s.get("course_name")}, "target")
        s["requester_identity"] = meets_service.identity_for(
            role, student_id, s.get("module"))
        if s["requester_identity"]["key"] == tident["key"]:
            raise _Refuse("That meeting ask would go to your own seat — "
                          "a meet needs another person. Name who you "
                          "want to meet and I will set it up.")
        return a, s

    if a == "nudge_meet":
        meet = meets_service.get(s.get("meet_id") or "")
        if not meet:
            raise _Refuse("That meeting ask is no longer there — "
                          "nothing was sent.")
        ident = meets_service.identity_for(role, student_id)
        if meet["requester_key"] != ident["key"]:
            raise _Refuse("Only the person who asked for that meeting "
                          "can follow it up.")
        if meet["status"] != "WAITING":
            raise _Refuse("That meeting ask is not waiting on an "
                          "answer any more — nothing was sent.")
        if meet["nudges_used"] >= meets_service.MAX_NUDGES:
            raise _Refuse("It has already been followed up twice — "
                          "that is the limit for a gentle chase. A "
                          "fresh ask is the way from here.")
        s["meet"] = meet
        s["identity"] = ident
        s["target_label"] = meets_service.short_label(meet, "target")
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


def _ask_draft(topic: str) -> str:
    """The drafted question an in-system ask carries — the speaker's own
    words, tidied into a question a person can answer."""
    t = (topic or "").strip().rstrip("?").strip()
    if not t:
        return ""
    first = t.split(" ", 1)[0].lower()
    fixes = {"whats": "what's", "whens": "when's", "hows": "how's"}
    if first in fixes:
        t = fixes[first] + t[len(first):]
    if re.match(r"(?i)^(what|when|where|who|why|how|which|is|are|can|"
                r"could|do|does|did)\b", t):
        return t[0].upper() + t[1:] + "?"
    return f"About {t} — could you look into it and reply here?"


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
    if action == "ask_person":
        return (f"Put this ask to the {s['target_label']}? It goes on their task "
                f"list here in ZeroTape: \u201c{s['draft']}\u201d Inside the system, "
                "they will see it with their work.")
    if action == "assign_task":
        label = s.get("assignee_label") or "the person"
        where = f" for {s['module']}" if s.get("module") and \
            s["module"] not in (s.get("title") or "") else ""
        due = f", due {_dw(s['due_date'])}" if s.get("due_date") else ""
        clash = f" {s['clash']}" if s.get("clash") else ""
        return (f"Put this work on {label}'s list: \u201c{s['title']}\u201d"
                f"{where}{due}? It lands in their own ZeroTape home, your "
                "ZeroTape owns the follow-up, and their answer — done, or "
                f"a problem flagged — comes back here.{clash}")
    if action == "create_meet":
        tident = s.get("target_identity") or {}
        label = s.get("target_label") or meets_service.short_label(
            {"target_role": tident.get("role") or s.get("target_role") or "",
             "target_name": tident.get("name") or "",
             "module": s.get("module"),
             "course_name": s.get("course_name")}, "target")
        when = meets_service.bucket_label(s.get("day_offset"),
                                          s.get("daypart"))
        return (f"Send the meeting ask to {label} now? The ask is for "
                f"{when}. It lands in their own ZeroTape home — they "
                "can say yes, offer another time, or say no, and their "
                "answer comes back to your home here.")
    if action == "nudge_meet":
        meet = s.get("meet") or {}
        return (f"Follow up the meeting ask — {s.get('topic') or meet.get('topic') or 'the meeting'}? "
                f"A gentle second ask lands on "
                f"{s.get('target_label', 'their')} task list, marked "
                "as a follow-up. It does not hurry them in any other "
                "way — the chase happens when you ask.")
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
        current = s.get("status") or "Open"
        if current == "Done":
            return (f"\u201c{s['title']}\u201d is already finished — nothing to do.", "tasks")
        # Walk the legal path to Done, one honest step at a time.
        from collections import deque
        prev, queue = {current: None}, deque([current])
        while queue and "Done" not in prev:
            node = queue.popleft()
            for nxt in sorted(flow.get(node, ())):
                if nxt not in prev:
                    prev[nxt] = node
                    queue.append(nxt)
        if "Done" not in prev:
            raise _Fail(f"\u201c{s['title']}\u201d cannot be finished from where it "
                        f"stands ({current}) — its path is blocked. Open the task to see why.")
        path, node = [], "Done"
        while node != current:
            path.append(node)
            node = prev[node]
        for step_state in reversed(path):
            m.transition_task(s["task_id"], m.Transition(to=step_state, by=ROLE_LABELS[role]),
                              x_zt_role=role)
        return (f"Done. \u201c{s['title']}\u201d is finished and marked done.", "tasks")

    if action == "ask_person":
        m = _main()
        out = m.create_task(m.TaskIn(title=s["draft"], type="ask",
                                     owner_role=s["target_role"]),
                            x_zt_role=role)
        return (f"Done — your ask is on the {s['target_label']}'s task list "
                f"here in ZeroTape: \u201c{s['draft']}\u201d They will see it "
                "with their other work.", "tasks")

    if action == "assign_task":
        # The assigner is re-resolved from the person confirming, here
        # at execution — never trusted from the stored proposal — and
        # assignments.assign checks the authority table once more.
        assigner = meets_service.identity_for(role, student_id)
        try:
            out = assignments_service.assign(
                assigner=assigner,
                assignee=s["assignee_identity"], title=s["title"],
                module=s.get("module"), due_iso=s.get("due_date"))
        except assignments_service.AssignError as e:
            raise _Fail(str(e))
        name = s["assignee_identity"]["name"]
        return (f"Done — \u201c{s['title']}\u201d is on {name}'s list now, "
                "in their own ZeroTape home. Your ZeroTape owns the "
                "follow-up: when the work is done, or if something "
                "blocks it, the news comes back to your home here. "
                "It is written in the proof chain.", "tasks")

    if action == "create_meet":
        # The real booking flow (beta.30): the ask becomes a meet
        # request object in the other person's own home — WAITING
        # there for their yes, their other time, or their no.
        meet = meets_service.create_request(
            requester=s["requester_identity"],
            target=s["target_identity"], module=s.get("module"),
            topic=s["topic"], when_words=s.get("when_words") or "",
            day_offset=s.get("day_offset"), daypart=s.get("daypart"),
            virtual=bool(s.get("virtual")))
        return (f"Done — the meeting ask is with {s['target_label']} "
                f"now, in their own ZeroTape home. It asks for "
                f"{meet['asked_label']}. They can say yes, offer "
                "another time, or say no — and their answer will come "
                "back to your home here. The ask is in the proof "
                "chain with its receipt.", "meets")

    if action == "nudge_meet":
        meet = meets_service.nudge(s["meet"]["id"], s["identity"])
        return (f"Done — a gentle second ask is on "
                f"{s['target_label']}'s task list, marked as the "
                f"follow-up it is. That is follow-up "
                f"{meet['nudges_used']} of "
                f"{meets_service.MAX_NUDGES}. If they answer, it comes "
                "back to your home here.", "meets")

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


def _routed_question_turns(text: str, role: str, student_id: str | None,
                           utterance: str,
                           history: list[dict] | None = None) -> list[dict]:
    """A question reaches one of three voices (beta.25, the scoped
    law): a fixed record intent answers deterministically; a
    record-bound question goes to the grounded adviser; anything else
    is general conversation — answered from general knowledge and
    labelled as such, never refused for not being in the record.
    beta.50: the router is understanding-first — with a live
    provider the AI reads the question and answers through the
    record tools (ask.routed_answer); the deterministic intents
    are the floor beneath it, unchanged."""
    fixed = ask_service.routed_answer(text, role=role, student_id=student_id)
    if fixed is not None:
        _record(role, utterance, "question", "answered",
                intent=fixed.get("intent"))
        return [_turn("answer", fixed.get("summary") or "", answer=fixed)]
    if converse.looks_record_bound(text):
        return _question_turns(text, role, student_id, utterance)
    payload = converse.general_payload(text, role, flavour="question",
                                       history=history)
    _record(role, utterance, "conversation", "conversation")
    return [_turn("answer", payload["summary"], answer=payload)]


def _confirm_turn(pending: dict) -> dict:
    return {"type": "confirm", "say": pending["say"], "actions": [pending]}


def _ask_pending(slots: dict, utterance: str, role: str) -> dict:
    """Build (and chain) a confirm descriptor for an ask_person act —
    used by the flows that arrive at an in-system ask sideways (the
    Dean asking herself; an email request whose closest real thing is
    the in-system ask). The descriptor is composed by the same prepare
    path, so /centre/confirm re-validates it exactly like a spoken
    order."""
    intent = {"action": "ask_person", "slots": dict(slots),
              "segment": "", "utterance": utterance}
    _authorise(intent, role)
    action, prepared = _prepare(intent, role, None, None)
    pending = {"action": action, "slots": prepared,
               "say": _confirm_say(action, prepared),
               "utterance": utterance, "interpreted": False}
    _record(role, utterance, action, "awaiting_confirmation")
    return pending


def _self_ask_turns(intent: dict, role: str, student_id: str | None,
                    utterance: str, confirm_sink: list[dict]) -> list[dict]:
    """A person asked ZeroTape to "ask" themselves (the owner's pinned
    case: the Dean typing "can you ask dean about whats the coming
    planner?"). Never a refusal: answer conversationally from what the
    record does hold, and for the Dean offer the real delegate — the
    Dean's Assistant — as a ready in-system ask."""
    topic = intent["slots"].get("topic") or ""
    payload = converse.self_ask_payload(topic, role, student_id, utterance)
    _record(role, utterance, "conversation", "conversation")
    turns = [_turn("answer", payload["summary"], answer=payload)]
    if role == "dean":
        try:
            pending = _ask_pending({"target_role": "assistant",
                                    "topic": topic}, utterance, role)
            confirm_sink.append(_confirm_turn(pending))
        except (_Refuse, _Clarify, _Fail, HTTPException):
            pass
    return turns


# ------------------------------------------------- the honest not-yet rung
# Pieces that genuinely are not built yet. The ladder's last rung: name
# the piece, name when it lands, and still do the closest real thing —
# an in-system ask to the person, or the words drafted in the thread.
# A flat pack-refusal is banned here as everywhere.

def _not_yet(seg: str) -> dict | None:
    low = " " + (seg or "").lower() + " "
    piece = None
    if re.search(r"\b(e-?mail|mail)\b", low):
        piece = "email"
    elif re.search(r"\b(sms|whatsapp|text message)\b", low):
        piece = "text"
    elif re.search(r"\b(call|phone)\b", low):
        piece = "call"
    elif re.search(r"\bpdf\b", low):
        piece = "pdf"
    if not piece:
        return None
    if piece != "pdf" and (seg or "").rstrip().endswith("?") \
            and not re.match(r"\s*(can|could|will|would|please)\b",
                             seg or "", re.I):
        return None  # a question ABOUT the piece, not a request to use it
    target, topic = None, ""
    m = _ASK_TARGET.search(seg) or re.search(
        r"\b(dean's assistant|assistant|dean|teacher|mentor|student|"
        r"developer)\b", seg or "", re.I)
    if m:
        target = m.group(1).lower()
        if target == "dean's assistant":
            target = "assistant"
        topic = _topic_from(seg, seg[m.end():])
    if not topic:
        topic = _topic_from(seg)
    return {"piece": piece, "target_role": target, "topic": topic,
            "text": seg}


_NOT_YET_LANDS = {"text": "the texts-and-calls version (version 4)",
                  "call": "the calling version (version 4)"}
_NOT_YET_WORDS = {"text": "Sending text messages",
                  "call": "Making phone calls"}


def _not_yet_opening(piece: str) -> str:
    """The honest first sentence for a not-yet piece, in plain words.

    Email is special, and the words must stay precise: ZeroTape DOES
    send real email — its own mailbox has sent real letters since
    beta.27. What is not built yet is sending one BY NAME from this
    conversation (that is beta.30's piece). Text messages and phone
    calls are still genuinely not built; they land with version 4."""
    if piece == "email":
        return ("ZeroTape sends real email from its own mailbox — but "
                "sending one by name from this conversation is the "
                "next piece, not built yet.")
    return (f"{_NOT_YET_WORDS[piece]} is not part of ZeroTape yet — it "
            f"arrives with {_NOT_YET_LANDS[piece]}.")


def _not_yet_turns(spec: dict, role: str, student_id: str | None,
                   utterance: str, confirm_sink: list[dict]) -> list[dict]:
    piece = spec["piece"]
    _record(role, utterance, "conversation", "conversation")
    if piece == "pdf":
        say = ("Reading PDF files is not something ZeroTape can do yet. "
               "The Check work page reads .py, .ipynb, .txt and .md files "
               "today — if the work is in one of those shapes, I can "
               "compare it now.")
        payload = {"question": spec["text"], "intent": "not_yet",
                   "results": {}, "sources": [],
                   "data_source": "An honest limit, said plainly.",
                   "summary": say}
        return [_turn("answer", say, answer=payload)]
    target = spec.get("target_role")
    if target == role:
        # "email the dean" FROM the Dean — the self-ask flow, with the
        # honest line said first.
        say = _not_yet_opening(piece)
        payload = {"question": spec["text"], "intent": "not_yet",
                   "results": {}, "sources": [],
                   "data_source": "An honest limit, said plainly.",
                   "summary": say}
        intent = {"action": "ask_person",
                  "slots": {"target_role": target, "topic": spec["topic"]},
                  "utterance": utterance}
        return [_turn("answer", say, answer=payload)] + _self_ask_turns(
            intent, role, student_id, utterance, confirm_sink)
    if target:
        label = ROLE_LABELS.get(target, target)
        say = (f"{_not_yet_opening(piece)} What I can do right now is "
               f"put the ask to the {label} inside the system, on their "
               "task list, where they will see it today.")
        payload = {"question": spec["text"], "intent": "not_yet",
                   "results": {}, "sources": [],
                   "data_source": "An honest limit, said plainly.",
                   "summary": say}
        turns = [_turn("answer", say, answer=payload)]
        try:
            pending = _ask_pending({"target_role": target,
                                    "topic": spec["topic"]}, utterance, role)
            confirm_sink.append(_confirm_turn(pending))
        except (_Refuse, _Clarify, _Fail, HTTPException):
            pass
        return turns
    if piece == "email":
        say = (f"{_not_yet_opening(piece)} I have made the message here "
               "instead, ready to use:")
        payload = {"question": spec["text"], "intent": "not_yet",
                   "results": {}, "sources": [],
                   "data_source": "An honest limit, said plainly.",
                   "summary": say}
        draft = converse.draft_payload(spec["text"], role)
        _record(role, utterance, "conversation", "conversation")
        return [_turn("answer", say, answer=payload),
                _turn("answer", draft["summary"], answer=draft)]
    say = (f"{_not_yet_opening(piece)} Tell me who it is for, and I "
           "can put an ask to them inside the system right now.")
    payload = {"question": spec["text"], "intent": "not_yet",
               "results": {}, "sources": [],
               "data_source": "An honest limit, said plainly.",
               "summary": say}
    return [_turn("answer", say, answer=payload)]


# ------------------------------------------------------ thread memory
# beta.29.2 — the owner's live catch, in his words: "look its not
# keeping memory and all !!" The thread DISPLAY always persisted (the
# frontend keeps the turns per role), but every turn was handled
# STATELESSLY: no history reached the router or the provider, so a
# meeting request got a fake promise from open conversation ("I'll
# check the DSA mentor's schedule…"), his "yes !" bound to nothing
# ("Got it."), "booked or no ?" went to general knowledge, and "the
# dsa meet i asked for" found no record of itself.
#
# The fix has three parts, all deterministic-first:
#   1. The frontend sends the recent thread (the person's own turns —
#      never the seeded home story, which is display) with each
#      request; the provider conversation receives it as real history
#      (converse._with_history), and the deterministic layer below
#      reads it BEFORE open conversation or general knowledge.
#   2. Follow-ups bind to thread state: a bare affirmation runs the
#      confirm path on the most recent OPEN proposal; a status
#      follow-up is answered from the thread + the record, in plain
#      words — never from general knowledge.
#   3. A meeting/schedule request becomes a REAL governed proposal
#      (an in-system ask to the person) in the first reply, with the
#      honest limit said plainly — ZeroTape books no calendars and
#      checks no schedules, because those pieces are not built.

def _clean_history(history) -> list[dict]:
    """The thread as the deterministic layer may see it: the last ten
    turns, speaker + words, plus any proposal a ZeroTape turn carried
    and whether it is still open. Anything malformed is dropped, not
    guessed at."""
    out: list[dict] = []
    for h in (history or [])[-10:]:
        if not isinstance(h, dict):
            continue
        speaker = h.get("speaker")
        if speaker not in ("user", "zerotape"):
            continue
        entry = {"speaker": speaker,
                 "text": str(h.get("text") or "")[:500],
                 "type": h.get("type") if isinstance(h.get("type"), str) else None}
        p = h.get("pending")
        if isinstance(p, dict) and isinstance(p.get("action"), str):
            entry["pending"] = {
                "action": p["action"],
                "slots": p.get("slots") if isinstance(p.get("slots"), dict) else {},
                "say": str(p.get("say") or "")[:400],
                "utterance": str(p.get("utterance") or "")[:300]}
            entry["pending_state"] = h.get("pending_state") \
                if h.get("pending_state") in ("open", "answered") else "open"
        out.append(entry)
    return out


def _thread_payload(question: str, summary: str, data_source: str,
                    sources: list[str]) -> dict:
    return {"question": question, "intent": "follow_up", "results": {},
            "summary": summary, "sources": sources,
            "data_source": data_source}


# ------------------------------------------------ affirmations bind

_AFFIRM = re.compile(
    r"^(yes|yeah|yep|ok|okay|sure|go ahead|do it|yes do it|ok do it|"
    r"okay do it|please do|yes please|send it|yes send it|go for it)$")


def _is_affirmation(text: str) -> bool:
    """A bare yes — the whole message is the yes. ("Yes, and also move
    the deadline" is an order with a greeting shape, not a bare yes;
    it takes the normal path.)"""
    s = re.sub(r"[!?.,;:]+", " ", (text or "").lower())
    return bool(_AFFIRM.match(re.sub(r"\s+", " ", s).strip()))


def _done_after(hist: list[dict], i: int) -> bool:
    return any(e["speaker"] == "zerotape" and e.get("type") == "done"
               for e in hist[i + 1:])


def _cancelled_after(hist: list[dict], i: int) -> bool:
    return any(e["speaker"] == "zerotape"
               and "not done" in (e.get("text") or "").lower()
               for e in hist[i + 1:])


def _open_pending(hist: list[dict]) -> dict | None:
    """The proposal a bare "yes" would mean: the most recent one still
    open — never answered (by tap or by word) and never followed by a
    done turn. If the newest proposal was already answered, an older
    one is stale, not open: the honest answer is that nothing waits."""
    for i in range(len(hist) - 1, -1, -1):
        e = hist[i]
        if e["speaker"] == "zerotape" and e.get("pending"):
            if e.get("pending_state") == "answered" \
                    or _done_after(hist, i) or _cancelled_after(hist, i):
                return None
            return e["pending"]
    return None


# ------------------------------------------------ status follow-ups

_FOLLOWUP_PATTERNS = (
    r"\b(booked|scheduled|confirmed|done|sent|sorted|arranged)\b[^.?!]*"
    r"\bor\s+(no|not|what)\b",
    r"^(so\s+)?(did|has|have|is|was|were|do)\b[^.?!]*\b(book|booked|"
    r"sent|send|done|happen|happened|asked|arranged|scheduled|set up)\b",
    r"\bwhat about\b[^.?!]*\b(meet|meeting|ask|request|it|that|this)\b",
    r"\bi asked for\b",
    r"\bmy (meet|meeting|request|ask)\b",
    r"\bany update on\b",
    r"\bwhat happened to\b",
    # beta.33 — the meeting's decision, named outright ("no, the
    # meeting decision im asking"), and a bare approval question
    # ("teacher approved yet or no?"): both are status follow-ups,
    # and _meet_status_turns decides from the meet record whether
    # the question is really about a meeting.
    r"\b(meet|meeting)\b[^.?!]*\b(decision|decided|approved|approve|"
    r"answer|agreed|said yes|say yes)\b",
    r"\b(decision|decided|approved|approve|said yes|say yes|agreed)\b"
    r"[^.?!]*\b(meet|meeting)\b",
    r"\b(approved|approve|agreed|said yes|say yes|decided)\b[^.?!]*"
    r"\b(yet|or no|or not)\b",
)


def _is_status_followup(text: str) -> bool:
    low = (text or "").lower()
    return any(re.search(p, low) for p in _FOLLOWUP_PATTERNS)


def _thread_requests(hist: list[dict]) -> list[dict]:
    """The requests this thread holds: every proposal ZeroTape made,
    with the words that asked for it and where it stands — answered
    (its receipt follows it in the thread), called off, or still
    open, waiting for the yes."""
    reqs = []
    for i, e in enumerate(hist):
        if e["speaker"] != "zerotape" or not e.get("pending"):
            continue
        user_text = ""
        for j in range(i - 1, -1, -1):
            if hist[j]["speaker"] == "user":
                user_text = hist[j]["text"]
                break
        if _cancelled_after(hist, i):
            state = "cancelled"
        elif e.get("pending_state") == "answered" or _done_after(hist, i):
            state = "sent"
        else:
            state = "open"
        reqs.append({"pending": e["pending"], "user_text": user_text,
                     "state": state})
    return reqs


def _ask_task_status(pending: dict) -> str | None:
    """The record's own word on an executed ask: the task it created,
    looked up by the exact drafted words and the person it went to."""
    s = pending.get("slots") or {}
    if pending.get("action") != "ask_person" or not s.get("draft"):
        return None
    try:
        with db.conn() as c:
            r = c.execute("SELECT status FROM tasks WHERE title=? AND "
                          "owner_role=? ORDER BY created_at DESC LIMIT 1",
                          (s["draft"], s.get("target_role"))).fetchone()
    except Exception:
        return None
    return r["status"] if r else None


def _has_live_meet(ident: dict) -> bool:
    """Does this person have a meet still waiting on an answer —
    the fact that lets a bare approval question ("teacher approved
    yet or no?") be read as a meeting question at all."""
    try:
        with db.conn() as c:
            rows = c.execute(
                "SELECT 1 FROM meet_requests WHERE (requester_key=? "
                "OR target_key=?) AND status IN ('WAITING','COUNTERED') "
                "LIMIT 1", (ident["key"], ident["key"])).fetchall()
        return len(rows) > 0
    except Exception:
        return False


# A bare approval question about a PERSON ("teacher approved yet or
# no?") is a meeting question unless it names a decision object:
# in this system a teacher, mentor or the Dean approves a meeting
# ask — decisions are approved by the agents voting, never by "the
# teacher" — so the decision-counts answer ("4 approved") never
# answers it at all. The seeded home story (the meet card included)
# is display, never sent as history, so a real meet may not even
# be in the record when the owner asks: the honest answer then is
# that there is no meeting in the record yet, not counts.
_BARE_APPROVAL_RE = re.compile(
    r"\b(approved|approve|agreed|said yes|say yes|decided)\b"
    r"[^.?!]*\b(yet|or no|or not)\b")
_PERSON_WORD_RE = re.compile(r"\b(teacher|mentor|dean|assistant)\b")
_DECISION_OBJECT_RE = re.compile(
    r"\b(extra days?|extension|deadline|support plan|teaching "
    r"assistant|exam|case|proposal|decision|rule|directive|plan)\b"
    r"|\b[a-z]{2,4}\s?\d{3,4}\b")


def _bare_approval_about_a_person(low: str) -> bool:
    return bool(_BARE_APPROVAL_RE.search(low)
                and _PERSON_WORD_RE.search(low)
                and not _DECISION_OBJECT_RE.search(low))


# The older status shapes, kept apart from the beta.33 additions:
# they are meet questions whenever a meet is what the person has
# ("booked or no?", "my ask", "any update on…") — the beta.30
# behaviour, unchanged.
_FOLLOWUP_PATTERNS_OLD = _FOLLOWUP_PATTERNS[:7]


def _is_meet_status_question(text: str, ident: dict) -> bool:
    """Is this status follow-up really about a meeting? A question
    naming a meeting is, outright. The older status shapes are too,
    as beta.30 built them. A bare approval question about a person
    is one when it names no decision object — a teacher, mentor or
    the Dean approves a meeting ask, never a decision; the live
    meet is only needed as evidence for the person-less shape
    ("was it approved yet?"). The seeded home story (the meet card
    included) is display, never sent as history — so the live meet
    in the record, not the thread, is what disambiguates."""
    low = (text or "").lower()
    if re.search(r"\b(meet|meeting)\b", low):
        return True
    if any(re.search(p, low) for p in _FOLLOWUP_PATTERNS_OLD):
        return True
    # A bare approval question about a person is a meeting question
    # when it names no decision object and the person has a live
    # meet; with no live meet the no-meet answer still applies (the
    # question is about a person approving, and decisions are never
    # approved by "the teacher").
    if _bare_approval_about_a_person(low):
        return True
    if not _BARE_APPROVAL_RE.search(low):
        return False
    if _DECISION_OBJECT_RE.search(low):
        return False
    return _has_live_meet(ident)


def _meet_status_turns(text: str, role: str,
                       student_id: str | None) -> list[dict] | None:
    """A status question about a meet reads MEET STATE first
    (beta.30): the truth from the record — booked and when, waiting
    on whom, countered with what offer, or declined. While it is
    still WAITING and the asker is the one who asked, the answer
    carries the nudge offer as a confirmable proposal — the chase
    happens when the owner asks, never in the background. Beta.33:
    when the question names a meeting and NO meet exists, the
    honest answer is that there is no meeting in the record yet —
    never decision counts, never the thread's other requests."""
    ident = meets_service.identity_for(role, student_id)
    meet = meets_service.pick_for_status(text, ident)
    if meet is None:
        low = (text or "").lower()
        if re.search(r"\b(meet|meeting)\b", low) \
                or _bare_approval_about_a_person(low):
            say = meets_service.NO_MEET_SAY
            _record(role, text, "follow_up", "answered")
            return [_turn("answer", say, answer=_thread_payload(
                text, say, "From this conversation, checked against "
                "ZeroTape's record.", ["this conversation", "the record"]))]
        return None
    if not _is_meet_status_question(text, ident):
        return None
    say = meets_service.status_sentence(meet, ident)
    turns = [_turn("answer", say, answer=_thread_payload(
        text, say, "From this conversation, checked against "
        "ZeroTape's record.", ["this conversation", "the record"]))]
    _record(role, text, "follow_up", "answered")
    if meet["requester_key"] == ident["key"] \
            and meet["status"] == "WAITING":
        if meet["nudges_used"] >= meets_service.MAX_NUDGES:
            turns[0] = _turn("answer", say + " It has already been "
                             "followed up twice — that is the limit "
                             "for a gentle chase.", answer=turns[0].get("answer"))
        else:
            slots = {"meet_id": meet["id"], "topic": meet["topic"],
                     "meet": meet,
                     "target_label": meets_service.short_label(meet, "target")}
            pending = {"action": "nudge_meet", "slots": slots,
                       "say": _confirm_say("nudge_meet", slots),
                       "utterance": text}
            turns.append(_confirm_turn(pending))
    return turns


_WHEN_VOCAB = {"today", "tomorrow", "tonight", "morning", "afternoon",
               "evening", "night", "this", "monday", "tuesday",
               "wednesday", "thursday", "friday", "saturday", "sunday"}
_BARE_NO = {"no", "no thanks", "not really", "decline", "cannot",
            "can't", "can not", "not possible", "no i cannot"}


def _looks_like_counter(text: str) -> bool:
    """A typed counter-offer: a time in the words, and either the
    words are PURELY a time ("tomorrow morning") or they carry a
    willingness word ("evening works"). Anything else is a new
    message, not an answer."""
    low = (text or "").strip().lower().rstrip(".!")
    if not low or "?" in low or "meet" in low or "deadline" in low:
        return False
    parsed = meets_service.parse_when(low)
    if parsed["day_offset"] is None and parsed["daypart"] is None:
        return False
    words = low.split()
    if len(words) > 7:
        return False
    if all(w in _WHEN_VOCAB for w in words):
        return True
    return bool(re.search(r"\b(works|work|fine|better|instead|suits|"
                          r"sounds good|okay|ok)\b", low))


def _bind_incoming_meet(text: str, role: str,
                        student_id: str | None) -> list[dict] | None:
    """The OTHER side of a meet (beta.30): when an ask is waiting on
    THIS person, their plain typed replies bind to it — a bare yes
    accepts the newest incoming ask, a bare no declines it, and a
    short time-offer counters it. This runs only when the person has
    no open proposal of their own in the thread (that yes is theirs
    first). The home's tap answers remain the primary path."""
    ident = meets_service.identity_for(role, student_id)
    waiting = meets_service.needs_answer_list(ident)
    if not waiting:
        return None
    meet = waiting[0]
    requester = meets_service.short_label(meet, "requester")
    low = (text or "").strip().lower().rstrip(".!")
    action = None
    if _is_affirmation(text):
        action = "accept"
    elif low in _BARE_NO:
        action = "decline"
    elif _looks_like_counter(text):
        action = "counter"
    if action is None:
        return None
    try:
        done = meets_service.answer(meet["id"], ident, action,
                                    text if action == "counter" else "")
    except meets_service.MeetError as e:
        return [_turn("answer", e.say, answer=_thread_payload(
            text, e.say, "Checked against the meeting ask waiting on "
            "you.", ["the record"]))]
    if action == "accept":
        say = (f"Done — you said yes. {meet['topic'][0].upper() + meet['topic'][1:]} "
               f"is booked for {done['when_label']}. "
               f"{requester[0].upper() + requester[1:]} will see it in "
               "their home — and it is on your meets list too, with "
               "its receipt in the proof chain.")
    elif action == "decline":
        say = (f"Done — you said no to {meet['topic']}. "
               f"{requester[0].upper() + requester[1:]} will see that "
               "in their home. Nothing is booked.")
    else:
        say = (f"Done — I have carried your offer back: "
               f"{done['when_label']}. If "
               f"{requester} says yes, it is booked at that time; "
               "their answer comes back to your home here.")
    _record(role, text, "meet_answer", "executed")
    return [_turn("done", say)]


def _followup_turns(text: str, role: str, hist: list[dict]) -> list[dict]:
    """Answer a status follow-up from the thread and the record —
    the TRUE state of the thing asked for, in plain words. Never
    general knowledge, never a guess."""
    reqs = _thread_requests(hist)
    if not reqs:
        say = ("I checked this conversation, and there is no request "
               "from you in it — nothing was proposed, sent or left "
               "waiting here. Tell me the job and I will set it up "
               "properly, so its state is here to read.")
        _record(role, text, "follow_up", "answered")
        return [_turn("answer", say, answer=_thread_payload(
            text, say, "Checked against this conversation.",
            ["this conversation"]))]
    words = set(re.findall(r"[a-z]{3,}", (text or "").lower()))

    def score(r: dict) -> int:
        s = r["pending"].get("slots") or {}
        blob = " ".join([r["user_text"], str(s.get("topic") or ""),
                         str(s.get("draft") or "")]).lower()
        return len(words & set(re.findall(r"[a-z]{3,}", blob)))

    req = max(enumerate(reqs), key=lambda t: (score(t[1]), t[0]))[1]
    pending = req["pending"]
    s = pending.get("slots") or {}
    label = s.get("topic") or (f"the ask — \u201c{s['draft']}\u201d"
                               if s.get("draft") else "that request")
    target = s.get("target_label") or ROLE_LABELS.get(
        s.get("target_role") or "", "the person")
    lines = []
    if req["state"] == "cancelled":
        lines.append("You called that one off in this thread, so "
                     "nothing was sent anywhere.")
    elif req["state"] == "open":
        lines.append("It has not gone anywhere yet. The proposal is "
                     "still open in this thread, waiting for your yes — "
                     "nothing has been sent, and nothing will be until "
                     "you say the word.")
    elif pending.get("action") == "ask_person":
        status = _ask_task_status(pending)
        if status is None:
            lines.append(f"You said yes to it, and it was put to the "
                         f"{target} inside ZeroTape — though the record "
                         "no longer shows the task it made, so I will "
                         "not dress its state up beyond that.")
        elif status in ("Done",):
            lines.append(f"What is real: your ask is on the {target}'s "
                         "task list in ZeroTape, and it stands as "
                         "finished there — they dealt with it in the "
                         "system.")
        elif status in ("Cancelled",):
            lines.append(f"What is real: your ask went to the "
                         f"{target}'s task list in ZeroTape, and it "
                         "stands as called off there.")
        else:
            lines.append(f"What is real: your ask is on the {target}'s "
                         f"task list in ZeroTape — \u201c{s.get('draft')}"
                         "\u201d — and it is sitting there waiting for "
                         "them. Nobody has answered it in the system yet.")
    elif pending.get("action") == "create_meet":
        lines.append("That meeting ask went out from here — I read "
                     "its live state from the record when you ask, "
                     "and any answer comes back to your home.")
    else:
        lines.append("That one was done — its receipt is in this "
                     "thread, above.")
    say = " ".join(lines)
    _record(role, text, "follow_up", "answered")
    return [_turn("answer", say, answer=_thread_payload(
        text, say, "From this conversation, checked against "
        "ZeroTape's record.", ["this conversation", "the record"]))]


def _bind_follow_up(text: str, role: str, student_id: str | None,
                    hist: list[dict]) -> list[dict] | None:
    """The deterministic layer reads the thread FIRST (beta.29.2):
    a bare yes binds to the open proposal; a status follow-up is
    answered from thread state. Anything else returns None and the
    message takes the normal pipeline. Beta.30 adds the other side
    of a meet: a person with an ask waiting on THEM and no proposal
    of their own open binds a typed yes / no / time-offer to the
    incoming ask, and meet status questions read meet state before
    anything else."""
    if _open_pending(hist) is None:
        bound = _bind_incoming_meet(text, role, student_id)
        if bound is not None:
            return bound
    if _is_affirmation(text):
        pending = _open_pending(hist)
        if pending is not None:
            out = confirm(pending, role, student_id)
            return out["turns"]
        say = ("There is nothing waiting on your yes — no proposal is "
               "open in this conversation, and nothing was left "
               "half-done. Tell me the job and I will set it up here, "
               "properly.")
        _record(role, text, "follow_up", "nothing_waiting")
        return [_turn("answer", say, answer=_thread_payload(
            text, say, "Checked against this conversation — nothing "
            "is open in it.", ["this conversation"]))]
    if _is_status_followup(text):
        meet_turns = _meet_status_turns(text, role, student_id)
        if meet_turns is not None:
            return meet_turns
        # A question that matches ONLY the bare-approval shape
        # ("was the extension approved yet or no?") and is not a
        # meeting question at all falls through to the normal
        # pipeline, where the record router answers it — stealing
        # it into the thread's "no request in it" answer would be
        # a regression. The older status shapes keep their
        # thread-first answer.
        if any(re.search(p, (text or "").lower())
               for p in _FOLLOWUP_PATTERNS_OLD):
            return _followup_turns(text, role, hist)
        return None
    return None


# ------------------------------------------------ meeting requests
# A request to meet a person is capability-shaped, and since beta.30
# the capability is REAL: ZeroTape books meetings agent to agent,
# inside the system (services/meets.py). It still holds no outside
# calendar and checks nobody's schedule, and it never promises what
# no action backs — the request becomes a governed proposal in the
# first reply, and on the yes a meet request object is created in
# the other person's own home, in the proof chain.

_MEET_WORD = re.compile(r"\b(meet|meeting|meetings|meetup|meet-up)\b")
_MEET_ARRANGE = re.compile(
    r"\b(schedule|arrange|organise|organize|set up|book)\b[^.]{0,40}"
    r"\b(meet|meeting|call)\b")
_MEET_ROLE = re.compile(
    r"\b(dean's assistant|assistant|dean|mentor|teacher)\b", re.I)
_HINT_STOP = {"with", "the", "a", "an", "my", "our", "to", "for", "and",
              "today", "tomorrow", "please", "can", "could", "we", "i",
              "you", "want", "need", "virtual", "video", "online",
              "meet", "meeting", "arrange", "schedule", "set", "up",
              "this", "that", "of"}


def _module_rows() -> list[dict]:
    try:
        with db.conn() as c:
            return [dict(r) for r in
                    c.execute("SELECT * FROM modules ORDER BY id").fetchall()]
    except Exception:
        return []


def _course_for_hint(seg: str, window: str) -> dict | None:
    """Resolve a subject hint to a course on the record: a code, a
    name word ("data structures"), or the shorthand students actually
    use — the initials of the course's name, possibly with a word
    added ("DSA" for Data Structures)."""
    code = _course(seg)
    mods = _module_rows()
    if code:
        hit = next((m for m in mods if m["id"] == code), None)
        if hit:
            return hit
    low = " " + seg.lower() + " "
    for m in mods:
        name_words = [w for w in re.findall(r"[a-z]+", (m["name"] or "").lower())
                      if len(w) >= 4]
        if any(re.search(rf"\b{w}\b", low) for w in name_words):
            return m
    tokens = [t.upper() for t in re.findall(r"[A-Za-z]{2,6}", window or "")]
    for m in mods:
        words = (m["name"] or "").split()
        if len(words) < 2:
            continue
        initials = "".join(w[0] for w in words).upper()
        for t in tokens:
            if t == initials or t.startswith(initials) \
                    or (len(t) >= 3 and initials.startswith(t)):
                return m
    return None


def _hint_token(seg: str, window: str) -> str | None:
    """A leftover subject-shaped word near the person's role — the
    hint that resolved to nothing (a "physics mentor")."""
    for tok in re.findall(r"[A-Za-z]{3,}", window or ""):
        if tok.lower() not in _HINT_STOP:
            return tok
    return None


_WHEN_PATTERNS = (
    r"\b(today|tomorrow|tonight)\s+(morning|afternoon|evening|night)\b",
    r"\bthis\s+(morning|afternoon|evening)\b",
    r"\b(today|tomorrow|tonight)\b",
    r"\bon\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b",
    r"\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+"
    r"(morning|afternoon|evening)\b",
)


def _when_words(seg: str) -> str:
    low = (seg or "").lower()
    for pat in _WHEN_PATTERNS:
        m = re.search(pat, low)
        if m:
            return " ".join(m.groups())
    return ""


def _meeting_request(seg: str, role: str) -> dict | None:
    """Is this segment a request to meet (or be reminded about) a
    person? Returns the resolution spec, or None. Guarded: "meet the
    deadline" is a deadline idiom, and "when is the meeting" asks
    about a schedule — neither is a request to make one."""
    low = " " + (seg or "").lower() + " "
    if "deadline" in low:
        return None
    if re.search(r"\bwhen (is|was|does)\b", low):
        return None
    # A question about a meeting's STATE is not a request to make
    # one (beta.49): "did the mentor agree to the meeting" was
    # read as a fresh meeting request and answered with a course
    # hunt. The meet-status intent owns these.
    if re.search(r"\b(approved|agreed|accepted|declined|decided|"
                 r"replied|responded|booked)\b", low) \
            or re.search(r"\bdid\b[^.?!]*\b(agree|approve|accept|"
                         r"decline|reply|respond|say)\b", low):
        return None
    if re.search(r"\b(draft|write|compose|prepare|summarise|summarize|"
                 r"summary|agenda|minutes)\b", low):
        return None  # words ABOUT a meeting are the draft path's
    meet_at = None
    m = _MEET_WORD.search(low) or _MEET_ARRANGE.search(low)
    if m:
        meet_at = m.start()
    elif re.search(r"\bremind\b", low) and _MEET_ROLE.search(seg or ""):
        meet_at = low.find("remind")
    if meet_at is None:
        return None
    roles = list(_MEET_ROLE.finditer(seg or ""))
    course = _course_for_hint(seg, seg)
    if not roles and not course:
        return None
    rm = None
    if roles:
        rm = min(roles, key=lambda r: abs(r.start() - meet_at))
    window = ""
    if rm:
        before = (seg or "")[:rm.start()].split()
        window = " ".join(before[-4:])
    target = None
    if rm:
        t = rm.group(1).lower()
        target = "assistant" if t in ("dean's assistant", "assistant") else t
    if target == role and not course:
        return None  # asking to meet yourself is the self-ask flow's
    unknown = None
    if target in ("mentor", "teacher") and not course:
        unknown = _hint_token(seg, window)
    spec = {"target_role": target,
            "module": course["id"] if course else None,
            "course_name": course["name"] if course else None,
            "unknown_hint": unknown,
            "when": _when_words(seg),
            "virtual": bool(re.search(
                r"\b(virtual|video|online|zoom|teams)\b", low)),
            "text": seg}
    named = _named_meet_target(seg)
    if named:
        # A person named outright ("meet Student C", a person's full
        # name) is the target — courses and roles step aside.
        if named.get("target_student_id") and not course:
            spec.update(named)
            spec["direct"] = True
            spec["unknown_hint"] = None
        elif named.get("target_person_id") and not course and not roles:
            spec.update(named)
            spec["direct"] = True
            spec["unknown_hint"] = None
    return spec


def _named_meet_target(seg: str) -> dict | None:
    """A meeting target named as a PERSON: a student by their name
    on the record or their id, or a staff person by their full name
    as it stands in the department."""
    low = " " + (seg or "").lower() + " "
    try:
        with db.conn() as c:
            rows = c.execute("SELECT id, alias FROM students").fetchall()
        for r in rows:
            if r["alias"].lower() in low or f" {r['id'].lower()} " in low:
                return {"target_student_id": r["id"],
                        "target_role": "student",
                        "target_name": r["alias"]}
    except Exception:
        pass
    try:
        with db.conn() as c:
            rows = c.execute("SELECT id, name, role FROM people").fetchall()
        for r in rows:
            if len(r["name"]) >= 4 and r["name"].lower() in low:
                return {"target_person_id": r["id"],
                        "target_role": r["role"],
                        "target_name": r["name"]}
    except Exception:
        pass
    return None


def _meeting_turns(spec: dict, role: str, utterance: str,
                   confirm_sink: list[dict] | None = None) -> list[dict]:
    """The meeting flow (beta.30): the ask becomes a real meet
    request in the other person's own ZeroTape home — a governed
    proposal here first, awaiting only the yes. No outside calendar
    exists in this world and none is pretended at: the booking is
    person to person, agent to agent, inside the system."""
    target = spec.get("target_role")
    module = spec.get("module")
    if spec.get("unknown_hint"):
        names = ", ".join(f"{m['id']} ({m['name']})"
                          for m in _module_rows())
        say = (f"I can't find a course matching \u201c"
               f"{spec['unknown_hint']}\u201d in the record, so I don't "
               f"know which {target} you mean. The courses on the "
               f"record are: {names}. Name the course and the ask is "
               "set up here at once.")
        _record(role, utterance, "meeting_request", "no_match")
        payload = {"question": spec.get("text") or utterance,
                   "intent": "meeting_request", "results": {},
                   "summary": say, "sources": ["the record"],
                   "data_source": "Checked against ZeroTape's record."}
        return [_turn("answer", say, answer=payload)]
    if target in ("mentor", "teacher") and not module \
            and not spec.get("direct"):
        options = []
        for m in _module_rows():
            options.append({
                "label": f"The {m['id']} ({m['name']}) {target}",
                "resume": {"action": "request_meeting",
                           "slots": {**spec, "module": m["id"],
                                     "course_name": m["name"],
                                     "target_role": target},
                           "utterance": utterance}})
        if options:
            _record(role, utterance, "meeting_request", "clarified")
            return [_turn("clarify",
                          f"Which {target} do you mean? There is one "
                          "for each course — pick the course and I "
                          "will set the ask up.", options=options)]
    if not target:
        # A course was named but no person: the course's mentor is
        # the person a meeting about a subject goes to.
        target = "mentor"
    # Resolve the person the ask goes to: a named student, a named
    # person, or the seat the course / role points at.
    if spec.get("target_student_id"):
        tident = meets_service.identity_for_student(
            spec["target_student_id"])
    elif spec.get("target_person_id"):
        tident = meets_service.identity_for_person(
            spec["target_person_id"])
    else:
        tident = meets_service.identity_for(target, None, module)
    if not tident:
        tident = {"key": f"role:{target}", "role": target, "id": None,
                  "name": ROLE_LABELS.get(target, target)}
    parsed = meets_service.parse_when(spec.get("when") or utterance)
    if parsed["day_offset"] is None and parsed["daypart"] is None:
        parsed = meets_service.parse_when(utterance)
    when_label = meets_service.bucket_label(parsed["day_offset"],
                                            parsed["daypart"])
    if module:
        person_label = f"the {module} ({spec.get('course_name')}) {target}"
        named = tident.get("name")
        who = (f"{named} — {person_label}" if named
               and named != ROLE_LABELS.get(target) else person_label)
    elif tident["role"] == "student":
        person_label = tident["name"]
        who = person_label
    else:
        person_label = f"the {ROLE_LABELS.get(target, target)}"
        who = person_label
    kind = "a virtual meeting" if spec.get("virtual") else "a meeting"
    if parsed["day_offset"] is None and parsed["daypart"] is None:
        meet_words = f"{kind} at a time that suits you both"
    else:
        meet_words = f"{kind} {when_label}"
    # The topic names the meet and the person; the WHEN lives in the
    # bucket beside it, so sentences that add the time ("Booked —
    # <topic>, today afternoon") never say it twice.
    topic = f"{kind} with {person_label}"
    say = ("Yes — this is a real thing here: ZeroTape books meetings "
           "between the people inside it, agent to agent. The ask "
           f"goes to {who} in their own ZeroTape home, asking for "
           f"{meet_words}. They can say yes, offer another time, or "
           "say no — and their answer comes back to your home here. "
           "No outside calendar is touched and nobody's schedule is "
           "guessed at. The ask is ready below — say yes and it goes.")
    _record(role, utterance, "meeting_request", "proposed")
    _record(role, utterance, "create_meet", "awaiting_confirmation")
    payload = {"question": spec.get("text") or utterance,
               "intent": "meeting_request", "results": {},
               "summary": say, "sources": [],
               "data_source": "A real booking flow — on your yes the "
               "ask becomes a record both sides can see."}
    turns = [_turn("answer", say, answer=payload)]
    slots = {"target_role": target, "target_identity": tident,
             "target_label": person_label, "module": module,
             "course_name": spec.get("course_name"), "topic": topic,
             "meeting": True, "when_words": spec.get("when") or "",
             "day_offset": parsed["day_offset"],
             "daypart": parsed["daypart"],
             "virtual": bool(spec.get("virtual"))}
    pending = {"action": "create_meet", "slots": slots,
               "say": _confirm_say("create_meet", slots),
               "utterance": utterance}
    if confirm_sink is not None:
        confirm_sink.append(_confirm_turn(pending))
    else:
        turns.append(_confirm_turn(pending))
    return turns


_LEADING_GREETING = re.compile(
    r"^\s*(wassup|hello|hey|hi|hiya|howdy|namaste|"
    r"good morning|good afternoon|good evening)\b", re.I)
_LEADING_THANKS = re.compile(r"^\s*(thanks|thank you)\b", re.I)
_SOCIAL_SPLIT = re.compile(
    r"^(wassup|hello|hey|hi|hiya|howdy|good morning|good afternoon|"
    r"good evening|thanks|thank you)\s*,\s*(.+)$", re.I)


def _leading_social(text: str) -> str | None:
    """A message that OPENS socially ("hey, also move that deadline…"):
    the greeting is a clause of its own, wherever the segmenter left
    it — it gets its warm acknowledgement AND the order still runs."""
    if _LEADING_THANKS.match(text or ""):
        return "thanks"
    if _LEADING_GREETING.match(text or ""):
        return "greeting"
    return None


def handle(text: str, role: str, student_id: str | None = None,
           context: list[dict] | None = None, resume: dict | None = None,
           history: list[dict] | None = None) -> dict:
    """One message in, a list of conversation turns out."""
    role = (role or "developer").lower()
    text = (text or "").strip()
    command_id = f"cc-{uuid.uuid4().hex[:8]}"
    turns: list[dict] = []

    if resume:
        intent = {"action": resume.get("action"), "slots": resume.get("slots") or {},
                  "segment": text, "utterance": resume.get("utterance") or text,
                  "interpreted": bool(resume.get("interpreted"))}
        if intent["action"] == "request_meeting":
            # A tapped clarify option on the meeting flow (beta.29.2):
            # the course is pinned now — build the proposal.
            turns.extend(_meeting_turns(intent["slots"], role, text))
            return {"turns": turns, "command_id": command_id}
        if intent["action"]:
            turns.extend(_process(intent, role, student_id, context))
            return {"turns": turns, "command_id": command_id}

    # Thread memory (beta.29.2): the deterministic layer reads the
    # thread before anything else speaks. A bare yes binds to the
    # open proposal — running the real confirm path — and a status
    # follow-up is answered from the thread and the record. Neither
    # may fall through to open conversation or general knowledge.
    hist = _clean_history(history)
    bound = _bind_follow_up(text, role, student_id, hist)
    if bound is not None:
        return {"turns": bound, "command_id": command_id}

    # Segment, with one beta.25 addition: a leading social clause
    # ("hey, also move the deadline…") is split off first, so the
    # greeting is a segment of its own and the order stays whole.
    segments: list[str] = []
    for seg in _split(text):
        m = _SOCIAL_SPLIT.match(seg)
        if m and m.group(2).strip():
            segments.append(m.group(1))
            segments.append(m.group(2).strip())
        else:
            segments.append(seg)

    # Classify every segment. Governed command matchers run FIRST, in
    # their pinned order — conversation can never steal an order, a
    # question about the record, or a governed answer.
    intents: list[dict] = []
    questions: list[str] = []
    casuals: list[str] = []
    statuses: list[str] = []
    drafts: list[str] = []
    notyets: list[dict] = []
    meetings: list[dict] = []
    leftovers: list[str] = []
    for seg in segments:
        intent = _match_segment(seg, role)
        if intent:
            intent["utterance"] = text
            intents.append(intent)
            continue
        # Meeting requests (beta.29.2): capability-shaped, so they
        # are claimed deterministically here — before small talk,
        # before open conversation could promise a schedule check.
        meet = _meeting_request(seg, role)
        if meet:
            meetings.append(meet)
            continue
        kind = converse.casual_kind(seg)
        if kind:
            casuals.append(kind)
            continue
        # The brain-reference intents (2026-11-14): "what needs me"
        # is a triage question and "is everything okay" asks for a
        # real check — both are deterministic record answers, claimed
        # here before the short status summary can take them (its
        # patterns overlap theirs on purpose). A segment naming a
        # student or a course is a record question as before, not a
        # triage or a check.
        if ask_service.brain_signals(seg) is not None \
                and not re.search(r"\bs-\d{3}\b", seg.lower()) \
                and not re.search(r"\b[a-z]{2,4}\s?\d{3,4}\b", seg.lower()):
            questions.append(seg)
            continue
        if converse.is_status(seg):
            statuses.append(seg)
            continue
        if converse.draft_request(seg):
            drafts.append(seg)
            continue
        spec = _not_yet(seg)
        if spec:
            notyets.append(spec)
            continue
        # beta.29.1: a record question in statement clothing ("any
        # serious dates clashing") belongs to the record, not to open
        # conversation — the routed-question path answers it from the
        # record deterministically, with or without an AI key. It runs
        # after the not-yet specs on purpose: "email the assistant
        # about the coming planner" is an email request first.
        if ask_service.record_signals(seg) is not None:
            questions.append(seg)
            continue
        if _QUESTION_START.match(seg) or seg.rstrip().endswith("?"):
            questions.append(seg)
        else:
            leftovers.append(seg)

    # The open-intent step (the ladder's second rung): a leftover that
    # reads as an order may still be interpreted — advisory only, the
    # proposal walks the same governed path as a grammar match.
    if leftovers and not intents and not questions and not meetings:
        guess = _interpret_llm(text, role, context)
        if guess:
            guess["utterance"] = text
            intents.append(guess)
            leftovers = []

    confirm_turns: list[dict] = []

    if casuals:
        payload = converse.casual_payload(casuals[0], role, student_id, text)
        _record(role, text, "conversation", "conversation")
        turns.append(_turn("answer", payload["summary"], answer=payload))
    if statuses:
        payload = converse.status_payload(role, student_id, text)
        _record(role, text, "conversation", "conversation")
        turns.append(_turn("answer", payload["summary"], answer=payload))
    if questions:
        turns.extend(_routed_question_turns(" ".join(questions), role,
                                            student_id, text, hist))
    for spec in notyets:
        turns.extend(_not_yet_turns(spec, role, student_id, text,
                                    confirm_turns))
    for spec in meetings:
        turns.extend(_meeting_turns(spec, role, text, confirm_turns))
    for seg in drafts:
        payload = converse.draft_payload(seg, role)
        _record(role, text, "conversation", "conversation")
        turns.append(_turn("answer", payload["summary"], answer=payload))

    shared: dict = {}
    for intent in intents:
        if intent["action"] == "rule_card":
            # The card IS the confirm surface (beta.46): it opens
            # inline, the teacher writes the rule inside it, sees
            # the understood reading, and the Dean-agent check runs
            # from the card — the receipt lands in the same thread.
            from . import teacher_rules as _tr
            me = meets_service.identity_for(role, student_id)
            mods = _tr.teacher_modules(me["id"])
            _record(role, text, "rule_card", "opened")
            turns.append(_turn(
                "rule_card",
                "Of course — the card below is yours. Write the rule "
                "in your own words; you will see what ZeroTape "
                "understood before anything goes live."
                if mods else
                "The card below is yours — though ZeroTape holds no "
                "classes in your name yet, so a rule would have "
                "nothing to cover for now.",
                modules=mods))
            continue
        if intent["action"] == "ask_person" \
                and intent["slots"].get("target_role") == role:
            turns.extend(_self_ask_turns(intent, role, student_id, text,
                                         confirm_turns))
            continue
        for t in _process(intent, role, student_id, context, shared):
            if t["type"] == "confirm":
                confirm_turns.append(t)
            else:
                turns.append(t)

    if leftovers:
        # The ladder's floor: an open request that matched nothing is
        # still answered conversationally — never pack-refused. (A
        # fragment the fixed record router owns — "decisions by the
        # dean" — is still answered by the router first.)
        joined = " ".join(leftovers)
        fixed = ask_service.routed_answer(joined, role=role,
                                          student_id=student_id)
        if fixed is not None:
            _record(role, text, "question", "answered",
                    intent=fixed.get("intent"))
            turns.append(_turn("answer", fixed.get("summary") or "",
                               answer=fixed))
        else:
            payload = converse.general_payload(joined, role,
                                               flavour="statement",
                                               history=hist)
            _record(role, text, "conversation", "conversation")
            turns.append(_turn("answer", payload["summary"], answer=payload))

    if not casuals and turns:
        # A message that OPENED socially but was not itself small talk
        # ("hey, also move that deadline to friday"): the greeting is
        # acknowledged warmly AND everything else still ran.
        lead = _leading_social(text)
        if lead:
            payload = converse.casual_payload(lead, role, student_id, text)
            _record(role, text, "conversation", "conversation")
            turns.insert(0, _turn("answer", payload["summary"],
                                  answer=payload))

    if not turns and not confirm_turns:
        turns.append(_turn("note", "Say the word — a question, an order, "
                           "a draft, or just talk. I am listening."))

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
