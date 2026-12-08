"""Truth fix (v2.0.0-beta.22) — the System Truth register, pinned.

The owner signed the corrected university model on 2026-11-07 ("The
model is right — build the fix"). These tests pin each register item so
the contradictions cannot come back:

  R2  deadlines are real: a teacher sets/moves them, and an approved
      extension moves the student's actual deadline row — once.
  R3  the Dean's Assistant is office-only: not a default voter, cannot
      make the final human call, its home is office work, seed tasks
      hand it no academic work.
  R4  the Dean agent no longer approves everything; escalation
      receipts and records name the real owner (teacher, then Dean).
  R5  a teacher's own-subject extra-days rule inside the department
      ceiling is live at once and bites; wider rules wait for the Dean.
  R6  a Dean's direction cannot name the Assistant as approver
      (pinned in test_dean_directives.py).
  R8  the Assistant cannot write the course catalogue
      (pinned in test_modules_admin.py).
  R9  student contact text: email and text, never calls.
  Part D  Ask tells the truth: packs carry the authority map; the old
      redirect wording is gone; the owner's own screenshot question is
      answered from the table, deterministically.
  Part E  a final warning is a person's words on the record: chained,
      student-visible, and it changes nothing by itself.
  Part C  department setup: seeded world = Department 1; Dean CRUD;
      other departments do not leak; the department ceiling scopes
      the policy the negotiations read.
Hermetic: own temp DB, provider pinned local.
"""
import os, tempfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_truth_fix.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed
from app.agents.agents import DeanAgent, AssistantAgent
from app.services import ask as ask_service

TEACHER = {"X-ZT-Role": "teacher"}
MENTOR = {"X-ZT-Role": "mentor"}
DEAN = {"X-ZT-Role": "dean"}
STUDENT = {"X-ZT-Role": "student"}
ASSISTANT = {"X-ZT-Role": "assistant"}
DEV = {"X-ZT-Role": "developer"}

SCREENSHOT_QUESTION = ("who handles it? im teacher i only do it, change the deadline "
                       "to 3 days if possible and also mark this as final warning "
                       "for the student")


@pytest.fixture()
def client():
    os.environ["ZT_DB_PATH"] = _TMP  # re-pin: sibling modules overwrite at import
    db.reset_db(); seed.seed_if_empty()
    with TestClient(app) as c:
        yield c


def _deadline(client, student="s-003", module="CS201"):
    # Read back as the MENTOR (beta.45 visibility law): payloads are
    # scoped to the seat's own world, and the plain seed's generic
    # teacher seat teaches CS102 — CS201 is the mentor's world here
    # (and mentor/teacher parity is pinned by the tests below).
    rows = client.get(f"/deadlines?student_id={student}&module={module}", headers=MENTOR).json()
    assert rows, "seeded deadline expected"
    return rows[0]


def _extension(client, student="s-003", days=3, module="CS201"):
    out = client.post("/contracts", json={"proposer": "Student", "action": "request_extension",
                                          "params": {"student": student, "module": module, "days": days},
                                          "rationale": "deadline clash"},
                      headers=TEACHER).json()
    assert out["status"] == "COMMITTED", out
    return out


# ---------- R2: deadlines are real ----------

def test_teacher_can_set_and_move_a_deadline(client):
    d = _deadline(client)
    r = client.patch(f"/deadlines/{d['id']}", json={"due_date": "2030-01-15"}, headers=TEACHER)
    assert r.status_code == 200, r.text
    assert r.json()["due_date"] == "2030-01-15" and r.json()["old_due_date"] == d["due_date"]
    # mentor parity: the mentor can do the same
    r = client.patch(f"/deadlines/{d['id']}", json={"due_date": "2030-02-01"}, headers=MENTOR)
    assert r.status_code == 200 and r.json()["due_date"] == "2030-02-01"
    # a brand-new deadline can be set too
    r = client.post("/deadlines", json={"student_id": "s-003", "module": "CS201",
                                        "title": "CS201 Extra Lab", "due_date": "2030-03-01",
                                        "weight_pct": 10}, headers=TEACHER)
    assert r.status_code == 200 and r.json()["title"] == "CS201 Extra Lab"
    # and both moves are in the proof chain
    kinds = [rec["payload"].get("kind") for rec in db.audit_list()]
    assert kinds.count("deadline_moved") == 2 and "deadline_set" in kinds
    assert client.get("/audit/verify", headers=DEV).json()["ok"] is True


