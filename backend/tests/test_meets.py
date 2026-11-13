"""Meets (v2.0.0-beta.30) — personal-agent meeting booking.

The owner's end-to-end ownership standard, first proof: a person
gives the job once and their ZeroTape owns it — the ask lands in the
other person's own home, they answer there (tap answers, or typed
replies in their thread), both sides hold the result, the requester
hears the answer back, and every move sits in the proof chain.

These tests walk the whole lifecycle offline: request -> proposal ->
yes -> WAITING -> accept / decline / counter -> BOOKED / DECLINED /
CLOSED, plus clash notes, the bounded nudge, the counter bound,
Mentor = Teacher parity, a student requester end to end, and the
privacy rule (a third person never sees a pair's meet).
"""
import os, tempfile
from datetime import date

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_meets.db")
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
MENTOR = {"X-ZT-Role": "mentor"}
TEACHER = {"X-ZT-Role": "teacher"}
ASSISTANT = {"X-ZT-Role": "assistant"}
STUDENT1 = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-001"}
STUDENT2 = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-002"}

DSA = "with dsa mentor today afternoon virtual meet"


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


def _words(out) -> str:
    parts = []
    for t in out["turns"]:
        parts.append(t.get("say") or "")
        ans = t.get("answer") or {}
        parts.append(ans.get("summary") or "")
    return " ".join(parts)


def _request_meet(client, text=DSA, headers=DEAN):
    """The full ask: words in the Centre, proposal back, yes given
    through the real confirm path. Returns the meet as created."""
    out = _centre(client, text, headers=headers, history=[])
    pend = _pending(out)
    assert pend is not None and pend["action"] == "create_meet", out["turns"]
    r = client.post("/centre/confirm", json={"pending": pend},
                    headers=headers)
    assert r.status_code == 200, r.text
    done = [t for t in r.json()["turns"] if t["type"] == "done"]
    assert done, r.json()["turns"]
    with db.conn() as c:
        rows = c.execute("SELECT * FROM meet_requests ORDER BY created_at "
                         "DESC LIMIT 1").fetchall()
    assert rows, "the yes created no meet request"
    return meets_service.get(rows[0]["id"])


def _answer(client, meet_id, action, headers, words=""):
    r = client.post(f"/meets/{meet_id}/answer",
                    json={"action": action, "words": words},
                    headers=headers)
    return r


