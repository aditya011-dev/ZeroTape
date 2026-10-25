"""Provider cascade tests — ALL HTTP is mocked with httpx.MockTransport.
No real API is ever called in tests."""
import os, json, tempfile
_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_providers.db")
os.environ.setdefault("ZT_DB_PATH", _TMP)

import httpx, pytest
from app.ai.provider import (LocalDeterministicProvider, OpenAICompatibleProvider, GeminiProvider,
                             BedrockProvider, FallbackProvider, ProviderError, get_provider)

def _transport(handler):
    return httpx.MockTransport(handler)

def _openai_ok(request: httpx.Request) -> httpx.Response:
    body = json.loads(request.content)
    assert body["model"]  # model is sent
    assert request.url.path.endswith("/chat/completions")
    content = '{"vote": "approve"}' if "vote" in body["messages"][0]["content"].lower() or "vote" in body["messages"][-1]["content"].lower() else '{"objections": [], "banned": []}'
    # vote prompts carry the JSON instruction in the system message
    sys_msg = body["messages"][0]["content"]
    if "vote" in sys_msg.lower():
        content = '{"vote": "approve"}'
    return httpx.Response(200, json={"choices": [{"message": {"content": content}}], "usage": {"total_tokens": 42}})

def test_selection_by_env(monkeypatch):
    monkeypatch.setenv("ZT_AI_PROVIDER", "local")
    assert isinstance(get_provider(), LocalDeterministicProvider)
    for choice in ["groq", "deepseek", "openrouter", "ollama"]:
        monkeypatch.setenv("ZT_AI_PROVIDER", choice)
        p = get_provider()
        assert isinstance(p, FallbackProvider) and p.primary.name == choice
    monkeypatch.setenv("ZT_AI_PROVIDER", "gemini")
    assert get_provider().primary.name == "gemini"
    monkeypatch.setenv("ZT_AI_PROVIDER", "bedrock")  # no model id -> must degrade, never raise
    p = get_provider()
    assert isinstance(p, (FallbackProvider, LocalDeterministicProvider))
    monkeypatch.setenv("ZT_AI_PROVIDER", "nonsense")
    assert isinstance(get_provider(), LocalDeterministicProvider)

def test_openai_compatible_defaults_and_override(monkeypatch):
    monkeypatch.delenv("ZT_LLM_BASE_URL", raising=False); monkeypatch.delenv("ZT_LLM_MODEL", raising=False)
    g = OpenAICompatibleProvider("groq", api_key="k")
    assert g.base_url == "https://api.groq.com/openai/v1" and g.model == "llama-3.3-70b-versatile"
    o = OpenAICompatibleProvider("ollama")
    assert o.base_url == "http://localhost:11434/v1" and o.needs_key is False
    monkeypatch.setenv("ZT_LLM_MODEL", "custom-model")
    assert OpenAICompatibleProvider("deepseek", api_key="k").model == "custom-model"

def test_openai_compatible_parsing():
    p = OpenAICompatibleProvider("groq", api_key="test-key", transport=_transport(_openai_ok))
    assert p.vote("Assistant", "request_tas", {"tas": 1}) == "approve"
    assert p.last_tokens == 42
    r = p.review("request_tas", {"tas": 1}, "routine")
    assert r == {"objections": [], "banned": []}

def test_gemini_parsing():
    def handler(request: httpx.Request) -> httpx.Response:
        assert "generateContent" in str(request.url)
        assert request.headers.get("x-goog-api-key") == "g-key"
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": '{"objections": [{"rule": "x", "severity": "low", "reason": "noted"}], "banned": []}'}]}}],
                                         "usageMetadata": {"totalTokenCount": 17}})
    g = GeminiProvider(api_key="g-key", transport=_transport(handler))
    r = g.review("request_tas", {"tas": 1}, "routine")
    assert r["objections"][0]["rule"] == "x" and g.last_tokens == 17

def test_missing_key_falls_back():
    p = OpenAICompatibleProvider("groq", api_key="")  # no key
    with pytest.raises(ProviderError):
        p.vote("Assistant", "request_tas", {"tas": 1})
    wrapped = FallbackProvider(p, LocalDeterministicProvider())
    assert wrapped.vote("Assistant", "request_tas", {"tas": 1}) == "approve"  # local answer
    assert wrapped.fallback_events and "no API key" in wrapped.fallback_events[0]["reason"]

def test_provider_error_and_bad_output_fall_back():
    def boom(request): return httpx.Response(500, text="upstream exploded")
    wrapped = FallbackProvider(OpenAICompatibleProvider("groq", api_key="k", transport=_transport(boom)),
                               LocalDeterministicProvider())
    r = wrapped.review("request_extension", {"days": 99}, "needs review")
    assert r["objections"], "local provider must answer after the live provider 500s"
    assert wrapped.fallback_events

    def garbage(request): return httpx.Response(200, json={"choices": [{"message": {"content": "no json here at all"}}]})
    wrapped2 = FallbackProvider(OpenAICompatibleProvider("ollama", transport=_transport(garbage)),
                                LocalDeterministicProvider())
    assert wrapped2.vote("Assistant", "request_tas", {"tas": 1}) == "approve"
    assert wrapped2.fallback_events and "unparseable" in wrapped2.fallback_events[0]["reason"]

def test_bedrock_stub_disabled_without_model(monkeypatch):
    monkeypatch.delenv("ZT_BEDROCK_MODEL_ID", raising=False)
    with pytest.raises(ProviderError):
        BedrockProvider()

def test_local_provider_is_deterministic_and_typed():
    l = LocalDeterministicProvider()
    assert l.review("request_extension", {"days": 10}, "ok")["objections"]
    assert l.review("x", {}, "uses mental_health data")["banned"] == ["mental_health"]
    assert l.vote("Auditor", "request_tas", {"tas": 1}) == "abstain"