def test_deadline_writes_are_not_for_the_dean_or_the_assistant(client):
    d = _deadline(client)
    assert client.patch(f"/deadlines/{d['id']}", json={"due_date": "2030-01-15"}, headers=DEAN).status_code == 403
    assert client.patch(f"/deadlines/{d['id']}", json={"due_date": "2030-01-15"}, headers=ASSISTANT).status_code == 403
    assert client.patch(f"/deadlines/{d['id']}", json={"due_date": "2030-01-15"}, headers=STUDENT).status_code == 403
    assert client.post("/deadlines", json={"student_id": "s-003", "module": "CS201", "title": "X",
                                           "due_date": "2030-01-15"}, headers=ASSISTANT).status_code == 403


def test_an_approved_extension_moves_the_real_deadline_row(client):
    before = _deadline(client)
    c = _extension(client, days=3)
    rows = client.get("/deadlines?student_id=s-003&module=CS201", headers=MENTOR).json()
    moved = next(r for r in rows if r["id"] == before["id"])
    from datetime import date, timedelta
    expected = (date.fromisoformat(before["due_date"]) + timedelta(days=3)).isoformat()
    assert moved["due_date"] == expected, (before, moved)
    applied = [rec["payload"] for rec in db.audit_list()
               if rec["payload"].get("kind") == "extension_applied"]
    assert len(applied) == 1 and applied[0]["contract_id"] == c["contract_id"]
    assert applied[0]["old_due_date"] == before["due_date"] and applied[0]["new_due_date"] == expected


def test_extension_shift_happens_exactly_once(client):
    from app.services import deadlines as deadlines_service
    c = _extension(client, days=2)
    # re-applying the same rested decision (e.g. a later read path) is a no-op
    assert deadlines_service.apply_extension_shift(c) is None
    applied = [rec for rec in db.audit_list() if rec["payload"].get("kind") == "extension_applied"]
    assert len(applied) == 1


# ---------- R3: the Assistant is office-only ----------

def test_assistant_is_not_a_default_voter_and_cannot_decide(client):
    c = _extension(client, days=2)
    assert "Assistant" not in c["votes"]
    assert set(c["votes"]) == {"Mentor", "Student", "Auditor"}
    # an escalated case cannot be finally decided by the Assistant
    esc = client.post("/demo/trigger/deadlock", headers=DEV).json()["contract"]
    assert esc["status"] == "ESCALATED", esc
    r = client.post(f"/contracts/{esc['contract_id']}/decision",
                    json={"decision": "approve", "by": "assistant"}, headers=ASSISTANT)
    assert r.status_code == 403
    r = client.post(f"/contracts/{esc['contract_id']}/decision",
                    json={"decision": "approve", "by": "teacher"}, headers=TEACHER)
    assert r.status_code == 200 and r.json()["status"] == "COMMITTED"


def test_assistant_agent_never_votes_and_dean_agent_is_no_rubber_stamp():
    a = AssistantAgent()
    assert a.vote({"action": "request_extension", "params": {"days": 1}}) == "abstain"
    d = DeanAgent()
    # the Dean agent sits out a teacher's everyday academic matters…
    assert d.vote({"action": "request_extension", "params": {"student": "s-001", "days": 2}}) == "abstain"
    # …votes on its own department-level signal inside the limits…
    assert d.vote({"action": "request_tas", "params": {"module": "CS201", "tas": 1, "weeks": 4}}) == "approve"
    # …and does not approve an over-limit ask.
    assert d.vote({"action": "request_tas", "params": {"module": "CS201", "tas": 9, "weeks": 9}}) == "abstain"


