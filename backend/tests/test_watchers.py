"""The always-on engine (owner's order, 2026-11-27).

Until now ZeroTape only reacted when someone opened the console.
These tests pin the engine that acts on its own: four sweeps over
the real record (deadlines, failing counts, date clashes, waiting
jobs), each acting only through the governed paths — mail through
the tray with all its gates, needs-you items on the task list,
home lines through the proof chain, meeting follow-ups through
the spine's own nudge. A sweep never fires twice for the same gap
(the dedupe ledger), the numbers live in settings the Dean can
change, and the master switch (ZT_WATCHERS) is real.

Hermetic like the mail suite: temp DB, provider pinned local, a
fake SMTP capture standing in for Gmail, quiet hours set off
explicitly so the suite never depends on the clock.
"""
import asyncio, os, tempfile, uuid
from datetime import date, datetime, timedelta, timezone

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_watchers.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed
from app.services import mail as mail_service
from app.services import meets as meets_service
from app.services import watchers as watchers_service

DEV = {"X-ZT-Role": "developer"}
DEAN = {"X-ZT-Role": "dean"}
TEACHER = {"X-ZT-Role": "teacher"}
STUDENT = {"X-ZT-Role": "student"}
S1 = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-001"}

ZT_ADDRESS = "zerotape@example.edu"
ZT_PASSWORD = "test-app-password"


class FakeSMTP:
    """Stands in for smtp.gmail.com — captures every message, so a
    test can prove what was sent (and what was NOT sent) with no
    real mail ever leaving the machine."""
    sent: list = []

    def __init__(self, host, port, timeout=None):
        self.host, self.port = host, port

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def starttls(self):
        pass

    def login(self, user, password):
        self.user = user

    def send_message(self, msg):
        FakeSMTP.sent.append(msg)

    def quit(self):
        pass


@pytest.fixture(autouse=True)
def _watchers_on(monkeypatch):
    monkeypatch.setenv("ZT_WATCHERS", "on")
    monkeypatch.delenv("ZT_MAIL_ADDRESS", raising=False)
    monkeypatch.delenv("ZT_MAIL_APP_PASSWORD", raising=False)


@pytest.fixture()
def client():
    db.reset_db()
    seed.seed_if_empty()
    c = TestClient(app)
    # Deterministic tray: no quiet window, a generous cap.
    c.put("/mail/settings", json={"quiet_start": 3, "quiet_end": 3,
                                  "daily_cap": 50, "kill_switch": False},
          headers=DEV)
    return c


@pytest.fixture()
def gmail(monkeypatch):
    monkeypatch.setenv("ZT_MAIL_ADDRESS", ZT_ADDRESS)
    monkeypatch.setenv("ZT_MAIL_APP_PASSWORD", ZT_PASSWORD)
    monkeypatch.setattr(mail_service.smtplib, "SMTP", FakeSMTP)
    FakeSMTP.sent = []
    return FakeSMTP


def _run(client):
    r = client.post("/watchers/run", headers=DEV)
    assert r.status_code == 200, r.text
    return r.json()


def _give_addresses():
    with db.conn() as c:
        c.execute("UPDATE people SET email = id || '@example.edu'")
        c.execute("UPDATE students SET email = id || '@example.edu'")


def _audit_kinds(kind):
    return [r for r in db.audit_list()
            if (r["payload"] or {}).get("kind") == kind]


def _log_rows():
    with db.conn() as c:
        return [dict(r) for r in
                c.execute("SELECT * FROM watcher_log").fetchall()]


def _threads():
    with db.conn() as c:
        return [dict(r) for r in
                c.execute("SELECT * FROM mail_threads").fetchall()]


def _tasks():
    with db.conn() as c:
        out = []
        for r in c.execute("SELECT * FROM tasks").fetchall():
            d = dict(r)
            d["data"] = db.jload(d["data"], {})
            out.append(d)
        return out


def _stage_failing(module, student_ids):
    """Put each named student below the pass line in a course, in
    the record the watchers read: one wrong answer each."""
    with db.conn() as c:
        for sid in student_ids:
            c.execute("INSERT INTO question_results VALUES(?,?,?,?,?,?,?)",
                      (f"qr-watch-{module}-{sid}", sid, module,
                       "Q1 — staged check", "staged topic", 0, db.now()))


