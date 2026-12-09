"""beta.48 — checking WITHOUT an answer key, plus a correction
memory. The owner's order (2026-12-09, over a screenshot of the
beta.44 form): "NO answer keys — then what will be the use case to
fasten everything. Use AI brain top class to check the sheets
yourself, and if teacher finds some problem in the assignment then
ZeroTape remembers it and applies for further checking."

Pinned here:
- a job is created with no key anywhere: questions pasted, or
  uploaded as the question paper, or not supplied at all (read
  from the sheets themselves); every report states what it was
  judged against, ending "no answer key was used";
- marks come from the question paper where printed; where no
  marks are printed, the evaluation proposes the split and the
  report shows it as proposed;
- the heart: a correction written at confirm time is stored as a
  lesson, re-runs the batch-mates still waiting (the changed one
  is marked "adjusted by your correction"), rides into the SAME
  teacher's later jobs for the SAME course with its citation,
  stops when retired, and never reaches another teacher or
  another course;
- a changed mark and a finding marked wrong each teach a lesson
  too; the lessons list is the teacher's own (students get 403);
- lessons never leak into a student's own results.

The evaluations run against an in-repo test double whose marking
responds to what rides in the prompt — the live checking runs on
the owner's machine with his keys, as everywhere in this suite.
"""
import os, tempfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_beta48.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed
from app.services import checking as checking_service

TEACHER = {"X-ZT-Role": "teacher"}
MENTOR = {"X-ZT-Role": "mentor"}
STUDENT_A = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-001"}

QUESTIONS = ("Q1. What is mitosis? (5 marks)\n"
             "Q2. What is meiosis? (5 marks)")
NO_MARKS = "Q1. What is mitosis?\nQ2. What is meiosis?"
WORK = ("Q1 Mitosis is cell division producing two identical daughter cells, "
        "with a labelled diagram. "
        "Q2 Meiosis is cell division producing four varied daughter cells.")
CORRECTION = "a labelled diagram earns the mark"


@pytest.fixture()
def client():
    db.reset_db()
    seed.seed_if_empty()
    return TestClient(app)


def _job(client, subs, headers=TEACHER, **kw):
    body = {"created_by": kw.get("by", "teacher-1"),
            "title": kw.get("title", "Biology test 1"),
            "module": kw.get("module", "BIO101"),
            "questions": kw.get("questions", QUESTIONS),
            "criteria": kw.get("criteria", ""), "submissions": subs}
    if "questions_file" in kw:
        body["questions_file"] = kw["questions_file"]
    return client.post("/checking/jobs", json=body, headers=headers)


def _text(alias, content, **kw):
    return {"student_alias": alias, "kind": "text", "content": content, **kw}


class _StrictDouble:
    """Marks the diagram answer strictly — until the teacher's
    correction rides in the prompt; then it credits the diagram,
    exactly as a live model following her words would."""
    name = "test-double"

    def read_image(self, image_b64, media_type, prompt):
        return WORK

    def chat(self, system, user):
        if CORRECTION in user:
            return ('{"per_question": ['
                    '{"question": "Q1", "state": "matches", "finding": '
                    '"The answer is right, and the labelled diagram '
                    'earns its mark.", "unsure": false}, '
                    '{"question": "Q2", "state": "matches", "finding": '
                    '"The answer matches.", "unsure": false}], '
                    '"suggested_mark": 9, "out_of": 10, '
                    '"reasoning": "Both answers are right, with the '
                    'diagram credited as the teacher directed.", '
                    '"rules_applied": []}')
        return ('{"per_question": ['
                '{"question": "Q1", "state": "partly", "finding": '
                '"The definition is there, but the diagram is not '
                'labelled, so it does not earn the mark.", '
                '"unsure": false}, '
                '{"question": "Q2", "state": "matches", "finding": '
                '"The answer matches.", "unsure": true}], '
                '"suggested_mark": 7, "out_of": 10, '
                '"reasoning": "Q1 is marked strictly on the missing '
                'labels.", "rules_applied": []}')


class _SplitDouble:
    """Proposes a marks split when the paper prints none."""
    name = "test-double"

    def read_image(self, image_b64, media_type, prompt):
        return WORK

    def chat(self, system, user):
        return ('{"per_question": ['
                '{"question": "Q1", "state": "matches", "finding": '
                '"Right.", "mark": 6, "out_of": 6}, '
                '{"question": "Q2", "state": "partly", "finding": '
                '"Half right.", "mark": 2, "out_of": 4}], '
                '"suggested_mark": 8, "out_of": 10, '
                '"reasoning": "A six-and-four split fits the two '
                'questions.", "rules_applied": []}')


