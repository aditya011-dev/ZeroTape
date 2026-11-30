"""Beta.38 — the jobs mechanism redesign (owner's verdict, 2026-11-27:
"why a dean checks work? why are cross platform console jobs and all
is literally same? also these buttons in jobs are unclear what they
do and literally do nothing — sort that with a better mechanism").

Pinned here:
  - the verification machine is GONE: no task state, payload or Jobs
    string carries a check; task states are Open / InProgress / Done /
    Cancelled plus the stuck flag, and old databases migrate honestly;
  - Jobs is per-seat: a seat sees its own tasks (held or asked for),
    never the shared department board;
  - the buttons act: Start / Mark done / I am stuck / Cancel run
    through the endpoints the page presses, with their permissions —
    the holder works, the asker calls off, nobody else does either;
  - the Dean's oversight names the person who HOLDS each open job,
    stuck first, and her one action — Remind — lands in the holder's
    home through the proof chain (tasks) or the spine's nudge (meets);
  - a priority label exists only when the record makes work urgent.
"""
import json
import os
import tempfile
from datetime import date, timedelta

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_beta38.db")
for suffix in ("", "-wal", "-shm"):
    try:
        os.remove(_TMP + suffix)
    except FileNotFoundError:
        pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app import db, seed
from app.services import assignments as assignments_service
from app.services import meets as meets_service

DEV = {"X-ZT-Role": "developer"}
DEAN = {"X-ZT-Role": "dean"}
TEACHER = {"X-ZT-Role": "teacher"}
MENTOR = {"X-ZT-Role": "mentor"}
ASSISTANT = {"X-ZT-Role": "assistant"}
STUDENT = {"X-ZT-Role": "student"}


@pytest.fixture()
def client():
    db.reset_db()
    seed.seed_if_empty()
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def demo_client(monkeypatch):
    monkeypatch.setenv("ZT_DATASET", "demo-class")
    db.reset_db()
    seed.seed_if_empty()
    monkeypatch.delenv("ZT_DATASET", raising=False)
    with TestClient(app) as c:
        yield c


def _task(client, tid, headers=DEV):
    rows = client.get("/tasks", headers=headers).json()
    return next(t for t in rows if t["id"] == tid)


# ------------------------------------------------------------- migration

def test_old_states_migrate_honestly(client):
    with db.conn() as c:
        for tid, status in [("t-mig-1", "AwaitingApproval"),
                            ("t-mig-2", "ResolvedPendingVerification"),
                            ("t-mig-3", "Resolved"),
                            ("t-mig-4", "Blocked"),
                            ("t-mig-5", "Escalated"),
                            ("t-mig-6", "Triaged")]:
            c.execute(
                "INSERT INTO tasks VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                (tid, f"Migrated {status}", "admin", "teacher", status,
                 "normal", None, None, db.jdump({}), db.now(), db.now()))
    db.init_db()
    rows = {t["id"]: t for t in client.get("/tasks", headers=DEV).json()}
    # Waiting for a person's approval -> open, held by its owner again.
    assert rows["t-mig-1"]["status"] == "Open"
    # "Needs a check" -> open: the work was never the checker's to finish.
    assert rows["t-mig-2"]["status"] == "Open"
    # "Done & checked" -> done, plainly.
    assert rows["t-mig-3"]["status"] == "Done"
    # Blocked / escalated -> open with the stuck flag set.
    for tid, old in [("t-mig-4", "Blocked"), ("t-mig-5", "Escalated")]:
        assert rows[tid]["status"] == "Open"
        assert rows[tid]["stuck"] and rows[tid]["stuck"]["from"] == old
    assert rows["t-mig-6"]["status"] == "Open"
    # The rewrite itself is in the proof chain, counted.
    kinds = [r["payload"] for r in db.audit_list()
             if r["payload"].get("kind") == "task_states_migrated"]
    assert kinds and kinds[-1]["counts"]["Resolved"] == 1
    # And it does not happen twice.
    before = len(db.audit_list())
    db.init_db()
    assert len(db.audit_list()) == before


