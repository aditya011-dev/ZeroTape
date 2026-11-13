"""Provider noise never reaches a user (v2.0.0-beta.29.1).

The owner live-tested beta.29 as Dean and his home story was
flooded with repeated turns like:

    "Built-in rules stepped in. AI provider groq failed in chat
     (groq: HTTP 429: {…his Groq organisation id…}); fell back to
     local deterministic provider"

Those events are machinery. These tests pin the surface rule:
- user roles (dean/teacher/mentor/assistant/student) NEVER receive
  the raw failure text — no HTTP codes, no error bodies, no
  organisation ids, no repeats; at most one plain line per day
  stands in for all of it;
- the Developer role keeps the raw events untouched;
- a real provider failure, driven through the real FallbackProvider,
  lands in the developer surface and is shaped for everyone else;
- the Centre answers plainly while the provider is failing — the
  plain fallback answer, never an error dump.
"""
import os, tempfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_provider_noise.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed, telemetry
from app.ai.provider import FallbackProvider, LocalDeterministicProvider, ProviderError
from app.services import ask as ask_service

DEV = {"X-ZT-Role": "developer"}
DEAN = {"X-ZT-Role": "dean"}
TEACHER = {"X-ZT-Role": "teacher"}

RAW = ('AI provider groq failed in chat (groq: HTTP 429: {"error":'
       '{"message":"Rate limit reached","code":"rate_limit_exceeded"},'
       '"org": "org_01m5t0vnf7e"}); fell back to local deterministic provider')


@pytest.fixture()
def client():
    db.reset_db()
    seed.seed_if_empty()
    return TestClient(app)


def _texts(client, headers):
    r = client.get("/telemetry/recent?limit=100", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def test_user_roles_never_see_provider_noise(client):
    for _ in range(3):
        telemetry.emit("System", "fallback", RAW)
    telemetry.emit("Dean", "thought", "Checked the morning record.")
    telemetry.emit("Dean", "thought", "Checked the morning record.")

    for headers in (DEAN, TEACHER):
        events = _texts(client, headers)
        blob = " ".join(e["text"] for e in events)
        assert "HTTP 429" not in blob
        assert "org_01m5t0vnf7e" not in blob
        assert "groq" not in blob.lower()
        assert "fell back" not in blob
        busy = [e for e in events if e["kind"] == "provider_busy"]
        assert len(busy) == 1
        assert busy[0]["text"] == telemetry.PROVIDER_BUSY_LINE
        real = [e for e in events if e["text"] == "Checked the morning record."]
        assert len(real) == 1, "an identical story line is never repeated"


def test_developer_keeps_the_raw_events(client):
    for _ in range(3):
        telemetry.emit("System", "fallback", RAW)
    events = _texts(client, DEV)
    raw = [e for e in events if e["kind"] == "fallback"]
    assert len(raw) == 3
    assert "HTTP 429" in raw[0]["text"] and "org_01m5t0vnf7e" in raw[0]["text"]


class _DeadPrimary(LocalDeterministicProvider):
    name = "groq"

    def chat(self, system, user):
        raise ProviderError('groq: HTTP 429: {"org": "org_01m5t0vnf7e"}')


def test_real_fallback_event_is_shaped_for_users_only(client):
    wrapped = FallbackProvider(_DeadPrimary())
    with pytest.raises(ProviderError):
        wrapped.chat("system", "user")
    assert wrapped.fallback_events, "the failure was logged"

    dean_blob = " ".join(e["text"] for e in _texts(client, DEAN))
    assert "org_01m5t0vnf7e" not in dean_blob and "HTTP 429" not in dean_blob
    dev_events = _texts(client, DEV)
    assert any(e["kind"] == "fallback" and "HTTP 429" in e["text"]
               for e in dev_events)


class _RaisingProvider:
    name = "raising_fake"
    model = "fake-1"
    last_latency_ms = 1.0
    last_tokens = 15
    last_prompt_tokens = 10
    last_completion_tokens = 5

    def chat(self, system, user):
        raise ProviderError("groq: HTTP 429: org_01m5t0vnf7e blew up")


def test_centre_answers_plainly_while_provider_fails(client, monkeypatch):
    monkeypatch.setattr(ask_service.ai_provider, "get_provider",
                        lambda: _RaisingProvider())
    r = client.post("/centre",
                    json={"text": "what does the record say about CS201?"},
                    headers=DEAN)
    assert r.status_code == 200, r.text
    blob = r.text
    assert "HTTP 429" not in blob and "org_01m5t0vnf7e" not in blob
    assert "blew up" not in blob
    # The plain fallback answer, in ZeroTape's voice.
    assert "adviser" in blob and "off" in blob
