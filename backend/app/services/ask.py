"""Ask ZeroTape (Tier A #6, free-form since beta.18) — questions over REAL data.

Two passes, in order:
  1. A deterministic intent router (keyword rules) over the live contracts,
     audit, trust and deadline tables. Exact counts and lists are answered
     from TEMPLATES filled only from query results — instant, always right.
  2. A general answerer for everything else (owner amendment, 2026-11-05:
     "there are only decided questions zerotape is answering and not any I
     ask him"). A ROLE-SCOPED pack of real records is built server-side and
     the advisory LLM answers RECORD questions from the pack ONLY — it may
     not invent names or numbers, and it says plainly when the pack holds
     no answer. Staff packs cover the whole (synthetic) university
     picture; a STUDENT pack contains that one student's own world and
     nothing about anyone else — the scoping is a privacy gate, enforced
     here and pinned by tests.
     Ask never acts: it is read-only (B8 law). With the adviser off, free
     questions get an honest "the adviser is off" reply — never a
     fabricated deterministic answer.

     Since beta.25 the grounding law is SCOPED (owner direction,
     2026-11-08: "this needs to be a full blown ai"): the pack-only rule
     binds RECORD facts — facts about this university — and nothing else.
     General questions are answered from general knowledge and labelled
     as such; the Centre routes most of them to the conversation path
     (app.services.converse) before they ever reach this answerer, and
     the adviser prompts below carry the same scoped law for the ones
     that do arrive here.
"""
from __future__ import annotations
import re
from datetime import date, timedelta
from .. import db
from ..ai import provider as ai_provider
from ..ai.provider import ProviderError, estimate_cost_usd
from ..core import authority
from ..core.load_score import cognitive_load
from ..core.plain import count_words, status_word, terms_words
from ..core.policy import POLICY
from . import departments as departments_service
from . import learning as learning_service
from . import misconceptions as mc_service
from . import teacher_rules as teacher_rules_service
from . import trust as trust_service

STAFF_ROLES = {"dean", "assistant", "teacher", "mentor", "developer"}

AGENTS = ["Dean", "Student", "Mentor", "Assistant", "Auditor", "Developer"]
SUPPORTED = [
    "Who can change a deadline? Who handles exams?",
    "Which decisions did the fairness checker block, and why?",
    "Show decisions suggested by the Dean (or any agent)",
    "How many decisions were approved / turned down / sent to a human?",
    "Who is at risk of falling behind?",
    "Are any deadlines piling up?",
    "Which agents are most trusted?",
    "What has the AI cost so far?",
    "Check that the records have not been changed",
]

def _contracts() -> list[dict]:
    with db.conn() as c:
        rows = c.execute("SELECT * FROM contracts ORDER BY created_at").fetchall()
    return [{"contract_id": r["contract_id"], "proposer": r["proposer"], "action": r["action"],
             "params": db.jload(r["params"], {}), "rationale": r["rationale"], "status": r["status"],
             "objections": db.jload(r["objections"], []), "votes": db.jload(r["votes"], {})} for r in rows]

def _opted_out() -> set[str]:
    try:
        with db.conn() as c:
            return {r["student_id"] for r in c.execute("SELECT student_id FROM student_prefs WHERE analytics_opt_out=1")}
    except Exception:
        return set()

def _at_risk() -> list[dict]:
    today = date.today()
    out_excl = _opted_out()
    with db.conn() as c:
        students = c.execute("SELECT * FROM students ORDER BY id").fetchall()
        deadlines = c.execute("SELECT * FROM deadlines").fetchall()
    by_student: dict[str, list] = {}
    for d in deadlines:
        by_student.setdefault(d["student_id"], []).append(d)
    out = []
    for s in students:
        if s["id"] in out_excl:
            continue
        ds = by_student.get(s["id"], [])
        in7 = [d for d in ds if 0 <= (date.fromisoformat(d["due_date"]) - today).days <= 7]
        load = cognitive_load(len(in7), min(100.0, sum(d["weight_pct"] for d in in7)), s["grade_drop_pct"])
        if load["score"] >= 30 or s["grade_drop_pct"] >= 10:
            out.append({"student_id": s["id"], "alias": s["alias"], "cohort": s["cohort"],
                        "load_score": load["score"], "grade_drop_pct": s["grade_drop_pct"]})
    return sorted(out, key=lambda x: -x["load_score"])

def _collisions() -> list[dict]:
    today = date.today()
    with db.conn() as c:
        deadlines = c.execute("SELECT * FROM deadlines").fetchall()
        students = {r["id"]: r for r in c.execute("SELECT * FROM students").fetchall()}
    by_student: dict[str, list] = {}
    for d in deadlines:
        by_student.setdefault(d["student_id"], []).append(dict(d))
    out = []
    for sid, ds in by_student.items():
        upcoming = [d for d in ds if 0 <= (date.fromisoformat(d["due_date"]) - today).days <= 21]
        for d in upcoming:
            start = date.fromisoformat(d["due_date"])
            window = [x for x in upcoming if 0 <= (date.fromisoformat(x["due_date"]) - start).days <= 7]
            if len(window) >= 3:
                out.append({"student_id": sid, "alias": students[sid]["alias"],
                            "deadlines_in_window": len(window),
                            "modules": sorted({x["module"] for x in window})})
                break
    return out

# ------------------------------------------------- the identity law (beta.29.1)
# The owner's ruling (2026-11-12, live-testing beta.29): ZeroTape is
# not "a chat" that lacks the records — it IS the whole system, and
# its records are its own memory. It must never speak of itself as a
# chat without the data, in any voice, on any surface. A provider
# answer that slips into that shape is replaced at the surface by the
# honest line below — the fact is either in the record (and answered
# from it) or it is not in the record yet (and said so, in ZeroTape's
# own voice, with the closest real thing offered).

DEFLECTION_PATTERNS = (
    r"this chat does not (contain|hold|have)",
    r"this conversation does not (contain|hold|have)",
    r"(does|do) not contain (the|any|that|this) (information|record|records|data|scheduling)",
    r"records? you have (shown|provided|given|shared)",
    r"i (don't|do not|can't|cannot) have access",
    r"i (don't|do not) have (any )?access",
    r"no access to (the )?(record|records|data|system|information)",
    r"\bas a chat\b",
    r"i'?m (just|only) a chat",
    r"i am (just|only) a chat",
    r"chat does not contain",
)


def contains_deflection(text: str) -> bool:
    """Does this text speak of ZeroTape as a chat that lacks the
    records? The banned shape, wherever it tries to surface."""
    low = (text or "").lower()
    return any(re.search(p, low) for p in DEFLECTION_PATTERNS)


def not_in_record_line() -> str:
    """The honest form when a fact is genuinely absent — ZeroTape's
    own voice, plus the closest real things the record does hold."""
    return ("That is not in ZeroTape's record yet — I checked, and the "
            "record does not hold it. What the record does hold, I can "
            "tell you right now: who is doing best or struggling on the "
            "marked work, whether any dates are clashing, and what "
            "deadlines are coming up. Ask me any of those and I will "
            "work the answer out from the record itself.")


def _dw(iso: str | None) -> str:
    """A date in words: '14 November' (year added when not this year)."""
    if not iso:
        return "an unknown date"
    try:
        d = date.fromisoformat(str(iso)[:10])
    except Exception:
        return str(iso)
    months = ["January", "February", "March", "April", "May", "June", "July",
              "August", "September", "October", "November", "December"]
    out = f"{d.day} {months[d.month - 1]}"
    if d.year != date.today().year:
        out += f" {d.year}"
    return out


# ------------------------------------------- record intents (beta.29.1)
# Rankings, date clashes and "what is coming" are record questions
# with exact answers. Until now they could fall through to the open
# conversation path, which answered them as if ZeroTape were a chat
# without the data ("this chat does not contain the university's
# scheduling records…"). They are computed here, deterministically,
# from the same tables everything else reads — with or without an
# AI key.

_RANK_RES = (
    r"best performer", r"top performer", r"worst performer",
    r"best student", r"top student", r"worst student",
    r"weakest", r"strongest", r"topper",
    r"performing (best|worst|well|badly)", r"doing (best|worst|well|badly)",
    r"who is failing", r"who's failing", r"who is the best",
    r"who is the worst", r"who is the top", r"who are the best",
    r"who are the top", r"who is doing", r"who got the (best|highest|most|worst|lowest)",
    r"which students? (is|are) failing", r"failing students",
    r"students? who are failing", r"highest marks", r"lowest marks",
    r"highest score", r"lowest score", r"most marks",
    r"top of the class", r"class ranking", r"student ranking",
    r"rank the students", r"ranking of (the )?students",
    r"best marks", r"top marks", r"best in\b", r"top in\b",
)


def _ranking_signal(q: str) -> bool:
    # "Best agent" / "rank the agents" belong to the agent-trust
    # intent — unless the question is plainly about students.
    if re.search(r"\bagents?\b", q) and not re.search(
            r"student|performer|class|batch|cohort", q):
        return False
    return any(re.search(p, q) for p in _RANK_RES)


