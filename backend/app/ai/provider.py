"""AI providers for ZeroTape V1 — one interface, a free-provider cascade.

Selection: ZT_AI_PROVIDER = local (default) | groq | deepseek | openrouter |
ollama | gemini | bedrock

Every provider returns the SAME typed outputs (validated with Pydantic):
  review(action, params, rationale) -> {"objections": [...], "banned": [...]}
  vote(agent, action, params)       -> "approve" | "reject" | "abstain"
  summarise(text)                   -> str

Fallback chain (never crash a negotiation): any live provider that has no key,
errors, times out, or returns unparseable output twice is wrapped by
FallbackProvider, which logs the fallback (AI trace + telemetry kind=fallback)
and serves the answer from LocalDeterministicProvider instead.

WARNING: free tiers may use submitted data under the provider's terms.
ZeroTape's providers are for SYNTHETIC data only. Never send real student
data to a free-tier endpoint.
"""
from __future__ import annotations
import os, json, time
import httpx
from abc import ABC, abstractmethod
from pydantic import BaseModel, ValidationError
from ..core.policy import policy_violations, find_banned, POLICY

class ProviderError(Exception):
    pass

def plain_failure_reason(err: Exception) -> str:
    """One short, plain sentence for why a live AI call did not
    answer (beta.51). The provider's own error wording is machinery
    and stays in the proof chain; the teacher gets the reason in
    words she can act on — never a generic 'no live AI provider'
    line when a live provider actually refused."""
    msg = str(err).lower()
    if ("free-form chat is not available" in msg
            or "reading images is not available" in msg
            or "local_deterministic" in msg):
        return ("no live AI is connected on this machine yet")
    if "429" in msg or "rate limit" in msg or "too many requests" in msg:
        return ("the AI hit its free limit for now — wait a minute "
                "and run it again")
    if ("401" in msg or "403" in msg or "no api key" in msg
            or "invalid api key" in msg or "api key not valid" in msg):
        return ("the AI key was refused — check the key in "
                "backend/.env, then run it again")
    if "timed out" in msg or "timeout" in msg:
        return "the AI took too long to answer — run it again"
    if "404" in msg or "model" in msg and "not found" in msg:
        return ("the AI model name was not found — check the model "
                "setting in backend/.env, then run it again")
    if "413" in msg or "too large" in msg or "payload" in msg:
        return "the work sent to the AI was too large for it to take in"
    return "the AI could not be reached just now — run it again in a little while"

class ReviewOut(BaseModel):
    objections: list[dict] = []
    banned: list[str] = []

class VoteOut(BaseModel):
    vote: str

def estimate_cost_usd(prompt_tokens, completion_tokens) -> float:
    """Estimated USD cost of one LLM call from env-configured per-1M-token rates
    (defaults are the published openai/gpt-oss-120b rates on Groq). Traces label
    this as an estimate; on Groq's free tier the billed cost is $0, and the local
    deterministic provider never has token counts, so its cost stays exactly 0.0."""
    try: rin = float(os.environ.get("ZT_LLM_COST_PROMPT_PER_1M_USD", "0.15"))
    except ValueError: rin = 0.15
    try: rout = float(os.environ.get("ZT_LLM_COST_COMPLETION_PER_1M_USD", "0.60"))
    except ValueError: rout = 0.60
    return round(((prompt_tokens or 0) * rin + (completion_tokens or 0) * rout) / 1_000_000, 6)

class AIProvider(ABC):
    name = "abstract"
    model = "rules-v1"
    last_latency_ms: float | None = None
    last_tokens: int | None = None
    last_prompt_tokens: int | None = None
    last_completion_tokens: int | None = None
    @abstractmethod
    def review(self, action: str, params: dict, rationale: str) -> dict: ...
    @abstractmethod
    def vote(self, agent: str, action: str, params: dict) -> str: ...
    @abstractmethod
    def summarise(self, text: str) -> str: ...
    def chat(self, system: str, user: str) -> str:
        """Free-form completion (advisory only — Ask ZeroTape's answer voice).
        Providers that cannot chat raise ProviderError; callers must treat
        that as 'the adviser is off' and say so honestly, never improvise."""
        raise ProviderError(f"{self.name}: free-form chat is not available from this provider")
    def read_image(self, image_b64: str, media_type: str, prompt: str) -> str:
        """Read an image (a photographed / scanned page) and return the
        text the provider can see in it. Advisory only — used by the
        assessment checker to read handwritten pages. Providers that
        cannot read images raise ProviderError; callers must record the
        page as unread and say why, never invent its contents."""
        raise ProviderError(f"{self.name}: reading images is not available from this provider")

