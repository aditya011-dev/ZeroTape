"""Record intents + the identity law (v2.0.0-beta.29.1).

The owner live-tested beta.29 as Dean and asked his home "any
serious dates clashing". The Centre routed it to open conversation,
whose prompt then said — in so many words — that "this chat does
not contain the university's scheduling records". His ruling: that
sentence must be impossible. ZeroTape is not "a chat" that lacks
the records; it IS the whole system, and its records are its own
memory.

These tests pin, with NO AI key (ZT_AI_PROVIDER=local — the owner's
Groq is rate-limited, so the fix must work fully offline):

- rankings, date clashes and the coming planner are answered by
  /centre AND /ask from the seeded record, with real names, numbers
  and dates;
- a battery of record-shaped questions never returns a deflection;
- a provider that answers WITH a deflection is caught by the
  runtime net, in both the conversation path and the adviser path;
- students get their own standing only — never other students'
  names or marks;
- "best agent" still belongs to the agent-trust intent.
"""
import os, tempfile
from datetime import date, timedelta

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_record_intents.db")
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
STUDENT3 = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-003"}

FORBIDDEN = ("this chat does not contain", "this chat does not hold",
             "do not contain", "does not contain",
             "records you have shown", "i don't have access",
             "i do not have access", "as a chat", "cannot answer",
             "data pack")

DEFLECTION = ("I'm sorry, but this chat does not contain the "
              "university's scheduling records, so I can't see any "
              "specific date conflicts or help with that.")

_MONTHS = ["January", "February", "March", "April", "May", "June", "July",
           "August", "September", "October", "November", "December"]


def _dw(d: date) -> str:
    return f"{d.day} {_MONTHS[d.month - 1]}"


@pytest.fixture()
def client():
    db.reset_db()
    seed.seed_if_empty()
    return TestClient(app)