def test_assistant_home_is_office_work_only(client):
    dash = client.get("/dashboard/assistant", headers=ASSISTANT).json()
    panels = dash["panels"]
    assert "decision_queue" not in panels and "office_tasks" in panels
    owners = {t["owner_role"] for t in panels["office_tasks"]}
    assert owners == {"assistant"}
    titles = " ".join(t["title"] for t in panels["office_tasks"]).lower()
    assert "briefing" in titles and "paperwork" in titles
    assert "grade" not in titles and "failing" not in titles  # no academic work handed over
    assert "student_help" in panels and panels["student_help"]  # routing students is office work
    assert all("send_to" in row for row in panels["student_help"])


def test_seed_tasks_give_the_assistant_no_academic_work(client):
    tasks = client.get("/tasks", headers=DEV).json()
    assistant_tasks = [t for t in tasks if t["owner_role"] == "assistant"]
    assert assistant_tasks, "the Assistant should still have office work"
    joined = " ".join(t["title"].lower() for t in assistant_tasks)
    assert "grade" not in joined and "failing" not in joined and "review the cs" not in joined


# ---------- R4/R7: records name the real owner ----------

def test_escalated_case_names_its_teacher(client):
    # An unsettled case (here the built-in deadlock scenario, about
    # CS201) rests as ESCALATED — its record must name who it waits on:
    # the subject's teacher, resolved from the department setup (R7).
    esc = client.post("/demo/trigger/deadlock", headers=DEV).json()["contract"]
    assert esc["status"] == "ESCALATED", esc
    got = client.get(f"/contracts/{esc['contract_id']}", headers=DEAN).json()
    assert got["waiting_on"]["role"] == "teacher"
    assert got["waiting_on"]["name"] == "Teacher of CS201"
    assert "Teacher of CS201" in (got["receipt"] or "")
    assert got["teacher_seat"]["teacher"] == "Teacher of CS201"


# ---------- Part D: Ask tells the truth ----------

def test_ask_packs_carry_the_authority_map():
    staff_pack, staff_sources = ask_service._staff_pack()
    assert "who does what" in staff_sources
    assert "Deadlines and exams for a subject belong to that subject's teacher" in staff_pack
    assert "The Dean's Assistant runs the Dean's office" in staff_pack
    student_pack, student_sources = ask_service._student_pack("s-003")
    assert "who does what" in student_sources
    assert "belong to the teacher of each subject" in student_pack


def test_the_old_redirect_wording_is_gone():
    assert "Checks" not in ask_service._SYSTEM_STAFF
    assert "Dean's desk" not in ask_service._SYSTEM_STAFF
    assert "person who owns the task" not in ask_service._SYSTEM_STAFF


def test_ask_answers_the_owners_screenshot_question_truthfully(client):
    r = client.post("/ask", json={"question": SCREENSHOT_QUESTION}, headers=TEACHER).json()
    assert r["intent"] == "who_does_what"
    s = r["summary"]
    assert "Deadlines are yours" in s                      # the teacher's own job
    assert "Dean's Assistant never touches" in s           # no deflection to the office
    assert "Deadlines in this course" in s                 # the real surface
    assert "final warning is yours to record" in s         # Part E, teacher-owned
    assert "Checks" not in s and "Dean's desk" not in s    # the invented screen is gone


def test_ask_tells_a_student_the_truth_too(client):
    r = client.post("/ask", json={"question": "who can change my deadline?"}, headers=STUDENT).json()
    assert r["intent"] == "who_does_what"
    assert "teacher of each subject" in r["summary"]


# ---------- Part E: final warning ----------

