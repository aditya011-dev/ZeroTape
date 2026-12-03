"""The Communication Layer — mail on real Gmail (v2.0.0-beta.27).

beta.26 built the engine (context packs, a fresh-written letter for
every person and moment, initiators, the discipline tray, governed
replies) on an in-app mailbox. The owner rejected that surface on
2026-11-08: "nah bro not this mail, we need it to integrate with
gmail and send mails there we dont want this, its useless in here."
So beta.27 keeps the engine and changes the transport: Gmail is
THE transport — SMTP over TLS out, an IMAP poller in — configured
only through the backend's environment (address + App Password).
The in-app mailbox is gone; what remains in the app is an
oversight mirror (the tray and the threads) for the Dean, the
Dean's Assistant and the controller.

These tests pin the behaviour, not paragraphs: hermetic temp DB, a
fake SMTP capture standing in for Gmail's server (the VM has no
credentials and must never send real mail), canned raw-email
fixtures for the inbound side, the provider pinned local except
where a dispatching double stands in. Quiet hours are always set
explicitly — the default window would otherwise make the suite
depend on the clock.
"""
import os, tempfile, uuid
from datetime import datetime, timezone
from email.message import EmailMessage

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_mail.db")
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

DEV = {"X-ZT-Role": "developer"}
DEAN = {"X-ZT-Role": "dean"}
TEACHER = {"X-ZT-Role": "teacher"}
ASSISTANT = {"X-ZT-Role": "assistant"}
S1 = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-001"}
S3 = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-003"}

ZT_ADDRESS = "zerotape@example.edu"
ZT_PASSWORD = "test-only-app-password"
TEACHER_ADDR = "teacher-cs201@example.edu"
S1_ADDR = "s-001@example.edu"
S3_ADDR = "s-003@example.edu"


class FakeSMTP:
    """Stands in for smtp.gmail.com: captures every EmailMessage the
    transport hands over, so a test can assert recipient, subject,
    thread reference and body — the "sent" proof, with no real mail
    ever leaving the machine."""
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


class FakeProvider:
    """A dispatching double: for the mail writer it writes a personal
    message from the facts it was handed (so two people provably get
    different words over the same facts); for a thread reply it
    answers using the thread it can see; anything else gets a plain
    conversational line (the Centre's own paths)."""
    name = "fake_writer"
    model = "fake-1"
    last_latency_ms = 1.0
    last_tokens = 15
    last_prompt_tokens = 10
    last_completion_tokens = 5

    def __init__(self):
        self.calls = []

    def chat(self, system, user):
        self.calls.append((system, user))
        if "understanding step" in system:
            return '{"action": null}'
        if "one personal email" in system:
            if "just replied in this mail thread" in user:
                module = "CS201" if "CS201" in user else "your course"
                return ('{"subject": "Following up", "body": "Thank you '
                        f'for writing back about {module}. Following on '
                        'from my last message: the help for it is already '
                        'being arranged, and your mentor knows the shape '
                        'of it. Tell me what you need next."}')
            name = "there"
            for line in user.splitlines():
                if line.startswith("Name:"):
                    name = line.split(":", 1)[1].strip()
            fail = ""
            for line in user.splitlines():
                if "fail_out:" in line:
                    fail = line.split(":", 1)[1].strip()
            import json as _json
            return _json.dumps({
                "subject": "A personal note",
                "body": (f"Hello {name}, this is ZeroTape, the "
                         f"university's system. I am writing to you "
                         f"personally: {fail} out of 100 students are "
                         f"failing CS201, and your own place in that "
                         f"picture is why this note is yours and not "
                         f"anyone else's. Reply here and I will answer "
                         f"in context.")})
        if "open conversation" in system:
            return "Let us work that out together, one step at a time."
        if "answer voice" in system:
            return "That is answered from the record."
        return "Let us work that out together."


@pytest.fixture(autouse=True)
def _no_gmail_env(monkeypatch):
    """The suite starts unconfigured; a test opts into Gmail with
    the `gmail` fixture. (Environment only — nothing in the app or
    the database can stand in for it.)"""
    monkeypatch.delenv("ZT_MAIL_ADDRESS", raising=False)
    monkeypatch.delenv("ZT_MAIL_APP_PASSWORD", raising=False)


