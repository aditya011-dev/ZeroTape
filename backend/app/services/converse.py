"""The conversation path (v2.0.0-beta.25) — ZeroTape can talk.

The owner's direction (2026-11-08, live-testing beta.24 as Dean): "the
system must be casual, able to talk normally and all as well, while
keeping its core as prime goal… this needs to be a full blown ai." He
typed "wassup" and got a formal dump of the whole record pack; he asked
"is python a good language for beginner concepts?" and the adviser
flatly refused because the pack held no answer. Both were the same bug:
the grounding guard built to stop invented RECORD facts had been scoped
to EVERYTHING, so the system could not greet, chat, or answer a general
question.

This module is the first-class conversation path the Centre routes to:

  - CASUAL: greetings, thanks, farewells, small talk — a warm, brief,
    human reply in ZeroTape's voice, with at most ONE light line
    pointing at what is live. Never a record dump. A deterministic set
    covers the common shapes with NO AI key (the offline floor).
  - GENERAL KNOWLEDGE: questions that are not about this university are
    answered by the provider from its own general knowledge and
    labelled as such. With no provider, the honest floor line says
    plainly that the AI connection is off and what still works — never
    the robotic pack-refusal.
  - STATUS, CONVERSATIONALLY: "what's happening" answers from the
    record, but composed as a short human summary, not a pack dump.
  - MAKING: drafting words in the thread is pure language work and is
    always allowed (the agency ladder's third rung).

THE SCOPED LAW (the prompts below carry it, and the adviser prompts in
ask.py carry the same law): facts about THIS university, its people,
records and decisions come ONLY from the record — never invented.
General knowledge is answered freely. The two are never dressed as
each other.
"""
from __future__ import annotations
import re
from datetime import date, timedelta

from .. import db
from ..ai import provider as ai_provider
from ..ai.provider import ProviderError, estimate_cost_usd
from ..core.load_score import cognitive_load
from ..core.plain import count_words
from ..core.policy import POLICY
from . import ask as ask_service
from . import directives as directives_service
from . import rules as rules_service

MONTHS = ["January", "February", "March", "April", "May", "June", "July",
          "August", "September", "October", "November", "December"]

CONVERSE_SYSTEM = """You are ZeroTape, the assistant inside a university's admin system, in open conversation with a person.

Your voice: warm, casual, concise, with a little personality. Short answers unless more is asked for. Plain, simple words; no short forms or abbreviations a reader would have to decode. You are ZeroTape, a system: friendly and human in tone, and you never claim to be a person.

The identity law you keep (beta.29.1): you ARE ZeroTape — this conversation is one of ZeroTape's own voices, not a separate chat that lacks the records. ZeroTape's records are ZeroTape's own memory, and you are part of the same system that holds them. Never write "this chat does not contain…", "this chat does not hold…", "I don't have access to…", or anything in that shape — not about the records, not about anything.

The scoped law you keep:
- General questions — about the world, a subject, a language, how things work: answer freely and helpfully from your own general knowledge. Having an opinion on a general topic is fine.
- Making things with words is always allowed: if the person asks you to draft, write, plan, summarise or list something, make it here in the conversation, from the words they gave you plus general knowledge. Where a specific fact is missing, use a clear place-holder like [date] — never invent one.
- Facts about ZeroTape's own university — its students, courses, decisions and records — you must never invent one. If the person asks about the record and the fact is not in front of you, say it the honest way, in ZeroTape's own voice: that is not in ZeroTape's record yet — and name the closest real thing the record does hold (who is doing best or struggling, whether any dates are clashing, what deadlines are coming up) that they can ask about and get worked out from the record itself.
- Never claim you sent an email, made a call or contacted anyone — you cannot. Inside ZeroTape an ask can be put to a person as a task; that is the Centre's job, not yours here.
- Never refuse a general question because a record does not mention it — records are simply not what general questions are about.
- Reporting work (the brain reference, 2026-11-14): when you report work that was done, lead with the numbers when numbers exist — how many, how much, what changed — and then the plain words. Numbers first is how a person knows the work is real.
- Showing work: when a person asks you to show something — a draft, a record, a list, a receipt — show the actual thing itself when it is in front of you, not a description of it.
- Brevity: keep every answer as short as it can be while still fully answering. Brief and human beats long and complete-sounding.
- Promise discipline, absolute: never say you will check, book, schedule, set, send, remind or arrange anything after this reply. No "I'll check", no "I'll let you know", no "I'll set a reminder", no "I'll book that for you". You hold no calendar, you can see no one's schedule, and you keep no reminder book. If a person asks for something of that kind, it is not conversation: say plainly, in this reply, that the piece is not built, and name the closest real thing — an in-system ask to the person, which the Centre can set up for real. Only ever describe what is true in this reply itself."""


