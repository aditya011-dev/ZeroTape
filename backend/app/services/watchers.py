"""The always-on engine (owner's order, 2026-11-27).

Until now ZeroTape only reacted when someone opened the console:
nothing ran on a clock, and the watchers were never built. This
service is the clock. A scheduler loop in the app's lifespan wakes
every ZT_WATCH_INTERVAL_SECONDS (default 900 — fifteen minutes)
and runs four sweeps over the real record. Each sweep acts ONLY
through the governed paths that already exist:

  - mail goes through the communication tray (services/mail), which
    enforces the kill switch, each person's opt-out, quiet hours
    and the daily cap at the moment of sending — a sweep can ask
    for a letter, it can never push one past the tray;
  - a needs-you item is a row on the existing task list, the same
    way a meeting follow-up already lands in a person's home;
  - a home line travels through the proof chain: the sweep writes
    an audit entry carrying the line and its audience, and the
    briefing (services/briefing) shows it in that person's home;
  - a waiting meeting is followed up through the spine's own nudge
    path (services/meets), with its own bound (MAX_NUDGES).

Every firing is written twice: into the hash-chained proof chain
(audit kinds watcher_deadline / watcher_failing / watcher_clash /
watcher_job_wait) and into the watcher_log ledger, whose UNIQUE
dedupe key is the promise that a sweep never fires twice for the
same gap. The claim is taken BEFORE the action: a sweep that dies
halfway can under-act, it can never double-act.

The numbers the sweeps fire on live in watcher_settings, seeded
with the defaults from the owner's watcher law (2026-11-10: fire
when a gap crosses a pre-assigned number — his own example was
"more than 5 students failing → mail that teacher"):

  failing_count   5    students below the pass line in one course
  deadline_hours  48   how close a deadline must be to be watched
  job_wait_hours  24   how long a job may wait before a follow-up

The Dean (and the developer) can read and change them through
/watchers/settings. Deciding stays deterministic — no provider is
consulted anywhere in this file (B8). Students are reached by mail
only, never by call; there is no call code here at all (v4).

Honest limit: the engine acts while the backend is running. True
round-the-clock watching needs the v3 hosting step.
"""
from __future__ import annotations
import asyncio, logging, os, sqlite3, uuid
from datetime import date, datetime, timedelta, timezone

from .. import db
from ..core.plain import date_words
from . import departments as departments_service
from . import mail as mail_service
from . import meets as meets_service
from . import teacher_rules as teacher_rules_service

logger = logging.getLogger(__name__)

DEFAULT_SETTINGS = {"failing_count": 5, "deadline_hours": 48,
                    "job_wait_hours": 24}
SETTING_RANGES = {"failing_count": (1, 1000),
                  "deadline_hours": (1, 336),
                  "job_wait_hours": (1, 336)}
# The ladder's second step: a job still waiting this long after its
# last move is named in its owner's home (in-console step only —
# no new channel opens).
ESCALATE_AFTER_HOURS = 48.0
PASS_LINE = 0.5  # a student's correct share below this = below the line


def _pass_line(module: str) -> float:
    """The line that binds in this course (beta.46): a teacher's
    live pass-mark rule for her classes replaces the built-in line
    here — the failing sweep judges her classes by her mark."""
    pm = teacher_rules_service.pass_mark_for(module)
    return (pm / 100.0) if pm is not None else PASS_LINE

KIND_WORDS = {"deadline": "A deadline coming close",
              "failing": "Too many students failing one course",
              "clash": "Deadlines landing on the same day",
              "job_wait": "A job waiting too long"}


# ---------------------------------------------------------------- switch

def enabled() -> bool:
    """The master switch: ZT_WATCHERS, default on. Anything that
    reads as 'off' ('off', '0', 'false', 'no') disables the engine —
    the scheduler stays inert and a manual run reports disabled."""
    return os.environ.get("ZT_WATCHERS", "on").strip().lower() \
        not in ("off", "0", "false", "no")