def _centre(client, text, headers=DEAN):
    r = client.post("/centre", json={"text": text}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def _words(out) -> str:
    parts = []
    for t in out["turns"]:
        parts.append(t.get("say") or "")
        ans = t.get("answer") or {}
        parts.append(ans.get("summary") or "")
    return " ".join(parts).lower()


def _answer(out) -> dict:
    for t in out["turns"]:
        if t.get("answer"):
            return t["answer"]
    raise AssertionError(f"no answer turn in {out}")


def _assert_clean(out):
    words = _words(out)
    for bad in FORBIDDEN:
        assert bad not in words, f"deflection {bad!r} in: {words[:300]}"


# ------------------------------------------------------------ rankings

def test_centre_rankings_offline(client):
    out = _centre(client, "who are the best performers")
    _assert_clean(out)
    ans = _answer(out)
    assert ans["intent"] == "student_rankings"
    say = ans["summary"]
    # Seed truth: A and B lead with 2 of 3 right (67%).
    assert "Student A" in say and "Student B" in say and "67%" in say


def test_centre_failing_offline(client):
    out = _centre(client, "who is failing")
    _assert_clean(out)
    ans = _answer(out)
    assert ans["intent"] == "student_rankings"
    say = ans["summary"]
    # Seed truth: D and F at 0%, C at 33% — all below the pass line.
    assert "Student D" in say and "Student F" in say and "Student C" in say
    assert "0%" in say and "33%" in say


def test_rankings_course_scope_and_ask_route(client):
    r = client.post("/ask", json={"question": "best performers in CS201"},
                    headers=TEACHER)
    assert r.status_code == 200, r.text
    ans = r.json()
    assert ans["intent"] == "student_rankings"
    assert "in CS201" in ans["summary"] and "100%" in ans["summary"]


def test_agent_ranking_is_not_stolen(client):
    r = client.post("/ask", json={"question": "who is the best agent"},
                    headers=DEAN)
    assert r.json()["intent"] == "trust_ranking"


def test_student_gets_own_standing_only(client):
    out = _centre(client, "who are the best performers", STUDENT3)
    _assert_clean(out)
    ans = _answer(out)
    assert ans["intent"] == "student_rankings"
    say = ans["summary"]
    # s-003's own truth: 1 of 3 right (33%). No other student's name.
    assert "1 of 3" in say and "33%" in say
    assert "Student A" not in say and "Student B" not in say


# ---------------------------------------------------------- date clashes

def test_centre_date_clash_offline(client):
    # The owner's exact words from the beta.29 live test.
    out = _centre(client, "any serious dates clashing")
    _assert_clean(out)
    ans = _answer(out)
    assert ans["intent"] == "date_clashes"
    say = ans["summary"]
    assert "clash" in say.lower()
    # Seed truth: s-003 has CS201 (+2d) and CS205 (+4d) — 2 days apart.
    assert "Student C" in say
    assert _dw(date.today() + timedelta(days=2)) in say
    assert _dw(date.today() + timedelta(days=4)) in say


def test_clash_controlled_world(client):
    today = date.today()
    with db.conn() as c:
        cohort = c.execute("SELECT cohort FROM students WHERE id='s-002'"
                           ).fetchone()["cohort"]
        rows = [
            ("t-1", "s-002", cohort, "CS102", "Interim Report",
             (today + timedelta(days=10)).isoformat(), 10),
            ("t-2", "s-002", cohort, "CS102", "Interim Review",
             (today + timedelta(days=11)).isoformat(), 10),
            ("t-3", "s-004", cohort, "CS205", "ERD Submission",
             (today + timedelta(days=12)).isoformat(), 10),
            ("t-4", "s-005", cohort, "CS205", "ERD Submission",
             (today + timedelta(days=12)).isoformat(), 10),
        ]
        c.executemany(
            "INSERT INTO deadlines(id,student_id,cohort,module,title,due_date,"
            "weight_pct) VALUES(?,?,?,?,?,?,?)", rows)
    out = _centre(client, "are there any deadline clashes")
    _assert_clean(out)
    ans = _answer(out)
    assert ans["intent"] == "date_clashes"
    say = ans["summary"]
    # The new same-student pair, one day apart, with its dates (the
    # spoken summary caps its lines; the full set rides in results)…
    mine = [c for c in ans["results"]["clashes"] if c["student"] == "Student B"
            and "Interim Report" in c["first"] and "Interim Review" in c["second"]]
    assert mine, ans["results"]["clashes"]
    assert mine[0]["gap_days"] == 1
    assert _dw(today + timedelta(days=10)) in mine[0]["first"]
    assert _dw(today + timedelta(days=11)) in mine[0]["second"]
    # …and the same-course same-day pile-up is spoken.
    assert "same day" in say and "CS205" in say


def test_no_clash_world_says_so_and_offers_next(client):
    today = date.today()
    with db.conn() as c:
        c.execute("DELETE FROM deadlines")
        rows = [
            ("t-1", "s-001", "York 2026", "CS201", "Assignment 3",
             (today + timedelta(days=5)).isoformat(), 20),
            ("t-2", "s-001", "York 2026", "MA101", "Quiz",
             (today + timedelta(days=12)).isoformat(), 10),
            ("t-3", "s-002", "York 2026", "CS102", "Project",
             (today + timedelta(days=5)).isoformat(), 20),
        ]
        c.executemany(
            "INSERT INTO deadlines(id,student_id,cohort,module,title,due_date,"
            "weight_pct) VALUES(?,?,?,?,?,?,?)", rows)
    out = _centre(client, "any dates clashing")
    _assert_clean(out)
    ans = _answer(out)
    assert ans["intent"] == "date_clashes"
    say = ans["summary"]
    assert "no dates are clashing" in say
    assert "The next deadlines are" in say
    assert _dw(today + timedelta(days=5)) in say


def test_student_clash_is_own_only(client):
    out = _centre(client, "are my deadlines clashing", STUDENT3)
    _assert_clean(out)
    ans = _answer(out)
    assert ans["intent"] == "date_clashes"
    say = ans["summary"]
    assert "Student A" not in say and "Student F" not in say


# --------------------------------------------------------------- planner

def test_centre_planner_offline(client):
    out = _centre(client, "what is the coming planner")
    _assert_clean(out)
    ans = _answer(out)
    assert ans["intent"] == "planner"
    say = ans["summary"]
    assert "soonest first" in say
    # Seed truth: the soonest deadline in the record is s-003's, +2 days.
    first = _dw(date.today() + timedelta(days=2))
    second = _dw(date.today() + timedelta(days=3))
    assert first in say and second in say
    assert say.index(first) < say.index(second)


def test_ask_upcoming_deadlines(client):
    r = client.post("/ask", json={"question": "upcoming deadlines?"},
                    headers=DEAN)
    assert r.json()["intent"] == "planner"


# ------------------------------------------------- the deflection battery

BATTERY = (
    "who are the best performers",
    "who is doing worst",
    "which students are failing",
    "any serious dates clashing",
    "are there deadline clashes",
    "what is the coming planner",
    "what is coming up",
    "upcoming deadlines?",
    "show me the timetable",
    "what does the record say about CS201?",
    "which students need help?",
    "tell me about the planner",
    "the workload has been heavy lately",
)


def test_battery_never_deflects_offline(client):
    for q in BATTERY:
        out = _centre(client, q)
        _assert_clean(out)


class DeflectingProvider:
    """A provider that answers everything the way the beta.29 bug
    did — with a deflection. The nets must catch it."""
    name = "deflecting_fake"
    model = "fake-1"
    last_latency_ms = 1.0
    last_tokens = 15
    last_prompt_tokens = 10
    last_completion_tokens = 5

    def chat(self, system, user):
        if "understanding step" in system:
            return '{"action": null}'
        return DEFLECTION


@pytest.fixture()
def deflecting(monkeypatch):
    fake = DeflectingProvider()
    monkeypatch.setattr(ask_service.ai_provider, "get_provider", lambda: fake)
    return fake


def test_net_catches_deflection_in_conversation(client, deflecting):
    # A record-shaped statement that reaches open conversation: the
    # provider's deflection must be replaced by the honest line.
    out = _centre(client, "the workload has been heavy lately")
    _assert_clean(out)
    ans = _answer(out)
    assert "not in ZeroTape's record yet" in ans["summary"]


def test_net_catches_deflection_in_adviser(client, deflecting):
    # A record-bound question reaches the grounded adviser; its
    # deflection must never reach the reader either.
    out = _centre(client, "what does the record say about CS201?")
    _assert_clean(out)
    ans = _answer(out)
    assert "not in ZeroTape's record yet" in ans["summary"]


# --------------------------------------------------- the answer cards
# The results card under a record answer once dumped the raw rows as
# field pairs ("student: Student C · gap days: 2 · first: … · second:
# …") — machine formatting on a user surface. The payloads now carry
# ready-to-read lines and the card renders those. These tests pin the
# lines: present, sentence-shaped, ordered, and free of raw labels.

RAW_LABELS = ("gap days:", "student id:", "first:", "second:",
              "gap_days", "student_id", "cohort:", "weight pct:",
              "same day courses:")


def _lines(out):
    ans = _answer(out)
    results = ans.get("results") or {}
    lines = results.get("lines")
    assert isinstance(lines, list), f"no lines in results: {results}"
    return ans, lines


def _assert_no_raw_labels(lines):
    joined = " ".join(lines)
    for bad in RAW_LABELS:
        assert bad not in joined, f"raw label {bad!r} in card lines: {joined}"


def test_clash_card_lines_are_sentences(client):
    out = _centre(client, "any serious dates clashing")
    ans, lines = _lines(out)
    assert ans["intent"] == "date_clashes"
    assert lines, "the seed world has a clash — the card must carry lines"
    _assert_no_raw_labels(lines)
    mine = [l for l in lines if l.startswith("Student C")]
    assert mine, lines
    # 'Student C — CS201 … on 14 November and … on 16 November (2 days apart).'
    # The record's titles carry the course code — never say it twice.
    assert "CS201 CS201" not in mine[0] and "CS205 CS205" not in mine[0]
    assert "2 days apart" in mine[0]
    assert _dw(date.today() + timedelta(days=2)) in mine[0]
    assert _dw(date.today() + timedelta(days=4)) in mine[0]


def test_clash_card_lines_controlled_world(client):
    today = date.today()
    with db.conn() as c:
        cohort = c.execute("SELECT cohort FROM students WHERE id='s-002'"
                           ).fetchone()["cohort"]
        rows = [
            ("t-1", "s-002", cohort, "CS102", "Interim Report",
             (today + timedelta(days=10)).isoformat(), 10),
            ("t-2", "s-002", cohort, "CS102", "Interim Review",
             (today + timedelta(days=11)).isoformat(), 10),
            ("t-3", "s-004", cohort, "CS205", "ERD Submission",
             (today + timedelta(days=12)).isoformat(), 10),
            ("t-4", "s-005", cohort, "CS205", "ERD Submission",
             (today + timedelta(days=12)).isoformat(), 10),
            ("t-5", "s-006", cohort, "CS102", "Quiz",
             (today + timedelta(days=9)).isoformat(), 10),
            ("t-6", "s-006", cohort, "MA101", "Test",
             (today + timedelta(days=9)).isoformat(), 10),
        ]
        c.executemany(
            "INSERT INTO deadlines(id,student_id,cohort,module,title,due_date,"
            "weight_pct) VALUES(?,?,?,?,?,?,?)", rows)
    out = _centre(client, "are there any deadline clashes")
    ans, lines = _lines(out)
    assert ans["intent"] == "date_clashes"
    _assert_no_raw_labels(lines)
    pair = [l for l in lines if "Interim Report" in l]
    assert pair and "1 day apart" in pair[0], lines
    sameday = [l for l in lines
               if l.startswith("Student F") and "same day" in l]
    assert sameday and "Quiz" in sameday[0], lines
    pile = [l for l in lines if l.startswith("CS205 —")]
    assert pile and "same day" in pile[0], lines


def test_no_clash_card_has_no_lines(client):
    today = date.today()
    with db.conn() as c:
        c.execute("DELETE FROM deadlines")
        rows = [
            ("t-1", "s-001", "York 2026", "CS201", "Assignment 3",
             (today + timedelta(days=5)).isoformat(), 20),
            ("t-2", "s-001", "York 2026", "MA101", "Quiz",
             (today + timedelta(days=12)).isoformat(), 10),
            ("t-3", "s-002", "York 2026", "CS102", "Project",
             (today + timedelta(days=5)).isoformat(), 20),
        ]
        c.executemany(
            "INSERT INTO deadlines(id,student_id,cohort,module,title,due_date,"
            "weight_pct) VALUES(?,?,?,?,?,?,?)", rows)
    out = _centre(client, "any dates clashing")
    ans, lines = _lines(out)
    assert ans["intent"] == "date_clashes"
    assert lines == []


def test_rankings_card_lines_best_first(client):
    out = _centre(client, "who are the best performers")
    ans, lines = _lines(out)
    assert ans["intent"] == "student_rankings"
    _assert_no_raw_labels(lines)
    assert lines and lines[0].startswith("Student A"), lines
    assert "2 of 3 right (67%)" in lines[0]
    assert lines[1].startswith("Student B")


def test_rankings_card_lines_failing_worst_first(client):
    out = _centre(client, "who is failing")
    ans, lines = _lines(out)
    assert ans["intent"] == "student_rankings"
    _assert_no_raw_labels(lines)
    # Seed truth: D and F at 0%, then C at 33% — worst first.
    assert lines[0].startswith("Student D") and "(0%)" in lines[0], lines
    assert lines[1].startswith("Student F") and "(0%)" in lines[1], lines
    assert lines[2].startswith("Student C") and "(33%)" in lines[2], lines


def test_student_rankings_card_line_is_own(client):
    out = _centre(client, "who are the best performers", STUDENT3)
    ans, lines = _lines(out)
    assert ans["intent"] == "student_rankings"
    assert lines == ["You — 1 of 3 right (33%)"], lines


def test_planner_card_lines_soonest_first(client):
    out = _centre(client, "what is the coming planner")
    ans, lines = _lines(out)
    assert ans["intent"] == "planner"
    _assert_no_raw_labels(lines)
    assert lines, "the seed world has deadlines ahead"
    # 'CS201 Assignment 3 — Student C — 14 November' shape, soonest first.
    first = _dw(date.today() + timedelta(days=2))
    assert first in lines[0] and " — " in lines[0], lines
    assert lines[0].startswith("CS201"), lines


def test_record_intents_beat_a_deflecting_provider(client, deflecting):
    # The deterministic intents run before any provider call: even a
    # provider that only deflects cannot stop the record answering.
    out = _centre(client, "any serious dates clashing")
    _assert_clean(out)
    ans = _answer(out)
    assert ans["intent"] == "date_clashes"
    assert "Student C" in ans["summary"]
    out = _centre(client, "who are the best performers")
    assert _answer(out)["intent"] == "student_rankings"