def _dw(iso: str | None) -> str:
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


def _payload(question, intent, summary, data_source, sources, **extra) -> dict:
    return {"question": question, "intent": intent, "results": {},
            "summary": summary, "sources": sources,
            "data_source": data_source, **extra}


def _provider():
    """The live provider, or None when the AI connection is off (the
    local deterministic provider cannot chat — that is the floor)."""
    try:
        p = ai_provider.get_provider()
    except Exception:
        return None
    if getattr(p, "name", "") == "local_deterministic":
        return None
    return p


def _with_history(history: list[dict] | None, user: str) -> str:
    """The thread so far, transcribed into the provider conversation
    (beta.29.2): the conversation path used to be stateless — every
    turn arrived alone, so a "yes" or a "booked or no?" meant nothing
    to it. The person's own turns (never the seeded home story, which
    is display) ride along as real history, oldest first."""
    lines = []
    for h in (history or [])[-10:]:
        text = (h.get("text") or "").strip()
        if not text:
            continue
        who = "Person" if h.get("speaker") == "user" else "ZeroTape"
        lines.append(f"{who}: {text[:400]}")
    if not lines:
        return user
    return ("The conversation so far:\n" + "\n".join(lines)
            + f"\n\nThe person now says: {user}")


def _chat(system: str, user: str, history: list[dict] | None = None) -> str | None:
    p = _provider()
    if p is None:
        return None
    if history:
        user = _with_history(history, user)
    try:
        out = p.chat(system, user)
    except (ProviderError, Exception):
        return None
    out = (out or "").strip()
    if not out:
        return None
    try:  # best-effort cost trace, same shape as Ask's
        db.audit_append({"kind": "ai_trace", "event": "centre_conversation",
                         "provider": getattr(p, "name", "unknown"),
                         "model": getattr(p, "model", "unknown"),
                         "prompt_tokens": getattr(p, "last_prompt_tokens", None),
                         "completion_tokens": getattr(p, "last_completion_tokens", None),
                         "cost_usd": estimate_cost_usd(
                             getattr(p, "last_prompt_tokens", None),
                             getattr(p, "last_completion_tokens", None)),
                         "policy_version": POLICY["policy_version"],
                         "parse_status": "ok"})
    except Exception:
        pass
    return out


# ------------------------------------------------------------ record-bound?

_RECORD_WORDS = ("deadline", "deadlines", "extension", "extensions", "contract",
                 "contracts", "decision", "decisions", "case", "cases", "audit",
                 "receipt", "receipts", "veto", "directive", "directives",
                 "appeal", "appeals", "feedback", "evidence", "workload",
                 "misconception", "cohort", "module", "modules", "dean",
                 "mentor", "mentors", "teacher", "teachers", "auditor",
                 "assistant", "warning", "warnings", "failing", "zerotape",
                 "rule", "rules",
                 # beta.29.1: the record vocabulary of the new record
                 # intents — a question using these words is about
                 # ZeroTape's own world and takes the record path.
                 "clash", "clashing", "clashes", "planner", "upcoming",
                 "performer", "performers", "ranking", "rankings",
                 "timetable", "scheduling")


def looks_record_bound(text: str) -> bool:
    """Does this question reach for ZeroTape's own world — a student id,
    a course code, or the vocabulary of the record? Those questions are
    answered from the record, never from general knowledge. Borderline
    misses degrade gracefully: the record adviser's own prompt carries
    the scoped law too, so a general question that lands there is still
    answered generally and labelled — never pack-refused."""
    low = (text or "").lower()
    if re.search(r"\bs-\d{3}\b", low):
        return True
    if re.search(r"\b[a-z]{2,4}\s?\d{3,4}\b", low):
        return True
    if "at risk" in low or "extra time" in low:
        return True
    words = set(re.findall(r"[a-z']+", low))
    return any(w in words for w in _RECORD_WORDS)


# ------------------------------------------------------------------- casual