def interval_seconds() -> float:
    try:
        value = float(os.environ.get("ZT_WATCH_INTERVAL_SECONDS", "900"))
    except (TypeError, ValueError):
        value = 900.0
    return max(0.1, value)


# -------------------------------------------------------------- settings

def ensure_settings():
    with db.conn() as c:
        for key, value in DEFAULT_SETTINGS.items():
            c.execute("INSERT OR IGNORE INTO watcher_settings(key, value) "
                      "VALUES(?,?)", (key, str(value)))


def get_settings() -> dict:
    ensure_settings()
    with db.conn() as c:
        rows = c.execute("SELECT key, value FROM watcher_settings").fetchall()
    raw = {r["key"]: r["value"] for r in rows}
    out = {}
    for key, default in DEFAULT_SETTINGS.items():
        try:
            out[key] = int(raw.get(key, default))
        except (TypeError, ValueError):
            out[key] = default
    return out


def update_settings(updates: dict, by_role: str) -> dict:
    """Change the numbers the watchers fire on. Every change is
    written into the proof chain. Values outside a sane range are
    refused by the caller (the endpoint) before they reach here."""
    ensure_settings()
    changed = {}
    with db.conn() as c:
        for key, value in updates.items():
            if key not in DEFAULT_SETTINGS or value is None:
                continue
            c.execute("INSERT INTO watcher_settings(key, value) VALUES(?,?) "
                      "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                      (key, str(int(value))))
            changed[key] = int(value)
    if changed:
        db.audit_append({"kind": "watcher_settings", "by_role": by_role,
                         **changed})
    return get_settings()


# ---------------------------------------------------------------- ledger

def _claim(dedupe_key: str, kind: str, detail: str) -> bool:
    """Take the dedupe claim for one gap. True when this sweep is
    the first to fire on it; False when the gap is already in the
    ledger — the sweep then does nothing at all for it."""
    try:
        with db.conn() as c:
            c.execute("INSERT INTO watcher_log(id, dedupe_key, kind, "
                      "detail, created_at) VALUES(?,?,?,?,?)",
                      (f"wl-{uuid.uuid4().hex[:8]}", dedupe_key, kind,
                       detail, db.now()))
        return True
    except sqlite3.IntegrityError:
        return False


def log_rows(limit: int = 100) -> list[dict]:
    with db.conn() as c:
        rows = c.execute("SELECT * FROM watcher_log ORDER BY created_at "
                         "DESC, rowid DESC LIMIT ?", (limit,)).fetchall()
    return [dict(r) for r in rows]


# ------------------------------------------------------------- the record

def _d2l_below_line(student_id: str, module: str) -> bool | None:
    """The D2L marks record's word on one student in one course:
    the mean of their grade-item shares, below the line under one
    half. None when D2L holds no marks for them — a grade on a
    grade item is not per-question answers, so the two records
    are read separately and never blended (services/d2l_sync)."""
    with db.conn() as c:
        r = c.execute("SELECT COUNT(*) n, AVG(pct) a FROM d2l_marks "
                      "WHERE student_id=? AND module_id=? AND pct "
                      "IS NOT NULL", (student_id, module)).fetchone()
    if not r or not r["n"]:
        return None
    return r["a"] < _pass_line(module)


def _below_line(student_id: str, module: str) -> bool:
    """Is this student below the pass line in this course, on the
    record? The per-question results are the record of the work:
    a correct share under one half is below the line. A student
    with no results in the course is read by the standing slipping
    signal instead — a grade trend down ten points or more, the
    same line the at-risk list and the mail watchers already use."""
    with db.conn() as c:
        r = c.execute("SELECT COUNT(*) n, COALESCE(SUM(correct),0) s "
                      "FROM question_results WHERE student_id=? "
                      "AND module=?", (student_id, module)).fetchone()
        if r["n"]:
            return (r["s"] / r["n"]) < _pass_line(module)
        d2l_word = _d2l_below_line(student_id, module)
        if d2l_word is not None:
            return d2l_word
        s = c.execute("SELECT grade_drop_pct FROM students WHERE id=?",
                      (student_id,)).fetchone()
    return bool(s and (s["grade_drop_pct"] or 0) >= 10)


def failing_count(module: str) -> int:
    """How many students are failing one course, counted from the
    real record: every student with results in the course whose
    correct share is under one half — plus, for students whose
    only record is D2L's marks, the D2L record's own word."""
    with db.conn() as c:
        rows = c.execute("SELECT student_id, COUNT(*) n, "
                         "COALESCE(SUM(correct),0) s FROM "
                         "question_results WHERE module=? "
                         "GROUP BY student_id", (module,)).fetchall()
        counted = {r["student_id"] for r in rows}
        d2l_rows = c.execute("SELECT DISTINCT student_id FROM d2l_marks "
                             "WHERE module_id=? AND student_id IS NOT NULL",
                             (module,)).fetchall()
    total = sum(1 for r in rows if (r["s"] / r["n"]) < _pass_line(module))
    for r in d2l_rows:
        if r["student_id"] not in counted \
                and _d2l_below_line(r["student_id"], module):
            total += 1
    return total


def effective_below(module: str) -> int | None:
    """The below-the-line count under a teacher's live pass-mark
    rule for this course (beta.46) — or None when no teacher rule
    binds here, in which case the stored fail_rate speaks as
    before. Consumers (module tiles, briefings, the report card,
    course answers) use this to judge a ruled course by its
    teacher's mark without touching any other course."""
    if teacher_rules_service.pass_mark_for(module) is None:
        return None
    return failing_count(module)


def _days_words(days: int) -> str:
    return ("that is today" if days == 0 else
            "that is tomorrow" if days == 1 else
            f"that is in {days} days")


def _teacher_task(title: str, owner_role: str, data: dict):
    """A needs-you item on the existing task list — the way a
    meeting follow-up already lands in a person's home."""
    with db.conn() as c:
        c.execute("INSERT INTO tasks VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                  (f"t-{uuid.uuid4().hex[:6]}", title, "watcher",
                   owner_role, "Open", "normal", None, None,
                   db.jdump(data), db.now(), db.now()))
    db.audit_append({"kind": "task_created", "watcher": True,
                     "text": title})


