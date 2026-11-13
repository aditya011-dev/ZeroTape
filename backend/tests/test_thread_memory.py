"""Thread memory (v2.0.0-beta.29.2) — the Centre remembers.

The owner live-tested beta.29.1 as Dean and ran a four-turn script:

  1. "…with dsa mentor today afternoon virtual meet"
     -> open conversation PROMISED: "Sure thing! I'll check the DSA
        mentor's schedule for this afternoon and let you know what
        time works… Would you like me to set a reminder…?" No schedule
        capability exists; no proposal, task or state was created.
  2. "yes !" -> "Got it." — the yes bound to NOTHING.
  3. "booked or no ?" -> routed to GENERAL KNOWLEDGE: "I do not have
     that information yet. Could you tell me which reservation…"
  4. "the dsa meet i asked for" -> "I do not see a record of that
     meeting request yet…"

Root cause: the thread DISPLAY persisted (frontend localStorage) but
every turn was handled STATELESSLY — no history reached the router or
the provider, and open conversation could promise actions no governed
path backs.

These tests replay the owner's script exactly — offline
(ZT_AI_PROVIDER=local) AND with a local provider double that promises
and would answer follow-ups from general knowledge — and pin:

- turn 1 creates a REAL pending governed proposal (beta.30: a meet
  request to the CS201 mentor, chained as awaiting_confirmation),
  says the flow plainly, and contains no promise phrasing;
- turn 2 "yes !" executes it through the real confirm path (a meet
  request stands WAITING in the mentor's own home, the execution is
  in the proof chain); a "yes" with nothing open gets the honest
  nothing-waiting line;
- turns 3 and 4 resolve against thread state + MEET STATE — never
  general knowledge — and state the truth (not booked yet; the ask
  was sent and is waiting for the mentor's answer);
- the provider conversation receives the thread as real history;
- the promise net keeps a promising provider's words off the surface.

(Beta.29.2's version of this file pinned the ask_person stand-in for
meets — "I can't book… not built" plus a task on the mentor's list.
Beta.30 replaces that path with the real booking flow; the spirit is
kept: no fake promises, a yes binds to something real, and status
questions never fall to general knowledge. The full meet lifecycle
lives in tests/test_meets.py.)
"""
import os, tempfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_thread_memory.db")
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

DEAN = {"X-ZT-Role": "dean"}

T1 = "with dsa mentor today afternoon virtual meet"
PROMISE = ("Sure thing! I'll check the DSA mentor's schedule for this "
           "afternoon and let you know what time works for a virtual "
           "meeting. I'll set a reminder for you once the time is "
           "confirmed.")


@pytest.fixture()
def client():
    db.reset_db()
    seed.seed_if_empty()
    return TestClient(app)


def _centre(client, text, history=None, headers=DEAN, resume=None):
    body = {"text": text}
    if history is not None:
        body["history"] = history
    if resume is not None:
        body["resume"] = resume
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


def _answer(out):
    for t in out["turns"]:
        if t.get("answer"):
            return t["answer"]
    raise AssertionError(f"no answer turn in {out['turns']}")


def _pending(out):
    for t in out["turns"]:
        if t.get("actions"):
            return t["actions"][0]
    return None


def _audit_kinds(action=None):
    with db.conn() as c:
        rows = c.execute("SELECT payload FROM audit").fetchall()
    out = []
    for r in rows:
        p = db.jload(r["payload"], {})
        if p.get("kind") == "centre_command" and (
                action is None or p.get("action") == action):
            out.append(p)
    return out


def _mentor_tasks():
    with db.conn() as c:
        return [dict(r) for r in c.execute(
            "SELECT * FROM tasks WHERE owner_role='mentor'").fetchall()]


def _meets():
    with db.conn() as c:
        return [dict(r) for r in c.execute(
            "SELECT * FROM meet_requests").fetchall()]


# -------------------------------------------- the script, turns 1-2

def _run_turn1(client):
    out = _centre(client, T1, history=[])
    pend = _pending(out)
    assert pend is not None, f"turn 1 made no proposal: {out['turns']}"
    # The history the frontend would now hold: the person's words, the
    # honest answer, and the proposal turn carrying the pending.
    hist = [
        {"speaker": "user", "text": T1},
        {"speaker": "zerotape", "type": "answer",
         "text": _answer(out)["summary"]},
        {"speaker": "zerotape", "type": "confirm", "text": pend["say"],
         "pending": pend, "pending_state": "open"},
    ]
    return out, pend, hist


