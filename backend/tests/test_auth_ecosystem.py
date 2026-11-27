"""The real ecosystem (2026-11-27): Google sign-in, role keys,
claims, consent, hard isolation.

The whole flow is proven with the test sign-in provider — an
in-repo double of Google's endpoints — so the REAL flow code
(login → callback → session → identity) runs end to end with no
Google credential anywhere. Gmail is the capture double from the
mail suite: a key that is "mailed" is a key a test can read, and a
key that is not mailed is provably absent.

Sign-in is switched on per test (ZT_AUTH is read live), so the
rest of the suite keeps proving the off-by-default behaviour.
"""
import os, re, tempfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_auth.db")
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

ZT_ADDRESS = "zerotape@example.edu"
ZT_PASSWORD = "test-app-password"
KEY_RE = re.compile(r"ZT-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}")


class FakeSMTP:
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
def _auth_on(monkeypatch):
    monkeypatch.setenv("ZT_AUTH", "on")
    monkeypatch.setenv("ZT_AUTH_PROVIDER", "test")
    monkeypatch.setenv("ZT_SESSION_SECRET", "test-session-secret-0123456789")
    monkeypatch.setenv("ZT_DEVELOPER_EMAILS", "dev@example.com")
    monkeypatch.setenv("ZT_CONSOLE_URL", "http://testserver")
    monkeypatch.delenv("ZT_MAIL_ADDRESS", raising=False)
    monkeypatch.delenv("ZT_MAIL_APP_PASSWORD", raising=False)


@pytest.fixture()
def client():
    db.reset_db()
    seed.seed_if_empty()
    mail_service.update_settings(
        {"quiet_start": 3, "quiet_end": 3, "daily_cap": 50,
         "kill_switch": False}, "developer")
    return TestClient(app)


@pytest.fixture()
def gmail(monkeypatch):
    monkeypatch.setenv("ZT_MAIL_ADDRESS", ZT_ADDRESS)
    monkeypatch.setenv("ZT_MAIL_APP_PASSWORD", ZT_PASSWORD)
    monkeypatch.setattr(mail_service.smtplib, "SMTP", FakeSMTP)
    FakeSMTP.sent = []
    return FakeSMTP


def _sign_in(client, monkeypatch, email, name):
    """Drive the real flow: login → the double's consent → the real
    callback. The session cookie lands in this client's jar."""
    monkeypatch.setenv("ZT_TEST_USER_EMAIL", email)
    monkeypatch.setenv("ZT_TEST_USER_NAME", name)
    r = client.get("/auth/google/login", follow_redirects=False)
    assert r.status_code == 307, r.text
    r = client.get(r.headers["location"], follow_redirects=False)
    assert r.status_code == 307, r.text
    r = client.get(r.headers["location"], follow_redirects=False)
    assert r.status_code == 307, r.text
    me = client.get("/auth/me")
    assert me.status_code == 200 and me.json()["signed_in"], me.text
    return me.json()


def _mailed_key(smtp, to):
    """The plain key inside the letter sent to `to`, or None."""
    for msg in smtp.sent:
        if str(msg["To"]) == to:
            m = KEY_RE.search(msg.get_content())
            if m:
                return m.group(0)
    return None


def _dept_world():
    """A department with a class, its mentor, a teacher, and two
    students on the roster — none of them claimed yet."""
    with db.conn() as c:
        c.execute("INSERT INTO departments VALUES(?,?,?,?)",
                  ("dept-test", "Test Department", "developer", db.now()))
        c.execute("INSERT INTO people(id,name,role,department_id) "
                  "VALUES(?,?,?,?)", ("mentor-test", "Meera Rao", "mentor", "dept-test"))
        c.execute("INSERT INTO people(id,name,role,department_id) "
                  "VALUES(?,?,?,?)", ("teacher-test", "Kabir Anand", "teacher", "dept-test"))
        c.execute("INSERT INTO classes VALUES(?,?,?,?,?)",
                  ("class-test", "dept-test", "York 2+2 — 2027", "York 2+2", "mentor-test"))
        c.execute("INSERT INTO students(id, alias, cohort, grade_drop_pct, "
                  "modules, class_id) VALUES(?,?,?,?,?,?)",
                  ("stu-a", "Aarav Shah", "York 2+2 — 2027", 0, "[]", "class-test"))
        c.execute("INSERT INTO students(id, alias, cohort, grade_drop_pct, "
                  "modules, class_id) VALUES(?,?,?,?,?,?)",
                  ("stu-b", "Bina Kaur", "York 2+2 — 2027", 0, "[]", "class-test"))


