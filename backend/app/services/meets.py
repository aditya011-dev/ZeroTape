"""Meets (v2.0.0-beta.30) — personal-agent meeting booking.

The owner's end-to-end ownership standard, first proof: a person gives
the job once ("virtual meet with the DSA mentor today afternoon") and
their ZeroTape owns it from there. ZeroTape holds no outside calendar
and checks nobody's schedule — a meeting here is booked AGENT TO
AGENT, inside the system:

    request -> the ask lands in the other person's own home ->
    they accept, offer another time, or decline (tap answers, or a
    typed reply in their thread) -> both sides hold the booked meet,
    a receipt sits in the proof chain, and the requester's home hears
    the answer back (the callback).

State machine: WAITING -> (COUNTERED ->) BOOKED / DECLINED / CLOSED.
At most two counters travel in total; at most two gentle nudges. The
target's answer is final — a meet is a request, never an order.

A meet is also JOB-TYPE #1 on the generic job-ownership spine
(docs/JOB_SPINE.md): every meet is mirrored into the agent_jobs
envelope on creation and on every state change, and the callback
derivation reads through that envelope. What is generic (the
envelope, the ownership, the follow-up bounds, the callback, the
proof) is shared machinery; what is meet-specific (the day bucket,
the counter-offer, the clash note) stays in this file.

Identity: staff live in role seats in this world (the Dean's home is
the dean seat, its task list the seat's list), so a staff identity key
is "role:<role>", carrying the named person the seat resolves to for
the course in question. A student is "student:<student id>" — one
student never sees another's meets.
"""
from __future__ import annotations
import re
import uuid
from datetime import date, timedelta

from .. import db
from . import departments as departments_service

ROLE_LABELS = {"student": "Student", "teacher": "Teacher", "mentor": "Mentor",
               "assistant": "Dean's Assistant", "dean": "Dean",
               "developer": "Developer"}
MAX_COUNTERS = 2
MAX_NUDGES = 2
OPEN_STATES = ("WAITING", "COUNTERED")
WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday",
            "Saturday", "Sunday"]


class MeetError(Exception):
    """A plain-words refusal the surface can show as it stands."""
    def __init__(self, say: str, status: int = 400):
        super().__init__(say)
        self.say = say
        self.status = status


# ------------------------------------------------------------------ when

_DAYPARTS = ("morning", "afternoon", "evening", "night")


def parse_when(text: str) -> dict:
    """Words -> a day bucket: a day offset from today plus a part of
    the day. The owner's original words are kept beside the bucket —
    the bucket is for matching and clash checks, never a replacement
    for what the person actually said."""
    low = " " + (text or "").lower() + " "
    day_offset = None
    if re.search(r"\btomorrow\b", low):
        day_offset = 1
    elif re.search(r"\b(today|tonight|this)\b", low):
        day_offset = 0
    else:
        for i, name in enumerate(WEEKDAYS):
            if re.search(rf"\b{name.lower()}\b", low):
                day_offset = (i - date.today().weekday()) % 7
                break
    daypart = None
    for part in _DAYPARTS:
        if re.search(rf"\b{part}\b", low):
            daypart = part
            break
    if re.search(r"\btonight\b", low):
        daypart = "evening"
    return {"day_offset": day_offset, "daypart": daypart}


def bucket_label(day_offset, daypart) -> str:
    """A bucket in plain words: 'today afternoon', 'tomorrow evening',
    'Friday morning', or 'a day that suits you both' when unset."""
    if day_offset is None and not daypart:
        return "a time that suits you both"
    if day_offset is None:
        day_word = "one day"
    elif day_offset == 0:
        day_word = "today"
    elif day_offset == 1:
        day_word = "tomorrow"
    else:
        day_word = WEEKDAYS[(date.today() + timedelta(days=day_offset)).weekday()]
    return f"{day_word} {daypart}" if daypart else day_word


def bucket_key(day_offset, daypart) -> str:
    return f"{day_offset if day_offset is not None else 'x'}:{daypart or 'any'}"


# -------------------------------------------------------------- identity

def _person_row(person_id: str | None) -> dict | None:
    if not person_id:
        return None
    with db.conn() as c:
        r = c.execute("SELECT * FROM people WHERE id=?", (person_id,)).fetchone()
    return departments_service._person(r) if r else None


