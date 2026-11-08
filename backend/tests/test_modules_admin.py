"""Courses & Subjects management tests (2026-11-04): POST /modules and
PATCH /modules/{id}. Isolated temp DB (env set BEFORE app import) and
reset + reseed before every test — same hermetic pattern as test_api.py."""
import os, tempfile
_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_modules.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"  # hermetic: a developer .env must never leak into tests

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed

DEV = {"X-ZT-Role": "developer"}
DEAN = {"X-ZT-Role": "dean"}
ASSISTANT = {"X-ZT-Role": "assistant"}
TEACHER = {"X-ZT-Role": "teacher"}
MENTOR = {"X-ZT-Role": "mentor"}
STUDENT = {"X-ZT-Role": "student"}
# Truth fix (beta.22, R8): the Dean's Assistant is office-only and no
# longer writes the course catalogue; the writers are the Dean, the
# teaching staff, and the developer.
WRITE_ROLES = [DEAN, TEACHER, MENTOR, DEV]

COURSE = {"code": "26CSE0104", "name": "Source Code Management", "cohort": "BSc-2027",
          "credits": 4.0, "semester": "3", "teacher": "teacher-1", "mentor": "mentor-1",
          "description": "Git, branching and release workflows."}

@pytest.fixture()
def client():
    db.reset_db(); seed.seed_if_empty()
    with TestClient(app) as c:
        yield c

def _get(client, code):
    return next((m for m in client.get("/modules", headers=DEV).json() if m["id"] == code), None)

# ---------- create: happy paths ----------
def test_create_course_each_allowed_role(client):
    for i, headers in enumerate(WRITE_ROLES):
        body = {**COURSE, "code": f"26CSE09{i:02d}"}
        r = client.post("/modules", json=body, headers=headers)
        assert r.status_code == 200, r.text
        m = r.json()
        assert m["id"] == body["code"] and m["name"] == COURSE["name"]
        assert m["credits"] == 4.0 and m["semester"] == "3"
        assert m["teacher"] == "teacher-1" and m["mentor"] == "mentor-1"
        assert m["description"] == COURSE["description"] and m["cohort"] == "BSc-2027"
        # system-measured fields start at zero — never typed in by staff
        assert m["fail_rate"] == 0.0 and m["students"] == 0 and m["alert"] is False
        assert _get(client, body["code"]) == m  # GET /modules reflects it

def test_create_course_minimal_body_defaults(client):
    r = client.post("/modules", json={"code": "26APS1111", "name": "Applied Modern Physics-I"}, headers=TEACHER)
    assert r.status_code == 200, r.text
    m = r.json()
    assert m["threshold"] == 0.20  # seeded catalogue default
    assert m["cohort"] is None and m["credits"] is None and m["semester"] is None
    assert m["teacher"] is None and m["mentor"] is None and m["description"] is None

def test_create_no_header_uses_local_developer_default(client):
    # Documented local-V1 deviation: no X-ZT-Role header = developer.
    r = client.post("/modules", json={"code": "26CSE0201", "name": "Operating Systems"})
    assert r.status_code == 200, r.text

def test_create_code_is_normalised_uppercase(client):
    r = client.post("/modules", json={"code": " 26cse0301 ", "name": "Compiler Design"}, headers=DEAN)
    assert r.status_code == 200 and r.json()["id"] == "26CSE0301"
    assert _get(client, "26CSE0301") is not None

def test_create_cannot_smuggle_system_fields(client):
    body = {**COURSE, "code": "26CSE0401", "fail_rate": 0.99, "students": 500}
    m = client.post("/modules", json=body, headers=DEAN).json()
    assert m["fail_rate"] == 0.0 and m["students"] == 0