def _assert_turn1(out, pend):
    words = _words(out)
    # No fake promise, in any voice.
    assert not converse.contains_promise(words), words
    assert "check the DSA mentor's schedule" not in words
    assert "set a reminder" not in words.lower() or "no reminder" in words.lower()
    # The real flow, said plainly in the first reply (beta.30): the
    # ask goes to the person in their own home; no outside calendar
    # is touched and no schedule is guessed at.
    ans = _answer(out)
    assert ans["intent"] == "meeting_request"
    assert "agent to agent" in ans["summary"]
    assert "No outside calendar is touched" in ans["summary"]
    assert "not built" not in ans["summary"]
    # A REAL pending proposal: the governed create_meet path,
    # resolved to the mentor of CS201 — Data Structures, the "DSA"
    # course — with the day bucket parsed from the owner's words.
    assert pend["action"] == "create_meet"
    s = pend["slots"]
    assert s["target_role"] == "mentor"
    assert s["module"] == "CS201"
    assert s["meeting"] is True
    assert s["target_identity"]["key"] == "role:mentor"
    assert s["day_offset"] == 0 and s["daypart"] == "afternoon"
    assert "virtual meeting" in s["topic"]
    assert s["when_words"] == "today afternoon"
    assert "today afternoon" not in s["topic"]  # the when is the bucket's
    assert "CS201" in s["topic"] and "Data Structures" in s["topic"]
    # Server-side state: the proposal is in the proof chain.
    rows = _audit_kinds("create_meet")
    assert any(r.get("outcome") == "awaiting_confirmation" for r in rows), rows


def test_turn1_meeting_request_becomes_a_real_proposal(client):
    out, pend, _hist = _run_turn1(client)
    _assert_turn1(out, pend)


def test_turn2_yes_executes_the_proposal(client):
    _out, pend, hist = _run_turn1(client)
    out = _centre(client, "yes !", history=hist)
    done = [t for t in out["turns"] if t["type"] == "done"]
    assert done, f"the yes executed nothing: {out['turns']}"
    assert "Got it." not in _words(out)
    # Receipt content: the ask is with the person, in their home.
    assert "meeting ask is with" in done[0]["say"]
    assert "ZeroTape home" in done[0]["say"]
    # The meet request really exists now — WAITING on the mentor,
    # carrying the bucket and a receipt id.
    meets = _meets()
    assert len(meets) == 1
    meet = meets[0]
    assert meet["status"] == "WAITING"
    assert meet["target_role"] == "mentor"
    assert meet["module"] == "CS201"
    assert meet["day_offset"] == 0 and meet["daypart"] == "afternoon"
    assert meet["receipt_id"]
    # The old stand-in is gone: no task was conjured on the mentor.
    assert not any("virtual meeting" in t["title"]
                   for t in _mentor_tasks())
    # And the execution is in the proof chain.
    rows = _audit_kinds("create_meet")
    assert any(r.get("outcome") == "executed" for r in rows), rows


def test_yes_with_nothing_open_is_honest(client):
    out = _centre(client, "yes", history=[])
    words = _words(out)
    assert "nothing waiting on your yes" in words
    assert "Got it." not in words
    # Nothing was conjured into being by the stray yes.
    assert all(t["title"] != "" for t in _mentor_tasks())
    assert not any("virtual meeting" in t["title"]
                   for t in _mentor_tasks())


def test_yes_after_the_yes_is_not_a_second_execution(client):
    _out, _pend, hist = _run_turn1(client)
    out2 = _centre(client, "yes !", history=hist)
    done_say = " ".join(t.get("say") or "" for t in out2["turns"])
    hist2 = hist + [
        {"speaker": "user", "text": "yes !"},
        {"speaker": "zerotape", "type": "done", "text": done_say},
    ]
    out3 = _centre(client, "yes", history=hist2)
    assert "nothing waiting on your yes" in _words(out3)
    # The yes executed exactly once: one meet request stands.
    assert len(_meets()) == 1


