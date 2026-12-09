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
    if re.search(r"\b(list|names?|which students?)\b[^.?!]*\bfailing\b", q):
        return True
    return False


_NAME_STOP = {"code", "data", "studies", "science", "management",
              "general", "basic", "advanced", "course", "class"}


def _named_module(q: str) -> str | None:
    """The course a question names, if any: a code with digits
    (CS201 — via _scope_words), one of the record's own module
    ids standing as a whole word, or the course's own NAME as a
    person would say it ("physics", "python", "maths"). The demo
    class's codes are letter-only (SCM, DCA, PY), which the
    digit-shaped _scope_words cannot see; a question naming one
    still names a course — and a question naming the subject in
    plain words ("how is physics doing") names it too (beta.49:
    before this, name-shaped questions were answered for the
    wrong scope or not at all)."""
    module, _year = _scope_words(q)
    if module:
        return module
    try:
        with db.conn() as c:
            rows = [dict(r) for r in
                    c.execute("SELECT id, name FROM modules").fetchall()]
    except Exception:
        return None
    for r in rows:
        if re.search(rf"\b{re.escape(r['id'])}\b", q, re.IGNORECASE):
            return r["id"]
    tokens: list[tuple[str, str]] = []
    for r in rows:
        for w in re.findall(r"[A-Za-z]{4,}", (r["name"] or "").lower()):
            if w in _NAME_STOP:
                continue
            tokens.append((w, r["id"]))
            if w.endswith("s"):
                tokens.append((w[:-1], r["id"]))
    for w, mid in sorted(tokens, key=lambda t: -len(t[0])):
        if re.search(rf"\b{re.escape(w)}\b", q):
            return mid
    return None


def _course_status_signal(q: str) -> bool:
    """A question about how the COURSES stand (beta.43.1) — "How is
    each course doing?" fell through the same way and was answered
    from general knowledge while the Courses page renders the true
    standing from the same record. A course word (or a named course
    code) plus a standing word owns it; "how is the department" and
    the other status small-talk name no course and stay untouched.
    Beta.49: the seat-relative shapes count too — "status of my
    subject" and "how are my classes doing" name the asker's own
    courses as plainly as a code does."""
    standing = r"\b(doing|status|performing|progress|going|standing)\b"
    if re.search(r"\b(courses?|subjects?|classes)\b", q) \
            and re.search(standing, q):
        return True
    return bool(_named_module(q) and re.search(standing, q))


# ------------------------------------------------- the beta.49 families
# The owner's live test (2026-12-09) found whole question families
# with no deterministic owner, and his standing instruction turned
# the two examples into a sweep of the whole surface: every family
# below was found by running paraphrase batteries per seat, not by
# guessing. The classes fixed, once, at the signal level: a count
# word must never steal a marks question; a course may be named by
# its name, its code, or the asker's own seat ("my subject"); a
# student asking about marks hears about their own record only.

_FAILING_COUNT_RES = (
    r"how many\b[^.?!]*\bfail",
    r"how many\b[^.?!]*\bbelow (the )?(pass mark|line)\b",
    r"\bnumber of\b[^.?!]*\b(failing|failed|below)\b",
    r"\bcount of\b[^.?!]*\bfail",
    r"\bfail(ing|ed)? (count|number|percentage|percent|rate)\b",
    r"\bpercentage\b[^.?!]*\bfail",
    r"\bpercent\b[^.?!]*\bfail",
    r"\bwhat (percentage|percent|share)\b[^.?!]*\b(fail|below|pass)\b",
    r"\bhow many\b[^.?!]*\bnot pass",
)


def _failing_count_signal(q: str) -> bool:
    """A COUNT of the students under the pass mark (beta.49) —
    "how many are failing in my subject, what's the percentage and
    actual number" was grabbed by the decision-count branch and
    answered "Decisions so far: ." — a counting word must never
    steal a marks question."""
    return any(re.search(p, q) for p in _FAILING_COUNT_RES)


_TOP_SCORER_RES = (
    r"scoring (the )?(maximum|most|highest|best)",
    r"scored the (most|highest|maximum)",
    r"\btop ?scorer\b",
    r"\bhighest scorer\b",
    r"\bmaximum (marks|score)\b",
    r"\bhighest score in my\b",
    r"\bbest (marks|score) in my\b",
    r"\bwho (is|has) the top score\b",
)


def _top_scorer_signal(q: str) -> bool:
    """Who is scoring the most (beta.49) — "who is scoring maximum
    right now" fell to general knowledge although the record holds
    the marks. Only the falling-through family is claimed here;
    the older rankings phrasings ("topper", "best performer") keep
    their own intent, now scoped by the named course."""
    if re.search(r"\bagents?\b", q):
        return False
    return any(re.search(p, q) for p in _TOP_SCORER_RES)


def _jobs_signal(q: str) -> bool:
    """The asker's own jobs on the spine (beta.49) — "my jobs" had
    no owner at all and fell to open conversation."""
    return bool(re.search(r"\bjobs?\b", q)
                and re.search(r"\b(my|waiting|what|show|list|status|open|done)\b", q))


