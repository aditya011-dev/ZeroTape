"""Ask ZeroTape free-form (beta.18) — the general answerer behind the fixed
intent router. Hermetic: own temp DB, provider pinned local; the adviser is
a stubbed fake whose chat() returns a canned answer and records the pack it
was handed, so role scoping is asserted on the PACK (what the model may see),
not just on the reply.
"""
import os, tempfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_ask.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"  # hermetic: a developer .env must never leak in

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed
from app.services import ask as ask_service

DEV = {"X-ZT-Role": "developer"}
DEAN = {"X-ZT-Role": "dean"}
TEACHER = {"X-ZT-Role": "teacher"}
STUDENT = {"X-ZT-Role": "student"}

CANNED = "CS201 is struggling because 34 out of 100 students are failing it. Start with the recursion lesson the class keeps missing."


class FakeProvider:
    name = "fake_adviser"
    model = "fake-1"
    last_latency_ms = 1.0
    last_tokens = 15
    last_prompt_tokens = 10
    last_completion_tokens = 5

    def __init__(self, reply=CANNED):
        self.reply = reply
        self.calls = []
        # beta.50: the understanding layer reads the question first.
        # The fake answers its tool-selection step with no tools by
        # default (a "why" question owns no record tool), so the
        # free-form path below is what these tests exercise.
        self.selection = '{"tools": []}'

    def chat(self, system, user):
        self.calls.append((system, user))
        if "tool-selection step" in system:
            return self.selection
        return self.reply


@pytest.fixture()
def client():
    db.reset_db(); seed.seed_if_empty()
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def fake(monkeypatch):
    f = FakeProvider()
    monkeypatch.setattr(ask_service.ai_provider, "get_provider", lambda: f)
    return f


def _committed(client):
    return client.post("/demo/trigger/failing-module", headers=DEV).json()["contract"]


def test_freeform_staff_answer_grounded(fake, client):
    _committed(client)
    a = client.post("/ask", json={"question": "Why is CS201 struggling and what should I do first?"},
                    headers=TEACHER).json()
    assert a["intent"] == "free_form"
    assert a["summary"] == CANNED
    assert "decisions" in a["sources"] and "courses" in a["sources"]
    # the adviser was handed a pack built from real records, incl. CS201
    # (beta.50: call one is the tool-selection step, which chose no
    # tool for this question; the pack rides in the free-form call)
    assert len(fake.calls) == 2
    _system, user = fake.calls[-1]
    assert "CS201" in user and "34 out of 100" in user


def test_fixed_intents_still_win_with_adviser_on(fake, client):
    # beta.50 restated: the AI reads first and selects the at-risk
    # tool; the answer is still the deterministic intent's own —
    # same intent, same facts, computed from the record. (The
    # canned composition mentions numbers no tool returned, so
    # the grounding check rejects it and the tool's own rendering
    # is what is shown.)
    fake.selection = ('{"tools": [{"tool": "at_risk", "course": null,'
                      ' "person": null}]}')
    a = client.post("/ask", json={"question": "Who is at risk?"}, headers=DEAN).json()
    assert a["intent"] == "at_risk"
    assert a["results"]["tools_used"] == ["at_risk"]
    assert "look at risk of falling behind" in a["summary"]
    assert a["results"]["rendering"] == "deterministic"


def test_freeform_student_pack_contains_only_that_student(fake, client):
    _committed(client)  # a decision about s-003 exists in the data
    a = client.post("/ask", json={"question": "How is everyone else in my class doing this week?"},
                    headers=STUDENT).json()
    assert a["intent"] == "free_form"
    _system, pack = fake.calls[-1]
    # own world is present (demo identity = first seeded student)
    assert "Student A" in pack
    # nothing about any other student may reach the model
    for alias in ("Student B", "Student C", "Student D", "Student E", "Student F", "Student G", "Student H"):
        assert alias not in pack, alias
    for sid in ("s-002", "s-003", "s-004", "s-005", "s-006", "s-007", "s-008"):
        assert sid not in pack, sid


def test_freeform_student_pack_follows_student_header(fake, client):
    headers = {**STUDENT, "X-ZT-Student-Id": "s-003"}
    client.post("/ask", json={"question": "How does my own week look?"}, headers=headers).json()
    _system, pack = fake.calls[-1]
    assert "Student C" in pack
    assert "Student A" not in pack and "Student B" not in pack


def test_freeform_provider_off_is_honest(client):
    # no stub: the suite pins ZT_AI_PROVIDER=local, whose provider cannot chat
    a = client.post("/ask", json={"question": "Why is CS201 struggling and what should I do first?"},
                    headers=DEAN).json()
    assert a["intent"] == "unknown"
    assert a["adviser"] == "off"
    assert "AI adviser" in a["summary"] and "off" in a["summary"]
    assert a["supported_questions"]  # fixed questions still offered, and still work:
    b = client.post("/ask", json={"question": "Who is at risk?"}, headers=DEAN).json()
    assert b["intent"] == "at_risk"
