"""Assignments on the job spine (fixing pass, 2026-11-25).

The loop the owner ordered: ZeroTape knows the routine, talks first,
then proposes the actual work assignment and asks permission from the
one with authority — nothing is assigned silently. An assignment is
not a new system: it is the EXISTING task workflow (the tasks table,
its states and transitions) wearing the EXISTING agent_jobs envelope
(kind "task"), exactly as meets are job-type #1:

  - owner = the assigner's agent (it owns the follow-up and the
    callback), counterpart = the assignee (the work lands in THEIR
    home, on their task list, in their own ZeroTape);
  - the assignee finishing the task closes the job and the callback
    reaches the assigner's home through the briefing/notices, like a
    meet answer does;
  - the assignee can flag a problem back through the same envelope —
    it lands in the job history and in the assigner's briefing as a
    callback, never as a silent failure.

Authority (the truth table): the Dean assigns across the department;
a teacher or mentor assigns only inside their own courses (the
subjects the record says they teach); the Dean's Assistant assigns
office work only (no course); students can ask, never assign staff.
The Centre checks this before the confirm card is even shown, and
again here at creation — narration is never the only wall.
"""
from __future__ import annotations
import uuid

from .. import db
from ..core.plain import date_words
from . import departments as departments_service
from . import meets as meets_service
from . import routine as routine_service


class AssignError(Exception):
    pass


def _main():
    from .. import main as m  # deferred: main imports the services
    return m


# ------------------------------------------------------------- authority

def authority(assigner: dict, module: str | None) -> tuple[bool, str]:
    """(allowed, plain reason when not). Mirrors the Centre's
    narration exactly; checked again at creation time."""
    role = assigner.get("role")
    if role == "student":
        return False, ("Students can ask for help, but assignments are set "
                       "by staff. What you can do is ask your teacher or "
                       "your class mentor — say \u201cask the teacher "
                       "about\u2026\u201d and the ask lands on their list.")
    if role == "dean":
        return True, ""
    if role == "assistant":
        if module:
            return False, ("That is course work, and course work is set by "
                           "the teacher of the subject or the Dean. The "
                           "Dean's office assigns office work — paperwork, "
                           "events, the Dean's own list.")
        return True, ""
    if role in ("teacher", "mentor"):
        if not module:
            return False, ("An assignment needs its course, so I can check "
                           "it is one of yours — name the course and I will "
                           "set it up.")
        teacher = departments_service.teacher_of(module)
        if teacher and assigner.get("id") and teacher["id"] != assigner["id"]:
            return False, (f"{module} is {teacher['name']}'s subject — a "
                          "teacher assigns work inside their own courses. "
                          "You can ask them instead: say \u201cask the "
                          f"teacher of {module} about\u2026\u201d.")
        return True, ""
    return False, "Assignments are set by the Dean, a teacher, a mentor, or the Dean's office."


def clash_picture(assignee: dict, due_iso: str | None) -> str | None:
    """The assignee's day, where the record has one: deadlines landing
    on the due date inside their own world, and work already waiting
    for them. None when the day is clear — never an invented clash."""
    if not due_iso:
        return None
    bits = []
    world = routine_service.world_modules(assignee)
    with db.conn() as c:
        if assignee.get("role") == "student":
            n = c.execute("SELECT COUNT(*) n FROM deadlines WHERE "
                          "student_id=? AND due_date=?",
                          (assignee.get("id"), due_iso)).fetchone()["n"]
            if n:
                bits.append(f"{n} of their own deadlines land that day")
        else:
            rows = c.execute("SELECT module, COUNT(*) n FROM deadlines "
                             "WHERE due_date=? GROUP BY module",
                             (due_iso,)).fetchall()
            n = sum(r["n"] for r in rows
                    if world is None or r["module"] in world)
            if n:
                bits.append(f"{n} deadlines land for their classes that day")
        open_tasks = c.execute(
            "SELECT COUNT(*) n FROM tasks WHERE owner_role=? AND "
            "status NOT IN ('Done','Cancelled')",
            (assignee.get("role"),)).fetchone()["n"]
    if open_tasks:
        bits.append(f"{open_tasks} piece{'s' if open_tasks != 1 else ''} of "
                    f"work {'are' if open_tasks != 1 else 'is'} already on "
                    "their list")
    if not bits:
        return None
    return "Heads up: " + "; ".join(bits) + "."