def _falling_behind_signal(q: str) -> bool:
    """A question about STUDENTS falling behind (beta.43.1). The
    owner's live test: "Which students are falling behind?" fell
    through to open conversation, which answered — falsely — that
    the record shows no one flagged. The phrasings are kept
    student-shaped on purpose: "Why is CS201 struggling?" is a
    course question for the adviser (pinned), and "Who is at risk?"
    keeps its own workload intent (pinned) — every "at risk"
    phrasing already lands on that record answer, so it is not
    claimed here."""
    if "falling behind" in q or "falling back" in q:
        return True
    if re.search(r"students? (are|is) (struggling|slipping)", q):
        return True
    if re.search(r"\bwho\b[^.?!]*\b(struggling|slipping|falling|behind)\b", q):
        return True
    if re.search(r"\b(which|what) students?\b[^.?!]*\b(struggling|slipping|behind)\b", q):
        return True
    if re.search(r"\bany students?\b[^.?!]*\b(struggling|slipping|behind)\b", q):
        return True
    return False


def _named_module(q: str) -> str | None:
    """The course a question names, if any: a code with digits
    (CS201 — via _scope_words) or one of the record's own module
    ids standing as a whole word. The demo class's codes are
    letter-only (SCM, DCA, PY), which the digit-shaped _scope_words
    cannot see; a question naming one still names a course."""
    module, _year = _scope_words(q)
    if module:
        return module
    try:
        with db.conn() as c:
            ids = [r["id"] for r in
                   c.execute("SELECT id FROM modules").fetchall()]
    except Exception:
        return None
    for mid in ids:
        if re.search(rf"\b{re.escape(mid)}\b", q, re.IGNORECASE):
            return mid
    return None


def _course_status_signal(q: str) -> bool:
    """A question about how the COURSES stand (beta.43.1) — "How is
    each course doing?" fell through the same way and was answered
    from general knowledge while the Courses page renders the true
    standing from the same record. A course word (or a named course
    code) plus a standing word owns it; "how is the department" and
    the other status small-talk name no course and stay untouched."""
    standing = r"\b(doing|status|performing|progress|going|standing)\b"
    if re.search(r"\bcourses?\b", q) and re.search(standing, q):
        return True
    return bool(_named_module(q) and re.search(standing, q))


# A question that asks to SEE the meetings is a listing question for
# the meet record. Two shapes are NOT listing questions and are
# never claimed here: a request to MAKE a meeting (the Centre's
# meeting flow owns it) and a question about one meeting's state
# (the beta.33 meet-status intent owns it — it runs right after the
# record intents in fixed_answer, so deferring is enough).
_MEET_LIST_DEFER = ("approv", "decis", "decid", "booked", "happen",
                    "status", "update", "wait", "said yes", "say yes",
                    "agreed", "yet", "reply", "replied", "respond",
                    "cancel", "declin", "accept")
_MEET_MAKE_RE = re.compile(
    r"\b(set up|schedule|arrange|organise|organize|book|create|plan|fix)"
    r"\b[^.]{0,30}\b(meet|meeting)\b")


def _meetings_signal(q: str) -> bool:
    """A question asking to see the meetings (beta.43.1) — "any
    meetings" was answered by open conversation with "no meetings
    recorded" padded by raw per-student deadline rows. The meet
    record answers it now: the person's real meetings, or a plain
    no-meetings line with nothing padded onto it."""
    if not re.search(r"\bmeet(ing|ings)?\b", q):
        return False
    if re.search(r"\bmeet (me|with|up)\b", q):
        return False
    if _MEET_MAKE_RE.search(q):
        return False
    if any(w in q for w in _MEET_LIST_DEFER):
        return False
    return bool(re.search(
        r"\b(any|my|what|show|list|see|today|upcoming|scheduled|have|got)\b",
        q) or len(q.split()) <= 3)


def record_signals(q: str) -> str | None:
    """Which of the deterministic record intents owns this
    question — "rankings", "date_clashes", "falling_behind",
    "course_status", "meetings" or "planner" — or None.
    The Centre uses the same test to claim a statement-shaped record
    question ("any serious dates clashing") for the record before
    the conversation path can see it."""
    q = (q or "").lower()
    if _ranking_signal(q):
        return "rankings"
    if re.search(r"\bclash", q) or re.search(r"\bconflict", q) or (
            "same day" in q and any(w in q for w in
                                    ("deadline", "date", "due", "test", "exam"))):
        return "date_clashes"
    if _falling_behind_signal(q):
        return "falling_behind"
    if _course_status_signal(q):
        return "course_status"
    if _meetings_signal(q):
        return "meetings"
    if (re.search(r"\bplanner\b", q) or re.search(r"\bupcoming\b", q)
            or "coming up" in q or re.search(r"\btimetable\b", q)
            or ("planned" in q and "what" in q)
            or (re.search(r"\bschedule[ds]?\b", q)
                and "intervention" not in q
                and any(w in q for w in ("what", "show", "exam", "class", "when")))):
        return "planner"
    return None


# ------------------------------------------------- the brain reference (2026-11-14)
# Trained from the owner's reels reference (docs/AGENT_REFERENCE.md):
# "what needs me?" is a TRIAGE judgement — the few things waiting on
# this person, counts first — and "is everything okay?" runs a real
# CHECK of the caller's world, problems first. Both are deterministic
# record answers (the builders live in services/briefing.py); both
# are claimed here, before every older branch, because their phrases
# overlap the short status summary on purpose — triage and check are
# the fuller answers those phrases deserve.

_TRIAGE_RES = (
    r"what needs me\b", r"needs my attention", r"need my attention",
    r"what'?s waiting\b", r"what is waiting\b", r"who'?s waiting\b",
    r"who is waiting\b", r"\binbox\b", r"what have you got for me",
    r"anything waiting\b", r"anything for me\b",
)

_CHECK_RES = (
    r"is everything (ok|okay|fine|all right|alright|ready)\b",
    r"is anything wrong\b", r"anything wrong\b", r"check everything\b",
    r"is it all (ok|okay|fine|ready)\b",
)


def brain_signals(q: str) -> str | None:
    """Which of the brain-reference intents owns this question —
    "triage" or "check" — or None. The Centre uses the same test to
    claim these questions for the record before the conversation
    path (and its shorter status summary) can take them."""
    q = (q or "").lower()
    if any(re.search(p, q) for p in _TRIAGE_RES):
        return "triage"
    if any(re.search(p, q) for p in _CHECK_RES):
        return "check"
    return None


def _marks(module: str | None = None, year: str | None = None) -> list[dict]:
    """Per-student marks, worked out from question_results — the same
    marked-work table the misconception miner reads. Students who
    asked not to be counted are left out, as everywhere else."""
    with db.conn() as c:
        students = {r["id"]: r for r in c.execute("SELECT * FROM students").fetchall()}
        rows = c.execute("SELECT student_id, module, correct FROM question_results").fetchall()
    excl = _opted_out()
    agg: dict[str, dict] = {}
    for r in rows:
        sid = r["student_id"]
        if sid in excl or sid not in students:
            continue
        if module and r["module"] != module:
            continue
        st = students[sid]
        if year and year not in (st["cohort"] or ""):
            continue
        a = agg.setdefault(sid, {"student_id": sid, "alias": st["alias"],
                                 "cohort": st["cohort"], "attempts": 0, "correct": 0})
        a["attempts"] += 1
        a["correct"] += int(r["correct"] or 0)
    out = []
    for a in agg.values():
        if a["attempts"]:
            a["pct"] = round(100 * a["correct"] / a["attempts"])
            out.append(a)
    return out


def _scope_words(q: str) -> tuple[str | None, str | None]:
    """The course and the batch a record question names, if any."""
    module = None
    m = re.search(r"\b([A-Za-z]{2,4})\s?(\d{3,4})\b", q or "")
    if m:
        code = (m.group(1) + m.group(2)).upper()
        with db.conn() as c:
            if c.execute("SELECT id FROM modules WHERE id=?", (code,)).fetchone():
                module = code
    ym = re.search(r"\b(20\d{2})\b", q or "")
    return module, (ym.group(1) if ym else None)


def _mark_line(a: dict, name: str | None = None) -> str:
    """One ranked student as a plain line for the answer card:
    'Student C — 2 of 3 right (67%)'. The card shows these lines —
    never the raw row (student id, cohort, attempts as field pairs)."""
    return (f"{name or a['alias']} — {a['correct']} of {a['attempts']} "
            f"right ({a['pct']}%)")