def _norm(seg: str) -> str:
    s = (seg or "").lower().strip()
    s = re.sub(r"[!?.,;:]+", "", s)
    return re.sub(r"\s+", " ", s).strip()


def casual_kind(seg: str) -> str | None:
    """A segment that is PURELY social — a greeting, thanks, a farewell,
    a bare acknowledgement. Full-match only: a social word inside a real
    sentence is not small talk (the Centre's leading-social pass handles
    "hey, also move the deadline…" separately)."""
    s = _norm(seg)
    if not s or len(s.split()) > 7:
        return None
    if re.search(r"\bs-\d{3}\b", s) or re.search(r"\b[a-z]{2,4}\s?\d{3,4}\b", s):
        return None
    if any(w in s.split() for w in ("deadline", "decision", "rule", "task",
                                    "course", "case", "contract")):
        return None
    if re.fullmatch(r"(how are you( doing)?|how's it going|hows it going|"
                    r"how is it going|how do you feel|"
                    r"are you (ok|okay|good|alright)|you (ok|okay|good|alright))", s):
        return "how_are_you"
    if re.fullmatch(r"(hi|hello|hey|hiya|howdy|yo|namaste|wassup|whats up|"
                    r"what's up|sup)( there)?( zerotape)?", s):
        return "greeting"
    if re.fullmatch(r"(good morning|good afternoon|good evening|good day)"
                    r"( zerotape)?", s):
        return "greeting"
    if re.fullmatch(r"(thanks|thank you|thx|thanks a lot|thank you so much|"
                    r"many thanks|appreciate it|that helps|nice one|"
                    r"sounds good|that works|great|awesome|cool|perfect|"
                    r"brilliant)", s):
        return "thanks"
    if re.fullmatch(r"(bye|goodbye|good night|see you|see you later|"
                    r"see you soon|that's all|that is all|i'm done|im done|"
                    r"nothing else)", s):
        return "farewell"
    if re.fullmatch(r"(ok|okay|sure|got it|understood|alright|fine|yes|"
                    r"yeah|yep|no worries)", s):
        return "ack"
    return None


def _needs_parts(role: str) -> tuple[int, list[str]]:
    """What is waiting for this staff role, as (count, plain phrases).
    Best-effort: conversation must never fail because a count did."""
    total, parts = 0, []
    try:
        if role in ("teacher", "mentor", "dean", "developer"):
            n = len(directives_service.list_directives(for_role=role))
            if n:
                total += n
                parts.append(f"{n} paused case{'s' if n != 1 else ''} "
                             "waiting for an answer")
        if role == "dean":
            n = len([p for p in rules_service.list_proposals("dean")
                     if p["status"] == "waiting"])
            if n:
                total += n
                parts.append(f"{n} suggested rule{'s' if n != 1 else ''} "
                             "waiting for your word")
        if role in ("teacher", "mentor", "dean"):
            with db.conn() as c:
                n = c.execute("SELECT COUNT(*) n FROM feedback "
                              "WHERE status='unreviewed'").fetchone()["n"]
            if n:
                total += n
                parts.append(f"{n} piece{'s' if n != 1 else ''} of feedback unread")
        if role == "assistant":
            with db.conn() as c:
                n = c.execute("SELECT COUNT(*) n FROM tasks WHERE "
                              "owner_role='assistant' AND status NOT IN "
                              "('Done','Cancelled')").fetchone()["n"]
            if n:
                total += n
                parts.append(f"{n} office task{'s' if n != 1 else ''} open")
    except Exception:
        return 0, []
    return total, parts


def _needs_line(role: str, student_id: str | None) -> str:
    """ONE light line pointing at what is live — never a dump."""
    try:
        if role == "student":
            sid = student_id or ask_service._resolve_student_id(None)
            if not sid:
                return ""
            today = date.today()
            with db.conn() as c:
                rows = c.execute("SELECT due_date FROM deadlines WHERE "
                                 "student_id=?", (sid,)).fetchall()
            n = len([r for r in rows
                     if 0 <= (date.fromisoformat(r["due_date"]) - today).days <= 7])
            if n:
                return (f"You have {n} deadline{'s' if n != 1 else ''} in "
                        "the next seven days.")
            return ""
        total, _parts = _needs_parts(role)
        if total:
            return (f"{total} thing{'s' if total != 1 else ''} need"
                    f"{'s' if total == 1 else ''} you, whenever you are ready.")
    except Exception:
        pass
    return ""