# -------------------------------------------------------- deadline sweep

def _deadline_sweep(settings: dict) -> list[dict]:
    """Deadlines inside the watched window where a student is below
    the line: the owning teacher gets a needs-you item and a letter
    through the tray; each student below the line gets their own
    warning through the same tray. (The record carries no handed-in
    state, so 'work still to come in' is read from the marks record
    — the below-the-line signal is the honest one it holds.)"""
    fired = []
    hours = settings["deadline_hours"]
    today = date.today()
    with db.conn() as c:
        rows = [dict(r) for r in c.execute(
            "SELECT * FROM deadlines WHERE due_date>=? ORDER BY due_date, "
            "module, title", (today.isoformat(),)).fetchall()]
        modules = {r["id"]: dict(r) for r in
                   c.execute("SELECT * FROM modules").fetchall()}
        students = {r["id"]: dict(r) for r in
                    c.execute("SELECT * FROM students").fetchall()}
    groups: dict[tuple, list[dict]] = {}
    for d in rows:
        days = (date.fromisoformat(d["due_date"]) - today).days
        if days * 24 > hours:
            continue
        groups.setdefault((d["module"], d["title"], d["due_date"]),
                          []).append(d)
    for (module, title, due), ds in sorted(groups.items()):
        below = [d for d in ds if _below_line(d["student_id"], module)]
        if not below:
            continue
        key = f"deadline:{module}:{title}:{due}"
        detail = (f"\u201c{title}\u201d ({module}) is due on "
                  f"{date_words(due)}, and {len(below)} "
                  f"{'student is' if len(below) == 1 else 'students are'} "
                  "below the pass line in that course. The teacher has "
                  "been told and each of those students has had a word.")
        if not _claim(key, "deadline", detail):
            continue
        days = (date.fromisoformat(due) - today).days
        teacher = departments_service.teacher_of(module)
        if teacher:
            _teacher_task(
                f"Coming up: \u201c{title}\u201d ({module}) is due on "
                f"{date_words(due)} — {len(below)} "
                f"{'student is' if len(below) == 1 else 'students are'} "
                "below the pass line in this course.",
                teacher["role"],
                {"watcher": "deadline", "module": module, "due": due})
            facts = {**mail_service._module_facts(
                        modules.get(module, {"id": module, "name": module,
                                             "fail_rate": 0, "threshold": 0,
                                             "students": 0})),
                     "title": title, "due_words": mail_service._dw(due),
                     "days_words": _days_words(days),
                     "below_count": len(below), "first_name": ""}
            mail_service.compose_and_send(
                mail_service.person_key(teacher["id"]),
                "deadline_close_teacher",
                f"assessment:{module}:{due}", facts)
        for d in below:
            student = students.get(d["student_id"]) or {}
            mail_service.compose_and_send(
                mail_service.student_key(d["student_id"]),
                "deadline_reminder", f"deadline:{d['id']}",
                {"deadline_id": d["id"], "title": title, "module": module,
                 "due_words": mail_service._dw(due),
                 "days_words": _days_words(days),
                 "weight": d["weight_pct"],
                 "first_name": student.get("alias", "")})
        db.audit_append({"kind": "watcher_deadline", "module": module,
                         "title": title, "due_date": due,
                         "below_line": len(below), "text": detail})
        fired.append({"kind": "deadline", "detail": detail})
    return fired