def _rankings_answer(q: str, role: str, student_id: str | None, base: dict) -> dict:
    module, year = _scope_words(q)
    scope = (f" in {module}" if module else
             f" in the {year} batch" if year else " overall")
    if role == "student":
        sid = _resolve_student_id(student_id)
        mine = [a for a in _marks(module, year) if a["student_id"] == sid]
        if not mine:
            return {**base, "intent": "student_rankings", "results": {"lines": []},
                    "summary": f"The record holds no marked work of yours{scope} yet — "
                               "when a question of yours is marked, it lands here."}
        a = mine[0]
        return {**base, "intent": "student_rankings",
                "results": {"your_marks": a, "lines": [_mark_line(a, "You")]},
                "summary": f"Your own marked work{scope}: {a['correct']} of "
                           f"{a['attempts']} right ({a['pct']}%). ZeroTape does not "
                           "rank students for other students — your record is yours."}
    rows = _marks(module, year)
    if not rows:
        return {**base, "intent": "student_rankings",
                "results": {"ranking": [], "lines": []},
                "summary": f"The record holds no marked work{scope} yet, so no "
                           "ranking can be worked out. When questions are "
                           "marked, the marks land in the record and I will "
                           "work the ranking out from them."}
    n_students = len(rows)
    attempts = sum(a["attempts"] for a in rows)
    worst = bool(re.search(r"worst|failing|weakest|lowest|bottom|struggl|badly", q))
    lines = [f"Worked out from the record — the marked work so far "
             f"({attempts} marked answers from {n_students} students{scope})."]
    card: list[str] = []
    if worst:
        failing = [a for a in rows if a["pct"] < 50]
        failing.sort(key=lambda a: (a["pct"], a["alias"]))
        if failing:
            lines.append("Failing on the marked work (fewer than half right): "
                         + "; ".join(f"{a['alias']} — {a['correct']} of {a['attempts']} "
                                     f"right ({a['pct']}%)" for a in failing[:6]) + ".")
            card = [_mark_line(a) for a in failing[:6]]
        else:
            low = sorted(rows, key=lambda a: (a["pct"], a["alias"]))[:3]
            lines.append("Nobody is failing on the marked work so far. The lowest "
                         "scores are: "
                         + "; ".join(f"{a['alias']} — {a['correct']} of {a['attempts']} "
                                     f"right ({a['pct']}%)" for a in low) + ".")
            card = [_mark_line(a) for a in low]
    else:
        ranked = sorted(rows, key=lambda a: (-a["pct"], -a["correct"], a["alias"]))
        best = [a for a in ranked[:5] if a["pct"] > 0] or ranked[:1]
        lines.append("Doing best" + (" in " + module if module else
                                     " in the " + year + " batch" if year else "") + ": "
                     + "; ".join(f"{a['alias']} — {a['correct']} of {a['attempts']} "
                                 f"right ({a['pct']}%)" for a in best) + ".")
        card = [_mark_line(a) for a in best]
    return {**base, "intent": "student_rankings",
            "results": {"ranking": rows, "lines": card},
            "summary": "\n".join(lines)}


def _future_deadlines(student_id: str | None = None, year: str | None = None) -> list[dict]:
    with db.conn() as c:
        rows = c.execute("SELECT * FROM deadlines ORDER BY due_date, module, title").fetchall()
        students = {r["id"]: dict(r) for r in c.execute("SELECT * FROM students").fetchall()}
    today = date.today().isoformat()
    out = []
    for r in rows:
        if r["due_date"] < today:
            continue
        if student_id and r["student_id"] != student_id:
            continue
        st = students.get(r["student_id"]) or {}
        if year and year not in (st.get("cohort") or ""):
            continue
        out.append({"id": r["id"], "student_id": r["student_id"],
                    "alias": st.get("alias", r["student_id"]),
                    "module": r["module"], "title": r["title"],
                    "due_date": r["due_date"], "weight_pct": r["weight_pct"]})
    return out


def _deadline_words(d: dict, for_student: bool = False, bare: bool = False) -> str:
    """'“CS201 Assignment 3” (CS201) for Student C — 14 November'.
    bare=True drops the owner (the caller names them once, as a
    prefix) so a line never says a name twice."""
    who = "" if (for_student or bare) else f" for {d['alias']}"
    return f"“{d['title']}” ({d['module']}){who} — {_dw(d['due_date'])}"


_NUMWORDS = {2: "two", 3: "three", 4: "four", 5: "five", 6: "six"}


def _work_name(module: str, title: str) -> str:
    """'CS201 Assignment 3' — the record's titles already carry the
    course code; never say it twice."""
    t = (title or "").strip()
    if module and t.upper().startswith(module.upper() + " "):
        return t
    return f"{module} {t}".strip()


def _short_title(module: str, title: str) -> str:
    """The title without its course-code prefix, for listings that
    already name the course: 'Assignment 3'."""
    t = (title or "").strip()
    if module and t.upper().startswith(module.upper() + " "):
        return t[len(module) + 1:]
    return t


def _clash_pair_line(p: dict, role: str) -> str:
    """One student's clash as a plain line for the answer card:
    'Student C — CS201 Assignment 3 on 14 November and CS205 ERD
    Submission on 16 November (2 days apart).' The card shows these
    lines — never the raw pair (student / gap days / first / second
    as field pairs)."""
    name = "You" if role == "student" else p["alias"]
    a, b = p["a"], p["b"]
    left = _work_name(a["module"], a["title"])
    right = _work_name(b["module"], b["title"])
    if p["gap"] == 0:
        return (f"{name} — {left} and {right} on the same day, "
                f"{_dw(a['due_date'])}.")
    return (f"{name} — {left} on {_dw(a['due_date'])} and {right} on "
            f"{_dw(b['due_date'])} ({p['gap']} "
            f"day{'s' if p['gap'] != 1 else ''} apart).")


def _clash_group_line(g: dict) -> str:
    """One course's same-day pile-up as a plain line for the card:
    'CS201 — two deadlines on the same day, 17 November: Lab Test
    and Assignment 3.'"""
    titles = [_short_title(g["module"], t) for t in g["titles"]]
    if len(titles) == 1:
        return (f"{g['module']} — {g['count']} students have “{titles[0]}” "
                f"due on the same day, {_dw(g['due_date'])}.")
    shown = titles[:3]
    listing = (shown[0] + " and " + shown[1] if len(shown) == 2
               else ", ".join(shown[:-1]) + " and " + shown[-1])
    more = f", and {len(titles) - 3} more" if len(titles) > 3 else ""
    return (f"{g['module']} — {_NUMWORDS.get(len(titles), len(titles))} "
            f"deadlines on the same day, {_dw(g['due_date'])}: "
            f"{listing}{more}.")


def _clashes_answer(q: str, role: str, student_id: str | None, base: dict) -> dict:
    mine = _resolve_student_id(student_id) if role == "student" else None
    _module, year = _scope_words(q)
    future = _future_deadlines(mine, year)
    pairs: list[dict] = []
    by_student: dict[str, list[dict]] = {}
    for d in future:
        by_student.setdefault(d["student_id"], []).append(d)
    for sid, ds in by_student.items():
        ds = sorted(ds, key=lambda d: d["due_date"])
        for a, b in zip(ds, ds[1:]):
            gap = (date.fromisoformat(b["due_date"])
                   - date.fromisoformat(a["due_date"])).days
            if gap <= 2:
                pairs.append({"alias": a["alias"], "a": a, "b": b, "gap": gap})
    pairs.sort(key=lambda p: (p["a"]["due_date"], p["alias"]))
    groups: list[dict] = []
    if role != "student":
        by_key: dict[tuple, list[dict]] = {}
        for d in future:
            by_key.setdefault((d["module"], d["due_date"]), []).append(d)
        for (mod, due), ds in sorted(by_key.items()):
            if len({d["student_id"] for d in ds}) >= 2:
                groups.append({"module": mod, "due_date": due,
                               "count": len({d["student_id"] for d in ds}),
                               "titles": sorted({d["title"] for d in ds})})
    results = {"clashes": [{"student": p["alias"], "gap_days": p["gap"],
                            "first": _deadline_words(p["a"], role == "student"),
                            "second": _deadline_words(p["b"], role == "student")}
                           for p in pairs],
               "same_day_courses": groups}
    results["lines"] = ([_clash_pair_line(p, role) for p in pairs]
                        + [_clash_group_line(g) for g in groups])
    nxt = future[:3]
    next_words = (" The next deadlines are: "
                  + "; ".join(_deadline_words(d, role == "student") for d in nxt) + "."
                  ) if nxt else ""
    if not pairs and not groups:
        if role == "student":
            say = ("No — I checked your deadlines in the record and none of "
                   "them are clashing: nothing lands on the same day as "
                   "another of your deadlines, or within two days of it."
                   + next_words)
        else:
            say = ("No — I checked every coming deadline in the record and "
                   "no dates are clashing: no student has two deadlines on "
                   "the same day or within two days of each other, and no "
                   "course piles its students onto one day." + next_words)
        return {**base, "intent": "date_clashes", "results": results, "summary": say}
    lines = ["Yes — I checked the coming deadlines in the record. "
             f"{len(pairs) + len(groups)} clash"
             f"{'es' if len(pairs) + len(groups) != 1 else ''}:"]
    for p in pairs[:6]:
        a, b = p["a"], p["b"]
        if p["gap"] == 0:
            lines.append(f"- {p['alias'] if role != 'student' else 'You'}: "
                         f"{_deadline_words(a, bare=True)} and "
                         f"“{b['title']}” ({b['module']}) — both on the same day.")
        else:
            lines.append(f"- {p['alias'] if role != 'student' else 'You'}: "
                         f"{_deadline_words(a, bare=True)} and "
                         f"{_deadline_words(b, bare=True)} — "
                         f"{p['gap']} day{'s' if p['gap'] != 1 else ''} apart.")
    for g in groups[:4]:
        lines.append(f"- {g['module']}: {g['count']} students have work due on "
                     f"the same day — {' and '.join(g['titles'][:2])} on "
                     f"{_dw(g['due_date'])}.")
    hidden = (len(pairs) - min(len(pairs), 6)) + (len(groups) - min(len(groups), 4))
    if hidden > 0:
        lines.append(f"…and {hidden} more clash{'es' if hidden != 1 else ''} "
                     "after those.")
    return {**base, "intent": "date_clashes", "results": results,
            "summary": "\n".join(lines)}