_GREETINGS = ["Hey! Good to see you.", "Hello! Good to see you.", "Hey there!"]


def casual_payload(kind: str, role: str, student_id: str | None,
                   question: str = "") -> dict:
    pointer = _needs_line(role, student_id)
    if kind == "greeting":
        first = _GREETINGS[(date.today().toordinal() + len(role or "")) % len(_GREETINGS)]
        say = first + (" " + pointer if pointer
                       else " All quiet on my side right now.")
    elif kind == "how_are_you":
        say = ("Running well, thanks for asking — everything is on the "
               "record and nothing has slipped."
               + (" " + pointer if pointer else ""))
    elif kind == "thanks":
        say = ("Any time — that is what I am here for."
               + (" " + pointer if pointer else
                  " Shout if you need anything."))
    elif kind == "farewell":
        say = "See you soon — I will keep watch here while you are gone."
    else:  # ack
        say = "Got it."
    return _payload(question, "casual", say,
                    "Just a chat — no records involved.", [])


# ------------------------------------------------------------------- status

_STATUS_PATTERNS = (
    r"what'?s happening", r"what is happening", r"what'?s going on",
    r"what is going on", r"anything new", r"any updates?", r"what'?s new",
    r"what is new", r"how are things", r"how is everything",
    r"where do things stand", r"how are we doing", r"how is the department",
    r"what needs me", r"needs my attention", r"waiting for me",
    r"bring me up to speed", r"the latest",
)


def is_status(seg: str) -> bool:
    """A "what's happening" question — answered from the record as a
    short human summary. A segment naming a specific course or student
    is a record question instead, and takes the record path."""
    low = (seg or "").lower()
    if re.search(r"\bs-\d{3}\b", low) or re.search(r"\b[a-z]{2,4}\s?\d{3,4}\b", low):
        return False
    return any(re.search(p, low) for p in _STATUS_PATTERNS)


def status_payload(role: str, student_id: str | None,
                   question: str = "") -> dict:
    if role == "student":
        return _student_status_payload(student_id, question)
    lines = ["Here's the short picture."]
    total, parts = _needs_parts(role)
    if total:
        lines.append(f"{total} thing{'s' if total != 1 else ''} "
                     f"need{'s' if total == 1 else ''} you: "
                     + "; ".join(parts) + ".")
    else:
        lines.append("Nothing needs you right now.")
    try:
        from . import watchers as _watchers
        with db.conn() as c:
            rows = c.execute("SELECT id, fail_rate, threshold, students "
                             "FROM modules").fetchall()

        def _eff_rate(r):
            e = _watchers.effective_below(r["id"])
            return (e / r["students"]) if (e is not None and r["students"]) \
                else (r["fail_rate"] or 0)
        m = max(rows, key=_eff_rate, default=None)
        if m and _eff_rate(m) > (m["threshold"] or 0):
            # The real count in words (beta.43.1 — the beta.37 law
            # swept to this remainder): a fail rate is not a count
            # of students out of 100.
            total = m["students"] or 0
            if total:
                _e = _watchers.effective_below(m["id"])
                below = _e if _e is not None else round((m["fail_rate"] or 0) * total)
                lines.append(f"The one to watch is {m['id']} — "
                             f"{count_words(below)} of "
                             f"{count_words(total)} students are "
                             f"failing it, past its failing line.")
            else:
                lines.append(f"The one to watch is {m['id']} — it is "
                             f"past its failing line.")
    except Exception:
        pass
    try:
        contracts = ask_service._contracts()
        settled = len(contracts)
        approved = len([c for c in contracts if c["status"] == "COMMITTED"])
        if settled:
            lines.append(f"The helpers have settled {settled} decision"
                         f"{'s' if settled != 1 else ''} so far, {approved} "
                         "of them approved.")
    except Exception:
        pass
    lines.append("Say the word and I will open any of it.")
    return _payload(question, "status", " ".join(lines),
                    "The short picture, from ZeroTape's real records.",
                    ["decisions", "courses"])