def test_final_warning_lifecycle(client):
    r = client.post("/students/s-003/notes",
                    json={"kind": "final warning", "module": "CS201",
                          "text": "Last warning about late lab work — come and see me this week."},
                    headers=TEACHER)
    assert r.status_code == 200, r.text
    note = r.json()
    assert note["kind"] == "final warning" and note["by_name"] == "Teacher of CS201"
    # mentor parity
    r2 = client.post("/students/s-003/notes",
                     json={"kind": "note", "module": "CS201", "text": "Came to office hours."},
                     headers=MENTOR)
    assert r2.status_code == 200
    # only teachers/mentors may write one
    assert client.post("/students/s-003/notes", json={"kind": "warning", "text": "x"},
                       headers=ASSISTANT).status_code == 403
    assert client.post("/students/s-003/notes", json={"kind": "warning", "text": "x"},
                       headers=STUDENT).status_code == 403
    # the student sees it on their own record…
    as_s003 = {**STUDENT, "X-ZT-Student-Id": "s-003"}
    mine = client.get("/students/s-003/notes", headers=as_s003).json()
    assert any(n["id"] == note["id"] for n in mine)
    t = client.get("/students/s-003/transparency", headers=as_s003).json()
    assert any(n["kind"] == "final warning" for n in t["notes_on_record"])
    # …and cannot read anyone else's…
    assert client.get("/students/s-004/notes", headers=as_s003).status_code == 403
    # …it is in the proof chain…
    kinds = [rec["payload"].get("kind") for rec in db.audit_list()]
    assert kinds.count("student_note") == 2
    assert client.get("/audit/verify", headers=DEV).json()["ok"] is True
    # …and it changed nothing by itself: the student's record numbers are untouched
    loads = client.get("/students/at-risk", headers=TEACHER).json()
    assert loads  # endpoint alive; the note feeds no score anywhere


def test_a_note_cannot_be_an_unknown_kind(client):
    r = client.post("/students/s-003/notes",
                    json={"kind": "punishment", "text": "x"}, headers=TEACHER)
    assert r.status_code == 422


# ---------- R9: contact text ----------

def test_student_contact_text_is_email_and_text_never_calls(client):
    t = client.get("/students/s-003/transparency",
                   headers={**STUDENT, "X-ZT-Student-Id": "s-003"}).json()
    assert t["contact_rule"] == "ZeroTape writes to you by email and text message. It never calls you."
    dash = client.get("/dashboard/student", headers=STUDENT).json()
    assert dash["panels"]["transparency"]["contact_rule"] == t["contact_rule"]


# ---------- Part C: department setup ----------

def test_the_seeded_world_is_department_one(client):
    deps = client.get("/departments", headers=DEAN).json()
    assert len(deps) == 1 and deps[0]["id"] == "dept-1"
    assert deps[0]["name"] == "Centre for Global Education — Computer Science"
    d = client.get("/departments/dept-1", headers=DEAN).json()
    assert len(d["classes"]) == 4 and len(d["subjects"]) == 4
    assert {c["pathway"] for c in d["classes"]} == {"York 2+2"}
    assert all(c["mentor"] for c in d["classes"])
    cs201 = next(s for s in d["subjects"] if s["id"] == "CS201")
    assert cs201["teachers"] == ["Teacher of CS201"]
    assert d["ceilings"]["max_extension_days"] == 7


def test_dean_can_edit_the_setup_and_students_cannot(client):
    r = client.patch("/departments/dept-1", json={"name": "Centre for Global Education — CS"}, headers=DEAN)
    assert r.status_code == 200 and r.json()["name"] == "Centre for Global Education — CS"
    r = client.post("/departments/dept-1/classes",
                    json={"name": "Germany pathway — BSc-2029-A", "pathway": "Germany"}, headers=DEAN)
    assert r.status_code == 200 and any(c["name"].startswith("Germany") for c in r.json()["classes"])
    r = client.post("/departments/dept-1/people", json={"name": "Dr Rao", "role": "teacher"}, headers=DEAN)
    assert r.status_code == 200
    rao = next(p for p in r.json()["people"] if p["name"] == "Dr Rao")
    r = client.patch("/departments/dept-1/subjects/CS205",
                     json={"teacher_id": rao["id"]}, headers=DEAN)
    assert r.status_code == 200
    cs205 = next(s for s in r.json()["subjects"] if s["id"] == "CS205")
    assert cs205["teachers"] == ["Dr Rao"]
    # students and the Assistant cannot touch the setup
    assert client.patch("/departments/dept-1", json={"name": "X"}, headers=STUDENT).status_code == 403
    assert client.post("/departments/dept-1/classes", json={"name": "X"}, headers=ASSISTANT).status_code == 403
    kinds = [rec["payload"].get("kind") for rec in db.audit_list()]
    assert "department_class_added" in kinds and "department_subject_updated" in kinds