def person_for_role_module(role: str, module: str | None) -> dict | None:
    """The named person a role seat resolves to — for a course, its
    own teacher or its class mentor; without a course, the seat's
    first named person."""
    try:
        if role == "dean":
            return departments_service.dean_of(None)
        if role == "teacher" and module:
            return departments_service.teacher_of(module)
        with db.conn() as c:
            if role == "mentor" and module:
                m = c.execute("SELECT mentor FROM modules WHERE id=?",
                              (module,)).fetchone()
                if m and m["mentor"]:
                    r = c.execute("SELECT * FROM people WHERE role='mentor' "
                                  "AND name=? ORDER BY id LIMIT 1",
                                  (m["mentor"],)).fetchone()
                    if r:
                        return departments_service._person(r)
            r = c.execute("SELECT * FROM people WHERE role=? ORDER BY id "
                          "LIMIT 1", (role,)).fetchone()
        return departments_service._person(r) if r else None
    except Exception:
        return None


def student_row(student_id: str | None) -> dict | None:
    with db.conn() as c:
        if student_id:
            r = c.execute("SELECT * FROM students WHERE id=?",
                          (student_id,)).fetchone()
        else:
            r = c.execute("SELECT * FROM students ORDER BY id LIMIT 1").fetchone()
    return dict(r) if r else None


def identity_for(role: str, student_id: str | None = None,
                 module: str | None = None) -> dict:
    """Who is acting, as a meet identity: a key (what visibility is
    scoped by), the role, the named person's id and display name."""
    role = (role or "developer").lower()
    if role == "student":
        s = student_row(student_id)
        if s:
            return {"key": f"student:{s['id']}", "role": "student",
                    "id": s["id"], "name": s["alias"]}
        return {"key": "student:", "role": "student", "id": None,
                "name": "Student"}
    person = person_for_role_module(role, module)
    return {"key": f"role:{role}", "role": role,
            "id": (person or {}).get("id"),
            "name": (person or {}).get("name") or ROLE_LABELS.get(role, role)}


def identity_for_person(person_id: str) -> dict | None:
    p = _person_row(person_id)
    if not p:
        return None
    return {"key": f"role:{p['role']}", "role": p["role"], "id": p["id"],
            "name": p["name"]}


def identity_for_student(student_id: str) -> dict | None:
    s = student_row(student_id)
    if not s:
        return None
    return {"key": f"student:{s['id']}", "role": "student", "id": s["id"],
            "name": s["alias"]}


def short_label(meet: dict, side: str) -> str:
    """'the CS201 (Data Structures) mentor' — how one side names the
    other in a sentence. Falls back to the person's name / role."""
    role = meet[f"{side}_role"]
    name = meet[f"{side}_name"]
    module = meet.get("module")
    if module and role in ("mentor", "teacher"):
        course_name = meet.get("course_name")
        return (f"the {module} ({course_name}) {role}" if course_name
                else f"the {module} {role}")
    if name and name != ROLE_LABELS.get(role):
        return name
    return f"the {ROLE_LABELS.get(role, role)}"


# ----------------------------------------------------------------- rows

def _row(r) -> dict:
    d = dict(r)
    d["history"] = db.jload(d.get("history"), [])
    d["virtual"] = bool(d.get("virtual"))
    d["course_name"] = _course_name(d.get("module"))
    if d["status"] == "BOOKED":
        d["when_label"] = bucket_label(d.get("final_day_offset"),
                                       d.get("final_daypart"))
    elif d["status"] == "COUNTERED":
        d["when_label"] = bucket_label(d.get("counter_day_offset"),
                                       d.get("counter_daypart"))
    else:
        d["when_label"] = bucket_label(d.get("day_offset"), d.get("daypart"))
    d["asked_label"] = bucket_label(d.get("day_offset"), d.get("daypart"))
    return d


def _course_name(module: str | None) -> str | None:
    if not module:
        return None
    try:
        with db.conn() as c:
            r = c.execute("SELECT name FROM modules WHERE id=?",
                          (module,)).fetchone()
        return r["name"] if r else None
    except Exception:
        return None


def get(meet_id: str) -> dict | None:
    with db.conn() as c:
        r = c.execute("SELECT * FROM meet_requests WHERE id=?",
                      (meet_id,)).fetchone()
    return _row(r) if r else None