# ------------------------------------------------------- no key anywhere

def test_job_with_questions_pasted_and_no_key(client):
    r = _job(client, [_text("Student A", WORK)])
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["summary"]["questions_source"] == "the pasted question paper"
    rep = out["reports"][0]["report"]
    assert rep["judged_against"].startswith("Checked against the questions")
    assert rep["judged_against"].endswith("no answer key was used.")
    # marks read from the paper itself: five and five
    assert rep["marks_split"]["source"] == "the question paper"
    assert rep["marks_split"]["total"] == 10
    # the job record carries questions, and no key
    got = client.get(f"/checking/jobs/{out['job_id']}", headers=TEACHER).json()
    assert got["questions"] == QUESTIONS
    assert "answer_key" not in got


def test_job_with_no_questions_reads_them_from_the_sheets(client):
    r = _job(client, [_text("Student A", WORK)], questions="")
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["summary"]["questions_source"] == "the sheets themselves"
    rep = out["reports"][0]["report"]
    assert "questions printed on the sheets themselves" in rep["judged_against"]
    assert rep["judged_against"].endswith("no answer key was used.")
    assert rep["questions"] == []  # no paper, no presence findings invented


def test_job_with_questions_uploaded_as_a_file(client):
    r = _job(client, [_text("Student A", WORK)], questions="",
             questions_file={"student_alias": "paper", "kind": "text",
                             "content": QUESTIONS, "filename": "paper.txt"})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["summary"]["questions_source"] == "the uploaded question paper"
    rep = out["reports"][0]["report"]
    assert rep["marks_split"]["total"] == 10
    assert [q["present"] for q in rep["questions"]] == [True, True]


def test_unreadable_question_paper_falls_back_to_the_sheets_honestly(client):
    r = _job(client, [_text("Student A", WORK)], questions="",
             questions_file={"student_alias": "paper", "kind": "image",
                             "content_b64": "aGVsbG8=", "filename": "paper.jpg",
                             "media_type": "image/jpeg"})
    assert r.status_code == 200, r.text
    out = r.json()
    # the local provider cannot read the photographed paper: the
    # job says so, and the questions fall back to the sheets
    assert out["summary"]["questions_source"] == "the sheets themselves"
    assert "could not be read" in out["summary"]["questions_note"]


def test_proposed_marks_split_is_shown_as_proposed(client, monkeypatch):
    monkeypatch.setattr(checking_service, "get_provider", lambda: _SplitDouble())
    r = _job(client, [_text("Student A", WORK)], questions=NO_MARKS)
    assert r.status_code == 200, r.text
    rep = r.json()["reports"][0]["report"]
    split = rep["marks_split"]
    assert split["source"] == "proposed by the AI evaluation"
    assert split["total"] == 10
    assert {p["label"]: p["marks"] for p in split["per_question"]} == {
        "Q1": 6.0, "Q2": 4.0}
    assert rep["suggested_out_of"] == 10


def test_unsure_findings_are_carried_through(client, monkeypatch):
    monkeypatch.setattr(checking_service, "get_provider", lambda: _StrictDouble())
    r = _job(client, [_text("Student A", WORK)])
    ev = r.json()["reports"][0]["report"]["evaluation"]
    assert ev["status"] == "done"
    by_q = {q["question"]: q for q in ev["per_question"]}
    assert by_q["Q2"]["unsure"] is True
    assert by_q["Q1"]["unsure"] is False


# ------------------------------------------------------- correction memory

def _confirm(client, jid, alias, mark, **kw):
    body = {"student_alias": alias, "final_mark": mark,
            "confirmed_by": "teacher-1", **kw}
    return client.post(f"/checking/jobs/{jid}/confirm", json=body,
                       headers=TEACHER)