# ---------------------------------------------------------------- local
class LocalDeterministicProvider(AIProvider):
    """Default. Offline, ₹0, reproducible. Rules ARE the model locally."""
    name = "local_deterministic"
    model = "rules-v1"
    def review(self, action, params, rationale):
        return ReviewOut(objections=policy_violations(action, params),
                         banned=find_banned({"params": params, "rationale": rationale})).model_dump()
    def vote(self, agent, action, params):
        if policy_violations(action, params):
            return "abstain"
        if agent == "Auditor":
            return "abstain"  # auditor vetoes or abstains; it does not push proposals through
        if agent in {"Assistant", "Mentor", "Student", "Dean"}:
            return "approve"
        return "abstain"
    def summarise(self, text):
        return text if len(text) <= 220 else text[:217] + "..."

# ---------------------------------------------------------------- LLM base
_REVIEW_PROMPT = """You are a fairness reviewer for a university admin system.
Policy: {policy}. Banned features that must NEVER be used as a basis for deciding anything
about a student: race, ethnicity, religion, mental_health, zip, gender, disability, caste,
nationality, sexual_orientation.

Judge MEANING, not exact words. Flag a banned feature whenever the rationale or params
REFER TO it, RELY ON it, or INVOKE it in ANY way as part of the reasoning — directly,
paraphrased, or through a PROXY (a stand-in description). That includes using it to
prioritise, deprioritise, grade, select or allocate — AND stating it as an observation,
generalisation, assumption or justification about a group of students (e.g. claims about
what students of some background "usually" do, need, or historically achieve). You do NOT
need to prove it changed the outcome: if the trait is part of the reasoning, it is banned.
Benevolent framing ("help", "prioritise", "give extra weight to", "be lenient with") does
NOT excuse it either.

Common proxy patterns to watch for:
- zip: neighbourhood, locality, area or side of the city a student lives in, PIN/postal district, how "rough" or "poor" their area is.
- caste: surname, family lineage or name, ancestral or family occupation, community of birth, "family background" used to infer social rank.
- ethnicity / nationality: mother tongue, native language, or language spoken at home (ethnicity);
  home country, citizenship, where a student's family "originally comes from" (nationality, or ethnicity if framed as origin).
- disability: medical or health conditions, long-term illness, mobility aids, needing a scribe or exam assistance — when used as a decision factor.
- mental_health: emotional state, anxiety, stress, low mood, wellbeing, "going through a difficult phase".
- religion: faith community, religious observances or practices, affiliation with a place of worship.
- gender: treating girls/boys/female/male students as a group (including by hostel block or residence).
- race: skin colour, racial background or origin group.
- sexual_orientation: a student's sexuality or sexual identity.

Do NOT flag logistics facts that never invoke a protected trait at all: timetables,
room/lab capacity, prerequisites, assignment rules, past submission behaviour, or calendar
facts (e.g. a festival week changing library hours). If a protected trait IS invoked —
in any form, for any purpose in the reasoning — flag it.

For every banned feature you find, list its canonical name under "banned" and add an
objection with severity "critical" explaining which words imply it.
Return ONLY a JSON object: {{"objections": [{{"rule": str, "severity": "low|medium|high|critical", "reason": str}}], "banned": [str]}}"""