def _audit(meet: dict, event: str, by_key: str, **extra):
    return db.audit_append({"kind": "meet_request", "meet_id": meet["id"],
                            "event": event, "by": by_key,
                            "requester": meet["requester_name"],
                            "target": meet["target_name"],
                            "module": meet.get("module"),
                            "status": meet["status"], **extra})


def _save(meet: dict):
    cols = ["requester_key", "requester_role", "requester_id", "requester_name",
            "target_key", "target_role", "target_id", "target_name", "module",
            "topic", "when_words", "day_offset", "daypart", "virtual", "status",
            "counters_used", "nudges_used", "counter_words",
            "counter_day_offset", "counter_daypart", "last_counter_by",
            "answer_words", "final_day_offset", "final_daypart", "receipt_id",
            "history", "created_at", "updated_at", "answered_at"]
    with db.conn() as c:
        c.execute(f"UPDATE meet_requests SET "
                  + ", ".join(f"{col}=?" for col in cols)
                  + " WHERE id=?",
                  [db.jdump(meet["history"]) if col == "history" else meet.get(col)
                   for col in cols] + [meet["id"]])


def _event(meet: dict, action: str, actor: dict, words: str = ""):
    meet["history"].append({"ts": db.now(), "action": action,
                            "actor_key": actor["key"],
                            "actor_role": actor["role"],
                            "actor_name": actor["name"], "words": words})


# ------------------------------------------------------- the job spine
# Meets are job-type #1 on the generic job-ownership spine
# (docs/JOB_SPINE.md): any instruction a person gives once becomes a
# JOB — an owner agent, a counterpart, a state, follow-ups, proof,
# and a callback. The envelope lives in agent_jobs and is mirrored
# here on creation and on every state change, so the spine's own
# list always tells the same truth as the meet itself; callback
# notices below read their history through the envelope.

def _job_id(meet: dict) -> str:
    mid = meet["id"]
    return "job-" + mid.split("-", 1)[1] if mid.startswith("meet-") \
        else f"job-{mid}"


def _sync_job(meet: dict):
    with db.conn() as c:
        c.execute(
            "INSERT INTO agent_jobs(id, kind, title, owner_key, "
            "owner_role, owner_id, owner_name, counterpart_key, "
            "counterpart_role, counterpart_id, counterpart_name, "
            "status, link_id, history, created_at, updated_at) "
            "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) "
            "ON CONFLICT(id) DO UPDATE SET title=excluded.title, "
            "status=excluded.status, history=excluded.history, "
            "updated_at=excluded.updated_at",
            (_job_id(meet), "meet", meet["topic"],
             meet["requester_key"], meet["requester_role"],
             meet["requester_id"], meet["requester_name"],
             meet["target_key"], meet["target_role"],
             meet["target_id"], meet["target_name"], meet["status"],
             meet["id"], db.jdump(meet["history"]), meet["created_at"],
             meet["updated_at"]))


def _job_row(r) -> dict:
    d = dict(r)
    d["history"] = db.jload(d.get("history"), [])
    return d


def jobs_for(identity: dict) -> list[dict]:
    """The caller's jobs on the spine — theirs as owner or as
    counterpart, never anyone else's."""
    with db.conn() as c:
        rows = c.execute("SELECT * FROM agent_jobs WHERE owner_key=? "
                         "OR counterpart_key=? ORDER BY created_at",
                         (identity["key"], identity["key"])).fetchall()
    return [_job_row(r) for r in rows]


# -------------------------------------------------------------- creation

