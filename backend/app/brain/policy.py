"""The learner: a tabular Q-policy over the discretised aggregate
state (app/brain/env.py). Standard library only — the backend's
dependency set is frozen, and a table this small needs nothing more.

The policy's own discipline:
  - It only ever chooses among the actions the mask allows for the
    state (env.allowed_actions) — an unauthorised move is
    unselectable, in training, evaluation and shadow alike.
  - Ties break deterministically (the fixed ACTIONS order), so the
    same artifact always answers the same way.
  - It is a plain JSON artifact: versioned, inspectable, diffable.
    Its weights change ONLY in deliberate training runs
    (app/brain/train.py) — never live, never in shadow.
"""
from __future__ import annotations
import random

from .env import ACTIONS

ARTIFACT_FORMAT = "zerotape-brain-policy"
POLICY_VERSION = "brain-policy-v2"


def _key(state: tuple) -> str:
    return ",".join(str(int(x)) for x in state)


class TabularPolicy:
    def __init__(self, q: dict | None = None):
        # state key -> one Q value per action, in ACTIONS order
        self.q: dict[str, list[float]] = q or {}

    # -- choosing -----------------------------------------------------
    def values(self, state: tuple) -> list[float]:
        return self.q.get(_key(state), [0.0] * len(ACTIONS))

    def greedy(self, state: tuple, allowed: list[str]) -> str:
        vals = self.values(state)
        best = None
        for action in ACTIONS:  # fixed order: deterministic ties
            if action not in allowed:
                continue
            v = vals[ACTIONS.index(action)]
            if best is None or v > best[1]:
                best = (action, v)
        return best[0] if best else "WAIT"

    def act(self, state: tuple, allowed: list[str], rng: random.Random,
            epsilon: float) -> str:
        if epsilon > 0 and rng.random() < epsilon:
            return rng.choice(allowed)
        return self.greedy(state, allowed)

    # -- learning -------------------------------------------------------
    def update(self, state: tuple, action: str, reward: float,
               next_state: tuple, next_allowed: list[str], done: bool,
               alpha: float, gamma: float) -> None:
        key = _key(state)
        vals = self.q.setdefault(key, [0.0] * len(ACTIONS))
        idx = ACTIONS.index(action)
        if done or not next_allowed:
            target = reward
        else:
            nxt = self.values(next_state)
            target = reward + gamma * max(
                nxt[ACTIONS.index(a)] for a in next_allowed)
        vals[idx] += alpha * (target - vals[idx])

    # -- artifact -----------------------------------------------------
    def to_artifact(self, manifest: dict) -> dict:
        return {"format": ARTIFACT_FORMAT, "policy_version": POLICY_VERSION,
                "manifest": manifest,
                "q": {k: [round(v, 6) for v in vals]
                      for k, vals in sorted(self.q.items())}}

    @classmethod
    def from_artifact(cls, data: dict) -> "TabularPolicy":
        if data.get("format") != ARTIFACT_FORMAT:
            raise ValueError("not a ZeroTape brain policy artifact")
        return cls(q={k: [float(v) for v in vals]
                      for k, vals in data["q"].items()})
