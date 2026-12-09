"""The Centre learns to talk (v2.0.0-beta.25) — conversation is a
first-class path, and the fall-through is a ladder, never a refusal.

The owner's direction (2026-11-08, live-testing beta.24 as Dean): "the
system must be casual, able to talk normally and all as well, while
keeping its core as prime goal… this needs to be a full blown ai." He
typed "wassup" and got "The system does not have a casual status
update" plus a formal dump of the whole record pack; he asked "is
python a good language for beginner concepts?" and got a pack-refusal.
And when he typed "can you ask dean about whats the coming planner?"
he got another records-refusal — his law widened: the Centre must be
able to do EVERYTHING, not only the fixed menu it was handed.

These tests pin the ROUTES and the banned strings, not paragraphs —
on a live key the exact wording is the provider's. Hermetic: own temp
DB; the provider is pinned local except where a stubbed fake stands in
for it (the same dispatching double the rig uses).
"""
import os, tempfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_converse.db")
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
from app.services import centre as centre_service
from app.services import converse

DEV = {"X-ZT-Role": "developer"}
TEACHER = {"X-ZT-Role": "teacher"}
DEAN = {"X-ZT-Role": "dean"}
STUDENT3 = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-003"}

GENERAL_REPLY = ("Yes — Python is a great first language for beginner "
                 "concepts. Its sentences read close to plain English, so "
                 "new programmers can think about the ideas themselves "
                 "instead of fighting the language.")
GROUNDED_REPLY = ("CS201 is struggling because 34 out of 100 students "
                  "are failing it.")
CONVERSE_REPLY = "Of course — let us work that out together, one step at a time."
DRAFT_REPLY = ("Sports Day is coming! Join us on the main ground for a "
               "day of races, matches and house points.")

BANNED = ("casual status update", "does not contain", "do not contain",
          "data pack", "records you have shown", "cannot answer")


class FakeProvider:
    """A test double that answers like a real provider would: JSON for
    the understanding step, a grounded line for the record adviser, a
    natural answer for the conversation path."""
    name = "fake_adviser"
    model = "fake-1"
    last_latency_ms = 1.0
    last_tokens = 15
    last_prompt_tokens = 10
    last_completion_tokens = 5

    def __init__(self):
        self.calls = []

    def chat(self, system, user):
        self.calls.append((system, user))
        if "understanding step" in system:
            return '{"action": null}'
        if "tool-selection step" in system:
            # beta.50: this double models a provider whose
            # understanding step chooses no record tool, so the
            # deterministic floor answers — the case the test
            # below pins.
            return '{"tools": []}'
        if "answer voice" in system:
            return GROUNDED_REPLY
        if "open conversation" in system:
            if user.startswith("Writing task"):
                return DRAFT_REPLY
            if "python" in user.lower():
                return GENERAL_REPLY
            return CONVERSE_REPLY
        return CONVERSE_REPLY


@pytest.fixture()
def client():
    db.reset_db()
    seed.seed_if_empty()
    return TestClient(app)


@pytest.fixture()
def fake(monkeypatch):
    f = FakeProvider()
    monkeypatch.setattr(centre_service.ai_provider, "get_provider", lambda: f)
    return f