def create_request(*, requester: dict, target: dict, module: str | None,
                   topic: str, when_words: str, day_offset, daypart,
                   virtual: bool) -> dict:
    """A confirmed ask becomes a real meet request: WAITING, chained,
    with a receipt id the booked meet will carry."""
    meet = {"id": f"meet-{uuid.uuid4().hex[:6]}",
            "requester_key": requester["key"],
            "requester_role": requester["role"],
            "requester_id": requester.get("id"),
            "requester_name": requester["name"],
            "target_key": target["key"], "target_role": target["role"],
            "target_id": target.get("id"), "target_name": target["name"],
            "module": module, "topic": topic, "when_words": when_words,
            "day_offset": day_offset, "daypart": daypart,
            "virtual": 1 if virtual else 0, "status": "WAITING",
            "counters_used": 0, "nudges_used": 0, "counter_words": None,
            "counter_day_offset": None, "counter_daypart": None,
            "last_counter_by": None, "answer_words": None,
            "final_day_offset": None, "final_daypart": None,
            "receipt_id": None, "history": [],
            "created_at": db.now(), "updated_at": db.now(),
            "answered_at": None}
    _event(meet, "created", requester, when_words)
    rec = _audit(meet, "created", requester["key"])
    meet["receipt_id"] = rec["hash"][:12]
    with db.conn() as c:
        c.execute("INSERT INTO meet_requests(id, requester_key, requester_role, "
                  "requester_id, requester_name, target_key, target_role, "
                  "target_id, target_name, module, topic, when_words, "
                  "day_offset, daypart, virtual, status, counters_used, "
                  "nudges_used, counter_words, counter_day_offset, "
                  "counter_daypart, last_counter_by, answer_words, "
                  "final_day_offset, final_daypart, receipt_id, history, "
                  "created_at, updated_at, answered_at) "
                  "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                  (meet["id"], meet["requester_key"], meet["requester_role"],
                   meet["requester_id"], meet["requester_name"],
                   meet["target_key"], meet["target_role"], meet["target_id"],
                   meet["target_name"], meet["module"], meet["topic"],
                   meet["when_words"], meet["day_offset"], meet["daypart"],
                   meet["virtual"], meet["status"], 0, 0, None, None, None,
                   None, None, None, None, meet["receipt_id"],
                   db.jdump(meet["history"]), meet["created_at"],
                   meet["updated_at"], None))
    _sync_job(meet)
    return get(meet["id"])


# ------------------------------------------------------------ clash note

def _target_courses(meet: dict) -> list[str]:
    """The courses in the target's own world: what they teach, what
    they mentor, or (for a student) the courses on their record."""
    try:
        with db.conn() as c:
            if meet["target_role"] == "teacher" and meet.get("target_id"):
                rows = c.execute("SELECT module_id FROM subject_teachers "
                                 "WHERE person_id=?",
                                 (meet["target_id"],)).fetchall()
                return [r["module_id"] for r in rows]
            if meet["target_role"] == "mentor":
                rows = c.execute("SELECT id FROM modules WHERE mentor=?",
                                 (meet["target_name"],)).fetchall()
                return [r["id"] for r in rows]
    except Exception:
        pass
    return []


def clash_note(meet: dict) -> str | None:
    """What the target's own ZeroTape can see about the offered slot —
    advisory only, in plain words: a meet already booked in the same
    bucket, or work due that day in a course from their world."""
    day_offset = meet.get("day_offset")
    daypart = meet.get("daypart")
    if meet["status"] == "COUNTERED":
        day_offset = meet.get("counter_day_offset")
        daypart = meet.get("counter_daypart")
    notes = []
    try:
        with db.conn() as c:
            rows = c.execute(
                "SELECT * FROM meet_requests WHERE status='BOOKED' AND id<>? "
                "AND (target_key=? OR requester_key=?)",
                (meet["id"], meet["target_key"], meet["target_key"])).fetchall()
        for r in rows:
            other = _row(r)
            if bucket_key(other.get("final_day_offset"),
                          other.get("final_daypart")) == bucket_key(day_offset, daypart):
                notes.append(f"You already have a booked meet "
                             f"{bucket_label(day_offset, daypart)}.")
                break
    except Exception:
        pass
    if day_offset is not None:
        day = (date.today() + timedelta(days=day_offset)).isoformat()
        courses = _target_courses(meet)
        try:
            with db.conn() as c:
                if meet["target_role"] == "student" and meet.get("target_id"):
                    rows = c.execute("SELECT * FROM deadlines WHERE "
                                     "student_id=? AND due_date=? ORDER BY module",
                                     (meet["target_id"], day)).fetchall()
                elif courses:
                    marks = ",".join("?" for _ in courses)
                    rows = c.execute(f"SELECT * FROM deadlines WHERE "
                                     f"module IN ({marks}) AND due_date=? "
                                     "ORDER BY module", (*courses, day)).fetchall()
                else:
                    rows = []
            if rows:
                r = rows[0]
                notes.append(f"Heads up: {r['module']} has work due that "
                             f"day — {r['title']}.")
        except Exception:
            pass
    return " ".join(notes) if notes else None