@pytest.fixture()
def client():
    db.reset_db()
    seed.seed_if_empty()
    c = TestClient(app)
    # Deterministic tray: no quiet window, a generous cap (the tray
    # tests set their own values on top of this).
    c.put("/mail/settings", json={"quiet_start": 3, "quiet_end": 3,
                                  "daily_cap": 50, "kill_switch": False},
          headers=DEV)
    return c


@pytest.fixture()
def gmail(monkeypatch):
    """Gmail "connected": the account + app password exist only in
    the environment, and SMTP is the capture double."""
    monkeypatch.setenv("ZT_MAIL_ADDRESS", ZT_ADDRESS)
    monkeypatch.setenv("ZT_MAIL_APP_PASSWORD", ZT_PASSWORD)
    monkeypatch.setattr(mail_service.smtplib, "SMTP", FakeSMTP)
    FakeSMTP.sent = []
    return FakeSMTP


@pytest.fixture()
def fake(monkeypatch):
    f = FakeProvider()
    monkeypatch.setattr("app.ai.provider.get_provider", lambda: f)
    return f


def _check(client):
    r = client.post("/mail/check", headers=DEV)
    assert r.status_code == 200, r.text
    return r.json()


def _give_addresses():
    """Write an address onto every person and student record (the
    seed leaves them empty; Department Setup is where a real
    department writes them)."""
    with db.conn() as c:
        c.execute("UPDATE people SET email = id || '@example.edu'")
        c.execute("UPDATE students SET email = id || '@example.edu'")


def _threads(client):
    r = client.get("/mail/threads", headers=DEAN)
    assert r.status_code == 200, r.text
    return r.json()["threads"]


def _thread(client, tid):
    r = client.get(f"/mail/threads/{tid}", headers=DEAN)
    assert r.status_code == 200, r.text
    return r.json()


def _outbox(client):
    r = client.get("/mail/outbox", headers=DEAN)
    assert r.status_code == 200, r.text
    return r.json()["outbox"]


def _zt_bodies(view):
    return [m["body"] for m in view["messages"] if m["direction"] == "out"]


def _thread_for(client, person_key, purpose):
    ts = [t for t in _threads(client)
          if t["person_key"] == person_key and t["purpose"] == purpose]
    assert ts, f"no {purpose} thread for {person_key}"
    return ts[0]


def _raw_email(frm, subject, body, in_reply_to=None, message_id=None):
    m = EmailMessage()
    m["From"] = frm
    m["To"] = ZT_ADDRESS
    m["Subject"] = subject
    m["Message-ID"] = message_id or f"<t-{uuid.uuid4().hex[:12]}@example.edu>"
    if in_reply_to:
        m["In-Reply-To"] = in_reply_to
    m.set_content(body)
    return m.as_bytes()


def _out_rfc(thread_id):
    with db.conn() as c:
        r = c.execute("SELECT rfc_message_id FROM mail_messages WHERE "
                      "thread_id=? AND direction='out' AND "
                      "rfc_message_id IS NOT NULL ORDER BY created_at "
                      "DESC LIMIT 1", (thread_id,)).fetchone()
    assert r, "the sent letter carries a Message-ID"
    return r["rfc_message_id"]


# ---------------------------------------------------------------- Gmail off

def test_gmail_not_connected_holds_everything_honestly(client):
    """No account in the environment: the engine still writes every
    letter the moment calls for, and every one of them waits in the
    tray with the plain reason — nothing pretends to be delivered,
    and the oversight mirror still shows what was written."""
    out = _check(client)
    assert out["created"] >= 5
    assert out["sent"] == 0 and out["held"] == out["created"]
    rows = _outbox(client)
    assert rows and all(r["status"] == "held" for r in rows)
    assert all("Gmail is not connected yet" in (r["reason"] or "")
               for r in rows)
    assert all(r["transport"] == "gmail" for r in rows)
    teacher = _thread_for(client, "person:teacher-cs201",
                          "course_line_teacher")
    view = _thread(client, teacher["id"])
    # beta.43.1: the letter counts students in words — CS201's real
    # count on the seed record — never a fail rate dressed as /100.
    # (One floor variant opens a sentence with the count, so the
    # check is case-insensitive.)
    assert "sixty-one of 180" in _zt_bodies(view)[0].lower()
    assert "out of 100" not in _zt_bodies(view)[0]
    assert view["messages"][0]["delivery"]["status"] == "held"
    s = client.get("/mail/settings", headers=DEAN).json()
    assert s["transport"]["gmail"]["configured"] is False
    assert s["transport"]["active"] is None
    assert "ZT_MAIL_ADDRESS" in s["transport"]["gmail"]["note"]