# --------------------------------------------------------- failing sweep

def _failing_sweep(settings: dict) -> list[dict]:
    """The owner's watcher law, his own example: when more than the
    set number of students are failing one course, that course's
    teacher is written to through the tray, and a line lands in
    the Dean's home. The dedupe key carries the count, so the same
    crossing never fires twice; a worse crossing is a new gap."""
    fired = []
    limit = settings["failing_count"]
    with db.conn() as c:
        modules = [dict(r) for r in
                   c.execute("SELECT * FROM modules ORDER BY id").fetchall()]
    for m in modules:
        count = failing_count(m["id"])
        if count <= limit:
            continue
        key = f"failing:{m['id']}:{count}"
        detail = (f"{count} student{'s' if count != 1 else ''} "
                  f"{'are' if count != 1 else 'is'} below the pass line in "
                  f"{m['id']} ({m['name']}) — more than the {limit} "
                  "the watch is set to catch. The course's teacher "
                  "has been written to.")
        if not _claim(key, "failing", detail):
            continue
        teacher = departments_service.teacher_of(m["id"])
        if teacher:
            facts = {**mail_service._module_facts(m), "count": count,
                     "limit": limit, "first_name": ""}
            mail_service.compose_and_send(
                mail_service.person_key(teacher["id"]),
                "failing_count_teacher", f"module:{m['id']}", facts)
        dean_line = (f"{m['id']} ({m['name']}) has {count} students "
                     f"below the pass line — past the watch line of "
                     f"{limit}. Its teacher has been written to.")
        db.audit_append({"kind": "watcher_failing", "module": m["id"],
                         "failing": count, "limit": limit,
                         "home_line": dean_line, "for_role": "dean",
                         "text": detail})
        fired.append({"kind": "failing", "detail": detail})
    return fired


# ----------------------------------------------------------- clash sweep