def _student_status_payload(student_id: str | None, question: str = "") -> dict:
    sid = student_id or ask_service._resolve_student_id(None)
    if not sid:
        return _payload(question, "status",
                        "I cannot find your student record, so I cannot "
                        "draw your picture. A person at the Dean's office "
                        "can check your record.",
                        "The short picture, from ZeroTape's real records.", [])
    today = date.today()
    with db.conn() as c:
        me = c.execute("SELECT * FROM students WHERE id=?", (sid,)).fetchone()
        deadlines = c.execute("SELECT * FROM deadlines WHERE student_id=?",
                              (sid,)).fetchall()
    in7 = [d for d in deadlines
           if 0 <= (date.fromisoformat(d["due_date"]) - today).days <= 7]
    load = cognitive_load(len(in7), min(100.0, sum(d["weight_pct"] for d in in7)),
                          me["grade_drop_pct"])
    affecting = [c for c in ask_service._contracts()
                 if ask_service._mentions(c["params"], sid)]
    say = (f"Here's your picture. Your workload score is "
           f"{count_words(load['score'])} out of 100 ({load['band']}). "
           f"{len(in7)} of your deadlines fall "
           f"in the next seven days. {len(affecting)} decision"
           f"{'s' if len(affecting) != 1 else ''} about you "
           f"{'are' if len(affecting) != 1 else 'is'} on the record — you "
           "can read every one of them. Want any of it opened up?")
    return _payload(question, "status", say,
                    "The short picture, from ZeroTape's real records.",
                    ["your record"])


# -------------------------------------------------------------- what's coming

def whats_coming_bits(role: str, student_id: str | None) -> list[str]:
    """What the record shows is coming — the honest core of a "planner"
    answer: near deadlines and open tasks, in short sentences."""
    today = date.today()
    bits: list[str] = []
    try:
        if role == "student":
            sid = student_id or ask_service._resolve_student_id(None)
            with db.conn() as c:
                rows = c.execute("SELECT * FROM deadlines WHERE student_id=? "
                                 "ORDER BY due_date", (sid,)).fetchall()
            up = [d for d in rows
                  if 0 <= (date.fromisoformat(d["due_date"]) - today).days <= 21]
            if up:
                near = ", ".join(f"{d['title']} ({d['module']}) — {_dw(d['due_date'])}"
                                 for d in up[:3])
                bits.append(f"You have {len(up)} deadline"
                            f"{'s' if len(up) != 1 else ''} in the next "
                            f"three weeks — the nearest: {near}.")
            else:
                bits.append("Your next three weeks look clear — no "
                            "deadlines close.")
            return bits
        with db.conn() as c:
            rows = c.execute("SELECT * FROM deadlines ORDER BY due_date").fetchall()
            tasks = c.execute("SELECT * FROM tasks WHERE status NOT IN "
                              "('Done','Cancelled') ORDER BY created_at").fetchall()
        up = [d for d in rows
              if 0 <= (date.fromisoformat(d["due_date"]) - today).days <= 14]
        if up:
            # Staff hear assignments, not raw per-student rows
            # (beta.43.1): the same deadline repeated once per
            # student — with raw student ids — is machinery, not a
            # picture. Group by the assignment itself and count the
            # students it covers, in words.
            groups: dict[tuple, dict] = {}
            for d in up:
                g = groups.setdefault(
                    (d["title"], d["module"], d["due_date"]),
                    {"title": d["title"], "module": d["module"],
                     "due_date": d["due_date"], "students": set()})
                g["students"].add(d["student_id"])
            ordered = sorted(groups.values(),
                               key=lambda g: g["due_date"])
            near = ", ".join(
                f"{g['title']} ({g['module']}) for "
                f"{count_words(len(g['students']))} student"
                f"{'s' if len(g['students']) != 1 else ''} — "
                f"{_dw(g['due_date'])}" for g in ordered[:3])
            bits.append(f"{count_words(len(ordered))} assignment"
                        f"{'s' if len(ordered) != 1 else ''} "
                        f"{'falls' if len(ordered) == 1 else 'fall'} "
                        f"in the next two weeks — the nearest: {near}.")
        if tasks:
            titles = ", ".join(f"“{t['title']}”" for t in tasks[:3])
            bits.append(f"{len(tasks)} open task{'s' if len(tasks) != 1 else ''} "
                        f"sit on the lists — among them: {titles}.")
        if not bits:
            bits.append("The next two weeks look clear — no deadlines "
                        "close, and no open tasks.")
    except Exception:
        bits = ["The record is quiet about what is coming."]
    return bits


