"""Routine profiles + spontaneous check-ins (fixing pass, 2026-11-25).

The owner's law: every person's ZeroTape understands their daily
routine and talks first at natural moments — for EVERY user. What is
honestly buildable inside the console is built here:

  - A routine profile per person, computed deterministically from
    the real record: the timestamps of their own moves on the job
    spine and their meeting answers (when they usually act), how
    long they usually take to answer a meeting ask, and the deadline
    rhythm of the courses in their own world. NO invented habits:
    fewer than MIN_SAMPLES recorded moves means the profile says so
    and only timetable-level facts (their deadlines) are used.
  - Check-ins: when the home opens and the routine + record say a
    moment matters, ZeroTape opens with an unprompted turn that
    proposes its move. Each occasion carries a stable key; the
    surface's seen-set shows it once, never as repeated nagging.

Honest limit, kept in the words themselves: there is still no clock
and no out-of-console outreach in this pass — a check-in appears when
the person opens their home, never as a message sent at a real-world
moment. That rides on the watcher answers + v3 hosting.

The profile is machinery: it is served to the Developer view (and to
the person themselves) so the computation can be inspected. User
homes only feel its effects.
"""
from __future__ import annotations
from datetime import date, datetime, timedelta, timezone

from .. import db
from ..core.plain import count_words, date_words, pick_variant
from . import departments as departments_service
from . import meets as meets_service

MIN_SAMPLES = 5
HEAVY_DAY_MIN = 3


def _parse_ts(value) -> datetime | None:
    if not value:
        return None
    try:
        out = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except Exception:
        return None
    return out if out.tzinfo else out.replace(tzinfo=timezone.utc)


def _hour_local(ts: datetime) -> int:
    """The hour a recorded move happened, in the record's own clock
    (timestamps are stored in UTC; the console's users live in one
    timezone, +05:30 — the same offset the seed story uses)."""
    return (ts + timedelta(hours=5, minutes=30)).hour


def world_modules(identity: dict) -> list[str] | None:
    """The courses in THIS person's own world (Personal Jarvis law):
    a teacher's = the subjects they teach; a mentor's = those plus
    the subjects their class is taking; a student's = the subjects
    on their own record. The Dean and the Dean's Assistant genuinely
    span the department, and a seat with no mapping yet falls back
    to the whole list — both return None ('no narrower world on
    record'), never a guessed subset."""
    role = identity.get("role")
    if role == "student":
        sid = identity.get("id")
        if not sid:
            return None
        with db.conn() as c:
            rows = c.execute("SELECT DISTINCT module FROM deadlines "
                             "WHERE student_id=?", (sid,)).fetchall()
        return sorted(r["module"] for r in rows) or None
    if role in ("teacher", "mentor"):
        pid = identity.get("id")
        if not pid:
            return None
        mods: set[str] = set()
        with db.conn() as c:
            for r in c.execute("SELECT module_id FROM subject_teachers "
                               "WHERE person_id=?", (pid,)).fetchall():
                mods.add(r["module_id"])
            if role == "mentor":
                for r in c.execute(
                        "SELECT DISTINCT d.module FROM deadlines d "
                        "JOIN students s ON s.id = d.student_id "
                        "JOIN classes cl ON cl.id = s.class_id "
                        "WHERE cl.mentor_id=?", (pid,)).fetchall():
                    mods.add(r["module"])
        return sorted(mods) or None
    return None


def _action_timestamps(identity: dict) -> list[datetime]:
    """When this person actually acted, from the record: their own
    moves in job history, and the moments they answered a meet."""
    out: list[datetime] = []
    key = identity.get("key")
    try:
        for job in meets_service.jobs_for(identity):
            for ev in job.get("history") or []:
                if ev.get("actor_key") == key:
                    ts = _parse_ts(ev.get("ts"))
                    if ts:
                        out.append(ts)
    except Exception:
        pass
    try:
        with db.conn() as c:
            rows = c.execute("SELECT answered_at FROM meet_requests "
                             "WHERE target_key=? AND answered_at IS NOT NULL",
                             (key,)).fetchall()
        for r in rows:
            ts = _parse_ts(r["answered_at"])
            if ts:
                out.append(ts)
    except Exception:
        pass
    return sorted(out)