# ------------------------------------------------- the check is gone

def test_no_check_anywhere_in_task_or_jobs_payloads(client):
    surfaces = [
        client.get("/tasks", headers=DEV).text,
        client.get("/jobs", headers=DEAN).text,
        client.get("/jobs", headers=TEACHER).text,
        client.get("/jobs/tasks", headers=TEACHER).text,
        client.get("/jobs/tasks", headers=ASSISTANT).text,
        client.get("/jobs/oversight", headers=DEAN).text,
    ]
    for text in surfaces:
        assert "needs a check" not in text
        assert "Done & checked" not in text
        assert "ResolvedPendingVerification" not in text
        assert "AwaitingApproval" not in text
    for t in client.get("/tasks", headers=DEV).json():
        assert t["status"] in ("Open", "InProgress", "Done", "Cancelled")


# ------------------------------------------------------- per-seat jobs

def test_jobs_tasks_are_the_seats_own(client):
    teacher = client.get("/jobs/tasks", headers=TEACHER).json()["tasks"]
    assert [t["id"] for t in teacher] == ["t-001"]
    assert teacher[0]["group"] == "needs" and teacher[0]["side"] == "owner"
    assistant = client.get("/jobs/tasks", headers=ASSISTANT).json()["tasks"]
    assert {t["id"] for t in assistant} == {"t-003", "t-004", "t-005", "t-006"}
    # The Dean neither holds nor asked for the teaching/office tasks —
    # the old shared board would have shown her all of them.
    dean = client.get("/jobs/tasks", headers=DEAN).json()["tasks"]
    assert dean == []
    # A student holds none of the staff tasks.
    student = client.get("/jobs/tasks", headers=STUDENT).json()["tasks"]
    assert student == []


def test_own_task_shape_carries_consequence_and_actions(client):
    rows = client.get("/jobs/tasks", headers=ASSISTANT).json()["tasks"]
    t = next(t for t in rows if t["id"] == "t-003")
    assert t["status"] == "Open"
    assert set(t["actions"]) == {"start", "done", "stuck", "cancel"}
    assert "Start it when you begin" in t["consequence"]
    assert t["owner_name"]  # a name, resolved from the seat


# ------------------------------------------------------------ the buttons

def test_task_buttons_start_stuck_done(client):
    # Only the holder presses the working buttons.
    r = client.post("/tasks/t-003/start", headers=TEACHER)
    assert r.status_code == 403
    r = client.post("/tasks/t-003/start", headers=ASSISTANT)
    assert r.status_code == 200 and r.json()["status"] == "InProgress"
    # I am stuck: one short reason, on the task for everyone to see.
    r = client.post("/tasks/t-003/stuck",
                    json={"reason": "The marks file has not arrived."},
                    headers=ASSISTANT)
    assert r.status_code == 200
    assert r.json()["stuck"]["reason"] == "The marks file has not arrived."
    assert _task(client, "t-003")["stuck"]["by_name"]
    # Starting again clears the stuck mark.
    r = client.post("/tasks/t-003/start", headers=ASSISTANT)
    assert r.status_code == 200 and r.json()["stuck"] is None
    # Mark done: final, because the holder says so — nobody checks it.
    r = client.post("/tasks/t-003/done", headers=ASSISTANT)
    assert r.status_code == 200 and r.json()["status"] == "Done"
    assert r.json()["group"] == "done"
    r = client.post("/tasks/t-003/stuck", json={"reason": "x"},
                    headers=ASSISTANT)
    assert r.status_code == 400
    kinds = [rec["payload"].get("kind") for rec in db.audit_list()]
    assert "task_started" in kinds and "task_stuck" in kinds