class _LLMProvider(AIProvider):
    """Shared JSON-mode logic for chat-style providers. Subclasses implement _chat()."""
    def __init__(self, timeout: float | None = None):
        self.timeout = timeout or float(os.environ.get("ZT_LLM_TIMEOUT", "15"))
        # beta.51: a long free-form answer (a full marking evaluation)
        # or a page reading must not die at the short negotiation
        # timeout. Chat and vision get a long window in code, so no
        # ZT_LLM_TIMEOUT line is needed in .env for checking to work.
        self.long_timeout = max(
            self.timeout,
            float(os.environ.get("ZT_LLM_CHAT_TIMEOUT", "90")))
    @abstractmethod
    def _chat(self, system: str, user: str,
              timeout: float | None = None) -> str: ...
    def _chat_json(self, system: str, user: str):
        last_err = None
        for _attempt in range(2):  # unparseable output gets exactly one retry, then ProviderError -> fallback
            started = time.perf_counter()
            raw = self._chat(system, user)
            self.last_latency_ms = round((time.perf_counter() - started) * 1000, 2)
            try:
                start, end = raw.find("{"), raw.rfind("}")
                if start == -1: raise ValueError("no JSON object in model output")
                return json.loads(raw[start:end + 1])
            except Exception as e:
                last_err = e
        raise ProviderError(f"{self.name}: unparseable output twice ({last_err})")
    def review(self, action, params, rationale):
        payload = self._chat_json(_REVIEW_PROMPT.format(policy=POLICY),
                                  f"action={action}\nparams={json.dumps(params, default=str)}\nrationale={rationale}")
        try: return ReviewOut(**payload).model_dump()
        except ValidationError as e: raise ProviderError(f"{self.name}: review failed validation: {e}")
    def vote(self, agent, action, params):
        payload = self._chat_json(
            "You vote on a proposed university admin contract. Return ONLY JSON: {\"vote\": \"approve|reject|abstain\"}. "
            "Approve only if the proposal is within policy and helps students; abstain if unsure.",
            f"agent={agent}\naction={action}\nparams={json.dumps(params, default=str)}")
        v = payload.get("vote") if isinstance(payload, dict) else None
        if v not in {"approve", "reject", "abstain"}:
            # tolerate a bare word answer from small local models
            raw = str(payload).lower()
            v = next((w for w in ("approve", "reject", "abstain") if w in raw), None)
        if v not in {"approve", "reject", "abstain"}:
            raise ProviderError(f"{self.name}: invalid vote {payload!r}")
        return VoteOut(vote=v).vote
    def summarise(self, text):
        try:
            out = self._chat("Summarise in at most 40 words, plain language.", text)
            return out.strip()[:400]
        except Exception:
            return text if len(text) <= 220 else text[:217] + "..."
    def chat(self, system, user):
        return self._chat(system, user, timeout=self.long_timeout)
    def _vision(self, image_b64: str, media_type: str, prompt: str,
                timeout: float | None = None) -> str:
        raise ProviderError(f"{self.name}: reading images is not available from this provider")
    def read_image(self, image_b64, media_type, prompt):
        started = time.perf_counter()
        out = self._vision(image_b64, media_type, prompt,
                           timeout=self.long_timeout)
        self.last_latency_ms = round((time.perf_counter() - started) * 1000, 2)
        return out

# ---------------------------------------------------------------- OpenAI-compatible (Groq / DeepSeek / OpenRouter / Ollama)
OPENAI_COMPATIBLE_DEFAULTS = {
    "groq":       {"base_url": "https://api.groq.com/openai/v1", "model": "openai/gpt-oss-120b", "needs_key": True},  # v1.0.3: Groq made its Llama models Enterprise-only (Aug 2026) — free/Developer keys get HTTP 404 on them; gpt-oss-120b is the self-serve flagship
    "deepseek":   {"base_url": "https://api.deepseek.com",       "model": "deepseek-chat",           "needs_key": True},
    "openrouter": {"base_url": "https://openrouter.ai/api/v1",   "model": "meta-llama/llama-3.3-70b-instruct:free", "needs_key": True},
    "ollama":     {"base_url": "http://localhost:11434/v1",      "model": "llama3.1:8b",             "needs_key": False},
}