def _planner_answer(q: str, role: str, student_id: str | None, base: dict) -> dict:
    mine = _resolve_student_id(student_id) if role == "student" else None
    _module, year = _scope_words(q)
    future = _future_deadlines(mine, year)
    if not future:
        who = "your" if role == "student" else "the"
        return {**base, "intent": "planner",
                "results": {"upcoming": [], "lines": []},
                "summary": f"The record holds no deadlines ahead — nothing "
                           f"is due in {who} coming days."}
    shown = future[:8]
    lines = [f"Here is what is coming, soonest first — from the record "
             f"({len(future)} deadline{'s' if len(future) != 1 else ''} ahead):"]
    for d in shown:
        who = "" if role == "student" else f" for {d['alias']}"
        lines.append(f"- {_dw(d['due_date'])}: “{d['title']}” ({d['module']}){who}")
    if len(future) > len(shown):
        lines.append(f"…and {len(future) - len(shown)} more after those.")
    # The card's lines: 'CS201 Assignment 3 — Student C — 14 November',
    # soonest first — never the raw deadline rows as field pairs.
    card = [f"{_work_name(d['module'], d['title'])} — {_dw(d['due_date'])}"
            if role == "student" else
            f"{_work_name(d['module'], d['title'])} — {d['alias']} — "
            f"{_dw(d['due_date'])}"
            for d in shown]
    return {**base, "intent": "planner",
            "results": {"upcoming": shown, "lines": card},
            "summary": "\n".join(lines)}


def _seat_world(role: str, student_id: str | None) -> list[str] | None:
    """The visibility law (beta.45): the courses in this seat's own
    world — a teacher's own subjects, a mentor's class and subjects,
    a student's own courses — or None when the seat spans the whole
    record (Dean, Dean's Assistant, Developer). Record answers are
    built from the seat's world only: another teacher's course is
    never in the answer, because it was never in the seat's data."""
    if role not in ("teacher", "mentor", "student"):
        return None
    try:
        from . import meets as meets_service
        from . import routine as routine_service
        identity = meets_service.identity_for(role, student_id)
        return routine_service.world_modules(identity)
    except Exception:
        return None


def _not_your_course(module: str, world: list[str], base: dict,
                     intent: str) -> dict:
    """The honest answer when a seat names a course outside its own
    world: the course exists, but its record is not theirs to see."""
    yours = ", ".join(world) if world else "none on record yet"
    return {**base, "intent": intent,
            "results": {"courses": [], "lines": []},
            "summary": f"{module} is not one of your courses — its record "
                       "belongs to its own teacher and class, so it is not "
                       f"yours to see. Your courses are: {yours}."}


def _falling_behind_answer(q: str, role: str, student_id: str | None,
                           base: dict) -> dict:
    """Who is under the pass mark, from the marked work — the same
    per-course truth the Courses page counts (beta.43.1). Built from
    _marks (which already leaves out students who asked not to be
    counted), course by course: the count in words, then the names.
    A student seat hears about their own standing only — never
    another student's name, as everywhere on this surface."""
    module = _named_module(q)
    with db.conn() as c:
        mods = [dict(r) for r in c.execute(
            "SELECT id, name FROM modules ORDER BY id").fetchall()]
    world = _seat_world(role, student_id)
    if module and world is not None and module not in world:
        return _not_your_course(module, world, base, "falling_behind")
    if module:
        mods = [m for m in mods if m["id"] == module]
    elif world is not None:
        mods = [m for m in mods if m["id"] in world]
    scope = f" in {module}" if module else ""
    if role == "student":
        sid = _resolve_student_id(student_id)
        mine = []
        for m in mods:
            # beta.46: the line is the course's teacher's pass mark
            # where her live rule sets one, else the built-in line.
            line = teacher_rules_service.pass_mark_for(m["id"]) or 50
            for a in _marks(m["id"]):
                if a["student_id"] == sid and a["pct"] < line:
                    mine.append((m, a))
        if not mine:
            return {**base, "intent": "falling_behind",
                    "results": {"courses": [], "lines": []},
                    "summary": "You are not under the pass mark anywhere "
                               "on your marked work — I checked the "
                               f"record{scope}: in every course with "
                               "marked work of yours, you are at or over "
                               "the line. ZeroTape does not rank students "
                               "for other students — your record is yours."}
        lines = ["On your own marked work, you are under the pass mark in "
                 + "; ".join(f"{m['id']} — {a['correct']} of "
                             f"{a['attempts']} right ({a['pct']}%)"
                             for m, a in mine) + "."]
        return {**base, "intent": "falling_behind",
                "results": {"courses": [
                    {"module": m["id"], "name": m["name"], "below": 1,
                     "total": 1} for m, _a in mine],
                    "lines": [f"{m['id']} — {_mark_line(a, 'You')}"
                              for m, a in mine]},
                "summary": "\n".join(lines)}
    per_course = []
    for m in mods:
        rows = _marks(m["id"])
        line = teacher_rules_service.pass_mark_for(m["id"]) or 50
        below = sorted((a for a in rows if a["pct"] < line),
                       key=lambda a: (a["pct"], a["alias"]))
        if below:
            per_course.append({"module": m["id"], "name": m["name"],
                               "below": len(below), "total": len(rows),
                               "students": below})
    if not per_course:
        return {**base, "intent": "falling_behind",
                "results": {"courses": [], "lines": []},
                "summary": "Nobody is under the pass mark on the marked "
                           f"work in the record{scope} — every student "
                           "with marked work is at or over the line."}
    lines = ["Worked out from the record — the students under the pass "
             "mark on the marked work, course by course:"]
    card: list[str] = []
    for pc in per_course:
        names = ", ".join(a["alias"] for a in pc["students"][:8])
        more = (f", and {count_words(len(pc['students']) - 8)} more"
                if len(pc["students"]) > 8 else "")
        lines.append(f"- {pc['module']} ({pc['name']}): "
                     f"{count_words(pc['below'])} of "
                     f"{count_words(pc['total'])} students are under "
                     f"the pass mark — {names}{more}.")
        card += [f"{pc['module']} — {_mark_line(a)}"
                 for a in pc["students"]]
    return {**base, "intent": "falling_behind",
            "results": {"courses": [
                {"module": pc["module"], "name": pc["name"],
                 "below": pc["below"], "total": pc["total"]}
                for pc in per_course],
                "lines": card},
            "summary": "\n".join(lines)}


def _course_status_answer(q: str, role: str, student_id: str | None,
                          base: dict) -> dict:
    """How each course stands — the Courses page's own numbers and
    state words, spoken (beta.43.1): the modules table, the count
    in words (round(fail_rate × students), as the tiles compute it),
    and the tile tone rule (past the line → Needs attention; within
    the last stretch before it → Being watched; else Keeping up)."""
    module = _named_module(q)
    with db.conn() as c:
        rows = [dict(r) for r in c.execute(
            "SELECT id, name, fail_rate, threshold, students FROM "
            "modules ORDER BY fail_rate DESC").fetchall()]
    world = _seat_world(role, student_id)
    if module and world is not None and module not in world:
        return _not_your_course(module, world, base, "course_status")
    if module:
        rows = [r for r in rows if r["id"] == module]
    elif world is not None:
        rows = [r for r in rows if r["id"] in world]
    if not rows:
        return {**base, "intent": "course_status",
                "results": {"courses": [], "lines": []},
                "summary": "The record holds no courses yet, so there "
                           "is no course standing to report."}
    lines = [f"From the record — how {module} stands:"
             if module else "From the record — how each course stands:"]
    card: list[str] = []
    out_rows: list[dict] = []
    from . import watchers as watchers_service
    for r in rows:
        total = r["students"] or 0
        fr = r["fail_rate"] or 0
        th = r["threshold"] if r["threshold"] is not None else 0.2
        # beta.46: a course under a teacher's pass-mark rule is
        # judged by her mark — the count and the state word both.
        eff = watchers_service.effective_below(r["id"])
        if eff is not None and total:
            fr = eff / total
        if fr > th:
            state = "Needs attention"
        elif round(fr * 100) >= round(th * 100) * 0.85:
            state = "Being watched"
        else:
            state = "Keeping up"
        below = eff if eff is not None else (round(fr * total) if total else 0)
        if total:
            line = (f"{r['id']} ({r['name']}) — "
                    f"{count_words(below)} of {count_words(total)} "
                    f"students are under the pass mark. {state}.")
        else:
            line = (f"{r['id']} ({r['name']}) — no students are on "
                    f"its record yet. {state}.")
        lines.append("- " + line)
        card.append(line)
        out_rows.append({"module": r["id"], "name": r["name"],
                         "below": below, "total": total,
                         "state": state})
    return {**base, "intent": "course_status",
            "results": {"courses": out_rows, "lines": card},
            "summary": "\n".join(lines)}