def _add_deadline(sid, module, title, days_ahead, weight=20):
    due = (date.today() + timedelta(days=days_ahead)).isoformat()
    with db.conn() as c:
        cohort = c.execute("SELECT cohort FROM students WHERE id=?",
                           (sid,)).fetchone()["cohort"]
        c.execute("INSERT INTO deadlines VALUES(?,?,?,?,?,?,?)",
                  (f"d-watch-{uuid.uuid4().hex[:8]}", sid, cohort,
                   module, title, due, weight))
    return due


# ------------------------------------------------------------- settings

def test_settings_seeded_defaults_and_role_gates(client):
    r = client.get("/watchers/settings", headers=DEAN)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["settings"] == {"failing_count": 5, "deadline_hours": 48,
                                "job_wait_hours": 24}
    assert body["watchers_on"] is True
    assert client.get("/watchers/settings", headers=DEV).status_code == 200
    assert client.get("/watchers/settings", headers=TEACHER).status_code == 403
    assert client.get("/watchers/settings", headers=STUDENT).status_code == 403


def test_settings_patch_roles_range_and_effect(client):
    assert client.patch("/watchers/settings", json={"failing_count": 3},
                        headers=TEACHER).status_code == 403
    assert client.patch("/watchers/settings", json={"failing_count": 3},
                        headers=STUDENT).status_code == 403
    assert client.patch("/watchers/settings", json={"failing_count": 0},
                        headers=DEAN).status_code == 422
    r = client.patch("/watchers/settings", json={"failing_count": 3},
                     headers=DEAN)
    assert r.status_code == 200, r.text
    assert r.json()["settings"]["failing_count"] == 3
    # The changed number is the one the sweep fires on: four
    # students below the line is under the old line of five and
    # over the Dean's new line of three.
    _stage_failing("MA101", ["s-001", "s-002", "s-003", "s-004"])
    out = _run(client)
    assert any(f["kind"] == "failing" and "MA101" in f["detail"]
               for f in out["fired"])
    assert _audit_kinds("watcher_settings")


# -------------------------------------------------------- deadline sweep

def test_deadline_sweep_fires_and_dedupes(client):
    # s-002 is already below the pass line in CS102 on the seeded
    # record (the loop-bounds question is wrong); give them a
    # deadline tomorrow and the sweep must act.
    _add_deadline("s-002", "CS102", "CS102 Project", 1)
    out = _run(client)
    mine = [f for f in out["fired"]
            if f["kind"] == "deadline" and "CS102" in f["detail"]]
    assert mine, out
    keys = [r["dedupe_key"] for r in _log_rows()]
    assert any(k.startswith("deadline:CS102:CS102 Project:")
               for k in keys)
    assert _audit_kinds("watcher_deadline")
    # The teacher's needs-you item is on the task list.
    assert any(t["data"].get("watcher") == "deadline"
               and "CS102" in t["title"] for t in _tasks())
    # Both letters went through the tray: the teacher's early word
    # and the student's own warning (held or sent — the tray
    # decided; the threads prove the sweep asked).
    threads = _threads()
    assert any(t["purpose"] == "deadline_close_teacher"
               for t in threads)
    assert any(t["purpose"] == "deadline_reminder"
               and t["person_key"] == "student:s-002" for t in threads)
    # A second identical sweep fires nothing at all.
    assert _run(client)["fired"] == []
    assert len(_log_rows()) == len(keys)


# --------------------------------------------------------- failing sweep

def test_failing_sweep_fires_mail_dean_line_and_dedupes(client):
    _stage_failing("MA101", ["s-001", "s-002", "s-003",
                             "s-004", "s-005", "s-006"])
    out = _run(client)
    mine = [f for f in out["fired"]
            if f["kind"] == "failing" and "MA101" in f["detail"]]
    assert mine, out
    assert any(r["dedupe_key"] == "failing:MA101:6" for r in _log_rows())
    assert _audit_kinds("watcher_failing")
    assert any(t["purpose"] == "failing_count_teacher"
               for t in _threads())
    # The line is in the Dean's home.
    home = client.get("/briefing", headers=DEAN).json()
    assert any("MA101" in line and "below the pass line" in line
               for line in home["lines"]), home["lines"]
    # Under the line, nothing fires: CS102 has three below the line.
    assert not any(f["kind"] == "failing" and "CS102" in f["detail"]
                   for f in out["fired"])
    assert _run(client)["fired"] == []


