"""beta.45 — the visibility law: every seat receives ONLY its own
world, shaped on the backend. The owner's words: "a teacher viewing
console, she only sees her/his department or maybe classes, not
other course classes, and students obviously their classes, not
every class."

Pinned on the demo-class dataset, where the seats are known people:
- the teacher seat is Dr Preeti Sharma, who teaches SCM only — her
  payloads hold SCM and nothing else: not the other four courses,
  not their deadlines, not their cases, not their clusters;
- the mentor seat is Dr Priya Sadana — Python (she teaches it) plus
  her mentored class's full picture, which in this class is all
  five subjects;
- the student seat is Aditya Sharma (s-001) — his own class's five
  courses, which are his;
- the Dean spans the department, as she should;
- a teacher asking the record about another teacher's course gets
  the honest not-your-course answer, never the data.
"""
import os, tempfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_beta45.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed
from app.services import ask as ask_service

DEAN = {"X-ZT-Role": "dean"}
TEACHER = {"X-ZT-Role": "teacher"}
MENTOR = {"X-ZT-Role": "mentor"}
ASSISTANT = {"X-ZT-Role": "assistant"}
ADITYA = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-001"}
ALL_FIVE = {"SCM", "EVS", "PY", "DCA", "PHY"}


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("ZT_DATASET", "demo-class")
    db.reset_db()
    seed.seed_if_empty()
    monkeypatch.delenv("ZT_DATASET", raising=False)
    yield TestClient(app)
    # Teardown: the suite shares one database file across modules,
    # and the Brain Lab's report card reads its university profile
    # from that live database — leave it holding the plain seed,
    # the state the modules before this one left behind.
    db.reset_db()
    seed.seed_if_empty()


def _module_ids(client, headers):
    r = client.get("/modules", headers=headers)
    assert r.status_code == 200, r.text
    return {m["id"] for m in r.json()}


# ---------------------------------------------------------------- courses payload

def test_teacher_payload_holds_only_her_own_course(client):
    assert _module_ids(client, TEACHER) == {"SCM"}


def test_mentor_payload_is_python_plus_her_classs_whole_picture(client):
    assert _module_ids(client, MENTOR) == ALL_FIVE


def test_student_payload_is_his_own_classs_courses(client):
    assert _module_ids(client, ADITYA) == ALL_FIVE


def test_dean_and_assistant_span_the_department(client):
    assert _module_ids(client, DEAN) == ALL_FIVE
    assert _module_ids(client, ASSISTANT) == ALL_FIVE


# ---------------------------------------------------------------- deadlines + cases

def test_teacher_deadlines_never_leave_her_course(client):
    rows = client.get("/deadlines", headers=TEACHER).json()
    assert rows and all(r["module"] == "SCM" for r in rows)
    # asking directly for another teacher's course returns nothing
    assert client.get("/deadlines", params={"module": "PY"},
                      headers=TEACHER).json() == []
    own = client.get("/deadlines", params={"module": "SCM"},
                     headers=TEACHER).json()
    assert own and all(r["module"] == "SCM" for r in own)


def test_teacher_contract_list_and_detail_are_scoped(client):
    made = client.post("/contracts", headers=DEAN, json={
        "proposer": "Student", "action": "request_extension",
        "params": {"student": "s-001", "module": "PY", "days": 2},
        "rationale": "deadline clash"}).json()
    py_cid = made["contract_id"]
    made2 = client.post("/contracts", headers=DEAN, json={
        "proposer": "Student", "action": "request_extension",
        "params": {"student": "s-001", "module": "SCM", "days": 2},
        "rationale": "deadline clash"}).json()
    scm_cid = made2["contract_id"]
    ids = {c["contract_id"] for c in client.get("/contracts", headers=TEACHER).json()}
    assert scm_cid in ids
    assert py_cid not in ids  # another teacher's course: not in the payload at all
    assert client.get(f"/contracts/{py_cid}", headers=TEACHER).status_code == 404
    assert client.get(f"/contracts/{scm_cid}", headers=TEACHER).status_code == 200
    # the Dean still sees both
    dean_ids = {c["contract_id"] for c in client.get("/contracts", headers=DEAN).json()}
    assert {py_cid, scm_cid} <= dean_ids


def test_teacher_at_risk_and_clusters_are_scoped(client):
    rows = client.get("/students/at-risk", headers=TEACHER).json()["at_risk"]
    for s in rows:
        assert set(s["modules"]) == {"SCM"}
        assert all(d["module"] == "SCM" for d in s["deadlines"])
    clusters = client.get("/misconceptions", headers=TEACHER).json()["clusters"]
    assert all(cl["module"] == "SCM" for cl in clusters)


# ---------------------------------------------------------------- conversation

def test_teacher_asking_about_another_course_gets_the_honest_answer(client):
    out = ask_service.fixed_answer("How is PY doing?", "teacher", None)
    assert out is not None and out["intent"] == "course_status"
    assert "not one of your courses" in out["summary"]
    assert "SCM" in out["summary"]  # her own world, named
    assert "Python" not in out["summary"].split("Your courses are")[0]


def test_teacher_asking_about_her_own_course_gets_the_record(client):
    out = ask_service.fixed_answer("How is SCM doing?", "teacher", None)
    assert out is not None and out["intent"] == "course_status"
    assert "SCM" in out["summary"]
    assert "not one of your courses" not in out["summary"]


def test_teacher_falling_behind_answer_covers_only_her_course(client):
    out = ask_service.fixed_answer("Which students are falling behind?",
                                   "teacher", None)
    assert out is not None and out["intent"] == "falling_behind"
    courses = {c["module"] for c in out["results"]["courses"]}
    assert courses == {"SCM"}
    assert "seven of thirty" in out["summary"]  # SCM's true count, in words


def test_dean_answers_stay_department_wide(client):
    out = ask_service.fixed_answer("How is each course doing?", "dean", None)
    assert out is not None and out["intent"] == "course_status"
    assert {c["module"] for c in out["results"]["courses"]} == ALL_FIVE