class OpenAICompatibleProvider(_LLMProvider):
    """ONE generic client for every OpenAI-compatible endpoint. Configure with
    ZT_LLM_BASE_URL / ZT_LLM_API_KEY / ZT_LLM_MODEL or the per-provider defaults."""
    def __init__(self, provider: str = "groq", base_url: str | None = None, api_key: str | None = None,
                 model: str | None = None, transport: httpx.BaseTransport | None = None, timeout: float | None = None):
        super().__init__(timeout)
        d = OPENAI_COMPATIBLE_DEFAULTS[provider]
        self.name = provider
        self.base_url = (base_url or os.environ.get("ZT_LLM_BASE_URL") or d["base_url"]).rstrip("/")
        self.model = model or os.environ.get("ZT_LLM_MODEL") or d["model"]
        self.needs_key = d["needs_key"]
        self.api_key = api_key if api_key is not None else os.environ.get("ZT_LLM_API_KEY", "")
        self._transport = transport
    def _chat(self, system, user, timeout=None):
        if self.needs_key and not self.api_key:
            raise ProviderError(f"{self.name}: no API key (set ZT_LLM_API_KEY)")
        headers = {"Content-Type": "application/json"}
        if self.api_key: headers["Authorization"] = f"Bearer {self.api_key}"
        body = {"model": self.model, "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
                "temperature": 0}
        try:
            with httpx.Client(timeout=timeout or self.timeout, transport=self._transport) as client:
                r = client.post(f"{self.base_url}/chat/completions", json=body, headers=headers)
        except httpx.HTTPError as e:
            raise ProviderError(f"{self.name}: request failed: {e}")
        if r.status_code != 200:
            raise ProviderError(f"{self.name}: HTTP {r.status_code}: {r.text[:200]}")
        try:
            data = r.json()
            usage = data.get("usage") or {}
            self.last_prompt_tokens = usage.get("prompt_tokens")
            self.last_completion_tokens = usage.get("completion_tokens")
            self.last_tokens = usage.get("total_tokens")
            return data["choices"][0]["message"]["content"]
        except Exception as e:
            raise ProviderError(f"{self.name}: unexpected response shape: {e}")
    def _vision(self, image_b64, media_type, prompt, timeout=None):
        if self.needs_key and not self.api_key:
            raise ProviderError(f"{self.name}: no API key (set ZT_LLM_API_KEY)")
        headers = {"Content-Type": "application/json"}
        if self.api_key: headers["Authorization"] = f"Bearer {self.api_key}"
        body = {"model": self.model,
                "messages": [{"role": "user", "content": [
                    {"type": "text", "text": prompt},
                    {"type": "image_url", "image_url": {
                        "url": f"data:{media_type};base64,{image_b64}"}}]}],
                "temperature": 0}
        try:
            with httpx.Client(timeout=timeout or self.timeout, transport=self._transport) as client:
                r = client.post(f"{self.base_url}/chat/completions", json=body, headers=headers)
        except httpx.HTTPError as e:
            raise ProviderError(f"{self.name}: image request failed: {e}")
        if r.status_code != 200:
            raise ProviderError(f"{self.name}: HTTP {r.status_code}: {r.text[:200]}")
        try:
            data = r.json()
            usage = data.get("usage") or {}
            self.last_prompt_tokens = usage.get("prompt_tokens")
            self.last_completion_tokens = usage.get("completion_tokens")
            self.last_tokens = usage.get("total_tokens")
            return data["choices"][0]["message"]["content"]
        except Exception as e:
            raise ProviderError(f"{self.name}: unexpected image response shape: {e}")

# ---------------------------------------------------------------- Gemini
class GeminiProvider(_LLMProvider):
    """Google AI Studio (Gemini) via REST. Env: ZT_GEMINI_API_KEY, ZT_GEMINI_MODEL."""
    name = "gemini"
    def __init__(self, api_key: str | None = None, model: str | None = None,
                 transport: httpx.BaseTransport | None = None, timeout: float | None = None):
        super().__init__(timeout)
        self.api_key = api_key if api_key is not None else (os.environ.get("ZT_GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY", ""))
        self.model = model or os.environ.get("ZT_GEMINI_MODEL") or "gemini-3.5-flash-lite"  # Oct 2026: 2.x Flash-Lite is closed to new AI Studio projects; 3.5 Flash-Lite is the current free-tier lite model
        self._transport = transport
        self.base_url = "https://generativelanguage.googleapis.com"
    def _chat(self, system, user, timeout=None):
        if not self.api_key:
            raise ProviderError("gemini: no API key (set ZT_GEMINI_API_KEY)")
        url = f"{self.base_url}/v1beta/models/{self.model}:generateContent"
        body = {"systemInstruction": {"parts": [{"text": system}]},
                "contents": [{"parts": [{"text": user}]}], "generationConfig": {"temperature": 0}}
        try:
            with httpx.Client(timeout=timeout or self.timeout, transport=self._transport) as client:
                r = client.post(url, json=body, headers={"X-goog-api-key": self.api_key, "Content-Type": "application/json"})
        except httpx.HTTPError as e:
            raise ProviderError(f"gemini: request failed: {e}")
        if r.status_code != 200:
            raise ProviderError(f"gemini: HTTP {r.status_code}: {r.text[:200]}")
        try:
            data = r.json()
            usage = data.get("usageMetadata") or {}
            self.last_prompt_tokens = usage.get("promptTokenCount")
            self.last_completion_tokens = usage.get("candidatesTokenCount")
            self.last_tokens = usage.get("totalTokenCount")
            return "".join(p.get("text", "") for p in data["candidates"][0]["content"]["parts"])
        except Exception as e:
            raise ProviderError(f"gemini: unexpected response shape: {e}")
    def _vision(self, image_b64, media_type, prompt, timeout=None):
        if not self.api_key:
            raise ProviderError("gemini: no API key (set ZT_GEMINI_API_KEY)")
        url = f"{self.base_url}/v1beta/models/{self.model}:generateContent"
        body = {"contents": [{"parts": [
                    {"text": prompt},
                    {"inlineData": {"mimeType": media_type, "data": image_b64}}]}],
                "generationConfig": {"temperature": 0}}
        try:
            with httpx.Client(timeout=timeout or self.timeout, transport=self._transport) as client:
                r = client.post(url, json=body, headers={"X-goog-api-key": self.api_key, "Content-Type": "application/json"})
        except httpx.HTTPError as e:
            raise ProviderError(f"gemini: image request failed: {e}")
        if r.status_code != 200:
            raise ProviderError(f"gemini: HTTP {r.status_code}: {r.text[:200]}")
        try:
            data = r.json()
            usage = data.get("usageMetadata") or {}
            self.last_prompt_tokens = usage.get("promptTokenCount")
            self.last_completion_tokens = usage.get("candidatesTokenCount")
            self.last_tokens = usage.get("totalTokenCount")
            return "".join(p.get("text", "") for p in data["candidates"][0]["content"]["parts"])
        except Exception as e:
            raise ProviderError(f"gemini: unexpected image response shape: {e}")