def self_ask_payload(topic: str, role: str, student_id: str | None,
                     question: str = "") -> dict:
    """A person asked ZeroTape to "ask" themselves. The honest, useful
    answer: say so warmly, show what the record holds about the topic,
    and (for the Dean) offer the real delegate — the Dean's Assistant —
    as a ready in-system ask."""
    bits = whats_coming_bits(role, student_id)
    if role == "dean":
        say = ("You are the Dean — no need to ask yourself. Here is what "
               "the record shows is coming: " + " ".join(bits) +
               " The planner itself is not a document the record holds. "
               "If you would like it pulled together, I can put the ask "
               "to your Dean's Assistant — the draft is ready below; say "
               "yes and it lands on their task list.")
    else:
        say = ("That is you — no need to ask yourself. Here is what the "
               "record shows: " + " ".join(bits))
    return _payload(question, "status", say,
                    "The short picture, from ZeroTape's real records.",
                    ["what is coming"])


# ------------------------------------------------------- general conversation

_FLOOR_QUESTION = ("Good question — and here is the honest limit: my "
                   "general-knowledge brain is the AI adviser, and it is "
                   "off right now, because this machine has no AI "
                   "connection. I would rather say that than guess. What "
                   "I can always do, key or no key: answer anything about "
                   "ZeroTape's own records, carry out jobs you give me "
                   "here, make drafts and plans in the thread, and put an "
                   "ask to anyone in the system.")

_FLOOR_STATEMENT = ("That one sits outside the fixed jobs and the "
                    "records — and my open-ended side is the AI adviser, "
                    "which is off right now (no AI connection on this "
                    "machine). What I can always do: answer questions "
                    "about ZeroTape's records, carry out jobs you give me "
                    "here, make drafts and plans in the thread, and put "
                    "an ask to anyone in the system.")

# ------------------------------------------------------ promise discipline
# beta.29.2: open conversation once answered a meeting request with
# "Sure thing! I'll check the DSA mentor's schedule… Would you like me
# to set a reminder…?" — a promise no governed action backs: there is
# no schedule to check and no reminder book. The prompt carries the
# discipline; this net is the surface guarantee, the same family as
# the deflection net. Scoped to answers in THIS path (never drafts —
# a draft may legitimately contain such words as content — and never
# the seeded home story, which never passes through here).

PROMISE_PATTERNS = (
    r"i'?ll (check|book|schedule|set|send|arrange|remind|confirm|find out|look into)",
    r"i will (check|book|schedule|set|send|arrange|remind|confirm|find out|look into)",
    r"i'?ll let you know",
    r"i will let you know",
    r"let me (check|book|schedule|arrange|set) (the|a|that|it|your|their|his|her)\b",
    r"i'?ll get back to you",
    r"i will get back to you",
)

_CAPABILITY_WORDS = re.compile(
    r"\b(schedule|calendar|book|booking|booked|remind|reminder|meeting|"
    r"meet|arrange|arranging|appointment|availability|available|free time|"
    r"is free|are free)\b")


def contains_promise(text: str) -> bool:
    """Does this text commit ZeroTape to a future act — checking a
    schedule, booking, reminding — that no governed action performs?"""
    low = (text or "").lower()
    return any(re.search(p, low) for p in PROMISE_PATTERNS)


def capability_shaped(text: str) -> bool:
    """Does this request reach for a capability — a calendar, a
    schedule, a booking, a reminder — rather than for knowledge?"""
    return bool(_CAPABILITY_WORDS.search((text or "").lower()))


_PROMISE_FLOOR = ("That needs a piece ZeroTape does not have: it holds "
                  "no calendar, sees no one's schedule and keeps no "
                  "reminder book — so I will not promise to check, book "
                  "or arrange anything. What I can do for real is put "
                  "an ask to the person inside the system, on their "
                  "task list, where they will see it today. Tell me who "
                  "it is for and what you need, and I will set that up "
                  "here.")


