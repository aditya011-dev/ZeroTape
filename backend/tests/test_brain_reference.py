"""The brain reference (2026-11-14) — trained from the owner's reels.

Four behaviours land in the brain, all deterministic, all from the
record: (1) a while-you-were-away briefing in numbers, composed only
from recorded state changes since the home's last-seen point;
(2) at most ONE recommendation line on the briefing, chosen by a
fixed priority, advisory words only; (3) a triage intent — "what
needs me?" answered as a judgement over ZeroTape's own needs-you
world, never as a claim about the person's email inbox; (4) a check
intent — "is everything okay?" runs a real sweep of the caller's
visible world, problems first, and the all-clear case says what was
checked. Plus the conversation voice rules the reels teach: numbers
first when reporting work, show the actual thing, keep it brief.
"""
import os, tempfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_brain_reference.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed
from app.services import converse, meets as meets_service

DEAN = {"X-ZT-Role": "dean"}
MENTOR = {"X-ZT-Role": "mentor"}
TEACHER = {"X-ZT-Role": "teacher"}
STUDENT1 = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-001"}
STUDENT2 = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-002"}

DSA = "with dsa mentor today afternoon virtual meet"
FUTURE = "2999-01-01T00:00:00+00:00"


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


def _pending(out):
    for t in out["turns"]:
        if t.get("actions"):
            return t["actions"][0]
    return None


def _answer_of(out):
    for t in out["turns"]:
        if t.get("answer"):
            return t["answer"]
    return None


def _request_meet(client, text=DSA, headers=DEAN):
    out = _centre(client, text, headers=headers, history=[])
    pend = _pending(out)
    assert pend is not None and pend["action"] == "create_meet", out["turns"]
    r = client.post("/centre/confirm", json={"pending": pend}, headers=headers)
    assert r.status_code == 200, r.text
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


def _settle_one_contract(client):
    r = client.post("/contracts",
                    json={"proposer": "Dean", "action": "request_tas",
                          "params": {"module": "CS201", "tas": 1, "weeks": 6},
                          "rationale": "within policy"}, headers=DEAN)
    assert r.status_code == 200, r.text
    assert r.json()["status"] in ("COMMITTED", "REJECTED", "ESCALATED")
    return r.json()


