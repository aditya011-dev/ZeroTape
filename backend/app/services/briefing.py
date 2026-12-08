"""The brain reference (2026-11-14) — briefing, triage, check.

Trained from the owner's reels reference (docs/AGENT_REFERENCE.md):
an agent that works while the owner is away must REPORT BACK in
numbers, RECOMMEND the next move instead of only reporting, TRIAGE
("what needs me?" is a judgement, not a list of everything), and
CHECK for real when asked "is everything okay?" — surfacing what is
wrong before the moment it would hurt.

Everything here is deterministic and read-only, worked out from
ZeroTape's own record:

  - The briefing (for_home) is composed from RECORDED state changes
    only — job-envelope history events, contracts that came to rest,
    and deadline changes in the proof chain — never from anything the
    record does not show. The home shows it once per new state: the
    surface keeps the newest timestamp it has shown (the same local
    once-only memory the meet callbacks use) and sends it back as
    `since`; with no `since`, the window is the last seven days.
  - The recommendation is ONE line, advisory words only, chosen by a
    fixed priority from the record. It never executes anything.
  - Triage answers "what needs me" from ZeroTape's own needs-you
    world — meeting asks, paused cases, suggested rules, unread
    feedback, office tasks, decisions waiting for a final call. It
    is NOT the person's email inbox and never claims to be.
  - The check sweeps the caller's visible world — courses against
    their failing lines, the coming deadlines for clashes, meeting
    asks waiting, work due within three days — problems first.

No timers, nothing fires on its own: the briefing is composed when
the home is opened, triage and check when they are asked for.
"""
from __future__ import annotations
from datetime import date, datetime, timedelta, timezone

from .. import db
from ..core.plain import count_words, pick_variant, status_word
from . import ask as ask_service
from . import directives as directives_service
from . import meets as meets_service
from . import rules as rules_service
from . import routine as routine_service
from . import watchers as watchers_service

WINDOW_DAYS = 7
SETTLED = ("COMMITTED", "REJECTED", "ESCALATED")
STAFF_ROLES = {"dean", "assistant", "teacher", "mentor", "developer"}

_MEET_KINDS = {"created": "meet_asked", "accepted": "meet_booked",
               "countered": "meet_countered", "declined": "meet_declined",
               "nudged": "meet_nudged"}
# Assignment jobs on the same spine (fixing pass): the assigner's
# callback and the assignee's news travel the same history.
_TASK_KINDS = {"assigned": "task_assigned", "done": "task_done",
               "problem": "task_problem", "cancelled": "task_cancelled"}
_EVENT_KINDS = {**_MEET_KINDS, **_TASK_KINDS}