def _rules_signal(q: str) -> bool:
    """The rules in force, and above all the pass mark (beta.49) —
    "what is the pass mark in SCM" is a record fact (the teacher's
    live rule, else the built-in line) that nothing owned."""
    if "pass mark" in q or "passing mark" in q or "pass marks" in q:
        return True
    return bool(re.search(r"\brules?\b", q)
                and re.search(r"\b(apply|applies|in force|force|what|which|list|show|my)\b", q))


def _checking_signal(q: str) -> bool:
    """A student's own checking results (beta.49) — "did my work
    get checked" fell to general knowledge; the record holds the
    confirmed results (suggestions are never the student's)."""
    return bool(re.search(r"\bcheck", q)
                and re.search(r"\b(my|result|results|marks?|work|answers?|sheet)\b", q))


_STANDING_RES = (
    r"\bhow am i doing\b", r"\bhow are my (marks|scores)\b",
    r"\bmy (marks|scores?|standing|results)\b",
    r"\bam i (failing|passing|behind|doing okay|doing ok)\b",
    r"\bwhere do i stand\b",
    r"\bwhat did\b[^.?!]*\b(score|marks?|get|got|grade)\b",
    r"['’]s (marks?|score|results?|grade)\b",
)


def _standing_signal(q: str) -> bool:
    """A student's own standing (beta.49) — "how am I doing",
    "what are my marks", "am I failing" all fell through, though
    the record holds the student's own marked work."""
    return any(re.search(p, q) for p in _STANDING_RES)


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
    question — or None. The Centre uses the same test to claim a
    statement-shaped record question ("any serious dates
    clashing") for the record before the conversation path can
    see it. Order is precedence: the beta.49 families claim their
    falling-through phrasings ahead of the older intents whose
    keywords overlap them ("highest scorer" contains the rankings
    keyword "highest score"; a failing COUNT must land before any
    generic counting branch can see the question)."""
    q = (q or "").lower()
    if _top_scorer_signal(q):
        return "top_scorer"
    if _ranking_signal(q):
        return "rankings"
    if re.search(r"\bclash", q) or re.search(r"\bconflict", q) or (
            "same day" in q and any(w in q for w in
                                    ("deadline", "date", "due", "test", "exam"))):
        return "date_clashes"
    if _falling_behind_signal(q):
        return "falling_behind"
    if _failing_count_signal(q):
        return "failing_count"
    if _course_status_signal(q):
        return "course_status"
    if _meetings_signal(q):
        return "meetings"
    # An authority question ("who can change my deadline?", "can the
    # teacher extend it?") is never a planner question even though
    # it names a deadline — who_does_what owns it. (beta.49 sweep:
    # the widened planner words stole it; pinned by test_truth_fix.)
    _authority_q = re.search(
        r"^\s*(who can|who is allowed|who may|"
        r"can (the|a|an|i|we|you|he|she|they)\b)", q)
    if not _authority_q and (
            re.search(r"\bplanner\b", q) or re.search(r"\bupcoming\b", q)
            or "coming up" in q or re.search(r"\btimetable\b", q)
            or ("planned" in q and "what" in q)
            or (re.search(r"\bschedule[ds]?\b", q)
                and "intervention" not in q
                and any(w in q for w in ("what", "show", "exam", "class", "when")))
            or (re.search(r"\bdeadlines?\b", q)
                and any(w in q for w in
                        ("what", "when", "next", "show", "list", "this week")))
            or (re.search(r"\bdue\b", q)
                and any(w in q for w in
                        ("what", "when", "next", "anything", "something")))):
        return "planner"
    if _jobs_signal(q):
        return "jobs"
    if _rules_signal(q):
        return "rules_in_force"
    if _checking_signal(q):
        return "checking_results"
    if _standing_signal(q):
        return "standing"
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


def _fraction_words(below: int, total: int) -> str:
    """A simple fraction for a share, when one sits close —
    "about one in four" for seven of thirty — or nothing. A share
    is stated as a share, never dressed as a count (beta.49)."""
    if not total or not below:
        return ""
    for d in range(2, 13):
        n = round(below * d / total)
        if n >= 1 and abs(below / total - n / d) <= 0.035:
            return f"about {count_words(n)} in {count_words(d)}"
    return ""


def _share_words(below: int, total: int) -> str:
    """The share itself: "23% of the class" — plus the simple
    fraction when one sits close."""
    if not total:
        return ""
    out = f"{round(100 * below / total)}% of the class"
    frac = _fraction_words(below, total)
    return f"{out}, {frac}" if frac else out


def _mark_line(a: dict, name: str | None = None) -> str:
    """One ranked student as a plain line for the answer card:
    'Student C — 2 of 3 right (67%)'. The card shows these lines —
    never the raw row (student id, cohort, attempts as field pairs)."""
    return (f"{name or a['alias']} — {a['correct']} of {a['attempts']} "
            f"right ({a['pct']}%)")


def _rankings_answer(q: str, role: str, student_id: str | None, base: dict) -> dict:
    # beta.49: the scope is read the way a person names it — a
    # code, a letter-only course id, or the course's own name
    # (_named_module). Before this, "who is the topper in SCM" was
    # answered from the overall aggregate because _scope_words
    # only sees codes with digits.
    module = _named_module(q)
    _code, year = _scope_words(q)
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
        # The failing line is the named course's own pass line —
        # her teacher's rule where one is live, else the built-in
        # 50 — the same line the falling-behind answer judges by.
        line = (teacher_rules_service.pass_mark_for(module) or 50) \
            if module else 50
        failing = [a for a in rows if a["pct"] < line]
        failing.sort(key=lambda a: (a["pct"], a["alias"]))
        if failing:
            label = ("Failing on the marked work (fewer than half right): "
                     if not module else
                     f"Failing on the marked work in {module} (under the "
                     f"pass mark of {line:g}%): ")
            lines.append(label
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


def _world_filter(role: str, student_id: str | None,
                  rows: list[dict]) -> list[dict]:
    """The beta.45 visibility law, applied to deadline-shaped
    answers (beta.49): a scoped seat's planner and clash answers
    are built from its own world's courses only — before this, a
    teacher asking what was coming up was read the whole
    department's deadlines, other teachers' courses and their
    students' names included."""
    if role == "student":
        return rows
    world = _seat_world(role, student_id)
    if world is None:
        return rows
    return [d for d in rows if d["module"] in world]


def _clashes_answer(q: str, role: str, student_id: str | None, base: dict) -> dict:
    mine = _resolve_student_id(student_id) if role == "student" else None
    _module, year = _scope_words(q)
    future = _world_filter(role, student_id, _future_deadlines(mine, year))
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
    future = _world_filter(role, student_id, _future_deadlines(mine, year))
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


def _failing_count_answer(q: str, role: str, student_id: str | None,
                          base: dict) -> dict:
    """How many are under the pass mark — the count itself
    (beta.49), scoped by the seat's world exactly as the
    falling-behind answer is: the real count in words, the names
    only when asked for, and the share stated as a share when a
    percentage is asked for — never a rate dressed as a count.
    The pass line is the course teacher's live rule where one
    exists (beta.46), else the built-in line. A student seat hears
    their own standing only."""
    module = _named_module(q)
    with db.conn() as c:
        mods = [dict(r) for r in c.execute(
            "SELECT id, name FROM modules ORDER BY id").fetchall()]
    world = _seat_world(role, student_id)
    if module and world is not None and module not in world:
        return _not_your_course(module, world, base, "failing_count")
    if module:
        mods = [m for m in mods if m["id"] == module]
    elif world is not None:
        mods = [m for m in mods if m["id"] in world]
    if role == "student":
        sid = _resolve_student_id(student_id)
        mine = []
        for m in mods:
            line = teacher_rules_service.pass_mark_for(m["id"]) or 50
            for a in _marks(m["id"]):
                if a["student_id"] == sid:
                    mine.append((m, a, line))
        if not mine:
            return {**base, "intent": "failing_count",
                    "results": {"courses": [], "lines": []},
                    "summary": "The record holds no marked work of yours "
                               "yet, so there is no failing count for "
                               "you — when a question of yours is "
                               "marked, it lands here. ZeroTape does not "
                               "share the class's counts or other "
                               "students' marks with students — your "
                               "record is yours."}
        parts = []
        for m, a, line in mine:
            standing = ("under the pass mark" if a["pct"] < line
                        else "over the pass mark")
            parts.append(f"{m['id']} — {a['correct']} of {a['attempts']} "
                         f"right ({a['pct']}%), {standing}")
        return {**base, "intent": "failing_count",
                "results": {"courses": [
                    {"module": m["id"], "name": m["name"]} for m, _a, _l in mine],
                    "lines": [f"{m['id']} — {_mark_line(a, 'You')}"
                              for m, a, _l in mine]},
                "summary": "Your own standing, from the record: "
                           + "; ".join(parts)
                           + ". ZeroTape does not share the class's "
                             "failing count or other students' marks "
                             "with students — your record is yours."}
    wants_pct = bool(re.search(r"percent|percentage|share|rate", q))
    wants_names = bool(re.search(r"\bwho\b|\bnames?\b|\bwhich students\b", q))
    per = []
    for m in mods:
        rows = _marks(m["id"])
        line = teacher_rules_service.pass_mark_for(m["id"]) or 50
        below = sorted((a for a in rows if a["pct"] < line),
                       key=lambda a: (a["pct"], a["alias"]))
        per.append({"module": m["id"], "name": m["name"],
                    "below": len(below), "total": len(rows),
                    "students": below, "pass_mark": line})
    if not per or all(p["total"] == 0 for p in per):
        return {**base, "intent": "failing_count",
                "results": {"courses": [], "lines": []},
                "summary": "The record holds no marked work yet, so "
                           "there is no failing count to give — when "
                           "questions are marked, the marks land in "
                           "the record and the count is worked out "
                           "from them."}
    lines = ["Worked out from the record — how many are under the "
             "pass mark:"]
    card: list[str] = []
    for p in per:
        seg = (f"- {p['module']} ({p['name']}): "
               f"{count_words(p['below'])} of {count_words(p['total'])} "
               "students are under the pass mark")
        if wants_pct and p["total"]:
            seg += f" — {_share_words(p['below'], p['total'])}"
        if wants_names and p["students"]:
            names = ", ".join(a["alias"] for a in p["students"][:8])
            more = (f", and {count_words(len(p['students']) - 8)} more"
                    if len(p["students"]) > 8 else "")
            seg += f" — {names}{more}"
        lines.append(seg + ".")
        card.append(f"{p['module']} — {count_words(p['below'])} of "
                    f"{count_words(p['total'])} under the pass mark")
    return {**base, "intent": "failing_count",
            "results": {"courses": [
                {"module": p["module"], "name": p["name"],
                 "below": p["below"], "total": p["total"],
                 "pass_mark": p["pass_mark"]} for p in per],
                "lines": card},
            "summary": "\n".join(lines)}


def _name_join(names: list[str]) -> str:
    if len(names) == 1:
        return names[0]
    if len(names) == 2:
        return f"{names[0]} and {names[1]}"
    return ", ".join(names[:-1]) + f" and {names[-1]}"


def _top_scorer_answer(q: str, role: str, student_id: str | None,
                       base: dict) -> dict:
    """Who is scoring the most (beta.49) — the highest current
    score in the asker's world, per subject, ties named together
    (the demo record has four students tied at the top of SCM —
    picking one would be inventing a winner). A student seat
    hears their own best only."""
    module = _named_module(q)
    with db.conn() as c:
        mods = [dict(r) for r in c.execute(
            "SELECT id, name FROM modules ORDER BY id").fetchall()]
    world = _seat_world(role, student_id)
    if module and world is not None and module not in world:
        return _not_your_course(module, world, base, "top_scorer")
    if module:
        mods = [m for m in mods if m["id"] == module]
    elif world is not None:
        mods = [m for m in mods if m["id"] in world]
    if role == "student":
        sid = _resolve_student_id(student_id)
        best = None
        for m in mods:
            for a in _marks(m["id"]):
                if a["student_id"] == sid and (
                        best is None or a["pct"] > best[1]["pct"]):
                    best = (m, a)
        if best is None:
            return {**base, "intent": "top_scorer",
                    "results": {"courses": [], "lines": []},
                    "summary": "The record holds no marked work of yours "
                               "yet — when a question of yours is "
                               "marked, your scores land here. ZeroTape "
                               "does not rank students for other "
                               "students — your record is yours."}
        m, a = best
        return {**base, "intent": "top_scorer",
                "results": {"courses": [
                    {"module": m["id"], "name": m["name"]}],
                    "lines": [f"{m['id']} — {_mark_line(a, 'You')}"]},
                "summary": f"Your own best, from the record: in "
                           f"{m['id']} you have {a['correct']} of "
                           f"{a['attempts']} right ({a['pct']}%) — your "
                           "highest score so far. ZeroTape does not "
                           "rank students for other students — your "
                           "record is yours."}
    per = []
    for m in mods:
        rows = _marks(m["id"])
        if not rows:
            continue
        ranked = sorted(rows, key=lambda a: (-a["pct"], -a["correct"],
                                             a["alias"]))
        top = ranked[0]
        tied = [a for a in ranked
                if a["pct"] == top["pct"] and a["correct"] == top["correct"]]
        per.append({"module": m["id"], "name": m["name"], "top": tied})
    if not per:
        return {**base, "intent": "top_scorer",
                "results": {"courses": [], "lines": []},
                "summary": "The record holds no marked work yet, so "
                           "nobody can be named — when questions are "
                           "marked, the marks land in the record and "
                           "the top score is worked out from them."}
    lines = ["Worked out from the record — who is scoring the most:"]
    card: list[str] = []
    for p in per:
        t = p["top"][0]
        names = _name_join([a["alias"] for a in p["top"]])
        if len(p["top"]) == 1:
            seg = (f"- {p['module']} ({p['name']}): {names} is scoring "
                   f"the most — {t['correct']} of {t['attempts']} right "
                   f"({t['pct']}%).")
        else:
            seg = (f"- {p['module']} ({p['name']}): {names} are tied at "
                   f"the top — {t['correct']} of {t['attempts']} right "
                   f"({t['pct']}%) each.")
        lines.append(seg)
        card.append(f"{p['module']} — {_mark_line(t, names)}")
    return {**base, "intent": "top_scorer",
            "results": {"courses": [
                {"module": p["module"], "name": p["name"],
                 "top": [a["alias"] for a in p["top"]]} for p in per],
                "lines": card},
            "summary": "\n".join(lines)}


def _rules_answer(q: str, role: str, student_id: str | None,
                  base: dict) -> dict:
    """The rules in force (beta.49) — the pass mark first: the
    class teacher's live rule where one binds (her exact words),
    else the built-in line; then her other live rules for the
    course, word for word. Scoped by the seat's world."""
    module = _named_module(q)
    with db.conn() as c:
        mods = [dict(r) for r in c.execute(
            "SELECT id, name FROM modules ORDER BY id").fetchall()]
    world = _seat_world(role, student_id)
    if module and world is not None and module not in world:
        return _not_your_course(module, world, base, "rules_in_force")
    if module:
        mods = [m for m in mods if m["id"] == module]
    elif world is not None:
        mods = [m for m in mods if m["id"] in world]
    if not mods:
        return {**base, "intent": "rules_in_force",
                "results": {"courses": [], "lines": []},
                "summary": "The record holds no courses yet, so no "
                           "rules are in force anywhere."}
    lines = ["From the record — the rules in force:"]
    card: list[str] = []
    out_rows = []
    for m in mods:
        pm = teacher_rules_service.pass_mark_for(m["id"])
        texts = teacher_rules_service.live_texts_for_module(m["id"])
        if pm is not None:
            head = (f"- {m['id']} ({m['name']}): the pass mark is "
                    f"{pm:g}%, set by the class teacher's rule.")
        else:
            head = (f"- {m['id']} ({m['name']}): the pass mark is the "
                    "built-in 50% — no teacher rule sets one for this "
                    "course.")
        lines.append(head)
        card.append(head[2:])
        for t in texts:
            lines.append(f"  The class teacher's rule, word for word: "
                         f"“{t['text']}” (by {t['teacher_name']}).")
        out_rows.append({"module": m["id"], "name": m["name"],
                         "pass_mark": pm,
                         "rules": [t["text"] for t in texts]})
    lines.append("The full rule book, with who set each rule and "
                 "when, is on the Rules page.")
    return {**base, "intent": "rules_in_force",
            "results": {"courses": out_rows, "lines": card},
            "summary": "\n".join(lines)}


_DONE_JOB_STATES = {"DONE", "BOOKED", "CLOSED", "DECLINED",
                    "CANCELLED", "COMPLETED"}


def _jobs_answer(q: str, role: str, student_id: str | None,
                 base: dict) -> dict:
    """The asker's own jobs (beta.49), grouped the way the Jobs
    page groups them — Needs you / Waiting / Done — from the job
    spine's own list, which already holds only the asker's jobs
    (theirs as owner or as counterpart, never anyone else's)."""
    from . import meets as meets_service
    ident = meets_service.identity_for(role, student_id)
    jobs = meets_service.jobs_for(ident)
    if not jobs:
        return {**base, "intent": "jobs",
                "results": {"jobs": [], "lines": []},
                "summary": "You have no jobs on the record yet — when "
                           "you give ZeroTape a job, or one is given "
                           "to you, it lands here and on your Jobs "
                           "page, and your own ZeroTape owns it until "
                           "it is done."}
    needs, waiting, done = [], [], []
    for j in jobs:
        st = (j.get("status") or "").upper()
        if st in _DONE_JOB_STATES:
            done.append(j)
        elif j.get("counterpart_key") == ident["key"]:
            needs.append(j)
        else:
            waiting.append(j)

    def _group(label: str, rows: list[dict]) -> str | None:
        if not rows:
            return None
        titles = "; ".join((j.get("title") or "a job") for j in rows[:3])
        more = (f", and {count_words(len(rows) - 3)} more"
                if len(rows) > 3 else "")
        return (f"{label}: {count_words(len(rows))} — {titles}{more}.")

    parts = ["Your jobs, from the record:"]
    for seg in (_group("Needs you", needs), _group("Waiting", waiting),
                _group("Done", done)):
        if seg:
            parts.append(seg)
    card = [f"{j.get('title') or 'A job'} — {(j.get('status') or '').lower()}"
            for j in (needs + waiting + done)[:6]]
    return {**base, "intent": "jobs",
            "results": {"jobs": [
                {"title": j.get("title"), "status": j.get("status"),
                 "kind": j.get("kind")} for j in jobs],
                "lines": card},
            "summary": "\n".join(parts)}


def _checking_answer(q: str, role: str, student_id: str | None,
                     base: dict) -> dict | None:
    """A student's own confirmed checking results (beta.49) —
    the same list the Check work page shows the student: final
    marks a teacher confirmed, never a suggestion. Other seats
    are not claimed: their checking lives on the Check work page."""
    if role != "student":
        return None
    from . import checking as checking_service
    sid = _resolve_student_id(student_id)
    rows = checking_service.results_for_student(sid)
    if not rows:
        return {**base, "intent": "checking_results",
                "results": {"results": [], "lines": []},
                "summary": "None of your work has a confirmed checking "
                           "result yet — when a teacher checks your "
                           "work and confirms the mark, it lands here. "
                           "A suggestion is never shown to you; only "
                           "the confirmed mark is."}
    lines = ["Your confirmed checking results, from the record:"]
    card: list[str] = []
    for r in rows[:8]:
        seg = (f"- {r['assessment']}"
               + (f" ({r['module']})" if r.get("module") else "")
               + f": final mark {r['final_mark']:g}.")
        lines.append(seg)
        card.append(seg[2:])
    if len(rows) > 8:
        lines.append(f"…and {count_words(len(rows) - 8)} more after those.")
    return {**base, "intent": "checking_results",
            "results": {"results": rows, "lines": card},
            "summary": "\n".join(lines)}


def _standing_answer(q: str, role: str, student_id: str | None,
                     base: dict) -> dict:
    """A student's own standing (beta.49) — their marked work,
    course by course, over or under each course's pass line.
    Another student's name in the question earns the privacy
    line, never the record: one student's marks are never
    another's to hear. Staff have no marked work of their own —
    the answer says so and offers the closest real questions."""
    module = _named_module(q)
    world = _seat_world(role, student_id)
    if module and world is not None and module not in world:
        return _not_your_course(module, world, base, "standing")
    with db.conn() as c:
        students = [dict(r) for r in c.execute(
            "SELECT id, alias FROM students").fetchall()]
        all_mods = [dict(r) for r in c.execute(
            "SELECT id, name FROM modules ORDER BY id").fetchall()]
    named = None
    if re.search(r"\b(score|marks?|result|got|grade)\b", q):
        for s in students:
            alias = s["alias"].lower()
            first = alias.split()[0] if alias.split() else ""
            if alias in q or (len(first) >= 4
                              and re.search(rf"\b{re.escape(first)}\b", q)):
                named = s
                break
    if role != "student":
        if named is None:
            return {**base, "intent": "standing",
                    "results": {"courses": [], "lines": []},
                    "summary": "Marks in the record belong to students — "
                               "you have no marked work of your own. Ask "
                               "me how a course is doing, or who is "
                               "falling behind in it, and I will answer "
                               "from the record."}
        # A named student's marks, in the asker's own world only —
        # her marks in another teacher's course are that teacher's
        # record, exactly as everywhere else (beta.45).
        mods = [m for m in all_mods
                if (module and m["id"] == module)
                or (not module and (world is None or m["id"] in world))]
        rows = []
        for m in mods:
            line = teacher_rules_service.pass_mark_for(m["id"]) or 50
            for a in _marks(m["id"]):
                if a["student_id"] == named["id"]:
                    standing = ("under the pass mark" if a["pct"] < line
                                else "over the pass mark")
                    rows.append(f"- {m['id']} ({m['name']}): "
                                f"{a['correct']} of {a['attempts']} right "
                                f"({a['pct']}%) — {standing}.")
        if not rows:
            return {**base, "intent": "standing",
                    "results": {"courses": [], "lines": []},
                    "summary": f"The record holds no marked work of "
                               f"{named['alias']}'s in your courses yet."}
        return {**base, "intent": "standing",
                "results": {"courses": [], "lines": rows},
                "summary": f"{named['alias']}'s marked work, from the "
                           "record:\n" + "\n".join(rows)}
    sid = _resolve_student_id(student_id)
    mods = all_mods
    me = next((s["alias"] for s in students if s["id"] == sid), None)
    other = named["alias"] if named and named["id"] != sid else None
    if module:
        mods = [m for m in mods if m["id"] == module]
    elif world is not None:
        mods = [m for m in mods if m["id"] in world]
    mine = []
    for m in mods:
        line = teacher_rules_service.pass_mark_for(m["id"]) or 50
        for a in _marks(m["id"]):
            if a["student_id"] == sid:
                mine.append((m, a, line))
    own_lines: list[str] = []
    card: list[str] = []
    for m, a, line in mine:
        standing = ("under the pass mark" if a["pct"] < line
                    else "over the pass mark")
        own_lines.append(f"- {m['id']} ({m['name']}): {a['correct']} of "
                         f"{a['attempts']} right ({a['pct']}%) — "
                         f"{standing}.")
        card.append(f"{m['id']} — {_mark_line(a, 'You')}")
    if other:
        head = (f"That is {other}'s record, not yours — ZeroTape "
                "does not share one student's marks with another.")
        if own_lines:
            return {**base, "intent": "standing",
                    "results": {"courses": [], "lines": card},
                    "summary": head + " Your own standing, from the "
                                       "record:\n" + "\n".join(own_lines)}
        return {**base, "intent": "standing",
                "results": {"courses": [], "lines": []},
                "summary": head + " The record holds no marked work "
                                   "of yours yet."}
    if not mine:
        return {**base, "intent": "standing",
                "results": {"courses": [], "lines": []},
                "summary": "The record holds no marked work of yours "
                           "yet — when a question of yours is marked, "
                           "your standing lands here."}
    return {**base, "intent": "standing",
            "results": {"courses": [
                {"module": m["id"], "name": m["name"]} for m, _a, _l in mine],
                "lines": card},
            "summary": "Your own standing, from the record:\n"
                       + "\n".join(own_lines)}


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
                          base: dict, sig: str | None = None) -> dict | None:
    """The record intents, in one place — called by the
    deterministic router (fixed_answer) so /ask and the Centre share
    them, and never the conversation path. beta.50: the
    understanding layer may FORCE a signal (sig) — the AI chose the
    tool; the builder still computes every fact from the record and
    still scopes by the seat's world."""
    sig = sig or record_signals(q)
    if sig == "top_scorer":
        return _top_scorer_answer(q, role, student_id, base)
    if sig == "rankings":
        return _rankings_answer(q, role, student_id, base)
    if sig == "date_clashes":
        return _clashes_answer(q, role, student_id, base)
    if sig == "falling_behind":
        return _falling_behind_answer(q, role, student_id, base)
    if sig == "failing_count":
        return _failing_count_answer(q, role, student_id, base)
    if sig == "course_status":
        return _course_status_answer(q, role, student_id, base)
    if sig == "meetings":
        return _meetings_answer(q, role, student_id, base)
    if sig == "planner":
        return _planner_answer(q, role, student_id, base)
    if sig == "jobs":
        return _jobs_answer(q, role, student_id, base)
    if sig == "rules_in_force":
        return _rules_answer(q, role, student_id, base)
    if sig == "checking_results":
        return _checking_answer(q, role, student_id, base)
    if sig == "standing":
        return _standing_answer(q, role, student_id, base)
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
    if not any(w in q for w in _MEET_STATE_WORDS) \
            and not re.search(r"\bagree", q):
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


