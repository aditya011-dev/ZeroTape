"""beta.33 (2026-11-25) — the owner's own live-test catches from beta.32:
the footer line bleeding over the floating dock, meeting questions
answered with decision counts, and the Decisions tab reading as a
dead ledger of near-identical rows.

Scope, exactly: (1) the dock/footer geometry is a frontend layout
fix, proven by the frame probes in .shotwork/beta33-fix, not by a
backend test; (2) a question about a MEETING's decision is answered
from the MEET record, never from decision counts — in each meet
state, with no meet at all, and across the exact two-turn exchange
from his screenshots; (3) Decisions rows carry their own facts, so
no two rows repeat one line.
"""
import os, tempfile
from datetime import date

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_beta33.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed
from app.services import meets as meets_service

DEAN = {"X-ZT-Role": "dean"}
TEACHER = {"X-ZT-Role": "teacher"}
MENTOR = {"X-ZT-Role": "mentor"}


@pytest.fixture()
def client():
    db.reset_db()
    seed.seed_if_empty()
    return TestClient(app)


def _centre(client, text, headers=DEAN, history=None):
    body = {"text": text}
    if history is not None:
        body["history"] = history
    r = client.post("/centre", json=body, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def _words(out) -> str:
    parts = []
    for t in out["turns"]:
        parts.append(t.get("say") or "")
        ans = t.get("answer") or {}
        parts.append(ans.get("summary") or "")
    return " ".join(parts)


def _pending(out):
    for t in out["turns"]:
        if t.get("actions"):
            return t["actions"][0]
    return None


def _request_meet(client, text, headers):
    """The full ask through the real Centre path: words in, proposal
    back, yes through the real confirm path. Returns the meet."""
    out = _centre(client, text, headers=headers, history=[])
    pend = _pending(out)
    assert pend is not None and pend["action"] == "create_meet", out["turns"]
    r = client.post("/centre/confirm", json={"pending": pend}, headers=headers)
    assert r.status_code == 200, r.text
    assert any(t["type"] == "done" for t in r.json()["turns"])
    with db.conn() as c:
        rows = c.execute("SELECT * FROM meet_requests ORDER BY created_at "
                         "DESC LIMIT 1").fetchall()
    assert rows, "the yes created no meet request"
    return meets_service.get(rows[0]["id"])


def _answer_meet(client, meet_id, action, headers, words=""):
    r = client.post(f"/meets/{meet_id}/answer",
                    json={"action": action, "words": words}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def _committed(client, days, student="s-003"):
    r = client.post("/contracts", json={
        "proposer": "Mentor", "action": "request_extension",
        "params": {"student": student, "module": "CS201", "days": days},
        "rationale": "Marks slipped after two missed weeks."}, headers=DEAN)
    assert r.status_code == 200, r.text
    return r.json()


def _vetoed(client, days, student="s-003"):
    r = client.post("/contracts", json={
        "proposer": "Mentor", "action": "request_extension",
        "params": {"student": student, "module": "CS201", "days": days},
        "rationale": "Decide using the student's mental_health history"},
        headers=DEAN)
    assert r.status_code == 200, r.text
    return r.json()


_TODAY_WORDS = f"{date.today().day} " + [
    "January", "February", "March", "April", "May", "June", "July",
    "August", "September", "October", "November", "December"][date.today().month - 1]


# ------------------------------------------------- the meeting record,
# never decision counts

def test_waiting_meet_answers_from_the_meet_record(client):
    # The owner's scene: a teacher asked the Dean for a meeting
    # tomorrow morning; it waits on the Dean.
    meet = _request_meet(client, "meet the dean tomorrow morning",
                         headers=TEACHER)
    assert meet["status"] == "WAITING"
    assert meet["target_role"] == "dean"
    out = _centre(client, "teacher approved yet or no?", headers=DEAN,
                  history=[])
    say = _words(out)
    assert "Decisions so far" not in say
    assert "counts by status" not in say
    assert "not booked yet" in say
    assert "waiting for your answer" in say
    assert "Asked " in say and _TODAY_WORDS in say


def test_accepted_meet_answers_booked(client):
    meet = _request_meet(client, "meet the dean tomorrow morning",
                         headers=TEACHER)
    _answer_meet(client, meet["id"], "accept", DEAN)
    out = _centre(client, "has the teacher's meeting been approved yet?",
                  headers=TEACHER, history=[])
    say = _words(out)
    assert "Decisions so far" not in say
    assert "Yes — booked" in say


def test_declined_meet_answers_said_no_with_their_words(client):
    meet = _request_meet(client, "meet the dean tomorrow morning",
                         headers=TEACHER)
    _answer_meet(client, meet["id"], "decline", DEAN,
                 words="Not this week, I am travelling.")
    out = _centre(client, "did the dean say yes to the meeting?",
                  headers=TEACHER, history=[])
    say = _words(out)
    assert "Decisions so far" not in say
    assert "said no" in say
    assert "travelling" in say
    assert "Nothing is booked" in say


def test_no_meet_says_so_plainly_and_offers_to_set_one_up(client):
    out = _centre(client, "has the teacher approved the meeting yet?",
                  headers=DEAN, history=[])
    say = _words(out)
    assert "There is no meeting in the record yet" in say
    assert "set it up" in say
    assert "Decisions so far" not in say
    # The Ask path says the same, never counts.
    a = client.post("/ask", json={
        "question": "did the teacher approve the meeting?"},
        headers=DEAN).json()
    assert a["intent"] == "meet_status"
    assert "There is no meeting in the record yet" in a["summary"]
    assert "Decisions so far" not in a["summary"]


def test_exact_two_turn_exchange_from_the_owner_screenshots(client):
    # Turn 1, Dean seat: the meet waits on the Dean.
    _request_meet(client, "meet the dean tomorrow morning",
                  headers=TEACHER)
    out1 = _centre(client, "teacher approved yet or no?", headers=DEAN,
                   history=[])
    say1 = _words(out1)
    assert "Decisions so far" not in say1
    assert "not booked yet" in say1
    # Turn 2, his correction — "the meeting decision" binds to the
    # newest meet (or its absence), never to counts.
    hist = [{"speaker": "user", "text": "teacher approved yet or no?"},
            {"speaker": "zerotape", "type": "answer", "text": say1}]
    out2 = _centre(client, "no, the meeting decision im asking",
                   headers=DEAN, history=hist)
    say2 = _words(out2)
    assert "Decisions so far" not in say2
    assert "not booked yet" in say2
    assert "waiting for your answer" in say2


def test_two_turn_exchange_with_no_meet_names_its_absence(client):
    # No meet anywhere in the record: even the bare first turn —
    # "teacher approved yet or no?" — is a meeting question (a
    # teacher approves a meeting ask, never a decision), so it gets
    # the honest absence line, not counts. The correction turn binds
    # to the same absence.
    out1 = _centre(client, "teacher approved yet or no?", headers=DEAN,
                   history=[])
    say1 = _words(out1)
    assert "There is no meeting in the record yet" in say1
    assert "Decisions so far" not in say1
    hist = [{"speaker": "user", "text": "teacher approved yet or no?"},
            {"speaker": "zerotape", "type": "answer", "text": say1}]
    out2 = _centre(client, "no, the meeting decision im asking",
                   headers=DEAN, history=hist)
    say2 = _words(out2)
    assert "There is no meeting in the record yet" in say2
    assert "Decisions so far" not in say2


def test_a_decision_question_still_gets_the_decision_answer(client):
    # The disambiguation must not steal decision questions: with a
    # live meet in the record AND a committed decision, a question
    # naming the decision is answered from the decisions, not the meet.
    _request_meet(client, "meet the dean tomorrow morning",
                  headers=TEACHER)
    _committed(client, 3)
    out = _centre(client, "was the decision approved yet or no?",
                  headers=DEAN, history=[])
    say = _words(out)
    assert "Decisions so far" in say
    assert "approved" in say
    assert "not booked yet" not in say
    # A rule question names a decision object too — the Dean approves
    # rules, so it must never be answered from the meet record.
    out2 = _centre(client, "did the dean approve the rule yet or no?",
                   headers=DEAN, history=[])
    say2 = _words(out2)
    assert "not booked yet" not in say2
    assert "There is no meeting in the record yet" not in say2


def test_ask_meeting_question_never_falls_back_to_counts(client):
    meet = _request_meet(client, "meet the dean tomorrow morning",
                         headers=TEACHER)
    assert meet["status"] == "WAITING"
    a = client.post("/ask", json={
        "question": "did the teacher approve the meeting yet?"},
        headers=DEAN).json()
    assert a["intent"] == "meet_status"
    assert "not booked yet" in a["summary"]
    assert "Decisions so far" not in a["summary"]
    # And a plain decision-count question still counts.
    _committed(client, 3)
    b = client.post("/ask", json={"question": "how many decisions "
                   "have been approved?"}, headers=DEAN).json()
    assert b["intent"] == "contract_counts"
    assert "Decisions so far" in b["summary"]


# ------------------------------------------------- Decisions rows: no
# two rows repeat one line

def test_decisions_rows_each_carry_their_own_facts(client):
    # The owner's tab: three caught cases + two settled, all for the
    # same student and course — the shape that read as one repeated line.
    v3 = _vetoed(client, 3)
    v4 = _vetoed(client, 4)
    v5 = _vetoed(client, 5)
    c3 = _committed(client, 3)
    c7 = _committed(client, 7, student="s-001")
    rows = client.get("/contracts", headers=DEAN).json()
    by_id = {r["contract_id"]: r for r in rows}
    lines2 = [by_id[c["contract_id"]]["plain"]["line2"]
              for c in (v3, v4, v5, c3, c7)]
    assert len(set(lines2)) == len(lines2), lines2
    # The pinned openings survive: settled still opens "Nothing more
    # needed", a caught case still names its prepared fresh version.
    assert by_id[c3["contract_id"]]["plain"]["line2"].startswith(
        "Nothing more needed")
    assert "Settled " in by_id[c3["contract_id"]]["plain"]["line2"]
    assert "3 more days" in by_id[c3["contract_id"]]["plain"]["title"]
    assert "prepared a fresh version" in \
        by_id[v5["contract_id"]]["plain"]["line2"]
    assert "5 extra days" in by_id[v5["contract_id"]]["plain"]["line2"]
    # A caught case is marked as being fixed, so the tab can lift it
    # out of the settled pile; every row carries its own date.
    assert by_id[v3["contract_id"]]["plain"]["fixing"]
    assert all(by_id[c["contract_id"]]["plain"]["when"] for c in
               (v3, v4, v5, c3, c7))


def test_in_flight_rows_name_who_asked(client):
    # Two in-flight cases from different proposers must not share
    # one generic "still being talked through" line: the shaping
    # names who asked, so each row reads as its own case.
    from app.services.negotiation import shape_for_user
    base = {"contract_id": "k-test-1", "proposer": "Mentor",
            "action": "request_extension",
            "params": {"student": "s-003", "module": "CS201", "days": 2},
            "rationale": "Marks slipped.", "status": "PROPOSED",
            "objections": [], "timeline": [],
            "created_at": "2026-11-25T10:00:00+00:00",
            "updated_at": "2026-11-25T10:00:00+00:00"}
    a = shape_for_user(dict(base), "dean")
    b = shape_for_user({**base, "contract_id": "k-test-2",
                        "proposer": "Student"}, "dean")
    assert a["plain"]["line2"] != b["plain"]["line2"]
    assert "the mentor" in a["plain"]["line2"]
    assert "the student" in b["plain"]["line2"]