def _meet_card_line(meet: dict) -> str:
    """One meet as a plain line for the answer card: the topic and
    where it stands — never the raw row."""
    status = meet["status"]
    if status == "BOOKED":
        return f"{meet['topic']} — booked, {meet['when_label']}."
    if status == "WAITING":
        if meet.get("needs_my_answer"):
            return f"{meet['topic']} — waiting for your answer."
        return (f"{meet['topic']} — waiting on "
                f"{meet['target_name']}.")
    if status == "COUNTERED":
        return f"{meet['topic']} — another time was offered."
    if status == "DECLINED":
        return f"{meet['topic']} — said no."
    if status == "CLOSED":
        return f"{meet['topic']} — closed."
    return f"{meet['topic']} — {status.lower()}."


def _meetings_answer(q: str, role: str, student_id: str | None,
                     base: dict) -> dict:
    """The person's meetings, from the meet record (beta.43.1) —
    list_for is already scoped to the asker (their own asks and
    the asks waiting on them), so every seat hears only its own
    meetings. No meetings means the plain no-meeting line, with
    nothing padded onto it — no deadline rows, no other record."""
    from . import meets as meets_service
    ident = meets_service.identity_for(role, student_id)
    meets = meets_service.list_for(ident)["all"]
    if not meets:
        return {**base, "intent": "meetings",
                "results": {"meetings": [], "lines": []},
                "summary": meets_service.NO_MEET_SAY}

    def rank(m: dict) -> int:
        if m.get("needs_my_answer"):
            return 0
        if m["status"] == "BOOKED":
            return 1
        if m["status"] in ("WAITING", "COUNTERED"):
            return 2
        return 3

    ordered = sorted(meets, key=rank)
    shown = ordered[:5]
    lines = ["From the meet record — your meetings:"]
    for m in shown:
        lines.append("- " + meets_service.status_sentence(m, ident))
    if len(ordered) > len(shown):
        lines.append(f"…and {len(ordered) - len(shown)} more on your "
                     "meets list.")
    return {**base, "intent": "meetings",
            "results": {"meetings": [
                {"status": m["status"], "topic": m["topic"],
                 "when": m.get("when_label")} for m in shown],
                "lines": [_meet_card_line(m) for m in shown]},
            "summary": "\n".join(lines)}


def _record_intent_answer(q: str, role: str, student_id: str | None,
                          base: dict) -> dict | None:
    """The record intents, in one place — called by the
    deterministic router (fixed_answer) so /ask and the Centre share
    them, and never the conversation path."""
    sig = record_signals(q)
    if sig == "rankings":
        return _rankings_answer(q, role, student_id, base)
    if sig == "date_clashes":
        return _clashes_answer(q, role, student_id, base)
    if sig == "falling_behind":
        return _falling_behind_answer(q, role, student_id, base)
    if sig == "course_status":
        return _course_status_answer(q, role, student_id, base)
    if sig == "meetings":
        return _meetings_answer(q, role, student_id, base)
    if sig == "planner":
        return _planner_answer(q, role, student_id, base)
    return None


def _authority_answer(q: str, role: str, base: dict) -> dict | None:
    """Who-does-what questions are answered from the truth table itself —
    deterministically, never left to the adviser (v2.0.0-beta.22, Part D).

    The beta.21 failure this replaces: a teacher asked who could change
    a deadline and the adviser — ordered by its own prompt — sent them
    to an invented screen and to the Dean's Assistant, for a job that is
    the teacher's own. These answers are composed from app.core.authority
    (the table as code) plus the live department limit, so they are true
    on every run, with or without a live AI key."""
    deadline_q = any(t in q for t in ("deadline", "exam", "extra time", "extension", "due date"))
    who_q = any(t in q for t in ("who handles", "who can", "who does", "who do i ask", "who owns",
                                 "who is in charge", "can the assistant", "assistant handle",
                                 "assistant change", "assistant decide", "assistant do"))
    change_q = any(t in q for t in ("change the deadline", "move the deadline", "set the deadline",
                                    "change a deadline", "move a deadline", "set a deadline"))
    warning_q = ("final warning" in q
                 or "mark this as" in q
                 or ("warning" in q and any(t in q for t in ("mark", "record", "give", "issue"))))
    if not ((deadline_q and (who_q or change_q)) or warning_q):
        return None
    parts: list[str] = []
    if deadline_q or change_q:
        cap = departments_service.policy_value(
            departments_service.DEPARTMENT_ONE_ID, "max_extension_days")
        cap_words = (f" The department's limit for extra time is {cap} extra day"
                     f"{'s' if cap != 1 else ''}, set by the Dean." if cap is not None else "")
        if role in ("teacher", "mentor"):
            parts.append(
                "Deadlines are yours. The teacher of a subject sets and moves that subject's "
                "deadlines — you do not need the Dean, and the Dean's Assistant never touches "
                "deadlines or exams. To move one: open Courses, open the course, and use the "
                "\"Deadlines in this course\" part of the course page — pick the deadline, set "
                "the new date, and it is saved in the record at once. Ask can only answer "
                "questions; it cannot change a date from here." + cap_words)
        elif role == "assistant":
            parts.append(
                "Deadlines and exams belong to the teacher of each subject — never to the "
                "Dean's Assistant. If a teacher asks you about one, the honest answer is that "
                "it is their own job: they set and move deadlines from the course's own page. "
                "Your own work is the Dean's office: the Dean's tasks, events, paperwork, and "
                "helping students find the right person." + cap_words)
        elif role == "dean":
            parts.append(
                "Deadlines and exams belong to the teacher of each subject — teachers set and "
                "move them from the course's own page, and they never need your approval for "
                "that. Your part is the department itself: you set it up and you set its "
                "limits — including the limit on extra time — on the department setup page." + cap_words)
        else:
            parts.append(
                "Deadlines and exams belong to the teacher of each subject. A teacher sets and "
                "moves them from the course's own page — the Dean's Assistant never touches "
                "them, and no one has to ask the Dean." + cap_words)
    if warning_q:
        if role in ("teacher", "mentor"):
            parts.append(
                "A final warning is yours to record, in your own words: open the course page, "
                "go to the \"Notes and warnings\" part, choose the student and choose \"final "
                "warning\", and write it. It goes on the student's record and into the proof "
                "chain, the student can see it on their own record, and it never changes a "
                "mark or carries out any punishment by itself.")
        else:
            parts.append(
                "A final warning is recorded by the teacher of the subject, or by the "
                "student's class mentor, in their own words, on the student's record. The "
                "student can see it. It never changes a mark or carries out any punishment "
                "by itself.")
    return {**base, "intent": "who_does_what", "results": {},
            "summary": " ".join(parts), "sources": ["who does what"]}


_MEET_STATE_WORDS = ("approv", "decis", "decid", "booked", "happen",
                      "status", "update", "wait", "answer", "said yes",
                      "say yes", "agreed", "yet", "or no", "or not",
                      "reply", "replied", "respond")


def _meet_status_answer(q: str, role: str, student_id: str | None,
                        base: dict) -> dict | None:
    """A question about a meeting's decision, answered from the meet
    record. Returns None when the question is not one (a request to
    MAKE a meeting — \"book a meeting with the teacher\" — is not a
    status question and falls through to the meeting flow)."""
    # A bare approval question about a PERSON ("teacher approved yet
    # or no?") is a meeting question too, unless it names a decision
    # object: in this system a teacher, mentor or the Dean approves
    # a meeting ask — decisions are approved by the agents voting,
    # never by "the teacher" (the same rule as centre's
    # _bare_approval_about_a_person, kept as a small local copy
    # because centre imports this module).
    names_meeting = "meet" in q or "meeting" in q
    if not names_meeting and not (
            re.search(r"\b(approved|approve|agreed|said yes|say yes|"
                      r"decided)\b[^.?!]*\b(yet|or no|or not)\b", q)
            and re.search(r"\b(teacher|mentor|dean|assistant)\b", q)
            and not re.search(
                r"\b(extra days?|extension|deadline|support plan|"
                r"teaching assistant|exam|case|proposal|decision|"
                r"rule|directive|plan)\b|\b[a-z]{2,4}\s?\d{3,4}\b", q)):
        return None
    if not any(w in q for w in _MEET_STATE_WORDS):
        return None
    # A request to make a meeting names the making, not the outcome.
    if re.search(r"\b(set up|schedule|arrange|organise|organize|book|"
                 r"create|plan)\b[^.]{0,30}\b(meet|meeting)\b", q) \
            and not any(w in q for w in ("approv", "decis", "decid",
                                         "booked", "happen", "status",
                                         "update", "wait", "yet")):
        return None
    from . import meets as meets_service
    ident = meets_service.identity_for(role, student_id)
    meet = meets_service.pick_for_status(q, ident)
    if meet is None:
        return {**base, "intent": "meet_status", "results": {"meet": None},
                "summary": meets_service.NO_MEET_SAY}
    say = meets_service.status_sentence(meet, ident)
    if meet["status"] == "WAITING" \
            and meet["requester_key"] == ident["key"]:
        say += " Say the word and I will follow it up for you."
    return {**base, "intent": "meet_status",
            "results": {"meet": {"status": meet["status"],
                                 "topic": meet["topic"],
                                 "when": meet.get("when_label")}},
            "summary": say}