# ----------------------------------------------------------- clash sweep

def test_clash_sweep_fires_mentor_item_student_line_and_dedupes(client):
    _add_deadline("s-001", "CS201", "CS201 Extra Lab", 1)
    _add_deadline("s-001", "MA101", "MA101 Extra Quiz", 1)
    out = _run(client)
    mine = [f for f in out["fired"] if f["kind"] == "clash"]
    assert mine, out
    assert _audit_kinds("watcher_clash")
    # The class mentor's needs-you item.
    assert any(t["data"].get("watcher") == "clash" for t in _tasks())
    # The affected student's home carries the clash line.
    home = client.get("/briefing", headers=S1).json()
    assert any("same day" in line for line in home["lines"]), home["lines"]
    # Another student's home does not.
    other = client.get("/briefing", headers={
        "X-ZT-Role": "student", "X-ZT-Student-Id": "s-005"}).json()
    assert not any("same day" in line for line in other["lines"])
    assert _run(client)["fired"] == []


# --------------------------------------------------------- job-wait sweep

def _make_waiting_meet():
    requester = meets_service.identity_for("teacher")
    target = meets_service.identity_for("dean")
    return meets_service.create_request(
        requester=requester, target=target, module="CS201",
        topic="a meeting with the Dean about CS201",
        when_words="tomorrow morning", day_offset=1,
        daypart="morning", virtual=False)


def _set_wait_age(meet_id, hours):
    """Move the current wait's start back: the last history event
    in both the meet and its job envelope, plus the envelope's
    updated_at — the timestamps the sweep reads."""
    ts = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat()
    with db.conn() as c:
        m = c.execute("SELECT history FROM meet_requests WHERE id=?",
                      (meet_id,)).fetchone()
        hist = db.jload(m["history"], [])
        if hist:
            hist[-1]["ts"] = ts
        c.execute("UPDATE meet_requests SET history=?, updated_at=? "
                  "WHERE id=?", (db.jdump(hist), ts, meet_id))
        j = c.execute("SELECT history FROM agent_jobs WHERE link_id=?",
                      (meet_id,)).fetchone()
        jhist = db.jload(j["history"], [])
        if jhist:
            jhist[-1]["ts"] = ts
        c.execute("UPDATE agent_jobs SET history=?, updated_at=? "
                  "WHERE link_id=?", (db.jdump(jhist), ts, meet_id))


def test_job_wait_nudge_then_escalation_then_dedupe(client):
    meet = _make_waiting_meet()
    _set_wait_age(meet["id"], 25)
    _run(client)
    after = meets_service.get(meet["id"])
    assert after["nudges_used"] == 1
    nudges = [r for r in _audit_kinds("watcher_job_wait")
              if r["payload"].get("step") == "nudge"]
    assert nudges
    # Still waiting, now past the second threshold since the last
    # move: the job is named in its owner's home.
    _set_wait_age(meet["id"], 49)
    _run(client)
    esc = [r for r in _audit_kinds("watcher_job_wait")
           if r["payload"].get("step") == "escalated"]
    assert esc
    home = client.get("/briefing", headers=TEACHER).json()
    assert any("Still waiting" in line for line in home["lines"]), \
        home["lines"]
    # The ladder does not repeat itself for the same wait.
    assert _run(client)["fired"] == []


def test_job_wait_respects_the_nudge_bound(client):
    meet = _make_waiting_meet()
    # Both gentle follow-ups already used: the sweep must not push
    # a third through, however long the wait.
    with db.conn() as c:
        c.execute("UPDATE meet_requests SET nudges_used=? WHERE id=?",
                  (meets_service.MAX_NUDGES, meet["id"]))
    _set_wait_age(meet["id"], 25)
    _run(client)
    assert meets_service.get(meet["id"])["nudges_used"] == \
        meets_service.MAX_NUDGES