def test_gmail_config_comes_from_the_environment_only(client, gmail):
    """The account lives in the backend's environment, nowhere else:
    settings report it (never the password's value), and mail
    settings sent through the API cannot invent a sender."""
    s = client.get("/mail/settings", headers=DEAN).json()
    g = s["transport"]["gmail"]
    assert g["configured"] is True and g["on"] is True
    assert g["sender"] == ZT_ADDRESS
    assert g["app_password_set"] is True
    assert ZT_PASSWORD not in str(s), "the password itself is never shown"
    assert s["transport"]["active"] == "gmail"
    client.put("/mail/settings",
               json={"gmail_sender": "someone-else@example.edu"},
               headers=DEAN)
    s = client.get("/mail/settings", headers=DEAN).json()
    assert s["transport"]["gmail"]["sender"] == ZT_ADDRESS


# ---------------------------------------------------------------- sending

def test_smtp_send_is_a_real_email(client, gmail):
    """With Gmail connected and addresses written down, the CS201
    letter really goes out: right recipient, the ZeroTape account
    as sender, the thread reference in the subject, the facts in
    the body — and the tray records where it went."""
    _give_addresses()
    out = _check(client)
    assert out["sent"] == out["created"] and out["held"] == 0
    to_teacher = [m for m in FakeSMTP.sent if m["To"] == TEACHER_ADDR]
    assert to_teacher, "the teacher's letter was handed to Gmail"
    wire = to_teacher[0]
    assert ZT_ADDRESS in wire["From"] and "ZeroTape" in wire["From"]
    tid = _thread_for(client, "person:teacher-cs201",
                      "course_line_teacher")["id"]
    assert wire["Subject"].startswith("Re:") is False
    assert f"[ZT:{tid}]" in wire["Subject"]
    assert wire["Message-ID"]
    body = wire.get_content()
    assert "sixty-one of 180" in body.lower() and "CS201" in body
    assert "out of 100" not in body
    row = [r for r in _outbox(client) if r["thread_id"] == tid][0]
    assert row["status"] == "sent" and row["sent_to"] == TEACHER_ADDR
    assert row["transport"] == "gmail"
    with db.conn() as c:
        m = c.execute("SELECT * FROM mail_messages WHERE thread_id=? "
                      "AND direction='out'", (tid,)).fetchone()
    assert m["transport"] == "gmail" and m["rfc_message_id"]


def test_no_address_holds_with_its_reason(client, gmail):
    """A person with no address written down is never guessed at:
    the letter waits with the plain reason, and writing the address
    down (Department Setup) releases it."""
    out = _check(client)
    assert out["sent"] == 0 and out["held"] == out["created"]
    rows = _outbox(client)
    assert all("No email address for this person yet" in (r["reason"] or "")
               for r in rows)
    assert FakeSMTP.sent == []
    dept = client.get("/departments/dept-1", headers=DEAN).json()
    teacher = [p for p in dept["people"]
               if p["id"] == "teacher-cs201"][0]
    assert teacher["email"] is None
    r = client.patch("/departments/dept-1/people/teacher-cs201",
                     json={"email": TEACHER_ADDR}, headers=DEAN)
    assert r.status_code == 200, r.text
    rows = [r for r in _outbox(client)
            if r["person_key"] == "person:teacher-cs201"]
    assert rows and all(r["status"] == "sent" for r in rows)
    assert [m["To"] for m in FakeSMTP.sent] == [TEACHER_ADDR] * len(rows)


def test_test_redirect_sends_everything_to_one_inbox(client, gmail):
    """The testing convenience, honestly labelled: with "send all
    test mail to" set, every letter goes to that one inbox — with
    the intended person named at the top of the message — and the
    tray records the redirect as where it was sent."""
    client.put("/mail/settings",
               json={"test_redirect": "owner@example.edu"}, headers=DEAN)
    out = _check(client)
    assert out["sent"] == out["created"] and out["held"] == 0
    assert FakeSMTP.sent, "mail went out"
    assert all(m["To"] == "owner@example.edu" for m in FakeSMTP.sent)
    teacher_mail = [m for m in FakeSMTP.sent
                    if "Teacher of CS201" in m.get_content()]
    assert teacher_mail
    assert "[Test mail" in teacher_mail[0].get_content()
    rows = _outbox(client)
    assert all(r["sent_to"] == "owner@example.edu" for r in rows)
    s = client.get("/mail/settings", headers=DEAN).json()
    assert s["test_redirect"] == "owner@example.edu"
    # clearing it returns delivery to real addresses (none written
    # down here, so new mail holds again with the address reason)
    client.put("/mail/settings", json={"test_redirect": ""}, headers=DEAN)
    res = mail_service.compose_and_send(
        "person:teacher-cs201", "course_health", "redirect:off",
        {"module": "CS201"})
    assert res["status"] == "held"
    assert "No email address" in res["reason"]