def test_correction_adjusts_the_batch_and_rides_forward(client, monkeypatch):
    monkeypatch.setattr(checking_service, "get_provider", lambda: _StrictDouble())
    r = _job(client, [_text("Student A", WORK), _text("Student B", WORK)])
    assert r.status_code == 200, r.text
    jid = r.json()["job_id"]
    by_alias = {x["student_alias"]: x for x in r.json()["reports"]}
    assert by_alias["Student A"]["suggested_mark"] == 7
    assert by_alias["Student B"]["suggested_mark"] == 7

    # The teacher confirms A, keeping the mark, but teaches the
    # correction in her own words.
    c = _confirm(client, jid, "Student A", 7, correction=CORRECTION)
    assert c.status_code == 200, c.text
    body = c.json()
    assert body["lesson"]["kind"] == "words"
    assert body["lesson"]["text"] == CORRECTION
    assert body["adjusted_in_batch"] == 1

    # B's still-unconfirmed report was re-run under the correction:
    # the mark moved, and the report says what moved it.
    got = client.get(f"/checking/jobs/{jid}", headers=TEACHER).json()
    b = {x["student_alias"]: x for x in got["reports"]}["Student B"]
    assert b["suggested_mark"] == 9
    assert b["report"]["adjusted_by_correction"] == CORRECTION
    assert any(CORRECTION in line
               for line in b["report"]["lessons_applied"])

    # A later job for the same teacher and course carries the
    # lesson in from the start, cited in the report.
    r2 = _job(client, [_text("Student C", WORK)], title="Biology test 2")
    rep2 = r2.json()["reports"][0]
    assert rep2["suggested_mark"] == 9
    assert any(f'Applied from your earlier correction: "{CORRECTION}"' == line
               for line in rep2["report"]["lessons_applied"])
    assert "your earlier corrections" in rep2["report"]["judged_against"]

    # The lesson is on her list, and in the proof chain.
    lessons = client.get("/checking/lessons", params={"teacher": "teacher-1"},
                         headers=TEACHER).json()["lessons"]
    assert len(lessons) == 1 and lessons[0]["status"] == "live"
    with db.conn() as conn:
        kinds = [row["payload"] for row in conn.execute(
            "SELECT payload FROM audit").fetchall()]
    assert any('"checking_lesson"' in p for p in kinds)
    assert any('"checking_lesson_applied"' in p for p in kinds)


def test_courseless_jobs_form_their_own_lesson_scope(client, monkeypatch):
    """A job with no course chosen still remembers: its lessons
    apply to her later course-less jobs — and never leak into a
    coursed job, nor a coursed lesson into a course-less one."""
    monkeypatch.setattr(checking_service, "get_provider", lambda: _StrictDouble())
    r = client.post("/checking/jobs", headers=TEACHER, json={
        "created_by": "teacher-1", "title": "Loose test", "module": None,
        "questions": QUESTIONS, "criteria": "",
        "submissions": [_text("Student A", WORK)]})
    assert r.status_code == 200, r.text
    _confirm(client, r.json()["job_id"], "Student A", 7, correction=CORRECTION)
    # a later course-less job carries it
    r2 = client.post("/checking/jobs", headers=TEACHER, json={
        "created_by": "teacher-1", "title": "Loose test 2", "module": None,
        "questions": QUESTIONS, "criteria": "",
        "submissions": [_text("Student B", WORK)]})
    rep2 = r2.json()["reports"][0]
    assert rep2["suggested_mark"] == 9
    assert any(CORRECTION in line for line in rep2["report"]["lessons_applied"])
    # a coursed job does not inherit it
    r3 = _job(client, [_text("Student B", WORK)], title="Biology test 9")
    rep3 = r3.json()["reports"][0]
    assert rep3["suggested_mark"] == 7
    assert rep3["report"]["lessons_applied"] == []


def test_retired_lesson_stops_applying(client, monkeypatch):
    monkeypatch.setattr(checking_service, "get_provider", lambda: _StrictDouble())
    r = _job(client, [_text("Student A", WORK)])
    jid = r.json()["job_id"]
    _confirm(client, jid, "Student A", 7, correction=CORRECTION)
    lessons = client.get("/checking/lessons", params={"teacher": "teacher-1"},
                         headers=TEACHER).json()["lessons"]
    lid = lessons[0]["id"]
    # another teacher cannot retire it
    bad = client.post(f"/checking/lessons/{lid}/retire",
                      json={"teacher": "teacher-2"}, headers=TEACHER)
    assert bad.status_code == 404
    ok = client.post(f"/checking/lessons/{lid}/retire",
                     json={"teacher": "teacher-1"}, headers=TEACHER)
    assert ok.status_code == 200 and ok.json()["status"] == "retired"
    # a fresh job no longer carries it
    r2 = _job(client, [_text("Student B", WORK)], title="Biology test 2")
    rep = r2.json()["reports"][0]
    assert rep["suggested_mark"] == 7
    assert rep["report"]["lessons_applied"] == []
    with db.conn() as conn:
        kinds = [row["payload"] for row in conn.execute(
            "SELECT payload FROM audit").fetchall()]
    assert any('"checking_lesson_retired"' in p for p in kinds)