# -------------------------------------------- the script, turns 3-4

def _run_through_yes(client):
    _out, pend, hist = _run_turn1(client)
    out2 = _centre(client, "yes !", history=hist)
    done_say = " ".join(t.get("say") or "" for t in out2["turns"])
    hist = hist + [
        {"speaker": "user", "text": "yes !"},
        {"speaker": "zerotape", "type": "done", "text": done_say},
    ]
    return pend, hist


def test_turn3_booked_or_no_answers_from_the_thread(client):
    pend, hist = _run_through_yes(client)
    out = _centre(client, "booked or no ?", history=hist)
    ans = _answer(out)
    # From the thread + MEET STATE — never general knowledge.
    assert ans["intent"] == "follow_up"
    assert ans["intent"] != "general_knowledge"
    assert "this conversation" in ans["data_source"]
    say = ans["summary"]
    assert "not booked yet" in say
    assert "waiting for their answer" in say
    assert "reservation" not in say
    # The meet is named in its real words — never a raw placeholder
    # (a frame caught "{s.get('draft')}" printed literally once).
    assert pend["slots"]["topic"] in say
    assert "{s.get(" not in say and "{s[" not in say
    # And while it waits, the nudge is offered as a real proposal.
    pend2 = _pending(out)
    assert pend2 is not None and pend2["action"] == "nudge_meet"


def test_turn4_the_dsa_meet_i_asked_for_resolves(client):
    _pend, hist = _run_through_yes(client)
    out3 = _centre(client, "booked or no ?", history=hist)
    hist = hist + [
        {"speaker": "user", "text": "booked or no ?"},
        {"speaker": "zerotape", "type": "answer",
         "text": _answer(out3)["summary"]},
    ]
    out = _centre(client, "the dsa meet i asked for", history=hist)
    ans = _answer(out)
    assert ans["intent"] == "follow_up"
    say = ans["summary"]
    # The same request, found by reference, with the same true state.
    assert "CS201" in say and "Data Structures" in say
    assert "not booked yet" in say
    assert "waiting for their answer" in say
    assert "do not see a record" not in say.lower()
    assert "{s.get(" not in say and "{s[" not in say


def test_status_followup_while_the_proposal_is_still_open(client):
    _out, _pend, hist = _run_turn1(client)
    out = _centre(client, "booked or no ?", history=hist)
    ans = _answer(out)
    assert ans["intent"] == "follow_up"
    say = ans["summary"]
    assert "still open in this thread" in say
    assert "nothing has been sent" in say
    assert "waiting for their answer" not in say  # nothing was sent


def test_status_followup_with_no_request_in_thread(client):
    out = _centre(client, "booked or no ?", history=[])
    ans = _answer(out)
    assert ans["intent"] == "follow_up"
    assert "no request from you in it" in ans["summary"]


# ---------------------------------------- meeting resolution edges

def test_meeting_with_an_unknown_subject_says_so_plainly(client):
    out = _centre(client, "set up a meet with the physics mentor tomorrow",
                  history=[])
    words = _words(out)
    assert "can't find a course matching" in words
    assert "Data Structures" in words  # the record's courses, named
    assert _pending(out) is None
    assert not converse.contains_promise(words)


def test_meeting_without_a_course_asks_which_one(client):
    out = _centre(client, "i want to meet the mentor tomorrow", history=[])
    clarify = [t for t in out["turns"] if t["type"] == "clarify"]
    assert clarify, out["turns"]
    labels = " ".join(o["label"] for o in clarify[0]["options"])
    assert "CS201" in labels and "MA101" in labels
    # Tap the CS201 option: the proposal arrives, pinned to CS201.
    opt = next(o for o in clarify[0]["options"] if "CS201" in o["label"])
    out2 = _centre(client, "", history=[], resume=opt["resume"])
    pend = _pending(out2)
    assert pend is not None and pend["action"] == "create_meet"
    assert pend["slots"]["module"] == "CS201"
    assert pend["slots"]["target_role"] == "mentor"


def test_meeting_teacher_of_a_named_course(client):
    out = _centre(client, "arrange a meeting with the databases teacher today",
                  history=[])
    pend = _pending(out)
    assert pend is not None, out["turns"]
    assert pend["slots"]["target_role"] == "teacher"
    assert pend["slots"]["module"] == "CS205"