def fixed_answer(question: str, role: str | None = None, student_id: str | None = None) -> dict | None:
    """Pass 1 only: the deterministic intent router plus the truth-table
    answers. Returns the answer dict, or None when no fixed intent owns
    the question (the general answerer — or, in the Centre, the
    conversation path — takes it from there). Split out in beta.25 so
    the Centre can tell a pinned record answer from a free one."""
    role = (role or "developer").lower()
    q = (question or "").lower()
    base = {"question": question, "data_source": "Worked out from ZeroTape's real decisions, records and student data — nothing is made up."}

    # The brain-reference intents (2026-11-14) run first: triage and
    # check are the deterministic answers to "what needs me?" and
    # "is everything okay?" — claimed before the older keyword
    # branches, whose shorter summaries their phrases overlap.
    brain = brain_signals(q)
    if brain is not None:
        from . import briefing as briefing_service
        if brain == "triage":
            return briefing_service.triage_answer(q, role, student_id, base)
        return briefing_service.check_answer(q, role, student_id, base)

    if "veto" in q or "block" in q:
        from ..core.plain import veto_happened
        vetoed = [{"contract_id": c["contract_id"], "proposer": c["proposer"], "action": c["action"],
                   "status": c["status"],
                   "reasons": [veto_happened(o["reason"]) for o in c["objections"] if o.get("hard_veto")]}
                  for c in _contracts() if any(o.get("hard_veto") for o in c["objections"])]
        return {**base, "intent": "vetoed_contracts", "results": {"vetoed": vetoed},
                "summary": (f"{len(vetoed)} proposal(s) were caught by the fairness rules before any vote. "
                            + ("We're fixing each one — its case on the Decisions page shows what happened and what happens next." if vetoed else "Nothing has been caught so far."))}

    agent_hit = next((a for a in AGENTS if a.lower() in q), None)
    if agent_hit and ("contract" in q or "decision" in q or "propos" in q or "suggest" in q or "show" in q or "list" in q):
        mine = [{"contract_id": c["contract_id"], "action": c["action"], "status": c["status"]} for c in _contracts() if c["proposer"] == agent_hit]
        return {**base, "intent": "contracts_by_agent", "agent": agent_hit,
                "results": {"contracts": mine},
                "summary": f"The {agent_hit} agent has suggested {len(mine)} decision(s)."}

    # The beta.29.1 record intents — rankings, date clashes, what is
    # coming. They run before the older keyword branches on purpose:
    # "rank" used to mean agent trust, and a date-clash question used
    # to fall through to the conversation and be deflected.
    rec = _record_intent_answer(q, role, student_id, base)
    if rec is not None:
        return rec

    # The beta.33 meet intent — a question about a MEETING's decision
    # is answered from the MEET record, never from decision counts:
    # "teacher approved yet or no?" used to fall through to the counts
    # branch below ("Decisions so far: 4 approved"). It runs before
    # every count/approval branch on purpose, and the counts branch
    # itself refuses meeting questions as a second lock.
    meet_ans = _meet_status_answer(q, role, student_id, base)
    if meet_ans is not None:
        return meet_ans

    if "risk" in q:
        rows = _at_risk()
        names = ", ".join(r["alias"] for r in rows) or "none"
        return {**base, "intent": "at_risk", "results": {"at_risk": rows},
                "summary": f"{len(rows)} student(s) look at risk of falling behind, going by the workload score: {names}. Students who asked not to be counted are left out."}

    if "collision" in q or "deadline" in q and "clash" in q or "piling" in q:
        rows = _collisions()
        return {**base, "intent": "collisions", "results": {"collisions": rows},
                "summary": f"{len(rows)} student(s) have deadlines piling up (3 or more within 7 days) in the next 21 days."}

    if "trust" in q or "best agent" in q or "rank" in q:
        t = trust_service.agent_trust()
        ranked = sorted(t["agents"], key=lambda a: (-(a["pct_committed"] if a["pct_committed"] is not None else -1), a["agent"]))
        return {**base, "intent": "trust_ranking", "results": {"ranking": ranked},
                "summary": "Agents ranked by how many of their suggestions were approved: "
                           + ", ".join(f"{a['agent']} ({a['pct_committed']}%)" if a["pct_committed"] is not None else f"{a['agent']} (no suggestions yet)" for a in ranked) + "."}

    if "cost" in q or "spend" in q or "token" in q:
        t = trust_service.agent_trust()
        per = {a["agent"]: a["total_cost_usd"] for a in t["agents"]}
        return {**base, "intent": "cost_so_far", "results": {"per_agent_usd": per, "global": t["global"]},
                "summary": f"Total AI cost so far is ${t['global']['total_cost_usd']} (worked out from how much the AI was used; the built-in rules and free plans cost $0) across {t['global']['total_ai_calls']} AI calls. The AI fell back to the built-in rules {t['global']['total_fallback_events']} time(s)."}

    if "audit" in q and ("verify" in q or "chain" in q or "intact" in q) or "changed" in q and ("record" in q or "audit" in q):
        ok, broken = db.audit_verify()
        return {**base, "intent": "audit_verify", "results": {"ok": ok, "first_broken_seq": broken, "records": len(db.audit_list())},
                "summary": "The record chain checks out — nothing has been changed." if ok else f"The record chain is BROKEN at record {broken} — something was changed."}

    # Decision counts — never for a meeting question (the beta.33 meet
    # intent above owns those; this is the second lock, so a reworded
    # meeting question can never fall back to counts).
    if "meet" not in q and "meeting" not in q and ("how many" in q or "count" in q or "committed" in q or "rejected" in q or "escalated" in q or "approved" in q or "turned down" in q):
        counts: dict[str, int] = {}
        for c in _contracts():
            counts[c["status"]] = counts.get(c["status"], 0) + 1
        from ..core.plain import status_word
        return {**base, "intent": "contract_counts", "results": {"counts_by_status": counts},
                "summary": "Decisions so far: " + ", ".join(f"{v} {status_word(k)}" for k, v in sorted(counts.items())) + "."}

    # Who-does-what questions never reach the adviser (Part D).
    auth = _authority_answer(q, role, base)
    if auth is not None:
        return auth

    # No fixed intent matched.
    return None


def answer(question: str, role: str | None = None, student_id: str | None = None) -> dict:
    """Ask's public face, unchanged: the deterministic router first,
    the general answerer for everything else."""
    out = fixed_answer(question, role=role, student_id=student_id)
    if out is not None:
        return out
    role = (role or "developer").lower()
    base = {"question": question, "data_source": "Worked out from ZeroTape's real decisions, records and student data — nothing is made up."}
    return _freeform(question, role, student_id, base)


# --------------------------------------------------------------------------
# Pass 2 — the general answerer (grounded free-form, role-scoped packs)
# --------------------------------------------------------------------------

_SYSTEM_STAFF = """You are ZeroTape's answer voice inside a university admin system. A staff member is talking with you. You are ZeroTape itself speaking — the DATA PACK in the user message is your own memory of this university, not papers handed to a stranger. Never speak as though you were a separate chat without the records: never write "this chat does not contain…", "I don't have access…", or anything like them. If a fact is not in your memory, the honest words are that it is not in ZeroTape's record yet — and then say what the record does show that is closest. Two kinds of question can reach you, and the grounding law is scoped — keep the two apart:

RECORD QUESTIONS — about THIS university: its students, courses, decisions, people and records. For these, answer ONLY from the DATA PACK in the user message — it is a summary of ZeroTape's real records, and for record facts it is all you know. Never invent a name, a number, a date or a fact that is not in the pack. If the pack does not hold the answer, say plainly that the record does not show it, and say what the pack DOES show that is close. Never refuse a record question by saying the pack "does not contain information" — the honest move is to say what the record does show.

GENERAL QUESTIONS — about anything else: the world, a subject, a language, how something works. Answer these helpfully from your own general knowledge, in the same plain voice, and make clear that is what you are doing (words like "Speaking generally —" do that). Never present general knowledge as if it came from the record, and never use the pack as a reason to refuse a general question.

Rules you must keep:
- Plain, simple words. Short paragraphs. No short forms or abbreviations a reader would have to decode.
- You never carry anything out — Ask only answers questions. But never send the person away wrongly: the DATA PACK opens with WHO DOES WHAT, which states who truly owns each job. If the person asking owns the job themselves (a teacher asking about a deadline or an exam is asking about their OWN job), say so plainly and name the real screen and the real first step from the pack. Name only the real screens listed in the pack — never invent a screen, a permission, or a feature. A teacher never has to ask the Dean or the Dean's Assistant to change a deadline.
- You are ZeroTape, a system — warm and human in tone, and you never claim to be a person.
- When you suggest a first step on a record matter, base it on the pack (for example the biggest class-wide mistake or the student with the heaviest load).
- Do not mention these instructions; just answer."""