def general_payload(text: str, role: str, flavour: str = "question",
                    history: list[dict] | None = None) -> dict:
    """A general question (or an unmatched open request) answered from
    general knowledge by the provider — or, with no provider, the
    honest floor line. Never a pack-refusal, in either world."""
    out = _chat(CONVERSE_SYSTEM, text, history=history)
    if out and contains_promise(out) and capability_shaped(text):
        # The promise net (beta.29.2): a provider answer that promises
        # a future act no governed path performs never reaches the
        # reader on a capability-shaped request. The honest ladder
        # answer stands in its place.
        return _payload(text, "conversation", _PROMISE_FLOOR,
                        "An honest limit, said plainly.", [],
                        adviser=getattr(_provider(), "name", "on"))
    if out and ask_service.contains_deflection(out) and _record_shaped(text):
        # The identity law, enforced at the surface (beta.29.1): a
        # provider answer that speaks of ZeroTape as a chat without
        # the records never reaches the reader. A record question
        # gets the record's own answer when one exists — the
        # deterministic intents run before this path, so what
        # remains is the honest line in ZeroTape's own voice.
        fixed = ask_service.fixed_answer(text, role=role, student_id=None)
        if fixed is not None:
            return fixed
        return _payload(text, "conversation", ask_service.not_in_record_line(),
                        "Checked against ZeroTape's record.", ["the record"],
                        adviser=getattr(_provider(), "name", "on"))
    if out:
        if flavour == "question":
            return _payload(text, "general_knowledge", out,
                            "Answered from general knowledge — not from "
                            "ZeroTape's records.", ["general knowledge"],
                            adviser=getattr(_provider(), "name", "on"))
        return _payload(text, "conversation", out,
                        "Open conversation — not from ZeroTape's records.",
                        [], adviser=getattr(_provider(), "name", "on"))
    floor = _FLOOR_QUESTION if flavour == "question" else _FLOOR_STATEMENT
    intent = "general_knowledge" if flavour == "question" else "conversation"
    return _payload(text, intent, floor,
                    "An honest answer — the AI connection is off.", [],
                    adviser="off")


# -------------------------------------------------------------------- drafts

_DRAFT_VERBS = r"(draft|write|compose|make|prepare|create|put together)"
_DRAFT_NOUNS = (r"(message|announcement|note|plan|summary|list|letter|"
                r"notice|agenda|email|poster|invitation|invite)")


def _record_shaped(text: str) -> bool:
    """Does this read as a question about ZeroTape's own record? The
    general path's deflection net fires only for these — wording
    choices in open conversation otherwise stay the provider's own."""
    return (looks_record_bound(text)
            or ask_service.record_signals(text or "") is not None)


def draft_request(seg: str) -> bool:
    """Pure language work asked for in plain words — the agency
    ladder's third rung. Guarded so it can never steal a governed act:
    anything naming a student, a course, a warning or the record was
    already claimed by the Centre's matchers or belongs to them."""
    low = (seg or "").lower()
    if "warning" in low or looks_record_bound(seg):
        return False
    return bool(re.search(rf"\b{_DRAFT_VERBS}\b", low)
                and re.search(rf"\b{_DRAFT_NOUNS}\b", low))


def _draft_topic(request: str) -> str | None:
    m = re.search(r"\b(?:about|for|on|regarding)\s+(.+)$", request or "", re.I)
    if not m:
        return None
    topic = m.group(1).strip().strip(" .?")
    return topic or None


def draft_payload(request: str, role: str) -> dict:
    """Make the words in the thread. With a provider, a real draft;
    without one, an honest skeleton built from the person's own words,
    clearly a starting draft. Nothing is ever sent anywhere."""
    email_shaped = bool(re.search(r"\be-?mail\b", request or "", re.I))
    # An email-shaped draft gets one honest line: the draft is made
    # here, in the thread — sending it from this conversation is the
    # piece that is not built yet (beta.30). Real email itself is NOT
    # claimed missing: ZeroTape's mailbox has sent real letters since
    # beta.27, and that false claim must never come back.
    prefix = ("Here is the draft, ready to use — I can't send it from "
              "this conversation yet:\n\n" if email_shaped else "")
    out = _chat(CONVERSE_SYSTEM,
                "Writing task — do it now, in full, in your reply "
                f"itself. Do not ask questions back.\n\n{request}")
    if out:
        return _payload(request, "draft", prefix + out,
                        "Made here, in this conversation — nothing was "
                        "sent anywhere.", [])
    topic = _draft_topic(request)
    heading = (topic[0].upper() + topic[1:]) if topic else "A first draft"
    skeleton = (f"“{heading}\n\n"
                "[The main point, in one opening line.]\n"
                "[The details that matter, one per line.]\n"
                "[What happens next, to close.]”")
    say = (prefix + "Here is a first draft, built from your words — "
           "tell me what to change and I will rework it:\n\n" + skeleton)
    return _payload(request, "draft", say,
                    "Made here, in this conversation — nothing was "
                    "sent anywhere.", [])