def _clash_sweep(settings: dict) -> list[dict]:
    """Two or more deadlines for the same class on the same day in
    the coming week: a needs-you item for the class mentor, and a
    line in each affected student's home (through the proof chain,
    the way every home line travels)."""
    fired = []
    today = date.today()
    horizon = (today + timedelta(days=7)).isoformat()
    with db.conn() as c:
        rows = [dict(r) for r in c.execute(
            "SELECT d.*, s.class_id AS class_id, s.alias AS alias "
            "FROM deadlines d JOIN students s ON s.id = d.student_id "
            "WHERE d.due_date>=? AND d.due_date<=? AND s.class_id "
            "IS NOT NULL ORDER BY d.due_date",
            (today.isoformat(), horizon)).fetchall()]
        classes = {r["id"]: dict(r) for r in
                   c.execute("SELECT * FROM classes").fetchall()}
        people = {r["id"]: dict(r) for r in
                  c.execute("SELECT * FROM people").fetchall()}
    by_class_day: dict[tuple, dict[str, list[dict]]] = {}
    for d in rows:
        by_class_day.setdefault((d["class_id"], d["due_date"]), {}) \
            .setdefault(d["student_id"], []).append(d)
    for (class_id, due), per_student in sorted(by_class_day.items()):
        affected = {sid: ds for sid, ds in per_student.items()
                    if len(ds) >= 2}
        if not affected:
            continue
        key = f"clash:{class_id}:{due}"
        titles = sorted({d["title"] for ds in affected.values()
                         for d in ds})
        shown = titles[:2]
        listing = " and ".join(f"\u201c{t}\u201d" for t in shown)
        if len(titles) > 2:
            listing += f", and {len(titles) - 2} more"
        n = len(affected)
        detail = (f"{listing} land on the same day, {date_words(due)}, "
                  f"for {n} {'student' if n == 1 else 'students'} in one "
                  "class. The class mentor has been told, and each of "
                  "those students has the clash in their home.")
        if not _claim(key, "clash", detail):
            continue
        cls = classes.get(class_id) or {}
        mentor = people.get(cls.get("mentor_id") or "")
        if mentor:
            _teacher_task(
                f"Date clash for your class on {date_words(due)}: "
                f"{listing} land on the same day for {n} "
                f"{'student' if n == 1 else 'students'}.",
                mentor["role"],
                {"watcher": "clash", "class_id": class_id, "due": due})
        home_line = (f"Two of your deadlines land on the same day — "
                     f"{listing}, both on {date_words(due)}. Your class "
                     "mentor has been told as well.")
        db.audit_append({"kind": "watcher_clash", "class_id": class_id,
                         "due_date": due, "students": n,
                         "home_line": home_line,
                         "for_student_ids": sorted(affected),
                         "text": detail})
        fired.append({"kind": "clash", "detail": detail})
    return fired


# --------------------------------------------------------- job-wait sweep

def _parse_ts(value) -> datetime | None:
    if not value:
        return None
    try:
        out = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except Exception:
        return None
    return out if out.tzinfo else out.replace(tzinfo=timezone.utc)


def _wait_since(job: dict) -> datetime | None:
    """When the current wait began: the job's last recorded move
    (a counter restarts the wait on the other side; a follow-up
    restarts the clock for the next ladder step), falling back to
    the envelope's own timestamps."""
    history = job.get("history") or []
    if history:
        ts = _parse_ts(history[-1].get("ts"))
        if ts:
            return ts
    return _parse_ts(job.get("updated_at")) or _parse_ts(job.get("created_at"))


