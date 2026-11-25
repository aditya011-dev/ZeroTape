"""The demo class dataset (owner-specified, 2026-11-25) — the
York-batch Semester 1 class shape as generated demo data, planted
only when ZT_DATASET=demo-class is set at seed time (the default
seed the rest of the suite pins is untouched; the env is scoped to
this module's fixture with monkeypatch so it can never leak into
another module's seed).

Pinned here: the roster (30 students, the two owner-ordered real
names, unique roll numbers in his series, his exact roll), the
seats (every console seat lands on the named person of his world —
Dean Harpreet Kaur, never the mis-heard name the correction
retired), the spread (6 strong / 16 middle / 8 struggling, his own
marks in the upper-middle band), fail rates COMPUTED from the
marks, and the clash day the check-ins feed on.
"""
import os, tempfile
from datetime import date, timedelta

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_demo_class.db")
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
from app.services import departments as dept_service
from app.services import meets as meets_service

DEV = {"X-ZT-Role": "developer"}
STUDENT = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-001"}


@pytest.fixture()
def demo_client(monkeypatch):
    monkeypatch.setenv("ZT_DATASET", "demo-class")
    db.reset_db()
    seed.seed_if_empty()
    monkeypatch.delenv("ZT_DATASET", raising=False)
    return TestClient(app)


def _students():
    with db.conn() as c:
        return [dict(r) for r in
                c.execute("SELECT * FROM students ORDER BY id").fetchall()]


def test_roster_shape_and_rolls(demo_client):
    students = _students()
    assert len(students) == 30
    first = students[0]
    assert first["id"] == "s-001"
    assert first["alias"] == "Aditya Sharma"
    assert first["roll_no"] == "2610994033"  # his real roll, owner-ordered
    names = {s["alias"] for s in students}
    assert "Pranjay Gurung" in names
    rolls = [s["roll_no"] for s in students]
    assert len(set(rolls)) == 30
    assert all(r and r.startswith("2610994") for r in rolls)
    # The student seat defaults to him, by name — not "Student A".
    assert meets_service.student_row(None)["id"] == "s-001"
    ident = meets_service.identity_for("student")
    assert ident["name"] == "Aditya Sharma"


def test_seats_land_on_the_named_people(demo_client):
    assert meets_service.identity_for("dean")["name"] == "Harpreet Kaur"
    assert meets_service.identity_for("mentor")["name"] == "Dr Priya Sadana"
    assert meets_service.identity_for("teacher")["name"] == "Dr Preeti Sharma"
    assert meets_service.identity_for("assistant")["name"] == "Anjali Mehta"
    # Subject teachers, from the subject map itself.
    assert dept_service.teacher_of("SCM")["name"] == "Dr Preeti Sharma"
    assert dept_service.teacher_of("PY")["name"] == "Dr Priya Sadana"
    # The class mentor is the Python teacher (mentors are teachers).
    with db.conn() as c:
        mentor_id = c.execute("SELECT mentor_id FROM classes").fetchone()[0]
    assert mentor_id == dept_service.teacher_of("PY")["id"]
    # The retired mis-hearing appears nowhere in the demo data.
    with db.conn() as c:
        khan = c.execute("SELECT COUNT(*) n FROM people WHERE "
                         "name LIKE '%Khan%'").fetchone()["n"]
    assert khan == 0


def test_subjects_and_computed_fail_rates(demo_client):
    with db.conn() as c:
        modules = {r["id"]: dict(r) for r in
                   c.execute("SELECT * FROM modules").fetchall()}
    assert set(modules) == {"SCM", "EVS", "PY", "DCA", "PHY"}
    for code, mod in modules.items():
        rows = ask_service._marks(code)
        assert len(rows) == 30
        below = sum(1 for r in rows if r["pct"] < 50)
        # The stored fail rate is the marks' own truth.
        assert mod["fail_rate"] == round(below / 30, 3), code
    # Exactly one course past its failing line: SCM.
    past = [c for c, m in modules.items() if m["fail_rate"] > m["threshold"]]
    assert past == ["SCM"]


def test_spread_bands_and_his_marks(demo_client):
    per_student: dict[str, list[int]] = {}
    for code in ("SCM", "EVS", "PY", "DCA", "PHY"):
        for r in ask_service._marks(code):
            per_student.setdefault(r["student_id"], []).append(r["pct"])
    assert len(per_student) == 30
    struggling = [sid for sid, pcts in per_student.items()
                  if any(p < 50 for p in pcts)]
    strong = [sid for sid, pcts in per_student.items()
              if all(p >= 75 for p in pcts)]
    assert len(struggling) == 8
    assert len(strong) == 6
    assert len(per_student) - len(struggling) - len(strong) == 16
    # His own demo marks: upper-middle band in every subject.
    assert all(65 <= p <= 85 for p in per_student["s-001"])
    # His teammate: middle-to-good, never below the line.
    assert all(50 <= p <= 80 for p in per_student["s-002"])


def test_deadlines_and_the_clash_day(demo_client):
    today = date.today()
    with db.conn() as c:
        rows = [dict(r) for r in
                c.execute("SELECT * FROM deadlines").fetchall()]
    assert rows
    per_subject = {}
    for r in rows:
        per_subject.setdefault(r["module"], set()).add(r["title"])
        due = date.fromisoformat(r["due_date"])
        assert today < due <= today + timedelta(days=21)
    assert all(1 <= len(t) <= 2 for t in per_subject.values())
    assert set(per_subject) == {"SCM", "EVS", "PY", "DCA", "PHY"}
    by_day: dict[str, set] = {}
    for r in rows:
        by_day.setdefault(r["due_date"], set()).add(r["module"])
    assert any(len(mods) >= 2 for mods in by_day.values()), \
        "one day must carry two subjects' deadlines"


def test_student_api_and_briefing_carry_his_name(demo_client):
    r = demo_client.get("/students", headers=DEV)
    assert r.status_code == 200
    first = r.json()[0]
    assert first["alias"] == "Aditya Sharma"
    assert first["roll_no"] == "2610994033"
    b = demo_client.get("/briefing", headers=STUDENT)
    assert b.status_code == 200
    assert b.json()["identity"]["name"] == "Aditya Sharma"