# ----------------------------------------------------------------- views

def _for_viewer(meet: dict, identity: dict) -> dict:
    out = dict(meet)
    if identity.get("role") != "developer":
        # The receipt fragment is a check code for the proof chain,
        # not something a person reads in their home (fixing pass).
        out.pop("receipt_id", None)
    out["side"] = ("requester" if meet["requester_key"] == identity["key"]
                   else "target")
    out["needs_my_answer"] = needs_answer(meet, identity)
    if out["side"] == "target" and out["needs_my_answer"]:
        out["clash_note"] = clash_note(meet)
    return out


def needs_answer(meet: dict, identity: dict) -> bool:
    """Is it this person's move? WAITING waits on the target; a
    counter waits on the side that did not make it."""
    if meet["status"] == "WAITING":
        return meet["target_key"] == identity["key"]
    if meet["status"] == "COUNTERED":
        return meet["last_counter_by"] != identity["key"] and (
            identity["key"] in (meet["requester_key"], meet["target_key"]))
    return False


def list_for(identity: dict) -> dict:
    with db.conn() as c:
        rows = c.execute("SELECT * FROM meet_requests WHERE requester_key=? "
                         "OR target_key=? ORDER BY created_at",
                         (identity["key"], identity["key"])).fetchall()
    meets = [_for_viewer(_row(r), identity) for r in rows]
    jobs = jobs_for(identity)
    by_link = {j["link_id"]: j for j in jobs}
    for m in meets:
        m["job"] = by_link.get(m["id"])
    return {
        "identity": {"role": identity["role"], "name": identity["name"]},
        "incoming": [m for m in meets if m["side"] == "target"
                     and m["status"] in OPEN_STATES],
        "outgoing": [m for m in meets if m["side"] == "requester"],
        "booked": [m for m in meets if m["status"] == "BOOKED"],
        "all": meets,
        "jobs": jobs,
        "notices": notices_for(identity, meets),
    }


def notices_for(identity: dict, meets: list[dict] | None = None) -> list[dict]:
    """The callback, derived from meet state: when the other side
    moves, the requester's home hears it — one notice per state
    change, keyed so a surface can show each once."""
    if meets is None:
        meets = list_for(identity)["all"]
    out = []
    for meet in meets:
        if meet["requester_key"] != identity["key"]:
            continue
        target = short_label(meet, "target")
        topic = meet["topic"]
        # The callback is derived through the JOB ENVELOPE's history
        # where the meet carries one (the spine is the record the
        # next job kinds will share); the meet's own history is the
        # fallback for anything written before the envelope existed.
        history = (meet.get("job") or {}).get("history") \
            or meet["history"]
        for ev in history:
            if ev["actor_key"] == identity["key"]:
                continue
            action = ev["action"]
            if action == "accepted":
                # The topic already names the person ("a virtual
                # meeting with the CS201 (Data Structures) mentor");
                # the notice adds only the booked time.
                text = f"Booked — {topic}, {meet['when_label']}."
            elif action == "countered":
                text = (f"{target[0].upper() + target[1:]} offered "
                        f"{bucket_label(ev.get('day_offset'), ev.get('daypart'))} "
                        f"instead — your call.")
            elif action == "declined":
                words = f" Their words: \u201c{ev['words']}\u201d" if ev.get("words") else ""
                text = f"{target[0].upper() + target[1:]} said no to {topic}.{words}"
            else:
                continue
            out.append({"key": f"{meet['id']}:{action}:{ev['ts']}",
                        "meet_id": meet["id"], "text": text,
                        "status": meet["status"]})
    return out


def needs_answer_list(identity: dict) -> list[dict]:
    with db.conn() as c:
        rows = c.execute("SELECT * FROM meet_requests WHERE target_key=? "
                         "OR requester_key=? ORDER BY updated_at DESC",
                         (identity["key"], identity["key"])).fetchall()
    return [m for m in (_row(r) for r in rows) if needs_answer(m, identity)]


# -------------------------------------------------------------- the moves

def _must_be_party(meet: dict, identity: dict):
    if identity["key"] not in (meet["requester_key"], meet["target_key"]):
        raise MeetError("That meeting ask is not yours to answer.", 403)