def test_lesson_never_reaches_another_teacher_or_course(client, monkeypatch):
    monkeypatch.setattr(checking_service, "get_provider", lambda: _StrictDouble())
    r = _job(client, [_text("Student A", WORK)])
    _confirm(client, r.json()["job_id"], "Student A", 7, correction=CORRECTION)
    # another teacher, same course: nothing inherited
    r2 = _job(client, [_text("Student B", WORK)], by="teacher-2",
              title="Biology test 2")
    rep2 = r2.json()["reports"][0]
    assert rep2["suggested_mark"] == 7
    assert rep2["report"]["lessons_applied"] == []
    # the same teacher, another course: nothing inherited
    r3 = _job(client, [_text("Student B", WORK)], module="PHY101",
              title="Physics test 1")
    rep3 = r3.json()["reports"][0]
    assert rep3["suggested_mark"] == 7
    assert rep3["report"]["lessons_applied"] == []
    # and her lesson list is hers alone
    assert client.get("/checking/lessons", params={"teacher": "teacher-2"},
                      headers=TEACHER).json()["lessons"] == []


def test_a_changed_mark_teaches_a_lesson(client, monkeypatch):
    monkeypatch.setattr(checking_service, "get_provider", lambda: _StrictDouble())
    r = _job(client, [_text("Student A", WORK)])
    jid = r.json()["job_id"]
    c = _confirm(client, jid, "Student A", 8)  # suggestion was 7
    assert c.json()["lesson"]["kind"] == "mark"
    assert "7" in c.json()["lesson"]["text"]
    assert "8" in c.json()["lesson"]["text"]
    # confirming the suggestion as-is teaches nothing
    r2 = _job(client, [_text("Student B", WORK)], title="Biology test 2")
    suggested = r2.json()["reports"][0]["suggested_mark"]
    c2 = _confirm(client, r2.json()["job_id"], "Student B", suggested)
    assert c2.json()["lesson"] is None


def test_a_wrong_finding_teaches_a_lesson(client, monkeypatch):
    monkeypatch.setattr(checking_service, "get_provider", lambda: _StrictDouble())
    r = _job(client, [_text("Student A", WORK)])
    jid = r.json()["job_id"]
    c = _confirm(client, jid, "Student A", 7, wrong_question="Q1")
    assert c.json()["lesson"]["kind"] == "finding"
    assert c.json()["lesson"]["attaches_to"] == "Q1"
    assert "Q1" in c.json()["lesson"]["text"]


def test_lessons_are_the_teachers_own(client, monkeypatch):
    monkeypatch.setattr(checking_service, "get_provider", lambda: _StrictDouble())
    r = _job(client, [_text("Student A", WORK)])
    _confirm(client, r.json()["job_id"], "Student A", 7, correction=CORRECTION)
    assert client.get("/checking/lessons", params={"teacher": "teacher-1"},
                      headers=STUDENT_A).status_code == 403
    mine = client.get("/checking/lessons", params={"teacher": "teacher-1"},
                      headers=MENTOR)
    assert mine.status_code == 200  # mentor parity on the door


def test_lessons_never_reach_the_student(client, monkeypatch):
    monkeypatch.setattr(checking_service, "get_provider", lambda: _StrictDouble())
    r = _job(client, [_text("Student A", WORK)])
    jid = r.json()["job_id"]
    _confirm(client, jid, "Student A", 7, correction=CORRECTION)
    mine = client.get("/checking/my-results", headers=STUDENT_A).json()
    assert len(mine["results"]) == 1
    assert mine["results"][0]["final_mark"] == 7
    assert CORRECTION not in str(mine)
    assert "suggested" not in str(mine).lower()


# ------------------------------------- neighbouring cases (owner's sweep)

DEAN = {"X-ZT-Role": "dean"}