def _developer(client, monkeypatch):
    me = _sign_in(client, monkeypatch, "dev@example.com", "Dev Owner")
    assert me["roles"] == ["developer"]
    return me


def _dean_with_department(dev_client, monkeypatch, gmail):
    """Developer issues the first Dean key; the Dean signs in and
    enters it. Returns (dean_client, department_id, dean_key_id)."""
    r = dev_client.post("/keys", json={
        "roles": ["dean"], "department_name": "Centre for Testing"})
    assert r.status_code == 200, r.text
    plain = r.json()["plain_key"]
    key_id = r.json()["key"]["id"]
    dean = TestClient(app)
    _sign_in(dean, monkeypatch, "harpreet@example.com", "Harpreet Kaur")
    r = dean.post("/auth/redeem", json={"key": plain})
    assert r.status_code == 200, r.text
    return dean, r.json()["department_id"], key_id


# ---------------------------------------------------------------- the flow

def test_full_ecosystem_flow(client, monkeypatch, gmail):
    _developer(client, monkeypatch)
    dean, dept_id, _ = _dean_with_department(client, monkeypatch, gmail)
    me = dean.get("/auth/me").json()
    assert me["roles"] == ["dean"] and me["department_id"] == dept_id

    # The Dean sets up her department: a class and her people.
    r = dean.post(f"/departments/{dept_id}/classes",
                  json={"name": "York 2+2 — 2027", "pathway": "York 2+2"})
    assert r.status_code == 200, r.text
    r = dean.post(f"/departments/{dept_id}/people",
                  json={"name": "Kabir Anand", "role": "teacher"})
    assert r.status_code == 200, r.text
    dept = dean.get(f"/departments/{dept_id}").json()
    teacher = [p for p in dept["people"] if p["name"] == "Kabir Anand"][0]

    # The Dean issues the teacher's key — shown once, never listed.
    r = dean.post("/keys", json={"roles": ["teacher"],
                                 "department_id": dept_id,
                                 "person_id": teacher["id"]})
    assert r.status_code == 200, r.text
    plain = r.json()["plain_key"]
    listing = dean.get("/keys").json()["keys"]
    assert listing and all(plain not in str(k) for k in listing)

    # The teacher signs in, enters the key, and the part is live.
    teacher_client = TestClient(app)
    _sign_in(teacher_client, monkeypatch, "kabir@example.com", "Kabir Anand")
    r = teacher_client.post("/auth/redeem", json={"key": plain})
    assert r.status_code == 200, r.text
    assert "teacher" in teacher_client.get("/auth/me").json()["roles"]

    # Consent: asked once, and the first answer stands.
    r = teacher_client.post("/auth/consent", json={"channels": ["mail", "text"]})
    assert r.status_code == 200 and r.json()["channels"] == ["mail", "text"]
    r = teacher_client.post("/auth/consent", json={"channels": ["mail"]})
    assert r.json()["already_saved"] is True
    assert r.json()["channels"] == ["mail", "text"]


def test_claim_roster_match_student_gets_key_by_mail(client, monkeypatch, gmail):
    _dept_world()
    stu = TestClient(app)
    _sign_in(stu, monkeypatch, "aarav@example.com", "Aarav Shah")
    r = stu.post("/auth/claims", json={"claimed_role": "student",
                                       "class_id": "class-test"})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "verified"
    key = _mailed_key(gmail, "aarav@example.com")
    assert key, "the key letter must carry the key itself"
    r = stu.post("/auth/redeem", json={"key": key})
    assert r.status_code == 200, r.text
    assert stu.get("/auth/me").json()["roles"] == ["student"]
    with db.conn() as c:
        row = c.execute("SELECT * FROM students WHERE id='stu-a'").fetchone()
    assert row["user_id"] and row["email"] == "aarav@example.com"


def test_claim_without_match_waits_then_mentor_approves(client, monkeypatch, gmail):
    _dept_world()
    # The mentor claims first — her name is on the staff list.
    mentor = TestClient(app)
    _sign_in(mentor, monkeypatch, "meera@example.com", "Meera Rao")
    r = mentor.post("/auth/claims", json={"claimed_role": "mentor",
                                          "department_id": "dept-test"})
    assert r.json()["status"] == "verified"
    key = _mailed_key(gmail, "meera@example.com")
    assert mentor.post("/auth/redeem", json={"key": key}).status_code == 200

    # A student whose name is not on the roster: nothing is mailed,
    # and a job waits on the class mentor.
    stu = TestClient(app)
    _sign_in(stu, monkeypatch, "new@example.com", "New Person")
    gmail.sent.clear()
    r = stu.post("/auth/claims", json={"claimed_role": "student",
                                       "class_id": "class-test"})
    assert r.status_code == 200 and r.json()["status"] == "waiting"
    assert gmail.sent == []
    with db.conn() as c:
        job = c.execute("SELECT * FROM agent_jobs WHERE kind='role_claim'").fetchone()
    assert job and job["status"] == "WAITING"
    assert job["counterpart_id"] == "mentor-test"

    waiting = mentor.get("/auth/claims/waiting").json()["claims"]
    assert len(waiting) == 1
    r = mentor.post(f"/auth/claims/{waiting[0]['id']}/approve", json={})
    assert r.status_code == 200, r.text
    key = _mailed_key(gmail, "new@example.com")
    assert key, "approval must mail the key"
    r = stu.post("/auth/redeem", json={"key": key})
    assert r.status_code == 200, r.text
    assert stu.get("/auth/me").json()["roles"] == ["student"]


def test_claim_declined_mails_no_key_and_closes_the_job(client, monkeypatch, gmail):
    _dept_world()
    _developer(client, monkeypatch)
    staff = TestClient(app)
    _sign_in(staff, monkeypatch, "ghost@example.com", "Ghost Person")
    r = staff.post("/auth/claims", json={"claimed_role": "teacher",
                                         "department_id": "dept-test"})
    assert r.json()["status"] == "waiting"  # no staff match; no Dean yet → Developer
    gmail.sent.clear()
    waiting = client.get("/auth/claims/waiting").json()["claims"]
    assert len(waiting) == 1
    r = client.post(f"/auth/claims/{waiting[0]['id']}/decline",
                    json={"note": "We could not place this name on the staff list."})
    assert r.status_code == 200, r.text
    assert gmail.sent == []
    mine = staff.get("/auth/claims/mine").json()["claims"]
    assert mine[0]["status"] == "declined"
    assert "staff list" in mine[0]["note"]
    with db.conn() as c:
        job = c.execute("SELECT * FROM agent_jobs WHERE kind='role_claim'").fetchone()
    assert job["status"] == "CLOSED"


def test_claim_collision_is_never_auto_verified(client, monkeypatch, gmail):
    _dept_world()
    with db.conn() as c:
        c.execute("INSERT INTO students(id, alias, cohort, grade_drop_pct, "
                  "modules, class_id) VALUES(?,?,?,?,?,?)",
                  ("stu-c1", "Sam Patel", "York 2+2 — 2027", 0, "[]", "class-test"))
        c.execute("INSERT INTO students(id, alias, cohort, grade_drop_pct, "
                  "modules, class_id) VALUES(?,?,?,?,?,?)",
                  ("stu-c2", "Sam Patel", "York 2+2 — 2027", 0, "[]", "class-test"))
    stu = TestClient(app)
    _sign_in(stu, monkeypatch, "sam@example.com", "Sam Patel")
    r = stu.post("/auth/claims", json={"claimed_role": "student",
                                       "class_id": "class-test"})
    assert r.json()["status"] == "waiting"
    assert _mailed_key(gmail, "sam@example.com") is None


def test_claim_refusals(client, monkeypatch, gmail):
    _dept_world()
    stu = TestClient(app)
    _sign_in(stu, monkeypatch, "new@example.com", "New Person")
    r = stu.post("/auth/claims", json={"claimed_role": "student",
                                       "class_id": "class-test"})
    assert r.status_code == 200
    # A second claim while one is waiting.
    r = stu.post("/auth/claims", json={"claimed_role": "student",
                                       "class_id": "class-test"})
    assert r.status_code == 400
    # A person who already holds a part cannot claim another.
    _developer(client, monkeypatch)
    dean, dept_id, _ = _dean_with_department(client, monkeypatch, gmail)
    r = dean.post("/auth/claims", json={"claimed_role": "teacher",
                                        "department_id": dept_id})
    assert r.status_code == 400


def test_student_class_invitation_key(client, monkeypatch, gmail):
    _developer(client, monkeypatch)
    dean, dept_id, _ = _dean_with_department(client, monkeypatch, gmail)
    r = dean.post(f"/departments/{dept_id}/classes",
                  json={"name": "York 2+2 — 2027", "pathway": "York 2+2"})
    class_id = r.json()["classes"][0]["id"]
    r = dean.post("/keys", json={"roles": ["student"],
                                 "department_id": dept_id,
                                 "class_id": class_id})
    plain = r.json()["plain_key"]
    stu = TestClient(app)
    _sign_in(stu, monkeypatch, "invited@example.com", "Invited Student")
    r = stu.post("/auth/redeem", json={"key": plain})
    assert r.status_code == 200, r.text
    me = stu.get("/auth/me").json()
    assert me["roles"] == ["student"]
    assert me["student"]["class_id"] == class_id


# ---------------------------------------------------------------- key rules

def test_key_reuse_and_wrong_signin_refused(client, monkeypatch, gmail):
    _dept_world()
    stu = TestClient(app)
    _sign_in(stu, monkeypatch, "aarav@example.com", "Aarav Shah")
    stu.post("/auth/claims", json={"claimed_role": "student",
                                   "class_id": "class-test"})
    key = _mailed_key(gmail, "aarav@example.com")
    # Another sign-in cannot spend a key that was sent to Aarav.
    other = TestClient(app)
    _sign_in(other, monkeypatch, "bina@example.com", "Bina Kaur")
    r = other.post("/auth/redeem", json={"key": key})
    assert r.status_code == 400 and "different sign-in" in r.json()["detail"]
    # Aarav spends it; a second spend is refused.
    assert stu.post("/auth/redeem", json={"key": key}).status_code == 200
    third = TestClient(app)
    _sign_in(third, monkeypatch, "third@example.com", "Third Person")
    r = third.post("/auth/redeem", json={"key": key})
    assert r.status_code == 400 and "already been used" in r.json()["detail"]


def test_expired_key_refused(client, monkeypatch, gmail):
    _developer(client, monkeypatch)
    r = client.post("/keys", json={"roles": ["dean"],
                                   "department_name": "Short Lived"})
    plain = r.json()["plain_key"]
    with db.conn() as c:
        c.execute("UPDATE role_keys SET expires_at='2020-01-01T00:00:00+00:00'")
    dean = TestClient(app)
    _sign_in(dean, monkeypatch, "late@example.com", "Late Dean")
    r = dean.post("/auth/redeem", json={"key": plain})
    assert r.status_code == 400 and "run out of time" in r.json()["detail"]


def test_paused_key_holds_the_door(client, monkeypatch, gmail):
    _developer(client, monkeypatch)
    dean, dept_id, dean_key_id = _dean_with_department(client, monkeypatch, gmail)
    # Pausing the Dean's own (used) key holds her next visit at the door.
    r = client.post(f"/keys/{dean_key_id}/pause", json={})
    assert r.status_code == 200, r.text
    r = dean.get(f"/departments/{dept_id}")
    assert r.status_code == 403 and "paused" in r.json()["detail"]
    r = client.post(f"/keys/{dean_key_id}/resume", json={})
    assert r.status_code == 200
    assert dean.get(f"/departments/{dept_id}").status_code == 200
    # A paused unused key cannot be entered at all.
    r = client.post("/keys", json={"roles": ["dean"],
                                   "department_name": "Paused Dept"})
    plain, kid = r.json()["plain_key"], r.json()["key"]["id"]
    client.post(f"/keys/{kid}/pause", json={})
    late = TestClient(app)
    _sign_in(late, monkeypatch, "paused@example.com", "Paused Dean")
    r = late.post("/auth/redeem", json={"key": plain})
    assert r.status_code == 400 and "paused" in r.json()["detail"]


def test_teacher_mentor_is_one_person(client, monkeypatch, gmail):
    _dept_world()
    with db.conn() as c:  # Meera also teaches CS201.
        c.execute("INSERT OR IGNORE INTO subject_teachers VALUES(?,?)",
                  ("CS201", "mentor-test"))
    mentor = TestClient(app)
    _sign_in(mentor, monkeypatch, "meera@example.com", "Meera Rao")
    r = mentor.post("/auth/claims", json={"claimed_role": "mentor",
                                          "department_id": "dept-test"})
    assert r.json()["status"] == "verified"
    key = _mailed_key(gmail, "meera@example.com")
    assert mentor.post("/auth/redeem", json={"key": key}).status_code == 200
    roles = mentor.get("/auth/me").json()["roles"]
    assert "mentor" in roles and "teacher" in roles


def test_upgrade_grows_a_persons_parts(client, monkeypatch, gmail):
    _developer(client, monkeypatch)
    dean, dept_id, _ = _dean_with_department(client, monkeypatch, gmail)
    r = dean.post(f"/departments/{dept_id}/people",
                  json={"name": "Meera Rao", "role": "mentor"})
    person = [p for p in r.json()["people"] if p["name"] == "Meera Rao"][0]
    r = dean.post("/keys/upgrade", json={"person_id": person["id"],
                                         "add_role": "teacher"})
    assert r.status_code == 200, r.text
    assert set(r.json()["roles"]) == {"mentor", "teacher"}


# ---------------------------------------------------------------- consent

def test_student_is_never_offered_calls(client, monkeypatch, gmail):
    _dept_world()
    stu = TestClient(app)
    _sign_in(stu, monkeypatch, "aarav@example.com", "Aarav Shah")
    stu.post("/auth/claims", json={"claimed_role": "student",
                                   "class_id": "class-test"})
    key = _mailed_key(gmail, "aarav@example.com")
    stu.post("/auth/redeem", json={"key": key})
    r = stu.post("/auth/consent", json={"channels": ["mail", "call"]})
    assert r.status_code == 400 and "never called" in r.json()["detail"]


def test_consent_channels_reach_the_mail_tray(client, monkeypatch, gmail):
    _dept_world()
    with db.conn() as c:
        c.execute("INSERT INTO contact_prefs(user_id, person_key, "
                  "channels, note, created_at) VALUES(?,?,?,?,?)",
                  ("user-x", "person:teacher-test", '["text"]', None, db.now()))
    ok, reason = mail_service.check_delivery("person:teacher-test")
    assert ok is False and "email" in reason
    ok, _ = mail_service.check_delivery("person:mentor-test")
    assert ok is True  # no consent on record — the gate does not speak


# ---------------------------------------------------------------- isolation

def test_hard_isolation(client, monkeypatch, gmail):
    _dept_world()
    with db.conn() as c:
        c.execute("INSERT INTO departments VALUES(?,?,?,?)",
                  ("dept-other", "Other Department", "developer", db.now()))
    stu = TestClient(app)
    _sign_in(stu, monkeypatch, "aarav@example.com", "Aarav Shah")
    stu.post("/auth/claims", json={"claimed_role": "student",
                                   "class_id": "class-test"})
    key = _mailed_key(gmail, "aarav@example.com")
    stu.post("/auth/redeem", json={"key": key})
    # Another department is not theirs to read.
    assert stu.get("/departments/dept-other").status_code == 403
    # Another student's record is not theirs either.
    assert stu.get("/students/stu-b/transparency").status_code == 403
    # A client-sent role header is never trusted: the door still
    # sees a student, not the Dean it claims to be.
    r = stu.get("/departments/dept-test", headers={"X-ZT-Role": "dean"})
    assert r.status_code == 403

    teacher = TestClient(app)
    _sign_in(teacher, monkeypatch, "kabir@example.com", "Kabir Anand")
    teacher.post("/auth/claims", json={"claimed_role": "teacher",
                                       "department_id": "dept-test"})
    key = _mailed_key(gmail, "kabir@example.com")
    teacher.post("/auth/redeem", json={"key": key})
    assert teacher.get("/departments/dept-other").status_code == 403
    listing = teacher.get("/departments")
    assert listing.status_code in (200, 403)
    if listing.status_code == 200:
        assert [d["id"] for d in listing.json()] == ["dept-test"]


def test_the_door_itself(client, monkeypatch, gmail):
    # No sign-in: the record stays shut, the health check stays open.
    assert client.get("/jobs").status_code == 401
    assert client.get("/health").status_code == 200
    status = client.get("/auth/status").json()
    assert status["auth"] == "on" and status["signed_in"] is False
    # Developer setup is the Developer's alone.
    _developer(client, monkeypatch)
    out = client.get("/developer/setup").json()
    assert "counts" in out and out["sign_in"]["provider"] == "test"
    stu = TestClient(app)
    _sign_in(stu, monkeypatch, "aarav@example.com", "Aarav Shah")
    assert stu.get("/developer/setup").status_code in (401, 403)


def test_auth_off_keeps_the_demo_doors(client, monkeypatch):
    monkeypatch.delenv("ZT_AUTH")
    assert client.get("/auth/status").json()["auth"] == "off"
    r = client.get("/system/health", headers={"X-ZT-Role": "developer"})
    assert r.status_code == 200