def answer(meet_id: str, identity: dict, action: str,
           words: str = "") -> dict:
    """One move in the flow, by the side whose move it is. Every move
    is written to the proof chain with its words."""
    meet = get(meet_id)
    if not meet:
        raise MeetError("That meeting ask is no longer there.", 404)
    _must_be_party(meet, identity)
    if meet["status"] not in OPEN_STATES:
        raise MeetError("That meeting ask is already settled — nothing "
                        "was changed.")
    if not needs_answer(meet, identity):
        raise MeetError("It is not your move on that meeting ask right "
                        "now — it is waiting on the other person.")
    action = (action or "").lower()
    words = (words or "").strip()
    if action == "accept":
        if meet["status"] == "COUNTERED":
            meet["final_day_offset"] = meet["counter_day_offset"]
            meet["final_daypart"] = meet["counter_daypart"]
        else:
            meet["final_day_offset"] = meet["day_offset"]
            meet["final_daypart"] = meet["daypart"]
        meet["status"] = "BOOKED"
        meet["answered_at"] = db.now()
        ev = {"day_offset": meet["final_day_offset"],
              "daypart": meet["final_daypart"]}
        meet["history"].append({"ts": db.now(), "action": "accepted",
                                "actor_key": identity["key"],
                                "actor_role": identity["role"],
                                "actor_name": identity["name"],
                                "words": words, **ev})
        _audit(meet, "accepted", identity["key"])
    elif action == "decline":
        meet["answer_words"] = words or None
        meet["answered_at"] = db.now()
        if identity["key"] == meet["target_key"]:
            meet["status"] = "DECLINED"
            event = "declined"
        else:
            meet["status"] = "CLOSED"
            event = "closed"
        _event(meet, event, identity, words)
        _audit(meet, event, identity["key"])
    elif action == "counter":
        if meet["counters_used"] >= MAX_COUNTERS:
            raise MeetError(
                "Two offers have already gone back and forth on this "
                "one — that is the bound, so it needs a fresh ask "
                "rather than another offer.")
        parsed = parse_when(words)
        day_offset = parsed["day_offset"]
        daypart = parsed["daypart"]
        if day_offset is None and daypart is None:
            raise MeetError("Say the other time in words — like "
                            "\u201cevening works\u201d or \u201ctomorrow "
                            "morning\u201d — and I will carry it back.")
        current_offset = (meet["counter_day_offset"]
                          if meet["status"] == "COUNTERED"
                          else meet["day_offset"])
        if day_offset is None:
            day_offset = current_offset
        meet["counter_words"] = words
        meet["counter_day_offset"] = day_offset
        meet["counter_daypart"] = daypart
        meet["counters_used"] += 1
        meet["last_counter_by"] = identity["key"]
        meet["status"] = "COUNTERED"
        meet["history"].append({"ts": db.now(), "action": "countered",
                                "actor_key": identity["key"],
                                "actor_role": identity["role"],
                                "actor_name": identity["name"],
                                "words": words, "day_offset": day_offset,
                                "daypart": daypart})
        _audit(meet, "countered", identity["key"], words=words)
    else:
        raise MeetError("That is not a move I know — the answers are: "
                        "say yes, offer another time, or say no.")
    meet["updated_at"] = db.now()
    _save(meet)
    _sync_job(meet)
    return get(meet_id)


def nudge(meet_id: str, identity: dict) -> dict:
    """A gentle second ask, on the requester's word: it lands on the
    target's task list as a follow-up and is counted on the meet. The
    chase happens when the owner asks — there is no background loop,
    and nobody pretends there is."""
    meet = get(meet_id)
    if not meet:
        raise MeetError("That meeting ask is no longer there.", 404)
    if meet["requester_key"] != identity["key"]:
        raise MeetError("Only the person who asked can follow it up.", 403)
    if meet["status"] != "WAITING":
        raise MeetError("That meeting ask is not waiting on an answer "
                        "any more — nothing was sent.")
    if meet["nudges_used"] >= MAX_NUDGES:
        raise MeetError("It has already been followed up twice — that "
                        "is the limit for a gentle chase. A fresh ask "
                        "is the way from here.")
    meet["nudges_used"] += 1
    meet["updated_at"] = db.now()
    _event(meet, "nudged", identity)
    _audit(meet, "nudged", identity["key"])
    _save(meet)
    _sync_job(meet)
    title = (f"A gentle second ask: {meet['requester_name']} is "
             f"following up on the meeting ask — {meet['topic']} "
             f"({meet['asked_label']}).")
    with db.conn() as c:
        c.execute("INSERT INTO tasks VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                  (f"t-{uuid.uuid4().hex[:6]}", title, "meet_nudge",
                   meet["target_role"], "Open", "normal", None, None,
                   db.jdump({"meet_id": meet["id"]}), db.now(), db.now()))
    db.audit_append({"kind": "task_created", "meet_id": meet["id"],
                     "text": title})
    return get(meet_id)