# -------------------------------------------------------------- creation

def assign(*, assigner: dict, assignee: dict, title: str,
           module: str | None, due_iso: str | None) -> dict:
    """Create the task + the spine job. Called ONLY after the
    authority check and the spoken yes (the Centre's confirm flow) —
    and it re-checks authority itself, so no caller can skip the
    wall. Returns the shaped pair {task, job}."""
    ok, reason = authority(assigner, module)
    if not ok:
        raise AssignError(reason)
    if assigner.get("key") == assignee.get("key"):
        raise AssignError("That assignment would go to your own seat — "
                          "work is assigned to another person.")
    m = _main()
    due_words = date_words(due_iso) if due_iso else None
    full_title = title.strip()
    task = m.create_task(m.TaskIn(
        title=full_title, type="assignment", owner_role=assignee["role"],
        deadline=due_iso,
        data={"assigned_by_key": assigner["key"],
              "assigned_by_name": assigner["name"],
              "assignee_key": assignee["key"],
              "assignee_id": assignee.get("id"),
              "assignee_name": assignee["name"],
              "module": module, "due_words": due_words}),
        x_zt_role=assigner["role"])
    job_id = f"job-task-{uuid.uuid4().hex[:6]}"
    history = [{"ts": db.now(), "action": "assigned",
                "actor_key": assigner["key"], "actor_role": assigner["role"],
                "actor_name": assigner["name"],
                "words": f"Assigned to {assignee['name']}"
                         + (f" for {module}" if module else "")
                         + (f", due {due_words}" if due_words else "")}]
    with db.conn() as c:
        c.execute(
            "INSERT INTO agent_jobs(id, kind, title, owner_key, owner_role, "
            "owner_id, owner_name, counterpart_key, counterpart_role, "
            "counterpart_id, counterpart_name, status, link_id, history, "
            "created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (job_id, "task", full_title, assigner["key"], assigner["role"],
             assigner.get("id"), assigner["name"], assignee["key"],
             assignee["role"], assignee.get("id"), assignee["name"],
             "WAITING", task["id"], db.jdump(history), db.now(), db.now()))
    db.audit_append({"kind": "assignment_created", "job_id": job_id,
                     "task_id": task["id"], "by": assigner["key"],
                     "to": assignee["key"], "module": module,
                     "title": full_title})
    return {"task": task, "job": get_job(job_id)}


def get_job(job_id: str) -> dict | None:
    with db.conn() as c:
        r = c.execute("SELECT * FROM agent_jobs WHERE id=?", (job_id,)).fetchone()
    if not r:
        return None
    d = dict(r)
    d["history"] = db.jload(d.get("history"), [])
    return d


def job_for_task(task_id: str) -> dict | None:
    with db.conn() as c:
        r = c.execute("SELECT * FROM agent_jobs WHERE kind='task' AND "
                      "link_id=?", (task_id,)).fetchone()
    if not r:
        return None
    d = dict(r)
    d["history"] = db.jload(d.get("history"), [])
    return d


def _job_event(job: dict, action: str, actor: dict, words: str = "",
               status: str | None = None):
    history = list(job.get("history") or [])
    history.append({"ts": db.now(), "action": action,
                    "actor_key": actor["key"], "actor_role": actor["role"],
                    "actor_name": actor["name"], "words": words})
    with db.conn() as c:
        c.execute("UPDATE agent_jobs SET history=?, status=?, updated_at=? "
                  "WHERE id=?",
                  (db.jdump(history), status or job["status"], db.now(),
                   job["id"]))