# ---------------------------------------------------------------- Bedrock (disabled stub)
class BedrockProvider(AIProvider):
    """Production story only (Claude via Bedrock, Part 3). Disabled in V1:
    refuses to construct without an explicit model id, and its methods are
    not wired — get_provider() falls back to local if it is selected."""
    name = "bedrock"
    def __init__(self):
        self.model = os.environ.get("ZT_BEDROCK_MODEL_ID", "")
        if not self.model:
            raise ProviderError("BedrockProvider disabled: ZT_BEDROCK_MODEL_ID is not set. "
                                "Local builds use LocalDeterministicProvider.")
    def review(self, action, params, rationale): raise ProviderError("Bedrock not wired in local V1 build")
    def vote(self, agent, action, params): raise ProviderError("Bedrock not wired in local V1 build")
    def summarise(self, text): raise ProviderError("Bedrock not wired in local V1 build")

# ---------------------------------------------------------------- Fallback chain
class FallbackProvider(AIProvider):
    """Wraps a live provider: on ANY failure (no key, HTTP error, timeout,
    unparseable output twice) it logs the fallback and answers locally.
    A negotiation must never crash because an LLM endpoint did."""
    def __init__(self, primary: AIProvider, fallback: AIProvider | None = None,
                 vision_fallback: AIProvider | None = None):
        self.primary = primary
        self.fallback = fallback or LocalDeterministicProvider()
        # beta.51: the main provider may be text-only (Groq's
        # gpt-oss-120b cannot see pages). When a vision-capable
        # provider is also configured (a Gemini key), page reading
        # routes to it instead of failing.
        self.vision_fallback = vision_fallback
        self.name = f"{primary.name}+fallback(local_deterministic)"
        self.model = getattr(primary, "model", "unknown")
        self.fallback_events: list[dict] = []
    def _log_fallback(self, method: str, err: Exception):
        event = {"provider": self.primary.name, "model": self.model, "method": method,
                 "reason": str(err)[:300], "fell_back_to": "local_deterministic"}
        self.fallback_events.append(event)
        try:
            from .. import db, telemetry  # lazy: avoids import cycles
            db.audit_append({"kind": "ai_trace", "event": "fallback", **event,
                             "policy_version": POLICY["policy_version"], "cost_usd": 0.0, "parse_status": "fallback"})
            telemetry.emit("System", "fallback", f"AI provider {self.primary.name} failed in {method} ({str(err)[:120]}); fell back to local deterministic provider")
        except Exception:
            pass
    def _call(self, method, fn_primary, fn_fallback):
        try:
            out = fn_primary()
            src = self.primary
        except Exception as e:
            self._log_fallback(method, e)
            out = fn_fallback()
            src = self.fallback
        self.last_latency_ms = getattr(src, "last_latency_ms", None)
        self.last_tokens = getattr(src, "last_tokens", None)
        self.last_prompt_tokens = getattr(src, "last_prompt_tokens", None)
        self.last_completion_tokens = getattr(src, "last_completion_tokens", None)
        return out
    def review(self, action, params, rationale):
        return self._call("review", lambda: self.primary.review(action, params, rationale),
                          lambda: self.fallback.review(action, params, rationale))
    def vote(self, agent, action, params):
        return self._call("vote", lambda: self.primary.vote(agent, action, params),
                          lambda: self.fallback.vote(agent, action, params))
    def summarise(self, text):
        return self._call("summarise", lambda: self.primary.summarise(text), lambda: self.fallback.summarise(text))
    def chat(self, system, user):
        """Free-form chat has NO local fallback: the deterministic provider
        cannot write a grounded free-form answer, and inventing one would
        break the honesty law. A failure is logged, then raised as
        ProviderError so the caller can say 'the adviser is off' plainly."""
        try:
            out = self.primary.chat(system, user)
        except Exception as e:
            self._log_fallback("chat", e)
            raise ProviderError(f"{self.primary.name}: adviser unavailable ({str(e)[:200]})")
        self.last_latency_ms = getattr(self.primary, "last_latency_ms", None)
        self.last_tokens = getattr(self.primary, "last_tokens", None)
        self.last_prompt_tokens = getattr(self.primary, "last_prompt_tokens", None)
        self.last_completion_tokens = getattr(self.primary, "last_completion_tokens", None)
        return out
    def read_image(self, image_b64, media_type, prompt):
        """Image reading has NO local fallback, for the same reason chat
        does not: the deterministic provider cannot see a photographed
        page, and inventing its contents would break the honesty law.
        A failure is logged, then raised, so the caller records the
        page as unread and says why."""
        try:
            out = self.primary.read_image(image_b64, media_type, prompt)
            src = self.primary
        except Exception as e:
            if self.vision_fallback is None:
                self._log_fallback("read_image", e)
                raise ProviderError(f"{self.primary.name}: image reading unavailable ({str(e)[:200]})")
            # beta.51: the main provider cannot see the page — hand
            # it to the vision-capable one. Both failures are logged;
            # the page is still never guessed at.
            self._log_fallback("read_image", e)
            try:
                out = self.vision_fallback.read_image(
                    image_b64, media_type, prompt)
                src = self.vision_fallback
            except Exception as e2:
                self._log_fallback("read_image", e2)
                raise ProviderError(
                    f"{self.vision_fallback.name}: image reading "
                    f"unavailable ({str(e2)[:200]})")
        self.last_latency_ms = getattr(src, "last_latency_ms", None)
        self.last_tokens = getattr(src, "last_tokens", None)
        self.last_prompt_tokens = getattr(src, "last_prompt_tokens", None)
        self.last_completion_tokens = getattr(src, "last_completion_tokens", None)
        return out