# ------------------------------------------------- record tool builders
# beta.50: the fixed branches below live as named builders so the
# understanding layer (services/understand.py) can call the SAME
# computations as tools when the AI selects them. The builders
# compute; the gates that decide whether a question belongs to a
# branch stay in fixed_answer (and, on the AI path, in the AI's
# tool choice — the builder still scopes by the seat's world).

def _vetoed_answer(base: dict) -> dict:
    from ..core.plain import veto_happened
    vetoed = [{"contract_id": c["contract_id"], "proposer": c["proposer"], "action": c["action"],
               "status": c["status"],
               "reasons": [veto_happened(o["reason"]) for o in c["objections"] if o.get("hard_veto")]}
              for c in _contracts() if any(o.get("hard_veto") for o in c["objections"])]
    return {**base, "intent": "vetoed_contracts", "results": {"vetoed": vetoed},
            "summary": (f"{len(vetoed)} proposal(s) were caught by the fairness rules before any vote. "
                        + ("We're fixing each one — its case on the Decisions page shows what happened and what happens next." if vetoed else "Nothing has been caught so far."))}


def _by_agent_answer(agent_hit: str, base: dict) -> dict:
    mine = [{"contract_id": c["contract_id"], "action": c["action"], "status": c["status"]} for c in _contracts() if c["proposer"] == agent_hit]
    return {**base, "intent": "contracts_by_agent", "agent": agent_hit,
            "results": {"contracts": mine},
            "summary": f"The {agent_hit} agent has suggested {len(mine)} decision(s)."}