# --------------------------------------------------------- status picking

def pick_for_status(text: str, identity: dict) -> dict | None:
    """The meet a status question means: word overlap with the ask
    (course, the other person's name), preferring a live one, then
    the newest move."""
    with db.conn() as c:
        rows = c.execute("SELECT * FROM meet_requests WHERE requester_key=? "
                         "OR target_key=? ORDER BY updated_at DESC",
                         (identity["key"], identity["key"])).fetchall()
    meets = [_row(r) for r in rows]
    if not meets:
        return None
    words = set(re.findall(r"[a-z0-9]{3,}", (text or "").lower()))

    def score(m: dict) -> tuple:
        blob = " ".join([m["topic"], m["target_name"], m["requester_name"],
                         m.get("module") or "",
                         m.get("course_name") or ""]).lower()
        overlap = len(words & set(re.findall(r"[a-z0-9]{3,}", blob)))
        live = 1 if m["status"] in OPEN_STATES else 0
        return (overlap, live)

    return max(meets, key=score)


NO_MEET_SAY = ("There is no meeting in the record yet. If you want "
                 "one, tell me who with and when, and I will set it up.")


def status_sentence(meet: dict, identity: dict) -> str:
    """The truth about one meet, in plain words, for the person
    asking — the same facts from either side. A waiting ask names
    whom it waits on, since when it was asked, and what happens
    next (beta.33: the owner's \"teacher approved yet or no?\" was
    answered with decision counts — a meeting question is answered
    from the meet record, never from counts)."""
    from ..core.plain import date_words
    target = short_label(meet, "target")
    requester = short_label(meet, "requester")
    mine = meet["requester_key"] == identity["key"]
    other = target if mine else requester
    topic = meet["topic"]
    status = meet["status"]
    asked = date_words(meet.get("created_at"))
    since = f" Asked {asked}." if asked else ""
    if status == "BOOKED":
        # The topic names the person already ("a virtual meeting
        # with the CS201 (Data Structures) mentor") — add the who
        # only when a topic does not carry it.
        who = "" if " with " in topic else f" with {other}"
        return (f"Yes — booked. {topic[0].upper() + topic[1:]}{who}, "
                f"{meet['when_label']}. It is on your meets list, "
                "with its receipt in the proof chain.")
    if status == "WAITING":
        if mine:
            out = (f"About {topic}: not booked yet. The ask is with "
                   f"{target} — it is sitting in their ZeroTape home, "
                   "waiting for their answer.")
            if meet["nudges_used"]:
                out += (f" It has been followed up "
                        f"{meet['nudges_used']} time"
                        f"{'s' if meet['nudges_used'] != 1 else ''}.")
            return out + since
        return (f"About {topic}: not booked yet. It is waiting for "
                "your answer in your home." + since +
                " Answer it there, or offer another time.")
    if status == "COUNTERED":
        offer = bucket_label(meet["counter_day_offset"],
                             meet["counter_daypart"])
        who = "you" if meet["last_counter_by"] == identity["key"] else other
        waiting = ("your answer" if needs_answer(meet, identity)
                   else f"{other}'s answer")
        return (f"About {topic}: not booked yet. {who[0].upper() + who[1:]} "
                f"offered {offer} instead — it is waiting for {waiting}."
                + since)
    if status == "DECLINED":
        words = (f" Their words: \u201c{meet['answer_words']}\u201d"
                 if meet.get("answer_words") else "")
        return (f"About {topic}: it did not happen. {target[0].upper() + target[1:]} "
                f"said no.{words} Nothing is booked.")
    if status == "CLOSED":
        return (f"About {topic}: that one is closed — the offered time "
                "was turned down, so nothing is booked.")
    return f"About {topic}: it stands as {status.lower()}."
