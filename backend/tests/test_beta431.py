"""beta.43.1 — record questions must reach the record.

The owner live-tested beta.43 on the demo class, as Dean, and asked
his home three plain questions. All three were answered by open
conversation, labelled "general knowledge — not the record":

- "Which students are falling behind?" — "The record does not yet
  show any students flagged as falling behind…" (false: the record
  shows seven of thirty under the pass mark in SCM alone);
- "How is each course doing?" — "The record does not yet contain a
  summary of how each course is performing…" (false, plus filler);
- "any meetings" — "no meetings recorded", padded with the same
  Python Lab deadline repeated once per student, raw rows and all.

The phrasings simply missed the deterministic record intents and
fell through to the conversation path, which cannot ground them.
These tests pin the routing on the owner's own dataset: the three
exact questions (plus natural variants) are answered from the
record, in the record's own voice — counts in words, per course,
names where the seat may see them — and a student seat only ever
hears about themselves. They also pin the beta.43-flagged "/100"
remainder swept in the same pass (converse status lines, the mail
floor, the report-card rationale) and the aggregated shape of
whats_coming_bits for staff.

"No provider" is the pinned condition (ZT_AI_PROVIDER=local): the
fix must hold fully offline, exactly as the owner runs it.
"""
import os, re, tempfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_beta431.db")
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
from app.services import converse as converse_service
from app.services import mail as mail_service
from app.services import meets as meets_service
from app.services import negotiation as negotiation_service
from app.services import reportcard as reportcard_service

DEAN = {"X-ZT-Role": "dean"}
TEACHER = {"X-ZT-Role": "teacher"}
ADITYA = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-001"}
AISHA = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-028"}


@pytest.fixture()
def demo_client(monkeypatch):
    monkeypatch.setenv("ZT_DATASET", "demo-class")
    db.reset_db()
    seed.seed_if_empty()
    monkeypatch.delenv("ZT_DATASET", raising=False)
    return TestClient(app)


@pytest.fixture()
def plain_client():
    db.reset_db()
    seed.seed_if_empty()
    return TestClient(app)