def _at_risk_answer(role: str, student_id: str | None, base: dict) -> dict:
    rows = _at_risk()
    if role == "student":
        # A student hears about their own workload only — never
        # the list of classmates at risk (beta.49).
        sid = _resolve_student_id(student_id)
        mine = [r for r in rows if r["student_id"] == sid]
        if mine:
            return {**base, "intent": "at_risk", "results": {"at_risk": mine},
                    "summary": "You are on the at-risk list yourself, "
                               "going by the workload score — your own "
                               "record is the only one ZeroTape shares "
                               "with you."}
        return {**base, "intent": "at_risk", "results": {"at_risk": []},
                "summary": "You are not on the at-risk list — going by "
                           "the workload score, your own work is not "
                           "piling up. ZeroTape does not share other "
                           "students' standing with students."}
    names = ", ".join(r["alias"] for r in rows) or "none"
    return {**base, "intent": "at_risk", "results": {"at_risk": rows},
            "summary": f"{len(rows)} student(s) look at risk of falling behind, going by the workload score: {names}. Students who asked not to be counted are left out."}


def _collisions_answer(role: str, student_id: str | None, base: dict) -> dict:
    rows = _collisions()
    if role == "student":
        sid = _resolve_student_id(student_id)
        rows = [r for r in rows if r["student_id"] == sid]
        return {**base, "intent": "collisions", "results": {"collisions": rows},
                "summary": ("Your deadlines are piling up (3 or more "
                            "within 7 days) in the next 21 days — that "
                            "is on your own record." if rows else
                            "Your own deadlines are not piling up in "
                            "the next 21 days — nothing on your record "
                            "has 3 or more deadlines within 7 days.")}
    return {**base, "intent": "collisions", "results": {"collisions": rows},
            "summary": f"{len(rows)} student(s) have deadlines piling up (3 or more within 7 days) in the next 21 days."}