def test_initiated_texts_differ_per_person_with_same_facts(fake, client,
                                                           gmail):
    _give_addresses()
    _check(client)
    bodies = {}
    for key, who in (("student:s-001", "Student A"),
                     ("student:s-003", "Student C")):
        t = _thread_for(client, key, "course_line_student")
        view = _thread(client, t["id"])
        bodies[who] = _zt_bodies(view)[0]
        assert view["messages"][0]["writer"] == "ai"
        assert view["messages"][0]["transport"] == "gmail"
    assert bodies["Student A"] != bodies["Student C"]
    assert "34" in bodies["Student A"] and "34" in bodies["Student C"]
    wires = [m for m in FakeSMTP.sent
             if m["To"] in (S1_ADDR, S3_ADDR)]
    assert len(wires) >= 2, "both students' letters really went out"


def test_floor_writer_is_honest_and_still_personal(client, gmail):
    _give_addresses()
    _check(client)
    t = _thread_for(client, "student:s-003", "course_line_student")
    view = _thread(client, t["id"])
    msg = view["messages"][0]
    assert msg["writer"] == "floor"  # the built-in wording wrote it, and says so
    assert "Student C" in msg["body"] and "CS201" in msg["body"]
    assert msg["transport"] == "gmail"
    assert msg["delivery"]["status"] == "sent"


def test_decision_and_deadline_and_evidence_letters(client, gmail):
    _give_addresses()
    client.post("/demo/trigger/failing-module", headers=DEV)
    _check(client)
    t = _thread_for(client, "person:teacher-cs201",
                    "decision_settled")
    assert "settled" in _zt_bodies(_thread(client, t["id"]))[0]
    t = _thread_for(client, "student:s-003", "deadline_reminder")
    assert "CS201 Assignment 3" in _zt_bodies(_thread(client, t["id"]))[0]
    t = _thread_for(client, "person:teacher-cs201", "evidence_flag")
    body = _zt_bodies(_thread(client, t["id"]))[0].lower()
    assert "look" in body
    for banned in ("cheat", "guilty", "copied the", "plagiar"):
        assert banned not in body


# ---------------------------------------------------------------- the tray

def test_kill_switch_holds_everything_with_its_reason(client, gmail):
    _give_addresses()
    client.put("/mail/settings", json={"kill_switch": True}, headers=DEAN)
    out = _check(client)
    assert out["sent"] == 0 and out["held"] > 0
    rows = _outbox(client)
    assert rows and all(r["status"] == "held" for r in rows)
    assert all("kill switch" in (r["reason"] or "") for r in rows)
    assert FakeSMTP.sent == [], "the switch means nothing leaves at all"
    client.put("/mail/settings", json={"kill_switch": False}, headers=DEAN)
    rows = _outbox(client)
    assert all(r["status"] == "sent" for r in rows), "lifting the switch delivers"
    assert FakeSMTP.sent


def test_quiet_hours_hold_then_release(client, gmail):
    _give_addresses()
    hour = datetime.now(timezone.utc).hour
    client.put("/mail/settings",
               json={"quiet_start": hour, "quiet_end": (hour + 2) % 24},
               headers=DEAN)
    out = _check(client)
    assert out["sent"] == 0 and out["held"] > 0
    assert all("quiet hours" in (r["reason"] or "") for r in _outbox(client))
    client.put("/mail/settings", json={"quiet_start": 3, "quiet_end": 3},
               headers=DEAN)
    assert all(r["status"] == "sent" for r in _outbox(client))