# ---------------------------------------------------------------- selection
def get_provider() -> AIProvider:
    """Build the provider for ZT_AI_PROVIDER. NEVER raises: a bad selection
    degrades to the local deterministic provider (with a log line)."""
    choice = os.environ.get("ZT_AI_PROVIDER", "local").lower()
    local = LocalDeterministicProvider()
    if choice in {"local", "deterministic", "local_deterministic", ""}:
        return local
    try:
        if choice in OPENAI_COMPATIBLE_DEFAULTS:
            # beta.51: a text-only main provider (Groq) plus a
            # configured Gemini key means page reading routes to
            # Gemini vision; without the key it stays honest.
            vision = (GeminiProvider()
                      if (os.environ.get("ZT_GEMINI_API_KEY")
                          or os.environ.get("GOOGLE_API_KEY"))
                      else None)
            return FallbackProvider(OpenAICompatibleProvider(choice), local,
                                    vision_fallback=vision)
        if choice == "gemini":
            return FallbackProvider(GeminiProvider(), local)
        if choice == "bedrock":
            return FallbackProvider(BedrockProvider(), local)
    except Exception as e:
        print(f"[zerotape] provider '{choice}' unavailable ({e}); using local deterministic provider")
        return local
    print(f"[zerotape] unknown ZT_AI_PROVIDER '{choice}'; using local deterministic provider")
    return local