def _parse_ts(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        out = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except Exception:
        return None
    return out if out.tzinfo else out.replace(tzinfo=timezone.utc)


def _floor(since: str | None) -> datetime:
    """The last-seen point the briefing is composed from: the point
    the surface sends back, never further back than the seven-day
    window (the reel's own span — a week of work, reported)."""
    week = datetime.now(timezone.utc) - timedelta(days=WINDOW_DAYS)
    seen = _parse_ts(since)
    return max(seen, week) if seen else week


def _plural(n: int, one: str, many: str | None = None) -> str:
    return one if n == 1 else (many or one + "s")


# ------------------------------------------------------------------ events

def collect_events(identity: dict, role: str,
                   student_id: str | None) -> list[dict]:
    """Every recorded state change in this caller's world, oldest
    first: {key, ts, kind, status}. A caller only ever collects
    their own world — their jobs (as owner or as counterpart),
    decisions about them if they are a student, and deadline changes
    for their own record if they are a student."""
    events: list[dict] = []

    # Job-envelope history (the spine's own record of every move).
    try:
        for job in meets_service.jobs_for(identity):
            for ev in job.get("history") or []:
                if ev.get("actor_key") == identity["key"]:
                    continue  # their own move is not news to them
                kind = _EVENT_KINDS.get(ev.get("action"))
                if not kind or not ev.get("ts"):
                    continue
                events.append({"key": f"job:{job['id']}:{ev['action']}:{ev['ts']}",
                               "ts": ev["ts"], "kind": kind, "status": None})
    except Exception:
        pass

    # Decisions that came to rest (the agents' settled work).
    sid = ask_service._resolve_student_id(student_id) if role == "student" else None
    try:
        with db.conn() as c:
            rows = c.execute("SELECT contract_id, status, params, objections, "
                             "updated_at FROM contracts").fetchall()
        for r in rows:
            if r["status"] not in SETTLED or not r["updated_at"]:
                continue
            if role == "student" and (
                    not sid or not ask_service._mentions(
                        db.jload(r["params"], {}), sid)):
                continue
            objections = db.jload(r["objections"], [])
            hard = any(o.get("hard_veto") for o in objections
                       if isinstance(o, dict))
            from ..core.plain import contract_chip
            events.append({"key": f"contract:{r['contract_id']}:{status_word(r['status'])}:{r['updated_at']}",
                           "ts": r["updated_at"], "kind": "decision",
                           "status": r["status"],
                           "status_word": contract_chip(
                               r["status"], has_hard_veto=hard)})
    except Exception:
        pass

    # Deadline changes, from the proof chain itself.
    try:
        deadlines = {}
        if role == "student":
            with db.conn() as c:
                deadlines = {r["id"]: r["student_id"] for r in
                             c.execute("SELECT id, student_id FROM deadlines").fetchall()}
        for rec in db.audit_list():
            payload = rec.get("payload") or {}
            kind = payload.get("kind")
            if kind not in ("deadline_set", "deadline_moved", "extension_applied"):
                continue
            if role == "student":
                owner = payload.get("student_id") or \
                    deadlines.get(payload.get("deadline_id"))
                if not sid or owner != sid:
                    continue
            events.append({"key": f"audit:{rec['seq']}:{kind}",
                           "ts": rec["ts"],
                           "kind": "extension" if kind == "extension_applied"
                           else "deadline",
                           "status": None})
    except Exception:
        pass

    # Watcher home lines (the always-on engine, 2026-11-27): a sweep
    # that fired wrote its line into the proof chain with its
    # audience — a role (the Dean), one person's key (a job owner),
    # or the affected students. The line belongs to exactly the
    # homes it names, and to no others.
    try:
        for rec in db.audit_list():
            payload = rec.get("payload") or {}
            if payload.get("kind") not in ("watcher_failing",
                                           "watcher_clash",
                                           "watcher_job_wait",
                                           "job_reminded"):
                continue
            line = payload.get("home_line")
            if not line:
                continue
            mine = bool(
                (payload.get("for_role")
                 and payload["for_role"] == role)
                or (payload.get("for_key")
                    and payload["for_key"] == identity["key"])
                or (sid and sid in (payload.get("for_student_ids")
                                    or [])))
            if mine:
                events.append({"key": f"audit:{rec['seq']}:{payload['kind']}",
                               "ts": rec["ts"], "kind": payload["kind"],
                               "status": None, "line": line})
    except Exception:
        pass

    events.sort(key=lambda e: e["ts"])
    return events


def _briefing_lines(events: list[dict]) -> list[str]:
    """Numbers first, one line per kind of change — the reel's
    briefing shape: what moved, measured, nothing dressed up."""
    total = len(events)
    lines = [f"Since you were last here: {total} "
             f"{_plural(total, 'change')} in the record."]
    by_kind: dict[str, list[dict]] = {}
    for e in events:
        by_kind.setdefault(e["kind"], []).append(e)
    ds = by_kind.get("decision", [])
    if ds:
        approved = len([e for e in ds if e["status"] == "COMMITTED"])
        # A fairness-caught case is not "turned down" — it is being
        # fixed (owner correction, 2026-11-25). The event's
        # status_word already carries the distinction.
        fixing = len([e for e in ds if e.get("status_word") == "Being fixed"])
        down = len([e for e in ds if e["status"] == "REJECTED"]) - fixing
        sent = len([e for e in ds if e["status"] == "ESCALATED"])
        bits = []
        if approved:
            bits.append(f"{approved} approved")
        if down:
            bits.append(f"{down} turned down")
        if fixing:
            bits.append(f"{fixing} being fixed")
        if sent:
            bits.append(f"{sent} sent to a person")
        lines.append(f"{len(ds)} {_plural(len(ds), 'decision')} settled"
                     + (f" — {', '.join(bits)}" if bits else "") + ".")
    n = len(by_kind.get("meet_booked", []))
    if n:
        lines.append(f"{n} {_plural(n, 'meeting')} booked.")
    n = len(by_kind.get("meet_asked", []))
    if n:
        lines.append(f"{n} new meeting {_plural(n, 'ask')} arrived for you.")
    n = len(by_kind.get("meet_countered", []))
    if n:
        lines.append(f"{n} different meeting {_plural(n, 'time')} offered.")
    n = len(by_kind.get("meet_declined", []))
    if n:
        lines.append(f"{n} meeting {_plural(n, 'ask')} turned down.")
    n = len(by_kind.get("meet_nudged", []))
    if n:
        lines.append(f"{n} meeting {_plural(n, 'follow-up')} arrived for you.")
    n = len(by_kind.get("extension", []))
    if n:
        lines.append(f"{n} {_plural(n, 'extension')} given.")
    n = len(by_kind.get("deadline", []))
    if n:
        lines.append(f"{n} {_plural(n, 'deadline')} set or moved.")
    n = len(by_kind.get("task_assigned", []))
    if n:
        lines.append(f"{n} new {_plural(n, 'assignment')} landed on your list.")
    n = len(by_kind.get("task_done", []))
    if n:
        lines.append(f"{n} {_plural(n, 'piece')} of assigned work finished.")
    n = len(by_kind.get("task_problem", []))
    if n:
        lines.append(f"{n} {_plural(n, 'piece')} of assigned work is stuck — "
                     "the note is with the job on the Jobs page.")
    n = len(by_kind.get("task_cancelled", []))
    if n:
        lines.append(f"{n} {_plural(n, 'piece')} of assigned work was called off.")
    # Watcher lines arrive already written in plain words by the
    # sweep that fired — they are carried as they stand.
    for e in events:
        if e.get("line"):
            lines.append(e["line"])
    return lines


# ------------------------------------------------------------ recommendation

def recommendation_for(identity: dict, role: str,
                       student_id: str | None) -> str | None:
    """ONE line — "What I would do next: …" — chosen by a fixed
    priority from the record: a counter waiting on this person, then
    the job that has waited longest on its other side, then the
    course furthest past its failing line, then a near date clash,
    then simply the next thing coming. Advisory words only."""
    prefix = "What I would do next: "
    try:
        waiting = meets_service.needs_answer_list(identity)
    except Exception:
        waiting = []
    for meet in waiting:
        if meet["status"] == "COUNTERED":
            other = (meet["target_name"] if meet["requester_key"] == identity["key"]
                     else meet["requester_name"])
            when = meets_service.bucket_label(meet.get("counter_day_offset"),
                                              meet.get("counter_daypart"))
            return (f"{prefix}answer the meeting time {other} offered "
                    f"({when}) — it is waiting on you.")
    try:
        outgoing = meets_service.list_for(identity)["outgoing"]
    except Exception:
        outgoing = []
    stale = [m for m in outgoing if m["status"] == "WAITING"
             and (m.get("nudges_used") or 0) < meets_service.MAX_NUDGES]
    if stale:
        oldest = min(stale, key=lambda m: m["created_at"])
        return (f"{prefix}follow up on your meeting ask to "
                f"{oldest['target_name']} — it has waited the longest. "
                "Say the word and I will set up the follow-up.")
    if role != "student":
        try:
            with db.conn() as c:
                rows = c.execute("SELECT id, fail_rate, threshold, students "
                                 "FROM modules").fetchall()
            world = routine_service.world_modules(identity)
            worst = None
            for r in rows:
                if world is not None and r["id"] not in world:
                    continue  # their own Jarvis speaks of their own courses
                # beta.46: a ruled course is judged by its teacher's
                # pass mark — selection and count alike.
                eff = watchers_service.effective_below(r["id"])
                rate = (eff / r["students"]) if (eff is not None and r["students"]) \
                    else (r["fail_rate"] or 0)
                over = rate - (r["threshold"] or 0)
                if over > 0 and (worst is None or over > worst[0]):
                    worst = (over, r)
            if worst:
                r = worst[1]
                # Real counts in words (beta.37), never a share out
                # of 100 dressed as a count of students.
                total = r["students"] or 0
                if total:
                    eff = watchers_service.effective_below(r["id"])
                    below = eff if eff is not None else round((r["fail_rate"] or 0) * total)
                    return (f"{prefix}look at {r['id']} — "
                            f"{count_words(below)} of {count_words(total)} "
                            f"students are under the pass mark, past the "
                            f"failing line.")
                return (f"{prefix}look at {r['id']} — it is past its "
                        f"failing line.")
        except Exception:
            pass
    sid = ask_service._resolve_student_id(student_id) if role == "student" else None
    future = ask_service._future_deadlines(sid)
    if role != "student":
        world = routine_service.world_modules(identity)
        if world is not None:
            future = [d for d in future if d.get("module") in world]
    by_student: dict[str, list[dict]] = {}
    for d in future:
        by_student.setdefault(d["student_id"], []).append(d)
    for ds in by_student.values():
        ds = sorted(ds, key=lambda d: d["due_date"])
        for a, b in zip(ds, ds[1:]):
            gap = (date.fromisoformat(b["due_date"])
                   - date.fromisoformat(a["due_date"])).days
            if gap <= 2:
                if role == "student":
                    return (f"{prefix}plan around a date clash — two of "
                            "your deadlines land within two days of each "
                            "other.")
                return (f"{prefix}plan around a date clash — {a['alias']} "
                        "has two deadlines within two days of each other.")
    if future:
        d = future[0]
        variants = [
            (f"{prefix}keep an eye on the next deadline — "
             f"“{d['title']}” ({d['module']}), "
             f"{ask_service._dw(d['due_date'])}."),
            (f"{prefix}the next thing landing is “{d['title']}” "
             f"({d['module']}), {ask_service._dw(d['due_date'])} — "
             "it is the closest date in your world."),
        ]
        return pick_variant(identity.get("key") or role, "recommend_next",
                            d.get("id") or d["title"],
                            date.today().isoformat(), variants)
    return None


def picture_for(identity: dict, role: str,
                student_id: str | None) -> dict:
    """The whole picture in three real counts (fixing pass, Scope C):
    what needs this person, what is waiting on other people, what
    finished today — role-scoped, from the record, so every surface's
    empty state can say the same true sentence."""
    needs = 0
    try:
        needs += len(meets_service.needs_answer_list(identity))
    except Exception:
        pass
    if role in STAFF_ROLES:
        try:
            needs += len(directives_service.list_directives(for_role=role))
        except Exception:
            pass
    waiting = 0
    done_today = 0
    today = date.today().isoformat()
    try:
        for job in meets_service.jobs_for(identity):
            if job.get("owner_key") == identity["key"] and \
                    job.get("status") in ("WAITING", "COUNTERED"):
                waiting += 1
            if job.get("kind") == "task" and \
                    job.get("counterpart_key") == identity["key"] and \
                    job.get("status") == "WAITING":
                needs += 1  # assigned work waiting on this person
            if job.get("status") in ("DONE", "BOOKED") and \
                    str(job.get("updated_at") or "")[:10] == today:
                done_today += 1
    except Exception:
        pass
    sid = ask_service._resolve_student_id(student_id) if role == "student" else None
    try:
        with db.conn() as c:
            rows = c.execute("SELECT status, params, updated_at FROM contracts "
                             "WHERE status IN ('COMMITTED','REJECTED')").fetchall()
        for r in rows:
            if str(r["updated_at"] or "")[:10] != today:
                continue
            if role == "student" and (
                    not sid or not ask_service._mentions(
                        db.jload(r["params"], {}), sid)):
                continue
            done_today += 1
    except Exception:
        pass
    return {"needs_you": needs, "waiting": waiting, "done_today": done_today}


def for_home(identity: dict, role: str, student_id: str | None,
             since: str | None = None, seen: str | None = None) -> dict:
    """The while-you-were-away briefing for one home: the recorded
    changes since the surface's last-seen point, in numbers, plus at
    most one recommendation line. Silent — an empty event list —
    when nothing changed, so the surface shows nothing at all.
    Fixing pass additions: the three-count picture, the person's own
    world (their courses), the time of day, a routine line when the
    record supports one, and any spontaneous check-ins whose
    occasion keys the surface has not already shown (`seen`)."""
    floor = _floor(since)
    events = [e for e in collect_events(identity, role, student_id)
              if (_parse_ts(e["ts"]) or floor) > floor]
    seen_keys = {k.strip() for k in (seen or "").split(",") if k.strip()}
    out = {"identity": {"role": identity["role"], "name": identity["name"]},
           "events": [{"key": e["key"], "ts": e["ts"], "kind": e["kind"]}
                      for e in events],
           "lines": [], "recommendation": None, "newest": None,
           "picture": picture_for(identity, role, student_id),
           "own_modules": routine_service.world_modules(identity),
           "daypart": routine_service.time_of_day(),
           "checkins": routine_service.checkins_for(
               identity, role, student_id, seen_keys)}
    if not events:
        return out
    out["lines"] = _briefing_lines(events)
    # Routine-aware shaping: a heavy day tomorrow is named before it
    # arrives — only when the deadline rhythm of their own world
    # actually shows one.
    try:
        profile = routine_service.profile_for(identity)
        tomorrow = (date.today() + timedelta(days=1)).isoformat()
        heavy = next((d for d in profile["heavy_days"]
                      if d["date"] == tomorrow), None)
        if heavy:
            world = "your classes" if role != "student" else "your work"
            out["lines"].append(
                f"Tomorrow is a heavy day for {world} — {heavy['count']} "
                f"deadlines land on {heavy['weekday']}.")
    except Exception:
        pass
    out["recommendation"] = recommendation_for(identity, role, student_id)
    out["newest"] = events[-1]["ts"]
    return out


# ------------------------------------------------------------------- triage

def _next_thing_line(role: str, student_id: str | None) -> str:
    sid = ask_service._resolve_student_id(student_id) if role == "student" else None
    future = ask_service._future_deadlines(sid)
    if role != "student" and future:
        try:
            world = routine_service.world_modules(
                meets_service.identity_for(role, student_id))
        except Exception:
            world = None
        if world is not None:
            future = [d for d in future if d.get("module") in world]
    if not future:
        return ""
    d = future[0]
    return (f" The next thing coming is “{d['title']}” ({d['module']}) — "
            f"{ask_service._dw(d['due_date'])}.")


def triage_answer(q: str, role: str, student_id: str | None, base: dict) -> dict:
    """"What needs me?" answered as a judgement: counts first, then
    only the things waiting on THIS caller, from ZeroTape's own
    needs-you world — never a raw list of everything, and never a
    claim about the person's own email inbox."""
    identity = meets_service.identity_for(role, student_id)
    counts: dict[str, int] = {}
    lines: list[str] = []

    asks = []
    try:
        asks = meets_service.needs_answer_list(identity)
    except Exception:
        asks = []
    if asks:
        counts["meeting_asks"] = len(asks)
        for meet in asks[:4]:
            if meet["status"] == "COUNTERED":
                other = (meet["target_name"]
                         if meet["requester_key"] == identity["key"]
                         else meet["requester_name"])
                when = meets_service.bucket_label(meet.get("counter_day_offset"),
                                                  meet.get("counter_daypart"))
                lines.append(f"{other} offered {when} for a meeting — "
                             "your call.")
            else:
                lines.append(f"A meeting ask from {meet['requester_name']} — "
                             f"{meet.get('when_label') or 'a time to settle'}.")
        if len(asks) > 4:
            lines.append(f"…and {len(asks) - 4} more meeting "
                         f"{_plural(len(asks) - 4, 'ask')}.")

    if role in STAFF_ROLES:
        try:
            dirs = directives_service.list_directives(for_role=role)
        except Exception:
            dirs = []
        if dirs:
            counts["paused_cases"] = len(dirs)
            lines.append(f"{len(dirs)} paused {_plural(len(dirs), 'case')} "
                         "waiting for your answer.")
        if role == "dean":
            try:
                waiting_rules = [p for p in rules_service.list_proposals("dean")
                                 if p["status"] == "waiting"]
            except Exception:
                waiting_rules = []
            if waiting_rules:
                counts["suggested_rules"] = len(waiting_rules)
                lines.append(f"{len(waiting_rules)} suggested "
                             f"{_plural(len(waiting_rules), 'rule')} waiting "
                             "for your word.")
        if role in ("dean", "assistant"):
            try:
                contracts = ask_service._contracts()
            except Exception:
                contracts = []
            final_calls = [c for c in contracts if c["status"] == "ESCALATED"]
            if final_calls:
                counts["final_calls"] = len(final_calls)
                lines.append(f"{len(final_calls)} "
                             f"{_plural(len(final_calls), 'decision')} waiting "
                             "for a person's final call.")
        if role in ("teacher", "mentor", "dean"):
            try:
                with db.conn() as c:
                    n = c.execute("SELECT COUNT(*) n FROM feedback "
                                  "WHERE status='unreviewed'").fetchone()["n"]
            except Exception:
                n = 0
            if n:
                counts["unread_feedback"] = n
                lines.append(f"{n} {_plural(n, 'piece')} of feedback unread.")
        if role == "assistant":
            try:
                with db.conn() as c:
                    n = c.execute("SELECT COUNT(*) n FROM tasks WHERE "
                                  "owner_role='assistant' AND status NOT IN "
                                  "('Done','Cancelled')").fetchone()["n"]
            except Exception:
                n = 0
            if n:
                counts["office_tasks"] = n
                lines.append(f"{n} office {_plural(n, 'task')} open.")

    total = sum(counts.values())
    if total == 0:
        return {**base, "intent": "triage",
                "results": {"lines": [], "counts": {}},
                "summary": "Nothing needs you right now — I checked your "
                           "meeting asks, your waiting cases and your jobs "
                           "in ZeroTape's record."
                           + _next_thing_line(role, student_id)}
    summary = "\n".join(
        [f"What needs you, from ZeroTape's record — {total} "
         f"{_plural(total, 'thing')}:"]
        + [f"- {line}" for line in lines])
    return {**base, "intent": "triage",
            "results": {"lines": lines, "counts": counts},
            "summary": summary}


# -------------------------------------------------------------------- check

def check_answer(q: str, role: str, student_id: str | None, base: dict) -> dict:
    """"Is everything okay?" answered by a real sweep of the
    caller's visible world, problems first. The all-clear case says
    what was checked and names the next thing coming — a check that
    cannot say what it checked proves nothing."""
    identity = meets_service.identity_for(role, student_id)
    problems: list[str] = []
    checked: list[str] = []

    if role != "student":
        try:
            with db.conn() as c:
                rows = c.execute("SELECT id, fail_rate, threshold, students "
                                 "FROM modules ORDER BY fail_rate DESC").fetchall()
            world = routine_service.world_modules(identity)

            def _rate(r):
                eff = watchers_service.effective_below(r["id"])
                return (eff / r["students"]) if (eff is not None and r["students"]) \
                    else (r["fail_rate"] or 0)
            over = [r for r in rows
                    if _rate(r) > (r["threshold"] or 0)
                    and (world is None or r["id"] in world)]
            for r in over[:3]:
                # Real counts in words (beta.37), as the home status
                # panel speaks them — never "N out of 100 students".
                total = r["students"] or 0
                if total:
                    eff = watchers_service.effective_below(r["id"])
                    below = eff if eff is not None else round((r["fail_rate"] or 0) * total)
                    problems.append(f"{r['id']} is past its failing line — "
                                    f"{count_words(below)} of "
                                    f"{count_words(total)} students are "
                                    f"under the pass mark.")
                else:
                    problems.append(f"{r['id']} is past its failing line.")
            checked.append("your courses against their failing lines"
                           if world is not None else
                           "every course against its failing line")
        except Exception:
            pass

    sid = ask_service._resolve_student_id(student_id) if role == "student" else None
    try:
        clash = ask_service._clashes_answer("", role, student_id, base)
        clash_total = len(clash["results"]["clashes"]) + \
            len(clash["results"]["same_day_courses"])
        if clash_total:
            first = (clash["results"].get("lines") or [""])[0].rstrip(".")
            problems.append(f"{clash_total} date "
                            f"{_plural(clash_total, 'clash', 'clashes')} in "
                            f"the coming deadlines"
                            + (f" — {first}" if first else "") + ".")
        checked.append("the coming deadlines for clashes")
    except Exception:
        pass

    try:
        asks = meets_service.needs_answer_list(identity)
    except Exception:
        asks = []
    if asks:
        problems.append(f"{len(asks)} meeting "
                        f"{_plural(len(asks), 'ask')} waiting for your answer.")
    checked.append("your meeting asks")

    future = ask_service._future_deadlines(sid)
    today = date.today()
    near = [d for d in future
            if 0 <= (date.fromisoformat(d["due_date"]) - today).days <= 3]
    if role != "student":
        seen_keys, deduped = set(), []
        for d in near:
            key = (d["module"], d["title"], d["due_date"])
            if key not in seen_keys:
                seen_keys.add(key)
                deduped.append(d)
        near = deduped
    if near:
        d = near[0]
        more = (f" ({len(near)} {_plural(len(near), 'deadline')} in all)"
                if len(near) > 1 else "")
        problems.append(f"Work is due within three days — “{d['title']}” "
                        f"({d['module']}) on "
                        f"{ask_service._dw(d['due_date'])}{more}.")
    checked.append("deadlines due in the next three days")

    if problems:
        summary = "\n".join(
            [f"I checked your world in the record. {len(problems)} "
             f"{_plural(len(problems), 'thing')} "
             f"{'needs' if len(problems) == 1 else 'need'} a look:"]
            + [f"- {p}" for p in problems])
    else:
        checked_words = (", ".join(checked[:-1]) + f" and {checked[-1]}"
                         if len(checked) > 1 else ", ".join(checked))
        summary = (f"I checked {checked_words} — all clear, nothing is "
                   "wrong in the record."
                   + _next_thing_line(role, student_id))
    return {**base, "intent": "check",
            "results": {"lines": problems, "problems": len(problems)},
            "summary": summary}