def _trust_answer(base: dict) -> dict:
    t = trust_service.agent_trust()
    ranked = sorted(t["agents"], key=lambda a: (-(a["pct_committed"] if a["pct_committed"] is not None else -1), a["agent"]))
    return {**base, "intent": "trust_ranking", "results": {"ranking": ranked},
            "summary": "Agents ranked by how many of their suggestions were approved: "
                       + ", ".join(f"{a['agent']} ({a['pct_committed']}%)" if a["pct_committed"] is not None else f"{a['agent']} (no suggestions yet)" for a in ranked) + "."}


def _cost_answer(base: dict) -> dict:
    t = trust_service.agent_trust()
    per = {a["agent"]: a["total_cost_usd"] for a in t["agents"]}
    return {**base, "intent": "cost_so_far", "results": {"per_agent_usd": per, "global": t["global"]},
            "summary": f"Total AI cost so far is ${t['global']['total_cost_usd']} (worked out from how much the AI was used; the built-in rules and free plans cost $0) across {t['global']['total_ai_calls']} AI calls. The AI fell back to the built-in rules {t['global']['total_fallback_events']} time(s)."}


def _audit_answer(base: dict) -> dict:
    ok, broken = db.audit_verify()
    return {**base, "intent": "audit_verify", "results": {"ok": ok, "first_broken_seq": broken, "records": len(db.audit_list())},
            "summary": "The record chain checks out — nothing has been changed." if ok else f"The record chain is BROKEN at record {broken} — something was changed."}