def _job_wait_sweep(settings: dict) -> list[dict]:
    """The ladder for a job nobody has answered: past the set wait
    (24 hours by default) the counterpart is followed up through
    the spine's own nudge path — for a meeting, the meet's nudge,
    with its bound — and still waiting past the second threshold
    (48 hours) the job is named in its owner's home. Each wait
    state gets each step at most once: the dedupe keys carry the
    moment the current wait began."""
    fired = []
    wait_hours = float(settings["job_wait_hours"])
    now = datetime.now(timezone.utc)
    with db.conn() as c:
        jobs = [dict(r) for r in c.execute(
            "SELECT * FROM agent_jobs WHERE status='WAITING' "
            "ORDER BY created_at").fetchall()]
    for row in jobs:
        job = {**row, "history": db.jload(row.get("history"), [])}
        since = _wait_since(job)
        if since is None:
            continue
        age = (now - since).total_seconds() / 3600.0
        if age <= wait_hours and age <= ESCALATE_AFTER_HOURS:
            continue
        stamp = since.isoformat()
        title = job.get("title") or "a job"
        counterpart = job.get("counterpart_name") or "The other person"
        if age > ESCALATE_AFTER_HOURS:
            key = f"jobwait:{job['id']}:escalated:{stamp}"
            detail = (f"Still waiting: {counterpart} has not answered "
                      f"about \u201c{title}\u201d — the job has been "
                      f"waiting since {date_words(stamp)}. It is named "
                      "in its owner's home.")
            if not _claim(key, "job_wait", detail):
                continue
            home_line = (f"Still waiting: {counterpart} has not "
                         f"answered about \u201c{title}\u201d — it has "
                         f"been waiting since {date_words(stamp)}. It "
                         "is on your Jobs list; a word from you there "
                         "is the next step.")
            db.audit_append({"kind": "watcher_job_wait",
                             "job_id": job["id"], "step": "escalated",
                             "home_line": home_line,
                             "for_key": job.get("owner_key"),
                             "text": detail})
            fired.append({"kind": "job_wait", "detail": detail})
            continue
        # The follow-up step exists on the spine for meetings: the
        # meet's own nudge, with its bound. Other job kinds have no
        # nudge path yet, so their ladder is the home line alone.
        if job.get("kind") != "meet" or not job.get("link_id"):
            continue
        key = f"jobwait:{job['id']}:nudge:{stamp}"
        detail = (f"A follow-up was sent for \u201c{title}\u201d — "
                  f"{counterpart} had not answered after "
                  f"{settings['job_wait_hours']} hours of waiting.")
        if not _claim(key, "job_wait", detail):
            continue
        owner = meets_service.identity_for(
            job.get("owner_role") or "developer",
            job.get("owner_id") if job.get("owner_role") == "student"
            else None)
        try:
            meets_service.nudge(job["link_id"], owner)
        except meets_service.MeetError:
            # Already followed up to the bound, or no longer waiting
            # — the claim stands so the sweep never retries it.
            continue
        db.audit_append({"kind": "watcher_job_wait", "job_id": job["id"],
                         "step": "nudge", "text": detail})
        fired.append({"kind": "job_wait", "detail": detail})
    return fired


# ------------------------------------------------------------------ runs

_SWEEPS = (_deadline_sweep, _failing_sweep, _clash_sweep, _job_wait_sweep)


def run_sweeps() -> dict:
    """One full pass of the watchers. When the master switch is
    off, nothing fires and the report says so plainly. One sweep
    failing never stops the others, and never takes the app down."""
    if not enabled():
        return {"enabled": False, "fired": [], "counts": {}}
    settings = get_settings()
    fired: list[dict] = []
    for sweep in _SWEEPS:
        try:
            fired.extend(sweep(settings))
        except Exception:
            logger.exception("watcher sweep failed: %s", sweep.__name__)
    counts: dict[str, int] = {}
    for f in fired:
        counts[f["kind"]] = counts.get(f["kind"], 0) + 1
    return {"enabled": True, "fired": fired, "counts": counts}


# -------------------------------------------------------------- scheduler

_scheduler_task: asyncio.Task | None = None


async def _loop():
    """The clock: sleep, sweep, repeat. A failed sweep is logged
    and the loop carries on; the loop stops only when cancelled
    (shutdown) — it must never take the app down with it."""
    while True:
        await asyncio.sleep(interval_seconds())
        if not enabled():
            continue
        try:
            await asyncio.to_thread(run_sweeps)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("watcher sweep pass failed")


def start_scheduler() -> asyncio.Task | None:
    """Start the sweep loop on the running event loop (called from
    the app's startup). Inert when the master switch is off, safe
    to call twice, and quietly nothing when there is no loop."""
    global _scheduler_task
    if not enabled():
        return None
    if _scheduler_task is not None and not _scheduler_task.done():
        return _scheduler_task
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return None
    _scheduler_task = loop.create_task(_loop())
    return _scheduler_task


async def stop_scheduler():
    """Stop the loop cleanly (called from the app's shutdown)."""
    global _scheduler_task
    task = _scheduler_task
    _scheduler_task = None
    if task is None:
        return
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass
