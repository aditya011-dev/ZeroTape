"""D2L (Brightspace) connection — connect flow, sync, scoping
(2026-11-27). The in-repo Valence double (services/d2l_fake)
serves the routes; no network is touched. House rules: the test
database and the local provider are pinned before the app is
imported, and the suite runs serially."""
import os, tempfile
os.environ["ZT_DB_PATH"] = os.path.join(
    tempfile.mkdtemp(prefix="zt-d2l-"), "d2l.db")
os.environ["ZT_AI_PROVIDER"] = "local"
os.environ["ZT_AUTH"] = "off"
import time
import pytest
from fastapi.testclient import TestClient
from app import db, seed
from app.main import app
from app.services import d2l as d2l_service
from app.services import d2l_fake
from app.services import watchers as watchers_service

client = TestClient(app)
TEACHER = {"X-ZT-Role": "teacher"}
STUDENT = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-001"}

D2L_ENV = {
    "ZT_D2L_BASE_URL": "https://d2l.example.edu",
    "ZT_D2L_CLIENT_ID": "zt-test-client",
    "ZT_D2L_CLIENT_SECRET": "zt-test-secret",
    "ZT_D2L_REDIRECT_URI": "http://testserver/d2l/callback",
    "ZT_D2L_FAKE": "on",
}


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    db.reset_db(); seed.seed_if_empty()
    for k, v in D2L_ENV.items():
        monkeypatch.setenv(k, v)
    d2l_fake.reset_dataset()
    with db.conn() as c:
        # The fake's class list carries these addresses; matching
        # by email is the first way a D2L person becomes a student.
        for sid, email in (("s-001", "student.a@example.edu"),
                           ("s-002", "student.b@example.edu"),
                           ("s-003", "student.c@example.edu")):
            c.execute("UPDATE students SET email=? WHERE id=?",
                      (email, sid))
    yield


def _connect(headers, code):
    url = client.get("/d2l/connect-url", headers=headers).json()
    assert url["configured"] is True
    state = url["authorize_url"].split("state=")[1]
    r = client.get(f"/d2l/callback?code={code}&state={state}",
                   follow_redirects=False)
    assert r.status_code in (200, 307)
    return r


# ------------------------------------------------------------- honesty first

def test_unconfigured_state_is_honest(monkeypatch):
    for k in D2L_ENV:
        monkeypatch.delenv(k, raising=False)
    st = client.get("/d2l/status", headers=TEACHER).json()
    assert st["configured"] is False and st["connected"] is False
    assert "not connected yet" in st["message"]
    r = client.post("/d2l/sync", headers=TEACHER)
    assert r.status_code == 503
    assert "not connected yet" in r.json()["detail"]
    r = client.get("/d2l/connect", headers=TEACHER)
    assert r.status_code == 200  # a state, not a redirect into the void
    assert r.json()["configured"] is False


# ------------------------------------------------------------- connect flow

def test_connect_flow_stores_tokens_for_the_person():
    _connect(TEACHER, "fake-teacher")
    st = client.get("/d2l/status", headers=TEACHER).json()
    assert st["connected"] is True
    assert st["connected_as"] == "Teacher One"
    row = d2l_service.token_row("role:teacher")
    assert row is not None and row["access_token"] == "fake-access-teacher"
    assert row["refresh_token"] == "fake-refresh-teacher"
    # A different seat is not connected by the teacher's sign-in.
    other = client.get("/d2l/status", headers=STUDENT).json()
    assert other["connected"] is False


def test_bad_callback_state_is_refused_plainly():
    r = client.get("/d2l/callback?code=fake-teacher&state=nope")
    assert r.status_code == 400
    assert "try connecting again" in r.json()["detail"]


def test_disconnect_drops_the_tokens():
    _connect(TEACHER, "fake-teacher")
    client.post("/d2l/disconnect", headers=TEACHER)
    st = client.get("/d2l/status", headers=TEACHER).json()
    assert st["connected"] is False
    assert d2l_service.token_row("role:teacher") is None


# ------------------------------------------------------------- sync: courses
# and deadlines

def test_teacher_sync_links_creates_and_writes_deadlines():
    _connect(TEACHER, "fake-teacher")
    before = client.get("/modules").json()
    seed_deadlines = client.get(
        "/deadlines", headers={"X-ZT-Role": "developer"}).json()
    report = client.post("/d2l/sync", headers=TEACHER).json()
    assert report["courses_linked"] == 2
    assert report["courses_created"] == 1  # D2L101; CS201 already exists
    ids = {m["id"] for m in client.get("/modules").json()}
    assert "D2L101" in ids and len(ids) == len(before) + 1
    with db.conn() as c:
        links = {r["org_unit_id"]: r["module_id"] for r in
                 c.execute("SELECT * FROM d2l_links").fetchall()}
        assert links == {"6601": "CS201", "6602": "D2L101"}
        d2l_deadlines = c.execute(
            "SELECT * FROM deadlines WHERE id LIKE 'd2l-%'").fetchall()
        assert d2l_deadlines, "folder due dates became deadlines"
        assert all(r["due_date"] == "2026-12-05" for r in d2l_deadlines)
        assert all(r["module"] == "CS201" for r in d2l_deadlines)
    after = client.get(
        "/deadlines", headers={"X-ZT-Role": "developer"}).json()
    seed_ids = {d["id"] for d in seed_deadlines}
    assert seed_ids <= {d["id"] for d in after}
    # The proof chain holds the sync.
    with db.conn() as c:
        payloads = [db.jload(r["payload"], {}) or {} for r in
                    c.execute("SELECT payload FROM audit").fetchall()]
    assert sum(1 for p in payloads if p.get("kind") == "d2l_sync") == 1


def test_resync_is_idempotent_and_updates_only_d2l_rows():
    _connect(TEACHER, "fake-teacher")
    client.post("/d2l/sync", headers=TEACHER)
    with db.conn() as c:
        first = {r["id"]: dict(r) for r in
                 c.execute("SELECT * FROM deadlines").fetchall()}
    client.post("/d2l/sync", headers=TEACHER)
    with db.conn() as c:
        second = {r["id"]: dict(r) for r in
                  c.execute("SELECT * FROM deadlines").fetchall()}
    assert first == second  # nothing moved at all
    # D2L moves the due date: only the D2L rows follow.
    d2l_fake.DATASET["folders"]["6601"][0]["DueDate"] = \
        "2026-12-07T23:59:00.000Z"
    client.post("/d2l/sync", headers=TEACHER)
    with db.conn() as c:
        third = {r["id"]: dict(r) for r in
                 c.execute("SELECT * FROM deadlines").fetchall()}
    assert len(third) == len(first)
    for did, row in third.items():
        if did.startswith("d2l-"):
            assert row["due_date"] == "2026-12-07"
        else:
            assert row == first[did]  # seed/manual rows byte-untouched


# ------------------------------------------------------------- sync:
# submissions and evidence

def test_submissions_download_and_evidence_attaches():
    _connect(TEACHER, "fake-teacher")
    report = client.post("/d2l/sync", headers=TEACHER).json()
    assert report["submissions_saved"] == 3
    assert report["files_unreadable"] == 1  # the .pdf
    assert report["evidence_flagged_pairs"] >= 1  # the identical pair
    with db.conn() as c:
        recs = [dict(r) for r in c.execute(
            "SELECT * FROM d2l_submissions").fetchall()]
    assert {r["file_name"] for r in recs} == {"solve.py", "notes.pdf"}
    py = [r for r in recs if r["file_name"] == "solve.py"]
    assert len(py) == 2
    assert all(r["readable"] == 1 for r in py)
    assert all(r["student_id"] in ("s-001", "s-002") for r in py)
    ev = db.jload(py[0]["evidence"])
    assert ev and ev["pairs_flagged"] >= 1
    assert "evidence for human review only" in ev["disclaimer"]
    assert open(py[0]["file_path"], "rb").read() == \
        d2l_fake.CODE_A.encode()
    pdf = [r for r in recs if r["file_name"] == "notes.pdf"][0]
    assert pdf["readable"] == 0 and pdf["evidence"] is None


# ------------------------------------------------------------- sync: marks
# and scoping

def test_marks_sync_and_the_failing_count_reads_them():
    _connect(TEACHER, "fake-teacher")
    client.post("/d2l/sync", headers=TEACHER)
    with db.conn() as c:
        rows = c.execute("SELECT * FROM d2l_marks WHERE module_id='D2L101'"
                         ).fetchall()
        assert {r["student_id"] for r in rows} == {"s-001", "s-002", "s-003"}
        mine = [r for r in rows if r["student_id"] == "s-003"]
        assert mine and mine[0]["pct"] == pytest.approx(0.2)
    # s-003 has no per-question record in D2L101 — the D2L marks
    # record is what the watcher reads, and it says failing.
    assert watchers_service.failing_count("D2L101") == 1
    assert watchers_service._below_line("s-003", "D2L101") is True
    assert watchers_service._below_line("s-001", "D2L101") is False


def test_student_sync_sees_only_their_own_world():
    _connect(STUDENT, "fake-student")
    client.post("/d2l/sync", headers=STUDENT)
    with db.conn() as c:
        marks = c.execute("SELECT * FROM d2l_marks").fetchall()
        assert marks and all(r["student_id"] == "s-001" for r in marks)
        subs = c.execute("SELECT * FROM d2l_submissions").fetchall()
        assert {r["d2l_submission_id"] for r in subs} == {"9001", "9003"}
        # their own deadlines only
        mine = c.execute("SELECT * FROM deadlines WHERE id LIKE 'd2l-%'"
                         ).fetchall()
        assert mine and all(r["student_id"] == "s-001" for r in mine)


# ------------------------------------------------------------- tokens:
# refresh and refusal surfaces

def test_expired_token_refreshes_on_demand():
    with db.conn() as c:
        c.execute("INSERT INTO d2l_tokens VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                  ("role:teacher", None, None, "stale-token",
                   "fake-refresh-teacher", time.time() - 10,
                   d2l_service.SCOPES, db.now(), db.now(), None, None))
    report = client.post("/d2l/sync", headers=TEACHER)
    assert report.status_code == 200
    row = d2l_service.token_row("role:teacher")
    assert row["access_token"] == "fake-access-teacher-fresh"  # refreshed
    assert row["d2l_name"] == "Teacher One"


def test_revoked_token_surfaces_in_plain_words():
    d2l_fake.DATASET["revoked"].add("fake-refresh-teacher")
    with db.conn() as c:
        c.execute("INSERT INTO d2l_tokens VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                  ("role:teacher", None, None, "stale-token",
                   "fake-refresh-teacher", time.time() - 10,
                   d2l_service.SCOPES, db.now(), db.now(), None, None))
    r = client.post("/d2l/sync", headers=TEACHER)
    assert r.status_code == 502
    detail = r.json()["detail"]
    assert "D2L" in detail
    assert "invalid_grant" not in detail and "revoked" not in detail


# ------------------------------------------------------------- the CSV bridge

def test_csv_marks_import_reads_d2ls_own_export_shape():
    csv_text = (
        "OrgDefinedId,Username,First Name,Last Name,Email,"
        "Assignment 1 Points Grade <MaxPoints: 10>,"
        "Quiz 1 Points Grade <MaxPoints: 20>\n"
        "2610994001,sa,Student,A,student.a@example.edu,4,18\n"
        "2610994002,sb,Student,B,student.b@example.edu,9,8\n")
    r = client.post("/d2l/import-marks",
                    headers={**TEACHER, "Content-Type": "text/csv"},
                    content=csv_text)
    assert r.status_code == 200
    assert r.json()["marks_written"] == 4
    with db.conn() as c:
        rows = c.execute("SELECT * FROM d2l_marks WHERE org_unit_id='csv'"
                         ).fetchall()
        assert {r_["student_id"] for r_ in rows} == {"s-001", "s-002"}
    bad = client.post("/d2l/import-marks",
                      headers={**TEACHER, "Content-Type": "text/csv"},
                      content="a,b\n1,2\n")
    assert bad.status_code == 422