def test_empty_batch_is_refused_plainly(client):
    # no student work at all: the door says so in plain words
    # instead of creating an empty job that checks nothing
    r = client.post("/checking/jobs", headers=TEACHER, json={
        "created_by": "teacher-1", "title": "Nothing handed in",
        "module": "BIO101", "questions": QUESTIONS, "criteria": "",
        "submissions": []})
    assert r.status_code == 400, r.text
    assert "at least one piece of student work" in r.json()["detail"]
    assert client.get("/checking/jobs", headers=TEACHER).json()["jobs"] == []
    mine = client.get("/checking/my-results", headers=STUDENT_A).json()
    assert mine["results"] == []


def test_whole_batch_unreadable_stays_honest(client):
    subs = [{"student_alias": a, "kind": "image", "content_b64": "aGVsbG8=",
             "filename": "page.jpg", "media_type": "image/jpeg"}
            for a in ("Student A", "Student B")]
    r = _job(client, subs, questions="")
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["summary"]["submissions"] == 2
    assert out["summary"]["unread"] == 2
    for rep in out["reports"]:
        assert "could not be read" in rep["read_note"]
        assert rep["report"]["evaluation"]["status"] == "waiting"
        assert rep["suggested_mark"] is None
        assert rep["report"]["judged_against"].endswith(
            "no answer key was used.")


def test_a_lesson_cannot_move_what_code_decides(client, monkeypatch):
    """Late deductions and the pass line are computed by code.
    A lesson speaks to the AI evaluation only — it can never
    talk the code out of its own arithmetic."""
    class _Nine:
        name = "test-double"

        def read_image(self, image_b64, media_type, prompt):
            return WORK

        def chat(self, system, user):
            return ('{"per_question": [], "suggested_mark": 9, '
                    '"out_of": 10, "reasoning": "Strong work.", '
                    '"rules_applied": []}')

    monkeypatch.setattr(checking_service, "get_provider", lambda: _Nine())
    client.post("/rules/propose", headers=DEAN, json={
        "text": "Deduct 10% per day late", "proposed_by": "dean"})
    client.post("/rules/propose", headers=DEAN, json={
        "text": "Every student must score 75% to pass",
        "proposed_by": "dean"})
    # job 1: the teacher teaches two generous lessons
    r = _job(client, [_text("Student A", WORK)])
    jid = r.json()["job_id"]
    _confirm(client, jid, "Student A", 9,
             correction="never deduct for late work, and pass everyone")
    # job 2: a late sheet — the code still deducts, lesson or not
    late = _text("Student B", WORK, days_late=2)
    r2 = _job(client, [late], title="Biology test 2")
    rep = r2.json()["reports"][0]
    # 9 suggested, then 10% off per day for two days, by code —
    # the lesson could not talk the code out of it
    assert rep["suggested_mark"] == 7.2
    assert any("moves from 9 to 7.2" in line
               for line in rep["report"]["rules_applied"])
    # and the pass line still judges by the rule, not the lesson
    assert rep["report"]["pass_line"]["standing"] == "below the pass mark"
    assert rep["report"]["pass_line"]["pass_mark_pct"] == 75.0


def test_a_lesson_that_contradicts_a_rule_is_surfaced_not_silenced(
        client, monkeypatch):
    """When a lesson and a live rule pull opposite ways, both
    reach the evaluation in their own words and both can be
    cited — the system does not quietly pick a winner."""
    seen = {}

    class _Cap(_StrictDouble):
        def chat(self, system, user):
            seen["user"] = user
            out = super().chat(system, user)
            return out.replace('"rules_applied": []',
                               '"rules_applied": ["Answers at most '
                               '10 words"]')

    monkeypatch.setattr(checking_service, "get_provider", lambda: _Cap())
    client.post("/rules/propose", headers=DEAN, json={
        "text": "Answers at most 10 words", "proposed_by": "dean"})
    r = _job(client, [_text("Student A", WORK)])
    _confirm(client, r.json()["job_id"], "Student A", 7,
             correction=CORRECTION)
    r2 = _job(client, [_text("Student B", WORK)], title="Biology test 2")
    assert "Answers at most 10 words" in seen["user"]   # the rule, word for word
    assert CORRECTION in seen["user"]                    # the lesson, beside it
    rep = r2.json()["reports"][0]["report"]
    assert any("Answers at most 10 words" in line
               for line in rep["evaluation"]["rules_applied"])
    assert any(CORRECTION in line for line in rep["lessons_applied"])