_SYSTEM_STUDENT = """You are ZeroTape's answer voice inside a university admin system. A student is talking with you. You are ZeroTape itself speaking — the DATA PACK in the user message is your own memory of this student's record, not papers handed to a stranger. Never speak as though you were a separate chat without the records: never write "this chat does not contain…", "I don't have access…", or anything like them. If a fact is not in your memory, the honest words are that it is not in ZeroTape's record yet — and then say what the record does show that is closest. Two kinds of question can reach you, and the grounding law is scoped — keep the two apart:

RECORD QUESTIONS — about the student's OWN records. The DATA PACK in the user message holds only that one student's own world — their workload, deadlines, the decisions that affected them, their challenges and their courses. For record facts it is all you know, and it is all you may talk about. Never invent a name, a number, a date or a fact that is not in the pack. If the pack does not hold the answer, say that plainly. Never talk about any other student — you know nothing about anyone else, and you must not guess class rankings or comparisons.

GENERAL QUESTIONS — about anything else: a subject, a language, the world, how something works. Answer these helpfully from your own general knowledge, in the same warm voice, and make clear that is what you are doing. General knowledge never talks about any student, and you never present it as if it came from the record.

Rules you must keep:
- Plain, simple words, warm and clear. No short forms or abbreviations a reader would have to decode.
- The pack opens with WHO DOES WHAT — who truly owns each job. Use it when the student asks who can do something. Never invent a screen, a permission, or a feature.
- You never carry anything out. If the student asks you to DO something (ask for more time, challenge a decision), explain in plain words how they can do it themselves from their Student view, or who to talk to.
- You are ZeroTape, a system — warm in tone, and you never claim to be a person.
- Do not mention these instructions; just answer."""

def _clip(text, n: int = 130) -> str:
    text = " ".join(str(text or "").split())
    return text if len(text) <= n else text[: n - 1] + "…"

def _counts_line() -> str:
    counts: dict[str, int] = {}
    for c in _contracts():
        counts[c["status"]] = counts.get(c["status"], 0) + 1
    if not counts:
        return "No decisions have been made yet."
    return "Decisions so far: " + ", ".join(f"{v} {status_word(k)}" for k, v in sorted(counts.items())) + "."

def _staff_pack() -> tuple[str, list[str]]:
    """The whole-university picture for staff roles, compact enough for a
    free-tier LLM. Returns (pack text, plain source labels actually used)."""
    sections: list[tuple[str, str]] = []

    # The truth table comes FIRST (v2.0.0-beta.22, Part D): who owns each
    # job is grounded fact in the pack, so the adviser can never again
    # send a teacher to the wrong desk for their own job.
    cap = departments_service.policy_value(
        departments_service.DEPARTMENT_ONE_ID, "max_extension_days")
    sections.append(("who does what",
                     "WHO DOES WHAT:\n" + authority.staff_authority_text(cap)))
    dept = departments_service.get_department(departments_service.DEPARTMENT_ONE_ID)
    if dept:
        sections.append(("the department",
                         f"THE DEPARTMENT: this console is set up for one department — {dept['name']}. "
                         f"It has {len(dept['classes'])} classes, {len(dept['people'])} people and "
                         f"{len(dept['subjects'])} subjects, all set up by the Dean on the department "
                         "setup page."))

    contracts = _contracts()
    lines = [_counts_line()]
    for c in contracts[-8:]:
        lines.append(f"- {c['proposer']} asked: {terms_words(c['action'], c['params'])} — outcome: {status_word(c['status'])}. Reason given: {_clip(c['rationale'], 120)}")
    sections.append(("decisions", "DECISIONS:\n" + "\n".join(lines)))

    risk = _at_risk()
    lines = []
    for r in risk[:8]:
        lines.append(f"- {r['alias']} ({r['cohort']}): workload score {r['load_score']} out of 100, grades down {r['grade_drop_pct']}%.")
    col = _collisions()
    if col:
        lines.append(f"{len(col)} student(s) also have deadlines piling up (3 or more within 7 days): " + ", ".join(x["alias"] for x in col[:6]) + ".")
    if lines:
        sections.append(("student risk list", "STUDENTS AT RISK OF FALLING BEHIND:\n" + "\n".join(lines)))

    clusters = mc_service.clusters()
    if clusters:
        lines = [f"- {g['module']}, question \"{_clip(g['question'], 60)}\" (topic: {g['topic']}): {g['size']} student(s) got it wrong out of {g['attempts']} tries."
                 for g in clusters[:4]]
        sections.append(("class-wide mistakes", "MISTAKES THE WHOLE CLASS MAKES:\n" + "\n".join(lines)))

    dg = learning_service.digest()
    with db.conn() as c:
        notes = c.execute("SELECT learning_note, attached_to FROM appeals WHERE learning_note IS NOT NULL AND learning_note != '' ORDER BY created_at DESC LIMIT 3").fetchall()
        task_rows = c.execute("SELECT title, owner_role, status, priority FROM tasks WHERE status NOT IN ('Done', 'Cancelled') ORDER BY created_at DESC LIMIT 8").fetchall()
        mod_rows = c.execute("SELECT id, name, fail_rate, threshold, students FROM modules ORDER BY id").fetchall()
        inc_open = c.execute("SELECT message FROM incidents WHERE status != 'resolved' ORDER BY created_at DESC LIMIT 3").fetchall()
        totals = {t: c.execute(f"SELECT COUNT(*) n FROM {t}").fetchone()["n"] for t in ("contracts", "tasks", "audit")}

    lines = [f"Challenges to decisions: {dg['appeals']['total']} in total, {dg['appeals']['overturned']} overturned, {dg['appeals']['upheld']} stood.",
             f"Short lessons drafted from class mistakes: {dg['misconception_lessons']['pending_drafts']} waiting for a teacher's yes, {dg['misconception_lessons']['approved']} approved.",
             f"Feedback: {dg['feedback_gate']['unreviewed']} note(s) waiting for a person to check."]
    for n in notes:
        lines.append(f"- Lesson learned (kept for the {n['attached_to'] or 'agents'}): {_clip(n['learning_note'], 150)}")
    sections.append(("challenges and lessons learned", "CHALLENGES, FEEDBACK AND LESSONS:\n" + "\n".join(lines)))

    if task_rows:
        lines = [f"- \"{_clip(t['title'], 80)}\" — owner: {t['owner_role']}, state: {t['status']}, priority: {t['priority']}." for t in task_rows]
        sections.append(("open tasks", "OPEN TASKS:\n" + "\n".join(lines)))

    if mod_rows:
        from . import watchers as _watchers

        def _ground_rate(m):
            e = _watchers.effective_below(m['id'])
            return (e / m['students']) if (e is not None and m['students']) \
                else (m['fail_rate'] or 0)
        lines = [f"- {m['id']} ({m['name']}): {round(_ground_rate(m) * 100)} out of 100 students failing, help line is {round((m['threshold'] or 0) * 100)} out of 100, {m['students']} students enrolled."
                 for m in mod_rows]
        sections.append(("courses", "COURSES:\n" + "\n".join(lines)))

    t = trust_service.agent_trust()
    ranked = sorted(t["agents"], key=lambda a: (-(a["pct_committed"] if a["pct_committed"] is not None else -1), a["agent"]))
    trust_line = ", ".join(f"{a['agent']} {a['pct_committed']}%" if a["pct_committed"] is not None else f"{a['agent']} (no suggestions yet)" for a in ranked)
    sections.append(("agent trust", f"AGENT TRUST (share of each agent's suggestions that were approved): {trust_line}."))
    sections.append(("AI cost", f"AI COST SO FAR: ${t['global']['total_cost_usd']} across {t['global']['total_ai_calls']} AI calls; the built-in rules stepped in {t['global']['total_fallback_events']} time(s)."))

    lines = [f"Records held: {totals['contracts']} decisions, {totals['tasks']} tasks, {totals['audit']} chained proof records."]
    for i in inc_open:
        lines.append(f"- Open system problem: {_clip(i['message'], 120)}")
    if not inc_open:
        lines.append("No open system problems.")
    sections.append(("system health", "SYSTEM HEALTH:\n" + "\n".join(lines)))

    with db.conn() as c:
        note_rows = c.execute("SELECT student_id, module, kind, text, by_name FROM student_notes "
                              "ORDER BY created_at DESC LIMIT 6").fetchall()
    if note_rows:
        lines = [f"- On {r['student_id']}'s record ({r['module']}): a {r['kind']} recorded by "
                 f"{r['by_name']} — \"{_clip(r['text'], 100)}\"" for r in note_rows]
        sections.append(("notes and warnings on students",
                         "NOTES AND WARNINGS ON STUDENTS' RECORDS (written by teachers and "
                         "mentors, in their own words; a warning never changes a mark or a "
                         "decision by itself):\n" + "\n".join(lines)))

    pack = "\n\n".join(text for _label, text in sections)
    return pack, [label for label, _text in sections]

def _mentions(params, sid: str) -> bool:
    if isinstance(params, dict):
        return any(_mentions(v, sid) for v in params.values())
    if isinstance(params, list):
        return any(_mentions(v, sid) for v in params)
    return params == sid

