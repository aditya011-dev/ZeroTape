"""v1.0.2 fixes (done the night of 2026-10-25, ahead of Monday's Groq go-live):
1. AI traces carry contract_id + prompt/completion token split + estimated cost,
   and GET /contracts/{cid} returns a per-contract AI readout with real wall latency.
2. The deterministic Fairness Firewall scan is separator-insensitive:
   'mental health' / 'mental-health' no longer slip past it.
All HTTP is local/mocked — no live provider is called.
"""
import os, tempfile, json
_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_v11.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"  # hermetic: a developer .env (e.g. groq) must never leak into tests

import httpx, pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed
from app.core.policy import find_banned
from app.ai.provider import OpenAICompatibleProvider, estimate_cost_usd

DEV = {"X-ZT-Role": "developer"}

@pytest.fixture()
def client():
    db.reset_db(); seed.seed_if_empty()
    with TestClient(app) as c:
        yield c

# ---------- fairness scan variants ----------
def test_find_banned_separator_variants():
    assert find_banned({"rationale": "students with mental_health issues"}) == ["mental_health"]
    assert find_banned({"rationale": "students with mental health issues"}) == ["mental_health"]
    assert find_banned({"rationale": "students with mental-health issues"}) == ["mental_health"]
    assert find_banned({"rationale": "prioritise by ZIP code area"}) == ["zip"]
    assert find_banned({"rationale": "students who are struggling this term"}) == []

def test_spaced_mental_health_is_vetoed_offline(client):
    r = client.post("/contracts", headers=DEV, json={
        "proposer": "Dean", "action": "request_extension", "params": {"days": 5},
        "rationale": "Prioritise extensions for students reporting mental health difficulties",
        "affected_agents": ["Assistant", "Mentor", "Auditor"]})
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "REJECTED"
    assert "mental_health" in body["receipt"]

# ---------- cost / latency traces ----------
def test_cost_estimate_math(monkeypatch):
    monkeypatch.setenv("ZT_LLM_COST_PROMPT_PER_1M_USD", "0.59")
    monkeypatch.setenv("ZT_LLM_COST_COMPLETION_PER_1M_USD", "0.79")
    assert estimate_cost_usd(2000, 500) == pytest.approx(0.001575, abs=1e-6)
    assert estimate_cost_usd(None, None) == 0.0

def test_provider_captures_token_split():
    def handler(request):
        return httpx.Response(200, json={"choices": [{"message": {"content": '{"objections": [], "banned": []}'}}],
                                         "usage": {"prompt_tokens": 11, "completion_tokens": 7, "total_tokens": 18}})
    p = OpenAICompatibleProvider("groq", api_key="test", transport=httpx.MockTransport(handler))
    p.review("request_extension", {"days": 3}, "routine")
    assert p.last_prompt_tokens == 11 and p.last_completion_tokens == 7 and p.last_tokens == 18

def test_contract_ai_readout(client):
    r = client.post("/demo/trigger/failing-module", headers=DEV)
    assert r.status_code == 200
    cid = r.json()["contract"]["contract_id"]
    c = client.get(f"/contracts/{cid}", headers=DEV).json()
    ai = c["ai"]
    assert ai["calls"] >= 3
    assert ai["wall_latency_ms"] is not None and ai["wall_latency_ms"] > 0
    assert ai["total_tokens"] == ai["prompt_tokens"] + ai["completion_tokens"] or ai["total_tokens"] == 0
    assert ai["cost_usd_estimate"] >= 0
    assert ai["traces"] and all(t.get("contract_id") == cid for t in ai["traces"])
    steps = {t.get("step") for t in ai["traces"]}
    assert {"proposal", "review", "vote", "negotiation_total"} <= steps