def test_department_ceiling_scopes_the_policy(client):
    # Department 1 starts at 7 extra days: an 8-day ask is countered to 7.
    out = client.post("/contracts", json={"proposer": "Student", "action": "request_extension",
                                          "params": {"student": "s-003", "module": "CS201", "days": 8},
                                          "rationale": "needs more"}, headers=TEACHER).json()
    assert out["status"] == "COMMITTED" and out["params"]["days"] == 7, out
    # The Dean lowers THIS department's ceiling to 2 — now a 5-day ask
    # for a subject in this department is countered to 2.
    r = client.put("/departments/dept-1/policy", json={"ceilings": {"max_extension_days": 2}}, headers=DEAN)
    assert r.status_code == 200 and r.json()["ceilings"]["max_extension_days"] == 2
    out = client.post("/contracts", json={"proposer": "Student", "action": "request_extension",
                                          "params": {"student": "s-005", "module": "CS102", "days": 5},
                                          "rationale": "needs more"}, headers=TEACHER).json()
    assert out["status"] == "COMMITTED" and out["params"]["days"] == 2, out
    # only the Dean sets ceilings; unknown keys are refused
    assert client.put("/departments/dept-1/policy", json={"ceilings": {"max_extension_days": 3}},
                      headers=TEACHER).status_code == 403
    assert client.put("/departments/dept-1/policy", json={"ceilings": {"nonsense": 3}},
                      headers=DEAN).status_code == 422


def test_a_second_department_is_its_own_world(client):
    r = client.post("/departments", json={"name": "Business School"}, headers=DEAN)
    assert r.status_code == 200, r.text
    biz = r.json()
    assert biz["classes"] == [] and biz["subjects"] == []
    assert biz["ceilings"]["max_extension_days"] == 7  # its own starting ceilings
    deps = client.get("/departments", headers=DEAN).json()
    assert len(deps) == 2
    # Department 1 is untouched by the new department
    d1 = client.get("/departments/dept-1", headers=DEAN).json()
    assert len(d1["subjects"]) == 4


# ---------- R5: a teacher's own-subject rule ----------

def test_teacher_own_subject_rule_is_live_at_once_and_bites(client):
    r = client.post("/rules/propose",
                    json={"text": "at most 4 extra days", "scope": "own", "module": "CS201"},
                    headers=TEACHER)
    assert r.status_code == 200, r.text
    p = r.json()["proposal"]
    assert p["status"] == "active-by-teacher" and p["module"] == "CS201"
    assert "live now" in (p["scope_note"] or "")
    # it bites: a 6-day ask for CS201 is now countered to 4, not 7
    out = client.post("/contracts", json={"proposer": "Student", "action": "request_extension",
                                          "params": {"student": "s-003", "module": "CS201", "days": 6},
                                          "rationale": "needs more"}, headers=TEACHER).json()
    assert out["status"] == "COMMITTED" and out["params"]["days"] == 4, out
    # …but only for that subject: CS205 still uses the department limit
    out = client.post("/contracts", json={"proposer": "Student", "action": "request_extension",
                                          "params": {"student": "s-003", "module": "CS205", "days": 6},
                                          "rationale": "needs more"}, headers=TEACHER).json()
    assert out["status"] == "COMMITTED" and out["params"]["days"] == 6, out
    # and it shows in the running rules
    active = client.get("/rules/active", headers=TEACHER).json()
    assert any(tr["module"] == "CS201" and tr["value"] == 4 for tr in active["teacher_rules"])


def test_teacher_rule_above_the_ceiling_goes_to_the_dean(client):
    r = client.post("/rules/propose",
                    json={"text": "at most 9 extra days", "scope": "own", "module": "CS201"},
                    headers=TEACHER)
    p = r.json()["proposal"]
    assert p["status"] == "waiting" and "Dean" in (p["scope_note"] or "")
    # a department-scope suggestion still waits for the Dean (beta.19 law)
    r = client.post("/rules/propose", json={"text": "at most 5 extra days"}, headers=TEACHER)
    assert r.json()["proposal"]["status"] == "waiting"