def test_daily_cap_holds_the_extra_message(client, gmail):
    _give_addresses()
    client.put("/mail/settings", json={"daily_cap": 1}, headers=DEAN)
    _check(client)
    rows = [r for r in _outbox(client)
            if r["person"] == "Teacher of CS201"]
    statuses = sorted((r["purpose"], r["status"]) for r in rows)
    assert ("course_line_teacher", "sent") in statuses
    held = [r for r in rows if r["status"] == "held"]
    assert held and all("daily limit" in (r["reason"] or "") for r in held)


def test_opt_out_holds_only_that_person(client, gmail):
    _give_addresses()
    r = client.post("/mail/opt-out", json={"on": True}, headers=S3)
    assert r.status_code == 200, r.text
    _check(client)
    rows3 = [r for r in _outbox(client) if r["person"] == "Student C"]
    assert rows3 and all(r["status"] == "held" for r in rows3)
    assert all("not to write" in (r["reason"] or "") for r in rows3)
    rows1 = [r for r in _outbox(client) if r["person"] == "Student A"]
    assert rows1 and all(r["status"] == "sent" for r in rows1)
    client.post("/mail/opt-out", json={"on": False}, headers=S3)
    rows3 = [r for r in _outbox(client) if r["person"] == "Student C"]
    assert all(r["status"] == "sent" for r in rows3)


def test_settings_and_mirror_are_oversight_only(client):
    assert client.get("/mail/settings", headers=S3).status_code == 403
    assert client.get("/mail/outbox", headers=S3).status_code == 403
    assert client.post("/mail/check", headers=S3).status_code == 403
    assert client.get("/mail/threads", headers=S3).status_code == 403
    assert client.get("/mail/threads", headers=TEACHER).status_code == 403
    assert client.post("/mail/inbox/check", headers=S3).status_code == 403


def test_the_in_app_mailbox_is_gone(client, gmail):
    """People live in Gmail now: there is no per-person inbox, no
    in-app reply box, no unread knock — for any role."""
    _give_addresses()
    _check(client)
    tid = _threads(client)[0]["id"]
    assert client.post(f"/mail/threads/{tid}/reply",
                       json={"text": "hello"}, headers=DEAN).status_code == 404
    assert client.get("/mail/unread", headers=S1).status_code == 404
    view = _thread(client, tid)
    assert view["messages"], "the oversight mirror still shows the thread"
    assert all("delivery" in m for m in view["messages"]
               if m["direction"] == "out")


# ---------------------------------------------------------------- addresses

def test_addresses_are_written_in_department_setup(client, gmail):
    dept = client.get("/departments/dept-1", headers=DEAN).json()
    assert all("email" in p for p in dept["people"])
    assert all(p["email"] is None for p in dept["people"]), \
        "the seed writes nobody's address down"
    url = "/departments/dept-1/people/teacher-cs201"
    assert client.patch(url, json={"email": TEACHER_ADDR},
                        headers=TEACHER).status_code == 403
    assert client.patch(url, json={"email": "not-an-address"},
                        headers=DEAN).status_code == 422
    r = client.patch(url, json={"email": TEACHER_ADDR}, headers=DEAN)
    assert r.status_code == 200, r.text
    teacher = [p for p in r.json()["people"]
               if p["id"] == "teacher-cs201"][0]
    assert teacher["email"] == TEACHER_ADDR
    # students too
    r = client.patch("/students/s-001/email", json={"email": S1_ADDR},
                     headers=DEAN)
    assert r.status_code == 200, r.text
    students = client.get("/students", headers=DEAN).json()
    s1 = [s for s in students
          if (s.get("id") or s.get("student_id")) == "s-001"][0]
    assert s1["email"] == S1_ADDR
    # and a person added with an address keeps it
    r = client.post("/departments/dept-1/people",
                    json={"name": "New Teacher", "role": "teacher",
                          "email": "new.teacher@example.edu"},
                    headers=DEAN)
    assert r.status_code == 200, r.text
    new = [p for p in r.json()["people"] if p["name"] == "New Teacher"][0]
    assert new["email"] == "new.teacher@example.edu"


# ---------------------------------------------------------------- inbound