# ---------- create: RBAC ----------
def test_student_cannot_create_or_edit_courses(client):
    assert client.post("/modules", json=COURSE, headers=STUDENT).status_code == 403
    assert client.patch("/modules/CS201", json={"name": "Hacked"}, headers=STUDENT).status_code == 403
    assert _get(client, "26CSE0104") is None and _get(client, "CS201")["name"] == "Data Structures"
    kinds = [r["payload"].get("kind") for r in client.get("/audit", headers=DEV).json()]
    assert "security" in kinds  # denials are audited, like every other endpoint

def test_unknown_role_cannot_create(client):
    assert client.post("/modules", json=COURSE, headers={"X-ZT-Role": "hacker"}).status_code == 403

# ---------- create: duplicates ----------
def test_duplicate_code_conflict_incl_case_and_spacing(client):
    assert client.post("/modules", json=COURSE, headers=DEAN).status_code == 200
    assert client.post("/modules", json=COURSE, headers=TEACHER).status_code == 409
    assert client.post("/modules", json={**COURSE, "code": "26cse0104"}, headers=TEACHER).status_code == 409
    assert client.post("/modules", json={**COURSE, "code": " 26CSE0104 "}, headers=TEACHER).status_code == 409
    r = client.post("/modules", json={**COURSE, "code": "CS201"}, headers=TEACHER)  # seeded code
    assert r.status_code == 409 and "already exists" in r.json()["detail"]

# ---------- create: validation (422, FastAPI error shape) ----------
def test_create_validation_errors(client):
    bad_bodies = [
        {"name": "No code at all"},                                  # missing code
        {"code": "26CSE0501"},                                       # missing name
        {"code": "", "name": "Empty code"},                          # empty code
        {"code": "   ", "name": "Blank code"},                       # whitespace-only code
        {"code": "26CSE0501", "name": ""},                           # empty name
        {"code": "26CSE0501", "name": "   "},                        # whitespace-only name
        {"code": "26CSE0501", "name": "X", "threshold": 1.5},        # threshold above 1
        {"code": "26CSE0501", "name": "X", "threshold": -0.1},       # threshold below 0
        {"code": "26CSE0501", "name": "X", "credits": -2},           # negative credits
        {"code": "26CSE0501", "name": "X", "threshold": "high"},      # wrong type (pydantic)
        {"code": "26CSE0501", "name": "X", "credits": "four"},       # wrong type (pydantic)
    ]
    for body in bad_bodies:
        r = client.post("/modules", json=body, headers=DEAN)
        assert r.status_code == 422, (body, r.text)
        assert "detail" in r.json()  # same error shape as the rest of the API
    assert _get(client, "26CSE0501") is None  # nothing half-created

def test_create_threshold_boundaries_ok(client):
    for i, t in enumerate((0.0, 1.0)):
        r = client.post("/modules", json={"code": f"26CSE06{i:02d}", "name": "Boundary", "threshold": t}, headers=DEAN)
        assert r.status_code == 200 and r.json()["threshold"] == t

# ---------- patch: happy path ----------
def test_patch_updates_and_get_reflects(client):
    client.post("/modules", json=COURSE, headers=DEAN)
    r = client.patch("/modules/26CSE0104", headers=TEACHER, json={
        "name": "Source Code Management (revised)", "credits": 3.0, "semester": "4",
        "teacher": "teacher-2", "description": "Updated syllabus.", "cohort": "BSc-2028",
        "threshold": 0.25})
    assert r.status_code == 200, r.text
    m = r.json()
    assert m["name"] == "Source Code Management (revised)" and m["credits"] == 3.0
    assert m["semester"] == "4" and m["teacher"] == "teacher-2"
    assert m["description"] == "Updated syllabus." and m["cohort"] == "BSc-2028"
    assert m["threshold"] == 0.25
    assert m["mentor"] == "mentor-1"  # untouched field survives
    assert _get(client, "26CSE0104") == m  # GET /modules reflects the patch

def test_patch_seeded_module_and_lowercase_path(client):
    r = client.patch("/modules/cs205", json={"semester": "5"}, headers=MENTOR)
    assert r.status_code == 200 and r.json()["id"] == "CS205" and r.json()["semester"] == "5"
    assert _get(client, "CS205")["fail_rate"] == 0.18  # measured fields untouched