def _answer_latencies(identity: dict) -> list[float]:
    """Hours between a meeting ask arriving and this person answering
    it — the 'usual answering pattern' a waited-too-long check-in is
    measured against. Real pairs only."""
    key = identity.get("key")
    out: list[float] = []
    try:
        with db.conn() as c:
            rows = c.execute("SELECT created_at, answered_at FROM "
                             "meet_requests WHERE target_key=? AND "
                             "answered_at IS NOT NULL", (key,)).fetchall()
        for r in rows:
            a, b = _parse_ts(r["created_at"]), _parse_ts(r["answered_at"])
            if a and b and b >= a:
                out.append((b - a).total_seconds() / 3600.0)
    except Exception:
        pass
    return out


def _deadline_rhythm(identity: dict, days: int = 14) -> list[dict]:
    """Deadlines per day over the next `days` days, inside this
    person's own world only (their subjects / their own record)."""
    world = world_modules(identity)
    today = date.today()
    horizon = (today + timedelta(days=days)).isoformat()
    with db.conn() as c:
        if identity.get("role") == "student":
            rows = c.execute("SELECT due_date, COUNT(*) n FROM deadlines "
                             "WHERE student_id=? AND due_date>=? AND due_date<=? "
                             "GROUP BY due_date",
                             (identity.get("id"), today.isoformat(), horizon)).fetchall()
        else:
            rows = c.execute("SELECT due_date, COUNT(*) n FROM deadlines "
                             "WHERE due_date>=? AND due_date<=? GROUP BY due_date",
                             (today.isoformat(), horizon)).fetchall()
    out = []
    for r in rows:
        if world is not None:
            with db.conn() as c:
                mods = [x["module"] for x in c.execute(
                    "SELECT DISTINCT module FROM deadlines WHERE due_date=?",
                    (r["due_date"],)).fetchall()]
            if not any(m in world for m in mods):
                continue
        d = date.fromisoformat(r["due_date"])
        out.append({"date": r["due_date"], "weekday": d.strftime("%A"),
                    "count": r["n"]})
    return sorted(out, key=lambda x: x["date"])