def _centre(client, text, headers, **kw):
    r = client.post("/centre", json={"text": text, "context": [], **kw},
                    headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def _types(out):
    return [t["type"] for t in out["turns"]]


def _all_words(out):
    return " ".join((t.get("say") or "") + " "
                    + ((t.get("answer") or {}).get("summary") or "")
                    for t in out["turns"]).lower()


def _assert_no_banned(out):
    words = _all_words(out)
    for b in BANNED:
        assert b not in words, f"banned refusal shape present: {b!r}"


def _centre_commands():
    return [rec["payload"] for rec in db.audit_list()
            if rec["payload"].get("kind") == "centre_command"]


# ------------------------------------------------------------------- casual

def test_greeting_is_conversational_not_a_pack_dump(client):
    out = _centre(client, "wassup", DEAN)
    assert _types(out) == ["answer"]
    ans = out["turns"][0]["answer"]
    assert ans["intent"] == "casual"
    assert len(ans["summary"]) < 260, "a greeting must never become a dump"
    _assert_no_banned(out)
    assert any(c["action"] == "conversation" for c in _centre_commands())
    assert client.get("/audit/verify", headers=DEAN).json()["ok"] is True


def test_thanks_farewell_and_how_are_you_are_conversational(client):
    out = _centre(client, "thanks", TEACHER)
    assert out["turns"][0]["answer"]["intent"] == "casual"
    out = _centre(client, "how are you?", TEACHER)
    assert out["turns"][0]["answer"]["intent"] == "casual"
    assert "record" in out["turns"][0]["answer"]["summary"]
    out = _centre(client, "bye", TEACHER)
    assert out["turns"][0]["answer"]["intent"] == "casual"
    assert "keep watch" in out["turns"][0]["answer"]["summary"]


# --------------------------------------------------------- general knowledge

def test_general_question_with_provider_is_answered_and_labelled(fake, client):
    out = _centre(client, "is python a good language for beginner concepts?", DEAN)
    assert _types(out) == ["answer"]
    ans = out["turns"][0]["answer"]
    assert ans["intent"] == "general_knowledge"
    assert ans["summary"] == GENERAL_REPLY
    assert "general knowledge" in ans["sources"]
    assert "not from ZeroTape's records" in ans["data_source"]
    _assert_no_banned(out)
    # the conversation prompt — carrying the scoped law — is what it heard
    assert any("open conversation" in system for system, _u in fake.calls)


def test_general_question_without_provider_gets_the_honest_floor(client):
    out = _centre(client, "is python a good language for beginner concepts?", DEAN)
    ans = out["turns"][0]["answer"]
    assert ans["intent"] == "general_knowledge"
    assert ans["adviser"] == "off"
    assert "off right now" in ans["summary"]
    assert "records" in ans["summary"], "the floor names what still works"
    _assert_no_banned(out)


def test_student_general_question_never_touches_the_student_pack(fake, client):
    out = _centre(client, "is python a good language for beginner concepts?",
                  STUDENT3)
    ans = out["turns"][0]["answer"]
    assert ans["intent"] == "general_knowledge"
    assert ans["summary"] == GENERAL_REPLY
    # privacy: no record pack was built or shown to the provider at all
    assert all("DATA PACK" not in user for _s, user in fake.calls)


# ------------------------------------------------------------ record ground

def test_record_question_still_grounded_through_the_centre(fake, client):
    out = _centre(client, "Why is CS201 struggling and what should I do first?",
                  TEACHER)
    ans = out["turns"][0]["answer"]
    assert ans["intent"] == "free_form"
    assert ans["summary"] == GROUNDED_REPLY
    _system, user = next(c for c in fake.calls if "answer voice" in c[0])
    assert "DATA PACK" in user and "CS201" in user


def test_fixed_record_intent_still_wins_over_conversation(fake, client):
    out = _centre(client, "who is at risk?", TEACHER)
    assert out["turns"][0]["answer"]["intent"] == "at_risk"
    # beta.50 restated: the AI reads the question first, but when
    # it chooses no tool the deterministic intent answers — the
    # record answer never comes from the conversation or the
    # free-form adviser paths.
    assert all("open conversation" not in s and "answer voice" not in s
               for s, _u in fake.calls), \
        "the fixed intent's answer is not a chat-composed one"


def test_status_question_is_a_short_human_summary(client):
    client.post("/demo/trigger/failing-module", headers=DEV)
    out = _centre(client, "what's happening?", DEAN)
    ans = out["turns"][0]["answer"]
    assert ans["intent"] == "status"
    # beta.43.1: the status line counts students in words (CS201's
    # real count), not the fail rate as a number out of 100.
    assert "CS201" in ans["summary"] and "sixty-one of 180" in ans["summary"]
    assert "out of 100" not in ans["summary"]
    assert "\n" not in ans["summary"], "a summary, not a bullet dump"
    assert len(ans["summary"]) < 700
    _assert_no_banned(out)


def test_student_status_is_their_own_picture(client):
    out = _centre(client, "anything new?", STUDENT3)
    ans = out["turns"][0]["answer"]
    assert ans["intent"] == "status"
    assert "workload score" in ans["summary"]


# -------------------------------------------------------------------- mixed

def test_mixed_greeting_and_command_acks_and_still_confirms(client):
    out = _centre(client, "hey, also move the CS201 deadline for s-003 "
                          "to 2027-01-15", TEACHER)
    assert _types(out) == ["answer", "confirm"]
    assert out["turns"][0]["answer"]["intent"] == "casual"
    rows = client.get("/deadlines", headers=TEACHER).json()
    assert all(d["due_date"] != "2027-01-15" for d in rows), \
        "the greeting must not soften the confirm discipline"


# ------------------------------------------------------------- ask a person

def test_ask_person_confirms_then_creates_a_real_task(client):
    out = _centre(client, "ask the dean about the coming planner", TEACHER)
    assert _types(out) == ["confirm"]
    pending = out["turns"][0]["actions"][0]
    assert pending["action"] == "ask_person"
    assert pending["slots"]["target_role"] == "dean"
    assert "planner" in pending["slots"]["draft"]
    # The confirm question says the plain truth about this action only —
    # the ask lands on the person's task list inside ZeroTape. The old
    # claim that real email is not part of ZeroTape yet has been false
    # since beta.27 shipped real Gmail sending; it must not come back.
    assert "task list" in out["turns"][0]["say"]
    assert "not part of ZeroTape yet" not in out["turns"][0]["say"]
    assert "Nothing was emailed" not in out["turns"][0]["say"]
    assert client.get("/tasks", headers=DEAN).json() == [] or all(
        "planner" not in t["title"]
        for t in client.get("/tasks", headers=DEAN).json())
    r = client.post("/centre/confirm", json={"pending": pending},
                    headers=TEACHER)
    done = r.json()["turns"][0]
    assert done["type"] == "done"
    assert "task list" in done["say"]
    assert "not part of ZeroTape yet" not in done["say"]
    assert "Nothing was emailed" not in done["say"]
    tasks = client.get("/tasks", headers=DEAN).json()
    mine = [t for t in tasks if "planner" in t["title"]]
    assert mine and mine[0]["owner_role"] == "dean"
    assert any(c["action"] == "ask_person" and c["outcome"] == "executed"
               for c in _centre_commands())


def test_interpreted_ask_person_still_needs_a_confirm(client):
    proposal = {"action": "ask_person",
                "slots": {"target_role": "dean",
                          "topic": "the coming planner"},
                "segment": "get the dean to check", "utterance": "get the "
                "dean to check", "interpreted": True}
    before = client.get("/tasks", headers=TEACHER).json()
    turns = centre_service._process(proposal, "teacher", None, [])
    assert turns[0]["type"] == "confirm"
    assert client.get("/tasks", headers=TEACHER).json() == before


def test_pinned_dean_asking_the_dean_about_the_planner(client):
    """The owner's third screenshot, pinned at the routing level: the
    Dean asking "can you ask dean about whats the coming planner?" must
    NOT produce the records-refusal — he IS the Dean. Right behaviour:
    a conversational answer from what the record holds, plus a ready
    ask to the Dean's Assistant."""
    out = _centre(client, "can you ask dean about whats the coming planner?",
                  DEAN)
    _assert_no_banned(out)
    assert _types(out) == ["answer", "confirm"]
    ans = out["turns"][0]["answer"]
    assert "You are the Dean" in ans["summary"]
    pending = out["turns"][1]["actions"][0]
    assert pending["action"] == "ask_person"
    assert pending["slots"]["target_role"] == "assistant"
    r = client.post("/centre/confirm", json={"pending": pending},
                    headers=DEAN)
    assert r.json()["turns"][0]["type"] == "done"
    tasks = client.get("/tasks", headers=DEAN).json()
    mine = [t for t in tasks if "planner" in t["title"].lower()]
    assert mine and mine[0]["owner_role"] == "assistant"


# ------------------------------------------------------- make it in thread

def test_draft_request_makes_words_in_the_thread(client):
    before = client.get("/tasks", headers=TEACHER).json()
    out = _centre(client, "draft an announcement about the sports day",
                  TEACHER)
    assert _types(out) == ["answer"]
    ans = out["turns"][0]["answer"]
    assert ans["intent"] == "draft"
    assert "sports day" in ans["summary"].lower()
    assert "nothing was sent" in ans["data_source"].lower()
    assert client.get("/tasks", headers=TEACHER).json() == before, \
        "a draft creates nothing in the world"


def test_draft_with_provider_is_a_real_draft(fake, client):
    out = _centre(client, "draft an announcement about the sports day",
                  TEACHER)
    assert out["turns"][0]["answer"]["summary"] == DRAFT_REPLY


# ---------------------------------------------------------- honest not-yet

def test_email_request_is_honest_and_does_the_closest_real_thing(client):
    out = _centre(client, "email the assistant about the coming planner",
                  DEAN)
    _assert_no_banned(out)
    assert _types(out) == ["answer", "confirm"]
    ans = out["turns"][0]["answer"]
    assert ans["intent"] == "not_yet"
    # The precise current truth (beta.29.2 wording sweep): ZeroTape
    # DOES send real email — its mailbox has worked since beta.27.
    # The only unbuilt piece is sending one BY NAME from this
    # conversation (beta.30). The old claim — real email "is not part
    # of ZeroTape yet", arriving with "version 3" — is false and must
    # never come back.
    assert "sends real email" in ans["summary"]
    assert "by name from this conversation" in ans["summary"]
    assert "next piece, not built yet" in ans["summary"]
    assert "not part of ZeroTape yet" not in ans["summary"]
    assert "version 3" not in ans["summary"]
    pending = out["turns"][1]["actions"][0]
    assert pending["action"] == "ask_person"
    assert pending["slots"]["target_role"] == "assistant"
    words = _all_words(out)
    assert "has been sent" not in words and "email sent" not in words


def test_email_draft_states_only_the_conversation_limit(client):
    """converse.draft_payload on an email-shaped request: the draft is
    made in the thread; the ONLY limit named is that it can't be SENT
    from this conversation yet. No claim that real email is missing."""
    payload = converse.draft_payload(
        "draft an email about the sports day", "teacher")
    summary = payload["summary"]
    assert "Here is the draft, ready to use" in summary
    assert "can't send it from this conversation yet" in summary
    assert "not part of ZeroTape yet" not in summary
    assert "version 3" not in summary


def test_text_and_call_requests_still_land_with_version_4(client):
    """The wording sweep touched email only. Text messages and phone
    calls are STILL genuinely unbuilt, and their honest line still
    names version 4 — that truth stays intact."""
    out = _centre(client, "call the assistant about the coming planner",
                  DEAN)
    ans = out["turns"][0]["answer"]
    assert ans["intent"] == "not_yet"
    assert "Making phone calls is not part of ZeroTape yet" \
        in ans["summary"]
    assert "version 4" in ans["summary"]
    out = _centre(client, "send a text message to the assistant about "
                          "the coming planner", DEAN)
    ans = out["turns"][0]["answer"]
    assert ans["intent"] == "not_yet"
    assert "Sending text messages is not part of ZeroTape yet" \
        in ans["summary"]
    assert "version 4" in ans["summary"]


def test_no_backend_source_claims_email_is_not_part_of_zerotape():
    """The sweep, pinned at source level: no user-facing backend
    string anywhere under app/ may carry the false claim again."""
    import pathlib
    app_dir = pathlib.Path(__file__).resolve().parent.parent / "app"
    banned = ("email is not part of ZeroTape yet",
              "Sending real email is not part of ZeroTape yet",
              "Real email is not part of ZeroTape yet")
    for path in app_dir.rglob("*.py"):
        text = path.read_text(encoding="utf-8")
        for phrase in banned:
            assert phrase not in text, f"{phrase!r} found in {path}"


def test_pdf_request_names_the_limit_and_what_works_today(client):
    out = _centre(client, "please read the attached pdf", TEACHER)
    ans = out["turns"][0]["answer"]
    assert ans["intent"] == "not_yet"
    assert "PDF" in ans["summary"] and ".py" in ans["summary"]


# -------------------------------------------------------------- fall-through

def test_open_request_falls_through_conversationally(fake, client):
    out = _centre(client, "plan the department picnic for next month",
                  TEACHER)
    assert _types(out) == ["answer"]
    assert out["turns"][0]["answer"]["intent"] in ("conversation",
                                                   "general_knowledge")
    _assert_no_banned(out)


def test_open_request_without_provider_gets_the_floor_not_a_refusal(client):
    out = _centre(client, "plan the department picnic for next month",
                  TEACHER)
    ans = out["turns"][0]["answer"]
    assert "off right now" in ans["summary"]
    assert "drafts and plans in the thread" in ans["summary"]
    _assert_no_banned(out)


# ------------------------------------------------------------- the law itself

def test_scoped_law_lives_in_the_prompts():
    assert "GENERAL QUESTIONS" in ask_service._SYSTEM_STAFF
    assert "ONLY from the DATA PACK" in ask_service._SYSTEM_STAFF
    assert "GENERAL QUESTIONS" in ask_service._SYSTEM_STUDENT
    assert "general knowledge" in ask_service._SYSTEM_STUDENT
    assert "general knowledge" in converse.CONVERSE_SYSTEM
    assert "never claim to be a person" in converse.CONVERSE_SYSTEM
    assert "never invent one" in converse.CONVERSE_SYSTEM