def test_inbound_reply_matches_by_headers_and_is_answered(client, gmail):
    """A plain Gmail reply comes home: matched to its thread by the
    Message-ID it answers, recorded once, answered in context, and
    the answer itself goes out by email on the same thread."""
    _give_addresses()
    _check(client)
    t = _thread_for(client, "person:teacher-cs201",
                    "course_line_teacher")
    raw = _raw_email(TEACHER_ADDR, "Re: A note about CS201",
                     "Thank you. What is the failing line for our "
                     "course, and how far over it are we?",
                     in_reply_to=_out_rfc(t["id"]))
    res = mail_service.ingest_email(raw, gmail_id="uid:501")
    assert res["status"] == "recorded" and res["thread_id"] == t["id"]
    before = len(FakeSMTP.sent)
    out = mail_service.process_pending_inbound()
    assert out["answered"] == 1
    assert len(FakeSMTP.sent) == before + 1, "the answer went out by email"
    answer = FakeSMTP.sent[-1]
    assert answer["To"] == TEACHER_ADDR
    assert f"[ZT:{t['id']}]" in answer["Subject"]
    view = _thread(client, t["id"])
    directions = [m["direction"] for m in view["messages"]]
    assert directions == ["out", "in", "out"]
    assert view["messages"][1]["transport"] == "gmail"
    # the same email arriving again is never answered twice
    assert mail_service.ingest_email(raw, gmail_id="uid:501")["status"] \
        == "duplicate"
    assert mail_service.process_pending_inbound()["answered"] == 0
    view = _thread(client, t["id"])
    assert len(view["messages"]) == 3
    kinds = [rec["payload"]["kind"] for rec in db.audit_list()]
    assert "mail_received" in kinds
    ok, _broken = db.audit_verify()
    assert ok is True


def test_inbound_reply_matches_by_subject_reference(client, gmail):
    """Headers stripped? The [ZT:…] reference in the subject still
    brings the reply home to the right thread."""
    _give_addresses()
    _check(client)
    t = _thread_for(client, "student:s-001", "course_line_student")
    raw = _raw_email(S1_ADDR, f"Re: A personal note [ZT:{t['id']}]",
                     "what is this about?")
    res = mail_service.ingest_email(raw, gmail_id="uid:601")
    assert res["status"] == "recorded" and res["thread_id"] == t["id"]
    assert mail_service.process_pending_inbound()["answered"] == 1
    answer = FakeSMTP.sent[-1]
    assert answer["To"] == S1_ADDR
    assert f"[ZT:{t['id']}]" in answer["Subject"]


def test_inbound_teacher_action_walks_the_governed_path(client, gmail):
    """An action asked for by email is not done by email: it walks
    the Centre's governed path with the teacher's own authority —
    a confirmation goes out first, and only the teacher's "yes"
    reply carries it out."""
    _give_addresses()
    _check(client)
    t = _thread_for(client, "person:teacher-cs201",
                    "course_line_teacher")
    before = client.get("/deadlines", headers=DEAN).json()
    raw = _raw_email(TEACHER_ADDR, "Re: CS201",
                     "give s-003 3 more days for CS201 Assignment 3",
                     in_reply_to=_out_rfc(t["id"]))
    assert mail_service.ingest_email(raw, gmail_id="uid:701")["status"] \
        == "recorded"
    mail_service.process_pending_inbound()
    view = _thread(client, t["id"])
    executed = "Done" in _zt_bodies(view)[-1]
    if view["has_pending"]:
        ask = FakeSMTP.sent[-1]
        assert ask["To"] == TEACHER_ADDR
        assert "Reply yes" in ask.get_content()
        yes = _raw_email(TEACHER_ADDR, "Re: CS201", "yes",
                         in_reply_to=ask["Message-ID"])
        assert mail_service.ingest_email(yes, gmail_id="uid:702")["status"] \
            == "recorded"
        mail_service.process_pending_inbound()
        view = _thread(client, t["id"])
        assert view["has_pending"] is False
        assert "Done" in _zt_bodies(view)[-1]
        executed = True
    after = client.get("/deadlines", headers=DEAN).json()
    if executed:
        assert before != after, "the governed action really happened"
    else:
        # clarified or answered without executing — the ask was still
        # answered by email, and nothing moved without authority
        assert FakeSMTP.sent[-1]["To"] == TEACHER_ADDR
        assert before == after


def test_inbound_student_out_of_authority_is_refused_by_email(client,
                                                              gmail):
    """A student asking ZeroTape to move their own deadline gets the
    honest refusal by email — the real path named, nothing moved."""
    _give_addresses()
    _check(client)
    before = client.get("/deadlines", headers=DEAN).json()
    raw = _raw_email(S3_ADDR, "my deadline",
                     "just move my CS201 deadline to next week "
                     "yourself, no need to ask anyone")
    assert mail_service.ingest_email(raw, gmail_id="uid:801")["status"] \
        == "recorded"
    mail_service.process_pending_inbound()
    answer = FakeSMTP.sent[-1]
    assert answer["To"] == S3_ADDR
    assert "teacher" in answer.get_content().lower()
    after = client.get("/deadlines", headers=DEAN).json()
    assert before == after, "nothing moved behind the refusal"