def _counts_answer(base: dict) -> dict:
    counts: dict[str, int] = {}
    for c in _contracts():
        counts[c["status"]] = counts.get(c["status"], 0) + 1
    from ..core.plain import status_word
    if not counts:
        return {**base, "intent": "contract_counts",
                "results": {"counts_by_status": counts},
                "summary": "No decisions have been recorded yet."}
    return {**base, "intent": "contract_counts", "results": {"counts_by_status": counts},
            "summary": "Decisions so far: " + ", ".join(f"{v} {status_word(k)}" for k, v in sorted(counts.items())) + "."}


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
        return _vetoed_answer(base)

    agent_hit = next((a for a in AGENTS if a.lower() in q), None)
    # beta.49: the agent branch yields to a record intent that owns
    # the question — "list the students failing in my class" names
    # the Student agent and the word "list", and was answered "The
    # Student agent has suggested 0 decision(s)". A record signal
    # owning the question is the stronger claim.
    if agent_hit and record_signals(q) is None and ("contract" in q or "decision" in q or "propos" in q or "suggest" in q or "show" in q or "list" in q):
        return _by_agent_answer(agent_hit, base)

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

    if "risk" in q or ("workload" in q and re.search(
            r"\b(who|which|what|how many|whose)\b", q)):
        return _at_risk_answer(role, student_id, base)

    if "collision" in q or "deadline" in q and "clash" in q or "piling" in q:
        return _collisions_answer(role, student_id, base)

    if "trust" in q or "best agent" in q or "rank" in q:
        return _trust_answer(base)

    if "cost" in q or "spend" in q or "spent" in q or "token" in q:
        return _cost_answer(base)

    if ("chain" in q and ("intact" in q or "verify" in q or "audit" in q)) or ("audit" in q and ("verify" in q or "chain" in q or "intact" in q)) or "changed" in q and ("record" in q or "audit" in q):
        return _audit_answer(base)

    # Decision counts — never for a meeting question (the beta.33 meet
    # intent above owns those; this is the second lock, so a reworded
    # meeting question can never fall back to counts). Beta.49 adds
    # the third lock: this branch owns a question only when the
    # question is about the decision world — it names decisions,
    # proposals, contracts, cases or votes, or it uses a decision
    # status word without naming another world. A bare "how many"
    # about anything else (students failing, teachers on leave) is
    # not a decision count, and an empty count is a plain sentence,
    # never the fragment "Decisions so far: .".
    if "meet" not in q and "meeting" not in q:
        _decision_object = re.search(
            r"\b(decisions?|proposals?|contracts?|cases?|votes?)\b", q)
        _status_word = any(w in q for w in
                           ("committed", "rejected", "escalated",
                            "approved", "turned down"))
        _other_world = re.search(
            r"\b(students?|teachers?|marks?|scores?|failing|failed|"
            r"class|courses?|subjects?|leave)\b", q)
        if _decision_object or (_status_word and not _other_world):
            return _counts_answer(base)

    # Who-does-what questions never reach the adviser (Part D).
    auth = _authority_answer(q, role, base)
    if auth is not None:
        return auth

    # No fixed intent matched.
    return None


def routed_answer(question: str, role: str | None = None,
                  student_id: str | None = None) -> dict | None:
    """The question router the Centre uses (beta.50): with a live
    provider, the understanding layer reads the question first and
    answers through the record tools; without one — or when it
    declines or degrades — the deterministic router answers,
    exactly as before. Returns None when neither owns the
    question (the Centre's conversation path takes it)."""
    from . import understand as understand_service
    out = understand_service.understanding_answer(
        question, role=role, student_id=student_id)
    if out is not None:
        return out
    return fixed_answer(question, role=role, student_id=student_id)


def answer(question: str, role: str | None = None, student_id: str | None = None) -> dict:
    """Ask's public face: the understanding layer first when a live
    provider is configured (beta.50), then the deterministic
    router, then the general answerer for everything else."""
    out = routed_answer(question, role=role, student_id=student_id)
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