def test_patch_empty_body_is_a_noop(client):
    before = _get(client, "CS201")
    r = client.patch("/modules/CS201", json={}, headers=DEAN)
    assert r.status_code == 200 and r.json() == before

def test_patch_null_fields_are_ignored(client):
    client.post("/modules", json=COURSE, headers=DEAN)
    r = client.patch("/modules/26CSE0104", json={"teacher": None, "name": None}, headers=DEAN)
    assert r.status_code == 200 and r.json()["teacher"] == "teacher-1" and r.json()["name"] == COURSE["name"]

# ---------- patch: code immutability ----------
def test_patch_code_cannot_change(client):
    client.post("/modules", json=COURSE, headers=DEAN)
    r = client.patch("/modules/26CSE0104", json={"code": "26CSE9999", "name": "Rename"}, headers=DEAN)
    assert r.status_code == 422 and "cannot be changed" in r.json()["detail"]
    assert _get(client, "26CSE0104")["name"] == COURSE["name"]  # nothing applied
    # the same code (any casing) in the body is fine and simply ignored
    r = client.patch("/modules/26CSE0104", json={"code": "26cse0104", "semester": "6"}, headers=DEAN)
    assert r.status_code == 200 and r.json()["semester"] == "6"

# ---------- patch: errors ----------
def test_patch_nonexistent_module_404(client):
    r = client.patch("/modules/NOPE999", json={"name": "Ghost"}, headers=DEAN)
    assert r.status_code == 404 and r.json() == {"detail": "module not found"}  # same shape as "task not found" etc.
    r = client.patch("/modules/nope999", json={"semester": "2"}, headers=TEACHER)
    assert r.status_code == 404

def test_patch_validation_errors(client):
    client.post("/modules", json=COURSE, headers=DEAN)
    for body in ({"name": ""}, {"name": "   "}, {"threshold": 2}, {"threshold": -1}, {"credits": -0.5}):
        r = client.patch("/modules/26CSE0104", json=body, headers=DEAN)
        assert r.status_code == 422, (body, r.text)
    assert _get(client, "26CSE0104")["name"] == COURSE["name"]  # failed patches changed nothing

# ---------- catalogue integrity / audit ----------
def test_catalogue_shape_and_student_read(client):
    client.post("/modules", json=COURSE, headers=TEACHER)
    mods = client.get("/modules", headers=STUDENT).json()  # students may READ the catalogue
    assert mods[0]["id"] == "CS201" and mods[0]["alert"] is True  # seed ordering/alert semantics intact
    new = _get(client, "26CSE0104")
    # department_id joined the shape with Department Setup (beta.22).
    assert set(new) == {"id", "name", "fail_rate", "threshold", "students", "cohort", "alert",
                        "credits", "semester", "teacher", "mentor", "description", "department_id"}


def test_assistant_cannot_write_the_catalogue(client):
    # Truth fix (beta.22, R8): office-only — create and edit both refuse.
    assert client.post("/modules", json=COURSE, headers=ASSISTANT).status_code == 403
    assert client.patch("/modules/CS201", json={"semester": "9"}, headers=ASSISTANT).status_code == 403

def test_module_writes_are_audited(client):
    client.post("/modules", json=COURSE, headers=DEAN)
    client.patch("/modules/26CSE0104", json={"semester": "4"}, headers=TEACHER)
    events = [r["payload"] for r in client.get("/audit", headers=DEV).json()]
    created = [e for e in events if e.get("kind") == "module_created"]
    updated = [e for e in events if e.get("kind") == "module_updated"]
    assert created and created[-1]["module_id"] == "26CSE0104" and created[-1]["by_role"] == "dean"
    assert updated and updated[-1]["fields"] == ["semester"] and updated[-1]["by_role"] == "teacher"
    assert client.get("/audit/verify", headers=DEV).json()["ok"] is True  # chain still verifies