def test_kill_switch_pauses_inbound_answers(client, gmail):
    """With the switch on, a reply is still recorded on its thread —
    but no answer is composed or sent until the switch lifts."""
    _give_addresses()
    _check(client)
    t = _thread_for(client, "person:teacher-cs201",
                    "course_line_teacher")
    client.put("/mail/settings", json={"kill_switch": True}, headers=DEAN)
    raw = _raw_email(TEACHER_ADDR, "Re: CS201", "tell me more",
                     in_reply_to=_out_rfc(t["id"]))
    assert mail_service.ingest_email(raw, gmail_id="uid:901")["status"] \
        == "recorded"
    out = mail_service.process_pending_inbound()
    assert out["paused"] is True and out["answered"] == 0
    sent_before = len(FakeSMTP.sent)
    view = _thread(client, t["id"])
    assert [m["direction"] for m in view["messages"]] == ["out", "in"]
    client.put("/mail/settings", json={"kill_switch": False}, headers=DEAN)
    assert len(FakeSMTP.sent) > sent_before, \
        "lifting the switch answers what waited"
    view = _thread(client, t["id"])
    assert view["messages"][-1]["direction"] == "out"


def test_unknown_sender_is_recorded_as_ignored_never_answered(client,
                                                              gmail):
    raw = _raw_email("stranger@nowhere.example", "hello",
                     "I am not in your system at all.")
    res = mail_service.ingest_email(raw, gmail_id="uid:999")
    assert res["status"] == "ignored"
    assert mail_service.process_pending_inbound()["answered"] == 0
    assert FakeSMTP.sent == []
    assert _threads(client) == []


def test_stop_by_email_opts_the_person_out(client, gmail):
    """One word — "stop" — and ZeroTape never writes to that person
    again. The confirmation itself is held by the tray, because the
    person has just opted out."""
    _give_addresses()
    _check(client)
    t = _thread_for(client, "student:s-003", "course_line_student")
    raw = _raw_email(S3_ADDR, "Re: stop", "STOP",
                     in_reply_to=_out_rfc(t["id"]))
    assert mail_service.ingest_email(raw, gmail_id="uid:1001")["status"] \
        == "recorded"
    mail_service.process_pending_inbound()
    assert "student:s-003" in mail_service.opted_out_keys()
    rows = [r for r in _outbox(client)
            if r["person_key"] == "student:s-003"
            and r["purpose"] == "reply"]
    assert rows and rows[0]["status"] == "held"
    assert "not to write" in (rows[0]["reason"] or "")


def test_inbox_check_unconfigured_is_an_honest_no_op(client):
    r = client.post("/mail/inbox/check", headers=DEAN)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["configured"] is False and out["answered"] == 0
    assert "not connected" in out["note"]


def test_inbox_check_endpoint_and_poller_safety(client, gmail,
                                                monkeypatch):
    """The manual check runs one poll: a fetch failure is reported,
    never raised; a fetched reply is recorded and answered."""
    def boom():
        raise RuntimeError("imap is down")

    monkeypatch.setattr(mail_service, "_imap_fetch_new", boom)
    r = client.post("/mail/inbox/check", headers=DEAN)
    assert r.status_code == 200, r.text
    assert "imap is down" in r.json()["error"]

    _give_addresses()
    _check(client)
    t = _thread_for(client, "person:teacher-cs201",
                    "course_line_teacher")
    raw = _raw_email(TEACHER_ADDR, "Re: CS201", "tell me more",
                     in_reply_to=_out_rfc(t["id"]))

    def fetch():
        res = mail_service.ingest_email(raw, gmail_id="uid:1101")
        return [{"gmail_id": "uid:1101", "raw": raw,
                 "thread_id": res.get("thread_id")}]

    monkeypatch.setattr(mail_service, "_imap_fetch_new", fetch)
    r = client.post("/mail/inbox/check", headers=DEAN)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["new"] == 1 and out["answered"] == 1
    assert FakeSMTP.sent[-1]["To"] == TEACHER_ADDR