# ------------------------------------------------------------- tray gates

def test_kill_switch_holds_watcher_mail(client, gmail):
    _give_addresses()
    _stage_failing("MA101", ["s-001", "s-002", "s-003",
                             "s-004", "s-005", "s-006"])
    client.put("/mail/settings", json={"kill_switch": True}, headers=DEAN)
    out = _run(client)
    assert any(f["kind"] == "failing" for f in out["fired"])
    # The sweep fired, the tray held: nothing was sent to anyone.
    assert FakeSMTP.sent == []
    with db.conn() as c:
        rows = c.execute("SELECT * FROM mail_outbox WHERE "
                         "purpose='failing_count_teacher'").fetchall()
    assert rows and all(r["status"] == "held" for r in rows)
    assert any("kill switch" in (r["reason"] or "") for r in rows)


def test_opt_out_holds_that_teachers_watcher_mail(client, gmail):
    _give_addresses()
    _stage_failing("MA101", ["s-001", "s-002", "s-003",
                             "s-004", "s-005", "s-006"])
    mail_service.set_opt_out("person:teacher-ma101", True, "developer")
    _run(client)
    sent_to = [str(m["To"]) for m in FakeSMTP.sent]
    assert "teacher-ma101@example.edu" not in sent_to
    with db.conn() as c:
        rows = c.execute("SELECT * FROM mail_outbox WHERE "
                         "purpose='failing_count_teacher' AND "
                         "person_key='person:teacher-ma101'").fetchall()
    assert rows and all(r["status"] == "held" for r in rows)
    assert any("asked ZeroTape not to write" in (r["reason"] or "")
               for r in rows)


# ------------------------------------------------------- switch and log

def test_watchers_off_reports_disabled_and_fires_nothing(client,
                                                          monkeypatch):
    _stage_failing("MA101", ["s-001", "s-002", "s-003",
                             "s-004", "s-005", "s-006"])
    monkeypatch.setenv("ZT_WATCHERS", "off")
    r = client.post("/watchers/run", headers=DEV)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["enabled"] is False
    assert body["fired"] == []
    assert "switched off" in body["note"]
    assert _log_rows() == []
    assert client.get("/watchers/settings",
                      headers=DEAN).json()["watchers_on"] is False
    assert watchers_service.start_scheduler() is None


def test_run_and_log_role_gates_and_plain_dean_view(client):
    assert client.post("/watchers/run", headers=TEACHER).status_code == 403
    assert client.get("/watchers/log", headers=TEACHER).status_code == 403
    assert client.get("/watchers/log", headers=STUDENT).status_code == 403
    _stage_failing("MA101", ["s-001", "s-002", "s-003",
                             "s-004", "s-005", "s-006"])
    _run(client)
    dean_log = client.get("/watchers/log", headers=DEAN).json()["log"]
    assert dean_log
    for row in dean_log:
        # The Dean's view is plain words only: no dedupe keys, no
        # machinery in the detail.
        assert "dedupe_key" not in row
        assert "hash" not in row["detail"].lower()
    dev_log = client.get("/watchers/log", headers=DEV).json()["log"]
    assert all("dedupe_key" in row for row in dev_log)


# -------------------------------------------------------------- scheduler

def test_scheduler_loop_fires_and_stops_cleanly(client, monkeypatch):
    _stage_failing("MA101", ["s-001", "s-002", "s-003",
                             "s-004", "s-005", "s-006"])
    monkeypatch.setenv("ZT_WATCH_INTERVAL_SECONDS", "0.1")

    async def scenario():
        task = watchers_service.start_scheduler()
        assert task is not None
        # Starting twice is the same loop, never a second one.
        assert watchers_service.start_scheduler() is task
        await asyncio.sleep(0.45)
        await watchers_service.stop_scheduler()
        assert task.done()
        return task

    asyncio.run(scenario())
    assert any(r["dedupe_key"] == "failing:MA101:6" for r in _log_rows())