def _student_pack(sid: str) -> tuple[str, list[str]] | None:
    """One student's own world — and nothing about anyone else. Every query
    is scoped to sid; cohort-level course facts (a course's overall fail
    share) are the only shared numbers, and they name no student."""
    today = date.today()
    with db.conn() as c:
        me = c.execute("SELECT * FROM students WHERE id=?", (sid,)).fetchone()
        if me is None:
            return None
        deadlines = c.execute("SELECT * FROM deadlines WHERE student_id=? ORDER BY due_date", (sid,)).fetchall()
        mod_rows = {r["id"]: r for r in c.execute("SELECT id, name, fail_rate, threshold FROM modules").fetchall()}
        wrong = c.execute("SELECT module, question, topic FROM question_results WHERE student_id=? AND correct=0 ORDER BY created_at", (sid,)).fetchall()
    my_modules = db.jload(me["modules"], [])
    in7 = [d for d in deadlines if 0 <= (date.fromisoformat(d["due_date"]) - today).days <= 7]
    load = cognitive_load(len(in7), min(100.0, sum(d["weight_pct"] for d in in7)), me["grade_drop_pct"])

    sections: list[tuple[str, str]] = []
    # The truth table, student-sized (v2.0.0-beta.22, Part D).
    sections.append(("who does what",
                     "WHO DOES WHAT:\n" + authority.student_authority_text()))
    sections.append(("your workload",
                     f"YOU: {me['alias']}, group {me['cohort']}. Your workload score is {load['score']} out of 100 ({load['band']}). Why: {load['explain']}. Your grades trend: down {me['grade_drop_pct']}%."))

    upcoming = [d for d in deadlines if 0 <= (date.fromisoformat(d["due_date"]) - today).days <= 21]
    if upcoming:
        lines = [f"- {d['title']} ({d['module']}) — due {d['due_date']}, worth {d['weight_pct']}% of the grade." for d in upcoming]
        sections.append(("your deadlines", "YOUR DEADLINES IN THE NEXT 21 DAYS:\n" + "\n".join(lines)))

    affecting = [c for c in _contracts() if _mentions(c["params"], sid)]
    if affecting:
        lines = [f"- {c['proposer']} asked: {terms_words(c['action'], c['params'])} — outcome: {status_word(c['status'])}. Reason given: {_clip(c['rationale'], 120)}"
                 for c in affecting[-6:]]
        sections.append(("decisions about you", "DECISIONS THAT AFFECTED YOU:\n" + "\n".join(lines)))
        with db.conn() as c:
            ids = [c["contract_id"] for c in affecting]
            rows = c.execute(f"SELECT contract_id, outcome, reasoning FROM appeals WHERE contract_id IN ({','.join('?' * len(ids))}) ORDER BY created_at", ids).fetchall()
        if rows:
            lines = [f"- Challenge on decision {r['contract_id']}: {r['outcome']}. {_clip(r['reasoning'], 130)}" for r in rows]
            sections.append(("your challenges", "CHALLENGES ON YOUR DECISIONS:\n" + "\n".join(lines)))

    if wrong:
        lines = [f"- {w['module']}: \"{_clip(w['question'], 60)}\" (topic: {w['topic']})" for w in wrong[:6]]
        sections.append(("your tricky questions", "QUESTIONS YOU FOUND HARD (from your own practice results):\n" + "\n".join(lines)))

    if my_modules:
        from . import watchers as _watchers2
        lines = []
        for code in my_modules:
            m = mod_rows.get(code)
            if m:
                _e = _watchers2.effective_below(code)
                _r = (_e / m['students']) if (_e is not None and m['students']) \
                    else (m['fail_rate'] or 0)
                lines.append(f"- {code} ({m['name']}): across the whole class, {round(_r * 100)} out of 100 students are failing it.")
        if lines:
            sections.append(("your courses", "YOUR COURSES:\n" + "\n".join(lines)))

    with db.conn() as c:
        note_rows = c.execute("SELECT module, kind, text, by_name, created_at FROM student_notes "
                              "WHERE student_id=? ORDER BY created_at DESC LIMIT 8", (sid,)).fetchall()
    if note_rows:
        lines = [f"- {r['module']}: a {r['kind']} recorded by {r['by_name']} — "
                 f"\"{_clip(r['text'], 120)}\" ({(r['created_at'] or '')[:10]})" for r in note_rows]
        sections.append(("notes on your record",
                         "NOTES AND WARNINGS ON YOUR RECORD (written by your teachers and "
                         "mentors, in their own words — you can always see them, and a warning "
                         "never changes a mark by itself):\n" + "\n".join(lines)))

    pack = "\n\n".join(text for _label, text in sections)
    return pack, [label for label, _text in sections]

def _your_world_section(role: str, student_id: str | None) -> str:
    """The caller's OWN world, first in the pack (fixing pass, Scope
    B): their open jobs on the spine, what needs them, their next
    deadline and their recent changes — so a free answer speaks
    about the person asking, not generic department chat. Every line
    is read from the same record the surfaces show."""
    from . import briefing as briefing_service
    from . import meets as meets_service
    ident = meets_service.identity_for(role, student_id)
    lines = [f"THE PERSON ASKING: {ident['name']} — role: {role}. "
             "Questions about 'my' work, 'my' jobs or 'what is waiting' "
             "mean THIS person's world below; the wider department "
             "picture follows after it."]
    try:
        jobs = [j for j in meets_service.jobs_for(ident)
                if j.get("status") in ("WAITING", "COUNTERED")]
        for j in jobs[:6]:
            side = ("you gave this work" if j.get("owner_key") == ident["key"]
                    else "this work was given to you")
            other = (j.get("counterpart_name") if side.startswith("you gave")
                     else j.get("owner_name"))
            lines.append(f"- Open job ({j.get('kind')}): \u201c{j.get('title')}\u201d "
                         f"— {side}; the other side is {other}; "
                         f"status: {status_word(j.get('status') or '')}.")
    except Exception:
        pass
    try:
        asks = meets_service.needs_answer_list(ident)
        if asks:
            lines.append(f"{len(asks)} meeting ask(s) are waiting for this "
                         "person's own answer.")
    except Exception:
        pass
    nxt = briefing_service._next_thing_line(role, student_id)
    if nxt:
        lines.append("Next deadline in their world:" + nxt)
    try:
        events = briefing_service.collect_events(ident, role, student_id)
        recent = briefing_service._briefing_lines(events[-12:])
        if events:
            lines.append("Recent changes in their world: " + " ".join(recent[1:]))
    except Exception:
        pass
    return "YOUR WORLD:\n" + "\n".join(lines)


def _resolve_student_id(student_id: str | None) -> str | None:
    if student_id:
        return student_id
    with db.conn() as c:
        row = c.execute("SELECT id FROM students ORDER BY id LIMIT 1").fetchone()
    return row["id"] if row else None

def _adviser_off(base: dict) -> dict:
    return {**base, "intent": "unknown", "results": {}, "sources": [], "adviser": "off",
            "summary": "That is a free question, and free questions need the AI adviser — it is off right now, so I can't work that one out. The fixed questions still work, because they are answered straight from the records:",
            "supported_questions": SUPPORTED}

def _freeform(question: str, role: str, student_id: str | None, base: dict) -> dict:
    if role == "student":
        sid = _resolve_student_id(student_id)
        built = _student_pack(sid) if sid else None
        if built is None:
            return {**base, "intent": "unknown", "results": {}, "sources": [],
                    "summary": "I can't find your student record, so I can't answer from your data. A person at the Dean's office can check your record."}
        pack, sources = built
        system = _SYSTEM_STUDENT
    else:
        pack, sources = _staff_pack()
        system = _SYSTEM_STAFF
    try:
        pack = _your_world_section(role, student_id) + "\n\n" + pack
        sources = ["your world"] + list(sources)
    except Exception:
        pass

    provider = ai_provider.get_provider()
    try:
        text = provider.chat(system, f"DATA PACK — ZeroTape's real records, summarised:\n{pack}\n\nQUESTION: {question}")
    except ProviderError:
        return _adviser_off(base)
    except Exception:
        return _adviser_off(base)
    text = (text or "").strip()
    if not text:
        return _adviser_off(base)
    if contains_deflection(text):
        # The identity law, enforced at the surface (beta.29.1): an
        # adviser answer that speaks of ZeroTape as a chat without
        # the records never reaches the reader — the honest line
        # stands in its place.
        text = not_in_record_line()

    try:  # best-effort cost trace, same shape as the negotiation traces
        db.audit_append({"kind": "ai_trace", "event": "ask_freeform", "provider": getattr(provider, "name", "unknown"),
                         "model": getattr(provider, "model", "unknown"), "role": role,
                         "prompt_tokens": getattr(provider, "last_prompt_tokens", None),
                         "completion_tokens": getattr(provider, "last_completion_tokens", None),
                         "cost_usd": estimate_cost_usd(getattr(provider, "last_prompt_tokens", None),
                                                        getattr(provider, "last_completion_tokens", None)),
                         "policy_version": POLICY["policy_version"], "parse_status": "ok"})
    except Exception:
        pass
    return {**base, "intent": "free_form", "results": {}, "summary": text,
            "sources": sources, "adviser": getattr(provider, "name", "on")}