def test_cancel_belongs_to_the_asker_or_the_own_list(client):
    # A plain task on the assistant's own list: she can call it off.
    r = client.post("/tasks/t-004/cancel", headers=ASSISTANT)
    assert r.status_code == 200 and r.json()["status"] == "Cancelled"
    # The teacher's task is not hers to cancel.
    r = client.post("/tasks/t-001/cancel", headers=ASSISTANT)
    assert r.status_code == 403


def _assign(dean_to_teacher=True):
    dean = meets_service.identity_for("dean")
    teacher = meets_service.identity_for("teacher", None, "CS205")
    out = assignments_service.assign(
        assigner=dean, assignee=teacher,
        title="Prepare a support plan for CS205",
        module="CS205", due_iso=None)
    return out["task"]["id"], out["job"]["id"]


def test_assignment_stuck_and_cancel_on_the_spine(client):
    task_id, job_id = _assign()
    teacher = meets_service.identity_for("teacher", None, "CS205")
    # The holder says they are stuck through the same button the page
    # presses: the flag lands on the task AND the words reach the
    # assigner as a callback.
    r = client.post(f"/tasks/{task_id}/stuck",
                    json={"reason": "The marks file is locked."},
                    headers=TEACHER)
    assert r.status_code == 200, r.text
    assert r.json()["stuck"]["reason"] == "The marks file is locked."
    dean_view = [j for j in client.get("/jobs", headers=DEAN).json()["jobs"]
                 if j["id"] == job_id][0]
    assert dean_view["plain_status"] == "Needs you"
    assert "marks file is locked" in dean_view["next_line"]
    # The holder cannot cancel work someone asked of them.
    r = client.post(f"/tasks/{task_id}/cancel", headers=TEACHER)
    assert r.status_code == 403
    # The asker can: the task is cancelled and the job closes.
    r = client.post(f"/tasks/{task_id}/cancel", headers=DEAN)
    assert r.status_code == 200 and r.json()["status"] == "Cancelled"
    job = assignments_service.get_job(job_id)
    assert job["status"] == "CANCELLED"


def test_assignment_done_through_the_task_button(client):
    task_id, job_id = _assign()
    r = client.post(f"/tasks/{task_id}/done", headers=TEACHER)
    assert r.status_code == 200 and r.json()["status"] == "Done"
    assert _task(client, task_id)["status"] == "Done"
    assert assignments_service.get_job(job_id)["status"] == "DONE"
    b = client.get("/briefing", headers=DEAN).json()
    assert any(e["kind"] == "task_done" for e in b["events"])


# ------------------------------------------------------------- oversight

def test_oversight_names_holders_and_stuck_first(demo_client):
    r = demo_client.get("/jobs/oversight", headers=TEACHER)
    assert r.status_code == 403
    items = demo_client.get("/jobs/oversight", headers=DEAN).json()["items"]
    by_id = {i["id"]: i for i in items if i["kind"] == "task"}
    # Holders are named people, never "owner: Teacher".
    assert by_id["t-demo-3"]["holder_name"] == "Anjali Mehta"
    assert by_id["t-demo-1"]["holder_name"] != "Teacher"
    assert by_id["t-demo-1"]["holder_name"]
    # Make the teacher's task stuck: it rises to the top.
    demo_client.post("/tasks/t-demo-1/stuck",
                     json={"reason": "Waiting on the marks file."},
                     headers=TEACHER)
    items = demo_client.get("/jobs/oversight", headers=DEAN).json()["items"]
    assert items[0]["id"] == "t-demo-1" and items[0]["stuck"]
    assert items[0]["stuck"]["reason"] == "Waiting on the marks file."