def complete(task_id: str, by: dict) -> dict:
    """The assignee finished the work: the task walks its legal path
    to Done (the same walk the Centre's complete_task uses) and the
    job closes with a callback entry for the assigner. Done is final
    because the holder says so — nobody checks it afterwards."""
    job = job_for_task(task_id)
    if not job:
        raise AssignError("That work is not on the assignment spine.")
    if by.get("key") != job["counterpart_key"]:
        raise AssignError("Only the person the work was assigned to can "
                          "mark it done.")
    m = _main()
    with db.conn() as c:
        r = c.execute("SELECT * FROM tasks WHERE id=?", (task_id,)).fetchone()
    if not r:
        raise AssignError("That task is no longer there.")
    current = m._norm_state(r["status"])
    if current != "Done":
        from collections import deque
        flow = m.TASK_FLOW
        prev, queue = {current: None}, deque([current])
        while queue and "Done" not in prev:
            node = queue.popleft()
            for nxt in sorted(flow.get(node, ())):
                if nxt not in prev:
                    prev[nxt] = node
                    queue.append(nxt)
        if "Done" not in prev:
            raise AssignError(f"\u201c{r['title']}\u201d cannot be finished "
                              f"from where it stands ({current}).")
        path, node = [], "Done"
        while node != current:
            path.append(node)
            node = prev[node]
        for step_state in reversed(path):
            m.transition_task(task_id, m.Transition(to=step_state,
                                                    by=by["name"]),
                              x_zt_role=by["role"])
    _job_event(job, "done", by, words="The work is done.", status="DONE")
    db.audit_append({"kind": "assignment_done", "job_id": job["id"],
                     "task_id": task_id, "by": by["key"]})
    return get_job(job["id"])


def cancel(task_id: str, by: dict) -> dict:
    """The assigner calls the work off: the task is cancelled and the
    job closes as CANCELLED, with the callback in the history.
    Calling off belongs to the person who asked — the holder who
    cannot do the work flags a problem instead (flag_problem)."""
    job = job_for_task(task_id)
    if not job:
        raise AssignError("That work is not on the assignment spine.")
    if by.get("key") != job["owner_key"]:
        raise AssignError("Only the person who assigned this work can "
                          "call it off. If you hold it and cannot do "
                          "it, say you are stuck instead.")
    m = _main()
    with db.conn() as c:
        r = c.execute("SELECT * FROM tasks WHERE id=?", (task_id,)).fetchone()
    if r and m._norm_state(r["status"]) not in ("Done", "Cancelled"):
        m.transition_task(task_id, m.Transition(to="Cancelled",
                                                by=by["name"]),
                          x_zt_role=by["role"])
    _job_event(job, "cancelled", by, words="The work was called off.",
               status="CANCELLED")
    db.audit_append({"kind": "assignment_cancelled", "job_id": job["id"],
                     "task_id": task_id, "by": by["key"]})
    return get_job(job["id"])


def flag_problem(task_id: str, by: dict, note: str) -> dict:
    """The assignee flags a problem back: a history entry + the job
    stays open, so the assigner's briefing carries it as a callback —
    'blocked', with the assignee's own words — never a silent stall."""
    job = job_for_task(task_id)
    if not job:
        raise AssignError("That work is not on the assignment spine.")
    if by.get("key") != job["counterpart_key"]:
        raise AssignError("Only the person the work was assigned to can "
                          "flag a problem with it.")
    words = (note or "").strip() or "Something is blocking this work."
    _job_event(job, "problem", by, words=words, status="WAITING")
    db.audit_append({"kind": "assignment_problem", "job_id": job["id"],
                     "task_id": task_id, "by": by["key"], "note": words})
    return get_job(job["id"])