def profile_for(identity: dict) -> dict:
    """The computed routine profile. `pattern` is None on a thin
    record — the profile then says so in plain words and carries only
    timetable facts. Deterministic: same record, same profile."""
    stamps = _action_timestamps(identity)
    hours = [_hour_local(t) for t in stamps]
    pattern = None
    if len(hours) >= MIN_SAMPLES:
        from collections import Counter
        mode_hour = Counter(hours).most_common(1)[0][0]
        best = None
        for start in range(0, 22):
            inside = sum(1 for h in hours if start <= h < start + 3)
            if best is None or inside > best[1] or (
                    inside == best[1]
                    and abs(start + 1 - mode_hour) < abs(best[0] + 1 - mode_hour)):
                best = (start, inside)
        if best and best[1] >= max(3, int(0.6 * len(hours))):
            start = best[0]
            label = ("morning" if start < 12 else
                     "afternoon" if start < 17 else "evening")
            pattern = {"start_hour": start, "end_hour": start + 3,
                       "part_of_day": label, "samples_in_window": best[1]}
    lat = _answer_latencies(identity)
    usual_answer_hours = None
    if len(lat) >= 2:
        s = sorted(lat)
        usual_answer_hours = round(s[len(s) // 2], 1)
    rhythm = _deadline_rhythm(identity)
    heavy = [d for d in rhythm if d["count"] >= HEAVY_DAY_MIN]
    return {
        "person_key": identity.get("key"), "name": identity.get("name"),
        "role": identity.get("role"),
        "samples": len(hours),
        "pattern": pattern,
        "pattern_words": (
            f"Usually active in the {pattern['part_of_day']} "
            f"(around {pattern['start_hour']:02d}:00–{pattern['end_hour']:02d}:00), "
            f"from {len(hours)} recorded moves."
            if pattern else
            f"Not enough record yet to name a daily pattern "
            f"({len(hours)} recorded moves — {MIN_SAMPLES} are needed). "
            "Only timetable facts are used until then."),
        "usual_answer_hours": usual_answer_hours,
        "own_modules": world_modules(identity),
        "deadline_rhythm": rhythm,
        "heavy_days": heavy,
        "computed_from": ["job history moves", "meeting answers",
                          "deadline dates in their own world"],
    }


def time_of_day(now: datetime | None = None) -> str:
    now = now or datetime.now(timezone.utc)
    h = _hour_local(now)
    return "morning" if h < 12 else "afternoon" if h < 17 else "evening"


def checkins_for(identity: dict, role: str, student_id: str | None,
                 seen: set[str] | None = None) -> list[dict]:
    """Unprompted opening turns for this home, from routine + record.
    Each carries a stable occasion key; keys the surface has already
    shown (its seen-set) are not returned again. Every check-in pairs
    the moment with ZeroTape's move (problem-solver rule); a proposal
    that gives work to a person carries `send` — the exact sentence
    whose tap runs it through the Centre's confirm flow, so nothing
    is ever assigned before the yes."""
    seen = seen or set()
    out: list[dict] = []
    today = date.today()
    profile = profile_for(identity)
    person_key = identity.get("key") or f"role:{role}"

    # 1) A heavy deadline day tomorrow, named before it arrives.
    tomorrow = (today + timedelta(days=1)).isoformat()
    heavy_tomorrow = next((d for d in profile["heavy_days"]
                           if d["date"] == tomorrow), None)
    if heavy_tomorrow:
        key = f"heavy:{tomorrow}"
        if key not in seen:
            world = "your classes" if role != "student" else "your work"
            out.append({
                "key": key, "kind": "heavy_day",
                "say": (f"Tomorrow is a heavy day for {world} — "
                        f"{heavy_tomorrow['count']} deadlines land on "
                        f"{heavy_tomorrow['weekday']}."),
                "move": ("Nothing needs your decision tonight. I am "
                         "watching those classes and will bring you "
                         "anything that needs you, here in your home."),
                "send": None})

    # 2) Needs-you items at the start of the person's usual active
    # time — only when a real pattern supports the timing claim.
    pattern = profile["pattern"]
    if pattern:
        hour_now = _hour_local(datetime.now(timezone.utc))
        if pattern["start_hour"] <= hour_now < pattern["start_hour"] + 2:
            try:
                asks = meets_service.needs_answer_list(identity)
            except Exception:
                asks = []
            if asks:
                key = f"needs:{today.isoformat()}:{len(asks)}"
                if key not in seen:
                    first = asks[0]
                    other = (first["target_name"]
                             if first["requester_key"] == person_key
                             else first["requester_name"])
                    variants = [
                        (f"This is when you usually settle things, so "
                         f"here is what is waiting: {len(asks)} meeting "
                         f"{'ask needs' if len(asks) == 1 else 'asks need'} "
                         f"your answer — the oldest is from {other}."),
                        (f"You are usually active around now, so: "
                         f"{len(asks)} meeting "
                         f"{'ask is' if len(asks) == 1 else 'asks are'} "
                         f"waiting on your answer, the oldest from {other}."),
                    ]
                    out.append({
                        "key": key, "kind": "needs_at_active_time",
                        "say": pick_variant(person_key, "checkin_needs",
                                            str(len(asks)),
                                            today.isoformat(), variants),
                        "move": ("Answer it in the card below and the "
                                 "answer goes back to their home at once."),
                        "send": None})

    # 3) A meeting ask that has waited past this person's usual
    # answering pattern — measured against their real median, and
    # silent when they have no answering history to measure with.
    usual = profile["usual_answer_hours"]
    if usual:
        try:
            incoming = meets_service.list_for(identity)["incoming"]
        except Exception:
            incoming = []
        now = datetime.now(timezone.utc)
        for meet in incoming:
            if meet["status"] != "WAITING":
                continue
            created = _parse_ts(meet.get("created_at"))
            if not created:
                continue
            waited = (now - created).total_seconds() / 3600.0
            if waited > max(usual * 2, usual + 12):
                key = f"waited:{meet['id']}"
                if key in seen:
                    continue
                days = int(waited // 24)
                waited_words = (f"{days} day{'s' if days != 1 else ''}"
                                if days >= 1 else f"{int(waited)} hours")
                out.append({
                    "key": key, "kind": "waited_too_long",
                    "say": (f"A meeting ask from {meet['requester_name']} "
                            f"has waited {waited_words} — longer than you "
                            f"usually take to answer (about "
                            f"{int(usual) if usual == int(usual) else usual} "
                            f"hours, from your record)."),
                    "move": ("It is in the cards below — a yes, another "
                             "time, or a no, and it is off your list."),
                    "send": None})
                break

    # 4) The assignment proposal: a course in their world is past its
    # failing line and nobody holds the follow-up work — ZeroTape
    # proposes the actual assignment (who does what, for which
    # course, by when) as a confirmable sentence. Staff only; the
    # authority check runs again in the Centre before anything is
    # created, and nothing exists until the yes.
    if role in ("dean", "teacher", "mentor"):
        world = profile["own_modules"]
        try:
            with db.conn() as c:
                rows = c.execute("SELECT id, name, fail_rate, threshold, "
                                 "students FROM modules ORDER BY "
                                 "fail_rate DESC").fetchall()
        except Exception:
            rows = []
        from . import watchers as _watchers
        for r in rows:
            if world is not None and r["id"] not in world:
                continue
            # beta.46: a ruled course is judged by its teacher's
            # pass mark here too — selection and count alike.
            _eff = _watchers.effective_below(r["id"])
            _rate = (_eff / r["students"]) if (_eff is not None and r["students"]) \
                else (r["fail_rate"] or 0)
            if _rate <= (r["threshold"] or 0):
                continue
            module = r["id"]
            key = f"assign:{module}:{today.isoformat()}"
            if key in seen:
                continue
            # Genuinely nobody holding it: no open assignment task for
            # this course on the spine.
            try:
                with db.conn() as c:
                    held = c.execute(
                        "SELECT COUNT(*) n FROM agent_jobs WHERE kind='task' "
                        "AND status IN ('WAITING','COUNTERED') AND "
                        "title LIKE ?", (f"%{module}%",)).fetchone()["n"]
            except Exception:
                held = 0
            if held:
                continue
            teacher = departments_service.teacher_of(module)
            if not teacher:
                continue
            # The Dean proposes to the teacher; a teacher is never
            # proposed their own course back — for them the move is
            # the check answer, already covered by the briefing.
            if role != "dean" and teacher["id"] == identity.get("id"):
                continue
            due = today + timedelta(days=2)
            due_words = date_words(due.isoformat())
            # The failing students as the real count in words out of
            # the real class size (beta.37) — the status panel's own
            # voice; never a share dressed up as "23 out of 100".
            total = r["students"] or 0
            if total:
                below = _eff if _eff is not None else round((r["fail_rate"] or 0) * total)
                say = (f"{module} ({r['name']}) is past its failing line — "
                       f"{count_words(below)} of {count_words(total)} "
                       f"students are under the pass mark, and nobody "
                       f"holds the follow-up work yet.")
            else:
                say = (f"{module} ({r['name']}) is past its failing line, "
                       f"and nobody holds the follow-up work yet.")
            send = (f"Assign the {module} teacher to prepare a support "
                    f"plan for {module} by {due.strftime('%A')}")
            out.append({
                "key": key, "kind": "assignment_proposal",
                "say": say,
                "move": (f"I can ask {teacher['name']} to prepare a "
                         f"support plan for {module}, due {due_words}. "
                         "Nothing is assigned unless you say yes."),
                "send": send})
            break

    return out
