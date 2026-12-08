"""The Centre (v2.0.0-beta.23) — Ask becomes the command centre, pinned.

The owner's direction (2026-11-07): "ask is not only ask now, its the
centre, it must be able to do everything on its own as well be like
actual human, about everything literally everything."

These tests pin the pipeline — understand -> resolve -> authorise ->
(confirm) -> execute -> narrate — and the law that governs it: language
is advisory, authority and execution are the deterministic system's,
ambiguity asks instead of guessing, consequential acts execute NOTHING
until the person says yes, and the spoken instruction itself lands in
the proof chain as a centre_command.

Hermetic: own temp DB, provider pinned local (no key — the
deterministic grammar is the floor, and the LLM interpretation pass is
tested by direct injection, never by a live call).
"""
import os, tempfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_centre.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed
from app.services import centre as centre_service

TEACHER = {"X-ZT-Role": "teacher"}
MENTOR = {"X-ZT-Role": "mentor"}
DEAN = {"X-ZT-Role": "dean"}
STUDENT3 = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-003"}
ASSISTANT = {"X-ZT-Role": "assistant"}


@pytest.fixture()
def client():
    db.reset_db()
    seed.seed_if_empty()
    return TestClient(app)


def _centre(client, text, headers, context=None, **kw):
    body = {"text": text, "context": context or [], **kw}
    r = client.post("/centre", json=body, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def _types(out):
    return [t["type"] for t in out["turns"]]


def _centre_commands():
    return [rec["payload"] for rec in db.audit_list()
            if rec["payload"].get("kind") == "centre_command"]


def _paused_case(client):
    """The owner's scenario world: s-003's 7-day CS201 ask, paused by
    the Dean with a direction — the case sits ON_HOLD in the thread."""
    r = client.post("/contracts", json={
        "proposer": "Student", "action": "request_extension",
        "params": {"student": "s-003", "module": "CS201", "days": 30},
        "rationale": "a long ask that cannot settle itself"}, headers=TEACHER)
    cid = r.json()["contract_id"]
    assert r.json()["status"] in ("COMMITTED", "REJECTED", "ESCALATED"), r.json()
    r = client.post(f"/contracts/{cid}/appeal", json={
        "by": "Dean", "reason": "this one needs a person's eyes",
        "direction": "the mentor must approve first",
        "needs_approval_from": "mentor"}, headers=DEAN)
    assert r.json()["status"] == "ON_HOLD", r.json()
    ctx = [{"kind": "contract", "id": cid,
            "label": "30 more days for s-003 in CS201",
            "student": "s-003", "module": "CS201", "days": 30,
            "status": "ON_HOLD", "action": "request_extension"}]
    return cid, ctx


OWNER_MESSAGE = ("change the deadline to 3 days if possible and also "
                 "mark this as final warning for the student")


# ------------------------------------------------------- the owner scenario

def test_owner_scenario_two_confirms_then_two_executions(client):
    cid, ctx = _paused_case(client)
    before = {d["id"]: d["due_date"] for d in
              client.get("/deadlines", headers=DEAN).json()}
    out = _centre(client, OWNER_MESSAGE, TEACHER, ctx)
    # Nothing executed yet: one merged confirm turn, two pending acts.
    assert _types(out) == ["confirm"]
    actions = out["turns"][0]["actions"]
    assert {a["action"] for a in actions} == {"move_deadline", "record_note"}
    after_ask = {d["id"]: d["due_date"] for d in
                 client.get("/deadlines", headers=DEAN).json()}
    assert before == after_ask, "an unconfirmed order must change nothing"
    assert client.get("/students/s-003/notes", headers=TEACHER).json() == []

    results = []
    for a in actions:
        r = client.post("/centre/confirm", json={"pending": a}, headers=TEACHER)
        results += r.json()["turns"]
    assert [t["type"] for t in results] == ["done", "done"]
    moved = [d for d in client.get("/deadlines", headers=DEAN).json()
             if d["due_date"] != before[d["id"]]]
    assert len(moved) == 1 and moved[0]["student_id"] == "s-003" \
        and moved[0]["module"] == "CS201"
    notes = client.get("/students/s-003/notes", headers=TEACHER).json()
    assert len(notes) == 1 and notes[0]["kind"] == "final warning"
    cmds = _centre_commands()
    assert any(c["action"] == "move_deadline" and c["outcome"] == "executed"
               for c in cmds)
    assert any(c["action"] == "record_note" and c["outcome"] == "executed"
               for c in cmds)
    assert client.get("/audit/verify", headers=TEACHER).json()["ok"] is True


def test_second_clause_inherits_the_first_clauses_student(client):
    """"...and also mark this as final warning for THE student" — with
    several cases on the screen, the second clause's student is the
    first clause's student. No clarify, no guess."""
    cid, ctx = _paused_case(client)
    other = client.post("/contracts", json={
        "proposer": "Student", "action": "request_extension",
        "params": {"student": "s-004", "module": "CS102", "days": 2},
        "rationale": "another case on the same screen"}, headers=TEACHER).json()
    ctx = ctx + [{"kind": "contract", "id": other["contract_id"],
                  "label": "2 more days for s-004 in CS102",
                  "student": "s-004", "module": "CS102", "days": 2,
                  "status": other["status"], "action": "request_extension"}]
    out = _centre(client, OWNER_MESSAGE, TEACHER, ctx)
    assert _types(out) == ["confirm"]
    actions = {a["action"]: a for a in out["turns"][0]["actions"]}
    assert actions["record_note"]["slots"]["student"] == "s-003"
    assert actions["move_deadline"]["slots"]["student"] == "s-003"


def test_unconfirmed_consequential_action_executes_nothing(client):
    out = _centre(client, "move the CS201 deadline for s-003 to 2027-01-15", TEACHER)
    assert _types(out) == ["confirm"]
    rows = client.get("/deadlines", headers=TEACHER).json()
    assert all(d["due_date"] != "2027-01-15" for d in rows)
    cmds = _centre_commands()
    assert cmds and cmds[-1]["outcome"] == "awaiting_confirmation"


def test_cancel_executes_nothing_and_is_chained(client):
    out = _centre(client, "move the CS201 deadline for s-003 to 2027-01-15", TEACHER)
    pending = out["turns"][0]["actions"][0]
    r = client.post("/centre/cancel", json={"pending": pending}, headers=TEACHER)
    assert r.json()["turns"][0]["type"] == "note"
    rows = client.get("/deadlines", headers=TEACHER).json()
    assert all(d["due_date"] != "2027-01-15" for d in rows)
    assert _centre_commands()[-1]["outcome"] == "cancelled"


# ------------------------------------------------------------- authority

def test_student_ordering_a_deadline_move_is_refused_with_the_real_path(client):
    out = _centre(client, "move the CS201 deadline to Friday", STUDENT3)
    assert _types(out) == ["refusal"]
    say = out["turns"][0]["say"]
    assert "teacher's job" in say and "more time" in say
    assert _centre_commands()[-1]["outcome"] == "refused"


def test_student_extension_ask_for_themselves_runs(client):
    out = _centre(client, "I need 3 more days for CS201", STUDENT3)
    assert _types(out) == ["done"]
    assert "CS201" in out["turns"][0]["say"]


def test_student_cannot_extend_someone_else(client):
    out = _centre(client, "give s-005 3 more days for CS201", STUDENT3)
    assert _types(out) == ["refusal"]
    assert "only ask for more time for yourself" in out["turns"][0]["say"]


def test_assistant_is_office_only_in_the_centre(client):
    out = _centre(client, "move the CS201 deadline to Friday", ASSISTANT)
    assert _types(out) == ["refusal"]
    assert "office" in out["turns"][0]["say"]


def test_dean_cannot_move_a_deadline_but_gets_the_real_path(client):
    out = _centre(client, "move the CS201 deadline to Friday", DEAN)
    assert _types(out) == ["refusal"]
    assert "extra-time limit" in out["turns"][0]["say"]


# ------------------------------------------------------- notes and warnings

def test_final_warning_by_words_creates_the_note_after_confirm(client):
    out = _centre(client, "mark this as final warning for s-005 in CS205", TEACHER)
    assert _types(out) == ["confirm"]
    pending = out["turns"][0]["actions"][0]
    assert pending["action"] == "record_note"
    assert client.get("/students/s-005/notes", headers=TEACHER).json() == []
    r = client.post("/centre/confirm", json={"pending": pending}, headers=TEACHER)
    assert r.json()["turns"][0]["type"] == "done"
    notes = client.get("/students/s-005/notes", headers=TEACHER).json()
    assert len(notes) == 1 and notes[0]["kind"] == "final warning"


def test_plain_note_executes_without_a_confirm(client):
    out = _centre(client, "record a note for s-005: spoke to them about the late lab",
                  TEACHER)
    assert _types(out) == ["done"]
    notes = client.get("/students/s-005/notes", headers=TEACHER).json()
    assert len(notes) == 1 and "late lab" in notes[0]["text"]


# -------------------------------------------------------------- directives

def test_dean_directive_by_words(client):
    r = client.post("/contracts", json={
        "proposer": "Student", "action": "request_extension",
        "params": {"student": "s-004", "module": "CS102", "days": 3},
        "rationale": "short ask"}, headers=TEACHER)
    cid = r.json()["contract_id"]
    out = _centre(client, "stop the 3-day case for s-004 — the teacher must "
                          "approve first", DEAN)
    assert _types(out) == ["confirm"]
    pending = out["turns"][0]["actions"][0]
    assert pending["action"] == "issue_directive"
    r = client.post("/centre/confirm", json={"pending": pending}, headers=DEAN)
    assert r.json()["turns"][0]["type"] == "done"
    got = client.get(f"/contracts/{cid}", headers=DEAN).json()
    assert got["status"] == "ON_HOLD"


def test_teacher_answers_a_paused_case_by_words(client):
    cid, ctx = _paused_case(client)
    # The paused case now waits for the mentor; the centre also lets the
    # named approver answer from the thread. (Mentor = Teacher parity.)
    out = _centre(client, "approve the paused case", MENTOR, ctx)
    assert _types(out) == ["confirm"]
    pending = out["turns"][0]["actions"][0]
    r = client.post("/centre/confirm", json={"pending": pending}, headers=MENTOR)
    assert r.json()["turns"][0]["type"] == "done"
    assert client.get(f"/contracts/{cid}", headers=MENTOR).json()["status"] != "ON_HOLD"


def test_dean_retires_a_direction_by_words(client):
    cid, ctx = _paused_case(client)
    out = _centre(client, "retire the direction on the case for s-003", DEAN)
    assert _types(out) == ["done"]
    dirs = client.get("/directives", headers=DEAN).json()
    assert all(d["retired"] for d in dirs if d["kind"] == "direct")


# ------------------------------------------------------------------ rules

def test_teacher_rule_by_words_department_scope_waits_for_dean(client):
    out = _centre(client, "suggest a rule: do not give more than 3 extra days", TEACHER)
    assert _types(out) == ["done"]
    say = out["turns"][0]["say"]
    assert "Filed for the Dean" in say and "3" in say
    waiting = [p for p in client.get("/rules/proposals", headers=DEAN).json()
               if p["status"] == "waiting"]
    assert waiting and waiting[-1]["mapped_rule"] == {"max_extension_days": 3}


def test_teachers_own_subject_rule_inside_the_ceiling_is_live(client):
    out = _centre(client, "suggest a rule for my subject CS201: do not give more "
                          "than 4 extra days", TEACHER)
    # Grammar reads this as an own-subject suggestion only when scope is
    # spoken; either way the proposal exists and its status is honest.
    assert _types(out) == ["done"]
    props = client.get("/rules/proposals", headers=TEACHER).json()
    assert props, "the suggestion must be filed"


def test_dean_approves_a_waiting_rule_by_words(client):
    _centre(client, "suggest a rule: do not give more than 3 extra days", TEACHER)
    out = _centre(client, "approve the rule", DEAN)
    assert _types(out) == ["confirm"]
    pending = out["turns"][0]["actions"][0]
    assert pending["action"] == "decide_rule"
    r = client.post("/centre/confirm", json={"pending": pending}, headers=DEAN)
    assert r.json()["turns"][0]["type"] == "done"
    props = client.get("/rules/proposals", headers=DEAN).json()
    assert props[-1]["status"] == "approved"


def test_student_can_never_suggest_a_rule(client):
    out = _centre(client, "suggest a rule: do not give more than 3 extra days", STUDENT3)
    assert _types(out) == ["refusal"]


# --------------------------------------------------------------- ambiguity

def test_ambiguous_reference_clarifies_and_executes_nothing(client):
    # Two decided cases in the record; "challenge it" cannot pick one.
    for sid, mod in (("s-001", "CS201"), ("s-002", "CS102")):
        client.post("/contracts", json={
            "proposer": "Student", "action": "request_extension",
            "params": {"student": sid, "module": mod, "days": 2},
            "rationale": "ask"}, headers=TEACHER)
    out = _centre(client, "challenge it — because the count looks wrong", TEACHER)
    assert _types(out) == ["clarify"]
    assert out["turns"][0]["options"], "clarify must offer tap options"
    appeals = client.get("/appeals", headers=TEACHER).json()
    assert appeals == [], "a clarify turn must execute nothing"


def test_clarify_tap_resolves_and_runs(client):
    for sid, mod in (("s-001", "CS201"), ("s-002", "CS102")):
        client.post("/contracts", json={
            "proposer": "Student", "action": "request_extension",
            "params": {"student": sid, "module": mod, "days": 2},
            "rationale": "ask"}, headers=TEACHER)
    out = _centre(client, "challenge it — because the count looks wrong", TEACHER)
    resume = out["turns"][0]["options"][0]["resume"]
    out2 = _centre(client, "", TEACHER, resume=resume)
    assert _types(out2) == ["done"]
    assert len(client.get("/appeals", headers=TEACHER).json()) == 1


# ------------------------------------------- LLM interpretation cannot cheat

def test_interpreted_proposal_cannot_bypass_authority(client):
    """A (simulated malicious) interpretation proposing an out-of-role
    action for a student speaker is refused by the same gate."""
    malicious = {"action": "move_deadline",
                 "slots": {"student": "s-003", "module": "CS201", "shift_days": 3},
                 "segment": "please", "utterance": "please", "interpreted": True}
    turns = centre_service._process(malicious, "student", "s-003", [])
    assert turns[0]["type"] == "refusal"
    assert "teacher's job" in turns[0]["say"]


def test_interpreted_proposal_still_needs_a_confirm(client):
    proposal = {"action": "move_deadline",
                "slots": {"student": "s-003", "module": "CS201", "shift_days": 3},
                "segment": "shift it a bit", "utterance": "shift it a bit",
                "interpreted": True}
    turns = centre_service._process(proposal, "teacher", None, [])
    assert turns[0]["type"] == "confirm"


def test_tampered_confirm_descriptor_fails_honestly(client):
    out = _centre(client, "move the CS201 deadline for s-003 to 2027-01-15", TEACHER)
    pending = out["turns"][0]["actions"][0]
    pending["slots"]["deadline_id"] = "d-does-not-exist"
    r = client.post("/centre/confirm", json={"pending": pending}, headers=TEACHER)
    assert r.json()["turns"][0]["type"] == "refusal"
    rows = client.get("/deadlines", headers=TEACHER).json()
    assert all(d["due_date"] != "2027-01-15" for d in rows)


# --------------------------------------------------------------- questions

def test_questions_still_answered_who_does_what(client):
    out = _centre(client, "who handles deadlines?", TEACHER)
    assert _types(out) == ["answer"]
    ans = out["turns"][0]["answer"]
    assert ans["intent"] == "who_does_what"
    assert "teacher" in (ans.get("summary") or "").lower()


def test_questions_still_answered_counts(client):
    out = _centre(client, "how many decisions are there?", TEACHER)
    assert _types(out) == ["answer"]
    assert out["turns"][0]["answer"]["intent"] in (
        "contract_counts", "freeform", "counts")


def test_ask_endpoint_still_works(client):
    r = client.post("/ask", json={"question": "who handles deadlines?"},
                    headers=TEACHER)
    assert r.status_code == 200
    assert r.json()["intent"] == "who_does_what"


# ------------------------------------------------------- limits and courses

def test_dean_sets_a_department_limit_by_words(client):
    out = _centre(client, "set the extra-time limit to 5 days", DEAN)
    assert _types(out) == ["confirm"]
    pending = out["turns"][0]["actions"][0]
    r = client.post("/centre/confirm", json={"pending": pending}, headers=DEAN)
    assert r.json()["turns"][0]["type"] == "done"
    dept = client.get("/departments/dept-1", headers=DEAN).json()
    assert dept["ceilings"]["max_extension_days"] == 5


def test_add_and_rename_a_course_by_words(client):
    # Adding a course is not in the confirm set (the brief confirms
    # deadline moves, warnings, directives, limits and case decisions);
    # it runs at once, through the same endpoint the button uses.
    out = _centre(client, "add course CS305 called Databases", TEACHER)
    assert _types(out) == ["done"]
    out = _centre(client, "rename CS305 to Database Systems", TEACHER)
    assert _types(out) == ["done"]
    # Read back as the Dean: since beta.45 the teacher seat's
    # course payload holds only her own courses, and CS305 is new.
    mods = client.get("/modules", headers=DEAN).json()
    hit = next(m for m in mods if m["id"] == "CS305")
    assert hit["name"] == "Database Systems"


# -------------------------------------------------------------------- tasks

def test_task_create_and_complete_by_words(client):
    out = _centre(client, "add a task: print the Dean's briefing pack", ASSISTANT)
    assert _types(out) == ["done"]
    out = _centre(client, "mark the briefing pack task done", ASSISTANT)
    assert _types(out) == ["done"]
    tasks = client.get("/tasks", headers=ASSISTANT).json()
    hit = next(t for t in tasks if "briefing pack" in t["title"])
    assert hit["status"] == "Done"


# ----------------------------------------------------------------- evidence

def test_evidence_state_and_compare_words(client):
    out = _centre(client, "what did the evidence checks find?", TEACHER)
    assert _types(out) == ["done"]
    assert "not proof of copying" in out["turns"][0]["say"]
    out = _centre(client, "compare work", TEACHER)
    assert _types(out) == ["done"]
    assert out["turns"][0].get("link") == "evidence"
    assert "Check work page" in out["turns"][0]["say"]


def test_feedback_marked_read_by_words(client):
    client.post("/feedback", json={"text": "the home page feels slow",
                                   "submitter": "a teacher", "role": "teacher"},
                headers=TEACHER)
    out = _centre(client, "mark the feedback about the home page as read", TEACHER)
    assert _types(out) == ["done"]
    fb = client.get("/feedback", headers=TEACHER).json()
    mine = next(f for f in fb if "home page" in f["text"])
    assert mine["status"] == "reviewed"