def test_remind_a_task_lands_in_the_holders_home(demo_client):
    r = demo_client.post("/jobs/remind", json={"kind": "task",
                                               "id": "t-demo-3"},
                         headers=TEACHER)
    assert r.status_code == 403
    r = demo_client.post("/jobs/remind", json={"kind": "task",
                                               "id": "t-demo-3"},
                         headers=DEAN)
    assert r.status_code == 200, r.text
    assert "Anjali Mehta" in r.json()["receipt"]
    b = demo_client.get("/briefing", headers=ASSISTANT).json()
    assert any("reminded you about" in line for line in b["lines"])
    # …and in nobody else's home.
    b = demo_client.get("/briefing", headers=TEACHER).json()
    assert not any("reminded you about" in line for line in b["lines"])
    # A finished task cannot be reminded about.
    demo_client.post("/tasks/t-demo-3/done", headers=ASSISTANT)
    r = demo_client.post("/jobs/remind", json={"kind": "task",
                                               "id": "t-demo-3"},
                         headers=DEAN)
    assert r.status_code == 400


def test_remind_a_meet_rides_the_spine_nudge(client):
    dean = meets_service.identity_for("dean")
    teacher = meets_service.identity_for("teacher", None, "CS205")
    meet = meets_service.create_request(
        requester=dean, target=teacher, module="CS205",
        topic="The CS205 support plan", when_words="tomorrow morning",
        day_offset=1, daypart="morning", virtual=False)
    items = client.get("/jobs/oversight", headers=DEAN).json()["items"]
    row = next(i for i in items if i["kind"] == "meet")
    assert row["holder_name"] == teacher["name"]
    assert row["can_remind"] is True
    r = client.post("/jobs/remind", json={"kind": "meet",
                                          "id": meet["id"]}, headers=DEAN)
    assert r.status_code == 200, r.text
    assert meets_service.get(meet["id"])["nudges_used"] == 1
    kinds = [rec["payload"].get("kind") for rec in db.audit_list()]
    assert "job_reminded" in kinds
    # The nudge's own bound is the channel's bound: two follow-ups,
    # then the button honestly disappears.
    client.post("/jobs/remind", json={"kind": "meet", "id": meet["id"]},
                headers=DEAN)
    items = client.get("/jobs/oversight", headers=DEAN).json()["items"]
    row = next(i for i in items if i["kind"] == "meet")
    assert row["can_remind"] is False
    r = client.post("/jobs/remind", json={"kind": "meet",
                                          "id": meet["id"]}, headers=DEAN)
    assert r.status_code == 400


# ------------------------------------------------------- priority honesty

def test_priority_label_only_when_the_record_says_urgent(client):
    # The seeded tasks all carry the stored word "high" — and none of
    # them is urgent: fresh, untouched, no near deadline. No label.
    t = _task(client, "t-001")
    assert t["priority"] == "high" and t["urgent"] is False
    # Due within 48 hours: urgent, with the reason in words.
    soon = (date.today() + timedelta(days=1)).isoformat()
    made = client.post("/tasks", json={
        "title": "Hand in the lab list", "owner_role": "teacher",
        "deadline": soon}, headers=TEACHER).json()
    assert made["urgent"] is True and made["urgent_reason"] == "due soon"
    # Untouched for more than 48 hours: urgent the other way.
    with db.conn() as c:
        c.execute("UPDATE tasks SET updated_at=? WHERE id=?",
                  ("2026-11-20T09:00:00+00:00", made["id"]))
        c.execute("UPDATE tasks SET deadline=NULL WHERE id=?",
                  (made["id"],))
    again = _task(client, made["id"])
    assert again["urgent"] is True
    assert again["urgent_reason"] == "waiting a long time"
    # Done work is never urgent.
    client.post(f"/tasks/{made['id']}/done", headers=TEACHER)
    assert _task(client, made["id"])["urgent"] is False


def test_jobs_page_payload_is_plain_json(client):
    # The whole per-seat surface serialises cleanly for every seat.
    for headers in (DEAN, TEACHER, MENTOR, ASSISTANT, STUDENT, DEV):
        out = client.get("/jobs/tasks", headers=headers).json()
        json.dumps(out)
        out = client.get("/jobs", headers=headers).json()
        json.dumps(out)