def _list(client, headers):
    r = client.get("/meets", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def _meet_audit_events(meet_id):
    with db.conn() as c:
        rows = c.execute("SELECT payload FROM audit").fetchall()
    return [db.jload(r["payload"], {}) for r in rows
            if db.jload(r["payload"], {}).get("kind") == "meet_request"
            and db.jload(r["payload"], {}).get("meet_id") == meet_id]


# ------------------------------------------------------------ lifecycle

def test_accept_books_both_sides_with_callback_and_receipt(client):
    meet = _request_meet(client)
    assert meet["status"] == "WAITING"
    assert meet["target_role"] == "mentor" and meet["module"] == "CS201"
    assert meet["receipt_id"]

    # The target's home holds the ask, needing their answer.
    view = _list(client, MENTOR)
    incoming = [m for m in view["incoming"] if m["id"] == meet["id"]]
    assert incoming and incoming[0]["needs_my_answer"] is True
    assert "CS201" in incoming[0]["topic"]

    # Accept -> BOOKED at the asked-for time.
    r = _answer(client, meet["id"], "accept", MENTOR)
    assert r.status_code == 200, r.text
    booked = r.json()
    assert booked["status"] == "BOOKED"
    assert booked["when_label"] == "today afternoon"
    assert booked["receipt_id"] == meet["receipt_id"]

    # Both sides hold it on their meets lists.
    assert any(m["id"] == meet["id"]
               for m in _list(client, MENTOR)["booked"])
    assert any(m["id"] == meet["id"]
               for m in _list(client, DEAN)["booked"])

    # The callback: the requester's home hears the answer.
    notices = _list(client, DEAN)["notices"]
    mine = [n for n in notices if n["meet_id"] == meet["id"]]
    assert mine and mine[0]["text"].startswith("Booked —")
    assert "today afternoon" in mine[0]["text"]
    # The sentence is built once — the person and the time are each
    # named exactly once (a frame caught both doubled once).
    assert mine[0]["text"].count(" with ") == 1
    assert mine[0]["text"].count("today afternoon") == 1

    # Status questions now answer BOOKED, with the time.
    out = _centre(client, "booked or no ?", history=[])
    words = _words(out)
    assert "Yes — booked" in words and "today afternoon" in words
    # The person is named exactly once in the sentence (a frame
    # caught the topic's "with the mentor" doubled once).
    summary = next(t["answer"]["summary"] for t in out["turns"]
                   if t.get("answer"))
    assert summary.count("Data Structures") == 1

    # The proof chain carries the whole story.
    events = [e["event"] for e in _meet_audit_events(meet["id"])]
    assert events == ["created", "accepted"], events


def test_decline_reaches_the_requester(client):
    meet = _request_meet(client)
    r = _answer(client, meet["id"], "decline", MENTOR,
                words="too much on today")
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "DECLINED"
    notices = _list(client, DEAN)["notices"]
    mine = [n for n in notices if n["meet_id"] == meet["id"]]
    assert mine and "said no" in mine[0]["text"]
    assert "too much on today" in mine[0]["text"]
    out = _centre(client, "booked or no ?", history=[])
    words = _words(out)
    assert "did not happen" in words and "Nothing is booked" in words
    events = [e["event"] for e in _meet_audit_events(meet["id"])]
    assert events == ["created", "declined"], events


def test_counter_then_requester_accepts_at_the_new_time(client):
    meet = _request_meet(client)
    r = _answer(client, meet["id"], "counter", MENTOR,
                words="evening works")
    assert r.status_code == 200, r.text
    countered = r.json()
    assert countered["status"] == "COUNTERED"
    assert countered["when_label"] == "today evening"

    # The requester holds the counter, needing THEIR answer now.
    view = _list(client, DEAN)
    mine = [m for m in view["outgoing"] if m["id"] == meet["id"]]
    assert mine and mine[0]["needs_my_answer"] is True
    notices = [n for n in view["notices"] if n["meet_id"] == meet["id"]]
    assert notices and "offered today evening instead" in notices[0]["text"]

    # The status answer tells the truth mid-flight.
    out = _centre(client, "what about my meet ?", history=[])
    words = _words(out)
    assert "not booked yet" in words and "today evening" in words
    assert "your answer" in words

    r = _answer(client, meet["id"], "accept", DEAN)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "BOOKED"
    assert r.json()["when_label"] == "today evening"
    events = [e["event"] for e in _meet_audit_events(meet["id"])]
    assert events == ["created", "countered", "accepted"], events


def test_counter_then_requester_declines_closes_it(client):
    meet = _request_meet(client)
    _answer(client, meet["id"], "counter", MENTOR, words="evening works")
    r = _answer(client, meet["id"], "decline", DEAN)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "CLOSED"
    out = _centre(client, "booked or no ?", history=[])
    assert "closed" in _words(out)


def test_counter_bound_two_offers_then_a_fresh_ask(client):
    meet = _request_meet(client)
    assert _answer(client, meet["id"], "counter", MENTOR,
                   words="evening works").status_code == 200
    assert _answer(client, meet["id"], "counter", DEAN,
                   words="tomorrow morning").status_code == 200
    r = _answer(client, meet["id"], "counter", MENTOR,
                words="tomorrow evening")
    assert r.status_code == 400, r.text
    assert "fresh ask" in r.json()["detail"]
    # The meet itself is untouched by the refused third offer.
    still = meets_service.get(meet["id"])
    assert still["status"] == "COUNTERED"
    assert still["counters_used"] == 2


def test_only_the_side_whose_move_it_is_can_answer(client):
    meet = _request_meet(client)
    # The requester cannot accept their own ask.
    r = _answer(client, meet["id"], "accept", DEAN)
    assert r.status_code == 400
    # A third person cannot answer at all.
    r = _answer(client, meet["id"], "accept", TEACHER)
    assert r.status_code == 403


# ------------------------------------------------------------ clash note

def test_clash_note_for_a_booked_meet_in_the_same_bucket(client):
    first = _request_meet(client)
    _answer(client, first["id"], "accept", MENTOR)
    second = _request_meet(client)
    view = _list(client, MENTOR)
    mine = [m for m in view["incoming"] if m["id"] == second["id"]]
    assert mine and mine[0].get("clash_note")
    assert "already have a booked meet" in mine[0]["clash_note"]


def test_clash_note_for_work_due_that_day_in_their_courses(client):
    # Find, from the record itself, a day when work is due in a
    # course one of the mentors mentors — then ask that mentor for a
    # meet that day and read their ZeroTape's note.
    with db.conn() as c:
        mentors = [dict(r) for r in c.execute(
            "SELECT * FROM people WHERE role='mentor'").fetchall()]
        deadlines = [dict(r) for r in c.execute(
            "SELECT * FROM deadlines").fetchall()]
    staged = None
    for person in mentors:
        courses = {m["id"] for m in _modules_of(person["name"])}
        for d in deadlines:
            if d["module"] in courses:
                offset = (date.fromisoformat(d["due_date"])
                          - date.today()).days
                if offset >= 0:
                    staged = (person, offset)
                    break
        if staged:
            break
    assert staged, "the seed holds no mentor-course deadline to stage"
    person, offset = staged
    target = meets_service.identity_for_person(person["id"])
    requester = meets_service.identity_for("dean")
    meet = meets_service.create_request(
        requester=requester, target=target, module=None,
        topic="a meeting with the mentor", when_words="",
        day_offset=offset, daypart=None, virtual=False)
    note = meets_service.clash_note(meet)
    assert note and "work due that day" in note


def _modules_of(mentor_name):
    with db.conn() as c:
        return [dict(r) for r in c.execute(
            "SELECT * FROM modules WHERE mentor=?",
            (mentor_name,)).fetchall()]


def test_no_clash_note_when_the_day_is_clear(client):
    meet = _request_meet(client, text="meet the dean tomorrow morning",
                         headers=MENTOR)
    view = _list(client, DEAN)
    mine = [m for m in view["incoming"] if m["id"] == meet["id"]]
    assert mine and not mine[0].get("clash_note")


# ----------------------------------------------------------------- nudge

def test_nudge_offer_confirm_and_the_bound(client):
    meet = _request_meet(client)
    out = _centre(client, "booked or no ?", history=[])
    pend = _pending(out)
    assert pend is not None and pend["action"] == "nudge_meet", out["turns"]
    r = client.post("/centre/confirm", json={"pending": pend},
                    headers=DEAN)
    assert r.status_code == 200, r.text
    assert any(t["type"] == "done" for t in r.json()["turns"])
    # The gentle second ask is on the mentor's task list.
    with db.conn() as c:
        rows = [dict(r) for r in c.execute(
            "SELECT * FROM tasks WHERE owner_role='mentor' AND "
            "type='meet_nudge'").fetchall()]
    assert len(rows) == 1
    assert "gentle second ask" in rows[0]["title"].lower()
    assert "following up on the meeting ask" in rows[0]["title"]
    assert meets_service.get(meet["id"])["nudges_used"] == 1

    # A second nudge is allowed; the third is refused, plainly, in
    # the status answer itself — no proposal is offered.
    out = _centre(client, "booked or no ?", history=[])
    pend = _pending(out)
    assert pend is not None and pend["action"] == "nudge_meet"
    client.post("/centre/confirm", json={"pending": pend}, headers=DEAN)
    assert meets_service.get(meet["id"])["nudges_used"] == 2
    out = _centre(client, "booked or no ?", history=[])
    assert "already been followed up twice" in _words(out)
    assert _pending(out) is None
    events = [e["event"] for e in _meet_audit_events(meet["id"])]
    assert events == ["created", "nudged", "nudged"], events


# ------------------------------------------------- typed replies, parity

def test_typed_yes_in_the_targets_thread_accepts(client):
    meet = _request_meet(client)
    out = _centre(client, "yes", headers=MENTOR, history=[])
    words = _words(out)
    assert "you said yes" in words and "booked" in words
    assert meets_service.get(meet["id"])["status"] == "BOOKED"


def test_typed_counter_in_the_targets_thread(client):
    meet = _request_meet(client)
    out = _centre(client, "evening works", headers=MENTOR, history=[])
    assert "carried your offer back" in _words(out)
    now = meets_service.get(meet["id"])
    assert now["status"] == "COUNTERED"
    assert now["when_label"] == "today evening"


def test_typed_yes_accepts_a_counter_on_the_requesters_side(client):
    meet = _request_meet(client)
    _answer(client, meet["id"], "counter", MENTOR, words="evening works")
    out = _centre(client, "yes", headers=DEAN, history=[])
    assert "booked" in _words(out)
    now = meets_service.get(meet["id"])
    assert now["status"] == "BOOKED"
    assert now["when_label"] == "today evening"


def test_teacher_target_behaves_exactly_like_a_mentor_target(client):
    meet = _request_meet(
        client, text="arrange a meeting with the databases teacher today")
    assert meet["target_role"] == "teacher"
    assert meet["module"] == "CS205"
    view = _list(client, TEACHER)
    assert any(m["id"] == meet["id"] for m in view["incoming"])
    r = _answer(client, meet["id"], "accept", TEACHER)
    assert r.status_code == 200 and r.json()["status"] == "BOOKED"
    assert any(m["id"] == meet["id"]
               for m in _list(client, DEAN)["booked"])
    notices = [n for n in _list(client, DEAN)["notices"]
               if n["meet_id"] == meet["id"]]
    assert notices and notices[0]["text"].startswith("Booked —")


# ------------------------------------------------------- students, privacy

def test_student_requester_end_to_end(client):
    meet = _request_meet(client, text="i want to meet the dean tomorrow",
                         headers=STUDENT1)
    assert meet["requester_role"] == "student"
    assert meet["target_role"] == "dean"
    view = _list(client, DEAN)
    mine = [m for m in view["incoming"] if m["id"] == meet["id"]]
    assert mine and mine[0]["requester_name"] == "Student A"
    r = _answer(client, meet["id"], "accept", DEAN)
    assert r.status_code == 200 and r.json()["status"] == "BOOKED"
    mine = _list(client, STUDENT1)
    assert any(m["id"] == meet["id"] for m in mine["booked"])
    out = _centre(client, "booked or no ?", headers=STUDENT1, history=[])
    assert "Yes — booked" in _words(out)


def test_job_envelope_mirrors_the_meet_through_its_life(client):
    # The spine (docs/JOB_SPINE.md): the meet is job-type #1 — an
    # agent_jobs envelope is written at creation and kept in step
    # at every state change, readable by both sides, by nobody else.
    meet = _request_meet(client)
    r = client.get("/jobs", headers=DEAN)
    assert r.status_code == 200, r.text
    jobs = r.json()["jobs"]
    assert len(jobs) == 1
    job = jobs[0]
    assert job["kind"] == "meet"
    assert job["link_id"] == meet["id"]
    assert job["title"] == meet["topic"]
    assert job["owner_role"] == "dean"
    assert job["counterpart_role"] == "mentor"
    assert job["status"] == "WAITING"
    assert [e["action"] for e in job["history"]] == ["created"]

    # The counterpart reads the same envelope; a third role none.
    assert len(client.get("/jobs", headers=MENTOR).json()["jobs"]) == 1
    assert client.get("/jobs", headers=TEACHER).json()["jobs"] == []

    # A counter moves the envelope with the meet.
    _answer(client, meet["id"], "counter", MENTOR, words="evening works")
    job = client.get("/jobs", headers=DEAN).json()["jobs"][0]
    assert job["status"] == "COUNTERED"
    assert [e["action"] for e in job["history"]] == ["created", "countered"]

    # And settlement lands on the envelope too.
    _answer(client, meet["id"], "accept", DEAN)
    job = client.get("/jobs", headers=MENTOR).json()["jobs"][0]
    assert job["status"] == "BOOKED"
    assert [e["action"] for e in job["history"]] == [
        "created", "countered", "accepted"]
    # The callback the requester sees is derived through the
    # envelope: /meets carries the job beside the meet.
    view = _list(client, DEAN)
    mine = [m for m in view["all"] if m["id"] == meet["id"]]
    assert mine and mine[0]["job"]["status"] == "BOOKED"
    assert view["jobs"][0]["id"] == job["id"]


def test_a_pairs_meet_is_invisible_to_everyone_else(client):
    meet = _request_meet(client)
    for headers in (TEACHER, ASSISTANT, STUDENT1, STUDENT2):
        view = _list(client, headers)
        assert view["all"] == [], (headers, view)
        assert view["notices"] == []
    # And one student never sees another student's meet.
    own = _request_meet(client, text="i want to meet the dean tomorrow",
                        headers=STUDENT1)
    assert _list(client, STUDENT2)["all"] == []
    assert any(m["id"] == own["id"] for m in _list(client, STUDENT1)["all"])
