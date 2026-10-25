"""BaseAgent — every ZeroTape agent perceives events, reasons via the AI
provider (deterministic locally), and acts ONLY through contracts.
Triggers are deterministic code; reasoning is the provider's job."""
from __future__ import annotations
from ..ai.provider import AIProvider, LocalDeterministicProvider
from .. import db

class BaseAgent:
    name = "Base"
    prompt_version = "base-v1"   # prompt/rules version id, recorded on every AI trace
    model = "rules-v1"           # LocalDeterministicProvider model id; Bedrock swaps this later
    wakes_on: list[str] = []
    tools: list[str] = []

    def __init__(self, provider: AIProvider | None = None):
        self.provider = provider or LocalDeterministicProvider()

    def is_on(self) -> bool:
        return db.agent_on(self.name)

    def review(self, contract: dict) -> dict | None:
        """Return an objection dict or None."""
        return None

    def vote(self, contract: dict) -> str:
        return self.provider.vote(self.name, contract["action"], contract.get("params") or {})

    def counter_params(self, contract: dict, violations: list[dict]) -> dict:
        from ..core.policy import apply_fixes
        return apply_fixes(contract.get("params") or {}, violations)