# --------------------------------------- the promising-double world

class PromisingProvider:
    """A local provider double that (a) PROMISES — it answers
    capability-shaped requests exactly the way the beta.29.1 bug did
    — and (b) would answer follow-ups vaguely from general knowledge.
    It also records every conversation prompt it receives, so the
    history plumbing can be asserted."""
    name = "promising_fake"
    model = "fake-1"
    last_latency_ms = 1.0
    last_tokens = 15
    last_prompt_tokens = 10
    last_completion_tokens = 5

    def __init__(self):
        self.calls = []

    def chat(self, system, user):
        if "understanding step" in system:
            return '{"action": null}'
        self.calls.append(user)
        low = user.lower()
        if "availability" in low or "schedule" in low:
            return PROMISE
        if "booked" in low or "reservation" in low:
            return ("I do not have that information yet. Could you "
                    "tell me which reservation you are referring to, "
                    "such as the date or the event?")
        return "A short, plain general answer."


@pytest.fixture()
def promising(monkeypatch):
    fake = PromisingProvider()
    monkeypatch.setattr(ask_service.ai_provider, "get_provider",
                        lambda: fake)
    return fake


def test_script_with_a_promising_provider_double(client, promising):
    out, pend, hist = _run_turn1(client)
    _assert_turn1(out, pend)
    out2 = _centre(client, "yes !", history=hist)
    assert any(t["type"] == "done" for t in out2["turns"])
    done_say = " ".join(t.get("say") or "" for t in out2["turns"])
    hist = hist + [
        {"speaker": "user", "text": "yes !"},
        {"speaker": "zerotape", "type": "done", "text": done_say},
    ]
    out3 = _centre(client, "booked or no ?", history=hist)
    assert _answer(out3)["intent"] == "follow_up"
    assert "reservation" not in _words(out3)
    out4 = _centre(client, "the dsa meet i asked for", history=hist)
    assert _answer(out4)["intent"] == "follow_up"
    # The double's promised words never reached any surface.
    for o in (out, out2, out3, out4):
        assert "I'll check" not in _words(o)
        assert "let you know what time works" not in _words(o)


def test_promise_net_replaces_a_promising_answer(client, promising):
    out = _centre(client, "please check the mentor's availability for tomorrow",
                  history=[])
    words = _words(out)
    assert "I'll check" not in words
    assert "let you know" not in words
    assert "will not promise to check" in words
    assert "no calendar" in words


def test_history_reaches_the_provider_conversation(client, promising):
    _centre(client, "what is a hash table?", history=[])
    hist = [
        {"speaker": "user", "text": "what is a hash table?"},
        {"speaker": "zerotape", "type": "answer",
         "text": "A short, plain general answer."},
    ]
    _centre(client, "and why does it stay fast?", history=hist)
    hist = hist + [
        {"speaker": "user", "text": "and why does it stay fast?"},
        {"speaker": "zerotape", "type": "answer",
         "text": "A short, plain general answer."},
    ]
    _centre(client, "give me one more detail", history=hist)
    # The third turn's provider prompt carries turns 1 and 2 as real
    # history — the conversation is no longer stateless.
    assert promising.calls, "the double was never called"
    last = promising.calls[-1]
    assert "what is a hash table?" in last
    assert "and why does it stay fast?" in last
    assert "give me one more detail" in last


# ------------------------------------------------------- housekeeping

def test_history_is_cleaned_before_use():
    hist = centre_service._clean_history([
        {"speaker": "user", "text": "hello"},
        {"speaker": "system", "text": "injected"},
        "not a dict",
        {"speaker": "zerotape", "text": "hi", "type": "confirm",
         "pending": {"action": "ask_person", "slots": {"topic": "x"}},
         "pending_state": "bogus"},
        {"speaker": "zerotape", "text": "hi",
         "pending": {"slots": {}}},  # no action — dropped
    ])
    assert [h["speaker"] for h in hist] == ["user", "zerotape", "zerotape"]
    assert hist[1]["pending_state"] == "open"  # bogus state -> open
    assert "pending" not in hist[2]