def _centre(client, text, headers=DEAN):
    r = client.post("/centre", json={"text": text}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def _answer(out) -> dict:
    for t in out["turns"]:
        if t.get("answer"):
            return t["answer"]
    raise AssertionError(f"no answer turn in {out}")


def _ask(client, question, headers=DEAN) -> dict:
    r = client.post("/ask", json={"question": question}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def _assert_record(ans: dict):
    """The answer came from the record: the record's own source
    line, and no general-knowledge label anywhere on it."""
    assert "Worked out from ZeroTape's real" in (ans.get("data_source") or "")
    assert "general knowledge" not in str(ans).lower()
    assert "out of 100" not in ans["summary"]


# ------------------------------------------------------- falling behind

def test_centre_falling_behind_dean_demo(demo_client):
    # The owner's exact words, on his own dataset.
    ans = _answer(_centre(demo_client, "Which students are falling behind?"))
    _assert_record(ans)
    assert ans["intent"] == "falling_behind"
    say = ans["summary"]
    # Demo truth: SCM 7 of 30 below, DCA 4, PY 3, PHY 3, EVS 2.
    assert "SCM" in say and "seven of thirty" in say
    assert "DCA" in say and "four of thirty" in say
    assert "Aisha Rahman" in say and "Varun Shetty" in say
    assert "Naina Sethi" in say


def test_ask_falling_behind_variants(demo_client):
    for q in ("which students are struggling",
              "who is slipping",
              "students falling behind in SCM"):
        ans = _ask(demo_client, q)
        _assert_record(ans)
        assert ans["intent"] == "falling_behind", q
    # Scoped to the named course only.
    ans = _ask(demo_client, "students falling behind in SCM")
    assert "seven of thirty" in ans["summary"]
    assert "DCA" not in ans["summary"]


def test_at_risk_keeps_its_own_intent(demo_client):
    # "Who is at risk?" has a pinned deterministic answer already
    # (the workload list) — it must not be stolen by the new intent.
    ans = _ask(demo_client, "Who is at risk?")
    assert ans["intent"] == "at_risk"


def test_student_falling_behind_own_only(demo_client):
    # Aisha Rahman (s-028) is under the line in SCM, EVS and DCA.
    ans = _answer(_centre(demo_client,
                          "which students are falling behind?", AISHA))
    _assert_record(ans)
    assert ans["intent"] == "falling_behind"
    say = ans["summary"]
    assert "SCM" in say and "under the pass mark" in say
    # Nobody else's name, nobody else's count.
    for other in ("Varun Shetty", "Naina Sethi", "seven of thirty"):
        assert other not in say
    # Aditya (s-001) is over the line everywhere: told so, plainly,
    # and shown nobody else.
    ans = _answer(_centre(demo_client,
                          "which students are falling behind?", ADITYA))
    assert ans["intent"] == "falling_behind"
    assert "not under the pass mark" in ans["summary"]
    assert "Aisha" not in ans["summary"]


# ------------------------------------------------------- course status

def test_centre_course_status_dean_demo(demo_client):
    # The owner's exact words.
    ans = _answer(_centre(demo_client, "How is each course doing?"))
    _assert_record(ans)
    assert ans["intent"] == "course_status"
    say = ans["summary"]
    for code in ("SCM", "DCA", "PY", "PHY", "EVS"):
        assert code in say
    # The Courses page's own truth: SCM seven of thirty, past the
    # line; the other four keeping up.
    assert "seven of thirty students are under the pass mark" in say
    assert "Needs attention" in say
    assert say.count("Keeping up") == 4
    # Worst first, as the page orders them.
    assert say.index("SCM") < say.index("EVS")


def test_ask_course_status_variants(demo_client):
    ans = _ask(demo_client, "how are the courses doing")
    assert ans["intent"] == "course_status"
    ans = _ask(demo_client, "how is SCM doing")
    _assert_record(ans)
    assert ans["intent"] == "course_status"
    assert "SCM" in ans["summary"] and "DCA" not in ans["summary"]


# ------------------------------------------------------------- meetings

def test_centre_any_meetings_none_demo(demo_client):
    # The owner's exact words. The demo record holds no meetings:
    # the plain line, and NOTHING padded onto it.
    ans = _answer(_centre(demo_client, "any meetings"))
    _assert_record(ans)
    assert ans["intent"] == "meetings"
    say = ans["summary"]
    assert "There is no meeting in the record yet" in say
    assert "deadline" not in say.lower()
    assert "Python Lab Assignment" not in say
    assert "Aisha" not in say and "Aditya" not in say


def test_meetings_lists_the_real_record(demo_client):
    dean = meets_service.identity_for("dean")
    mentor = meets_service.identity_for("mentor")
    meets_service.create_request(
        requester=mentor, target=dean, module=None,
        topic="the Semester 1 results review",
        when_words="tomorrow morning", day_offset=1,
        daypart="morning", virtual=True)
    ans = _answer(_centre(demo_client, "any meetings"))
    _assert_record(ans)
    assert ans["intent"] == "meetings"
    say = ans["summary"]
    assert "the Semester 1 results review" in say
    assert "waiting for your answer" in say
    ans = _ask(demo_client, "my meetings")
    assert ans["intent"] == "meetings"
    assert "the Semester 1 results review" in ans["summary"]
    # A seat that is not a party hears the plain no-meeting line.
    ans = _answer(_centre(demo_client, "any meetings", TEACHER))
    assert ans["intent"] == "meetings"
    assert "There is no meeting in the record yet" in ans["summary"]


def test_meeting_status_questions_still_theirs(demo_client):
    # The beta.33 intent keeps its questions: a state question about
    # a meeting is not a listing question.
    ans = _ask(demo_client, "did the teacher approve the meeting yet?")
    assert ans["intent"] == "meet_status"


# ------------------------------------------- the aggregated what's-coming

def test_whats_coming_bits_aggregates_for_staff(demo_client):
    bits = " ".join(converse_service.whats_coming_bits("dean", None))
    # No raw student ids, ever — the old shape named them.
    assert not re.search(r"\bs-\d{3}\b", bits)
    # Demo truth: four assignments land inside two weeks, each for
    # the whole class of thirty.
    assert "four assignments fall in the next two weeks" in bits
    assert "for thirty students" in bits
    assert "Python Lab Assignment (PY)" in bits


# ------------------------------------------------ the "/100" remainder

def test_status_payload_counts_in_words_demo(demo_client):
    out = converse_service.status_payload("dean", None, "")
    assert "out of 100" not in out["summary"]
    assert "The one to watch is SCM" in out["summary"]
    assert "seven of thirty students are failing it" in out["summary"]


def test_mail_floor_counts_in_words_demo(demo_client):
    with db.conn() as c:
        mod = dict(c.execute("SELECT * FROM modules WHERE id='SCM'")
                     .fetchone())
    facts = {**mail_service._module_facts(mod), "first_name": ""}
    bodies = set()
    for i in range(12):
        _subject, body = mail_service._floor_message(
            "course_line_teacher", f"key-{i}", facts, True)
        assert "out of 100" not in body
        # One variant opens a sentence with the clause, capitalised.
        assert "seven of thirty students are failing it" in body.lower()
        bodies.add(body)
    # Both floor variants were exercised and both speak in words.
    assert any("has crossed its line" in b for b in bodies)
    assert any("I am writing about SCM" in b for b in bodies)


def test_reportcard_rationale_counts_in_words(plain_client):
    out = reportcard_service._failing_module(negotiation_service,
                                             "probe")
    rows = [c for c in ask_service._contracts()
            if c["contract_id"] == out["contract_id"]]
    assert rows, "the scenario contract is on the record"
    rationale = rows[0]["rationale"]
    assert "out of 100" not in rationale
    # Default-seed CS201 truth: sixty-one of 180 under the pass mark.
    assert "sixty-one of 180 students are under the pass mark" in rationale