def _briefing(client, headers=DEAN, since=None):
    from urllib.parse import quote
    url = "/briefing" + (f"?since={quote(since, safe='')}" if since else "")
    r = client.get(url, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


# ---------------------------------------------------------------- briefing

def test_briefing_reports_a_staged_meet_in_numbers(client):
    meet = _request_meet(client)
    _answer_meet(client, meet["id"], "accept", MENTOR)
    out = _briefing(client)
    kinds = [e["kind"] for e in out["events"]]
    assert "meet_booked" in kinds, out
    assert out["lines"][0].startswith("Since you were last here:")
    assert any(line == "1 meeting booked." for line in out["lines"]), out["lines"]
    # Numbers first: every change line opens with its count.
    for line in out["lines"][1:]:
        assert line[0].isdigit(), line
    # One recommendation line, and only one, in the pinned shape.
    rec = out["recommendation"]
    assert rec and rec.startswith("What I would do next:")
    assert "\n" not in rec


def test_briefing_counts_settled_decisions(client):
    _settle_one_contract(client)
    out = _briefing(client)
    assert any(e["kind"] == "decision" for e in out["events"]), out
    assert any("1 decision settled" in line for line in out["lines"]), out["lines"]


def test_briefing_is_silent_when_nothing_changed(client):
    out = _briefing(client, since=FUTURE)
    assert out["events"] == [] and out["lines"] == []
    assert out["recommendation"] is None and out["newest"] is None
    # And once the home has shown a point, nothing at or before it
    # is ever reported again.
    meet = _request_meet(client)
    _answer_meet(client, meet["id"], "accept", MENTOR)
    first = _briefing(client)
    assert first["events"], "the staged booking must be reported once"
    second = _briefing(client, since=first["newest"])
    assert second["events"] == [] and second["lines"] == []


def test_briefing_never_shows_a_student_someone_elses_meet(client):
    meet = _request_meet(client)
    _answer_meet(client, meet["id"], "accept", MENTOR)
    out = _briefing(client, headers=STUDENT2)
    joined = " ".join(out["lines"]).lower()
    assert "meeting booked" not in joined and "meeting ask" not in joined, out


# ----------------------------------------------------------- recommendation

def test_recommendation_counter_waiting_beats_the_course_line(client):
    meet = _request_meet(client)
    _answer_meet(client, meet["id"], "counter", MENTOR, words="tomorrow morning")
    out = _briefing(client)
    rec = out["recommendation"] or ""
    # CS201 sits past its failing line in the seed — the counter
    # waiting on the Dean still wins, by the pinned priority.
    assert "answer the meeting time" in rec and "offered" in rec, rec
    assert "look at" not in rec


def test_recommendation_offers_the_follow_up_for_the_longest_wait(client):
    _request_meet(client)          # WAITING — the mentor never answers
    _settle_one_contract(client)   # a change, so the briefing speaks
    out = _briefing(client)
    rec = out["recommendation"] or ""
    assert "follow up on your meeting ask" in rec, rec
    assert rec.startswith("What I would do next:")


# ------------------------------------------------------------------- triage

def test_triage_counts_first_and_names_the_ask(client):
    _request_meet(client)
    ans = _answer_of(_centre(client, "what needs me?", headers=MENTOR, history=[]))
    assert ans and ans["intent"] == "triage", ans
    # Counts first: the header carries the total before any item.
    assert ans["summary"].startswith("What needs you, from ZeroTape's record — ")
    assert "meeting ask from" in ans["summary"]
    assert ans["results"]["counts"].get("meeting_asks") == 1
    assert ans["results"]["lines"], "the items themselves are listed"


def test_triage_is_scoped_to_the_caller(client):
    _request_meet(client)
    # The teacher is not a side of the Dean–mentor meet: it is not
    # theirs to see in triage either.
    ans = _answer_of(_centre(client, "what needs me?", headers=TEACHER, history=[]))
    assert ans and ans["intent"] == "triage"
    assert "meeting ask from" not in ans["summary"]
    # The Dean asked — the ask waits on the mentor, not on the Dean.
    ans = _answer_of(_centre(client, "what needs me?", headers=DEAN, history=[]))
    assert "meeting ask from" not in ans["summary"]


def test_triage_inbox_words_never_claim_the_mailbox(client):
    _request_meet(client)
    r = client.post("/ask", json={"question": "what is in my inbox?"},
                    headers=MENTOR)
    assert r.status_code == 200, r.text
    ans = r.json()
    assert ans["intent"] == "triage"
    assert "ZeroTape" in ans["summary"]
    assert "gmail" not in ans["summary"].lower()
    assert "email inbox" not in ans["summary"].lower()


def test_triage_empty_case_names_the_next_thing(client):
    ans = _answer_of(_centre(client, "what needs me?", headers=STUDENT2, history=[]))
    assert ans and ans["intent"] == "triage"
    assert "Nothing needs you right now" in ans["summary"]
    assert "The next thing coming is" in ans["summary"]


def test_triage_beats_the_short_status_summary_in_the_centre(client):
    # The teacher home's own starter chip — its words overlap the
    # conversation path's status patterns, and triage is the fuller
    # answer it must get.
    ans = _answer_of(_centre(client, "What needs my attention this week?",
                             headers=TEACHER, history=[]))
    assert ans and ans["intent"] == "triage", ans


def test_triage_and_check_keep_teacher_mentor_parity(client):
    seen = {}
    for name, headers in (("teacher", TEACHER), ("mentor", MENTOR)):
        tri = _answer_of(_centre(client, "what needs me?", headers=headers, history=[]))
        chk = _answer_of(_centre(client, "is everything okay?", headers=headers, history=[]))
        assert tri["intent"] == "triage" and chk["intent"] == "check"
        seen[name] = (set(tri["results"]["counts"]), chk["results"]["problems"])
    # Parity of ACCESS stands: same intents, same count kinds, both
    # answered from the record. The problem COUNT is no longer pinned
    # equal (fixing pass, 2026-11-25, Personal Jarvis law): the check
    # now sweeps each seat's OWN courses — the teacher seat's world
    # is the subjects they teach, the mentor's is their class's
    # subjects — so two different people can honestly see different
    # numbers of problems. Equal treatment, own world.
    assert seen["teacher"][0] == seen["mentor"][0]
    assert seen["teacher"][1] >= 1 and seen["mentor"][1] >= 1


# -------------------------------------------------------------------- check

def test_check_reports_problems_first(client):
    ans = _answer_of(_centre(client, "is everything okay?", headers=DEAN, history=[]))
    assert ans and ans["intent"] == "check", ans
    assert ans["results"]["problems"] >= 1
    # Problems first: the failing course leads the list, and every
    # problem line is in the card lines, in order.
    assert "CS201 is past its failing line" in ans["summary"]
    assert ans["results"]["lines"][0].startswith("CS201 is past its failing line")
    assert ".." not in ans["summary"]  # no doubled full stops


def test_check_all_clear_says_what_was_checked(client):
    # A quiet student world: this student's deadlines spread far
    # apart, no meets, nothing due soon, no clashes.
    with db.conn() as c:
        rows = c.execute("SELECT id FROM deadlines WHERE student_id='s-001' "
                         "ORDER BY id").fetchall()
        for i, r in enumerate(rows):
            c.execute("UPDATE deadlines SET due_date=date('now', ?) WHERE id=?",
                      (f"+{30 + i * 9} days", r["id"]))
    ans = _answer_of(_centre(client, "check everything", headers=STUDENT1, history=[]))
    assert ans and ans["intent"] == "check", ans
    assert ans["results"]["problems"] == 0
    assert "all clear" in ans["summary"]
    assert "I checked" in ans["summary"]
    assert "The next thing coming is" in ans["summary"]


def test_check_is_scoped_for_students(client):
    ans = _answer_of(_centre(client, "is everything okay?", headers=STUDENT1, history=[]))
    assert ans and ans["intent"] == "check"
    # A student's check never reports another student's world: no
    # course failing lines (a staff view) reach a student.
    assert "out of 100 students are failing" not in ans["summary"]


# ------------------------------------------------------- conversation voice

def test_conversation_voice_rules_are_in_the_prompt(client):
    system = converse.CONVERSE_SYSTEM
    assert "lead with the numbers" in system
    assert "show the actual thing itself" in system
    assert "as short as it can be" in system
    # The older laws ride along untouched.
    assert "identity law" in system
    assert "Promise discipline, absolute" in system
