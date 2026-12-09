"""Deliberate training runs for the Brain Lab policy.

Training happens ONLY here, ONLY on synthetic twin episodes, ONLY
when someone runs it on purpose (backend/run_brain_lab.py, or the
Brain Lab notebook). It never happens live, never on real records,
and shadow mode never calls it.

Reproducibility is a hard rule: one master random stream seeded by
the run's seed drives episode generation AND exploration, so the
same seed always produces the same policy, byte for byte. The run
writes three artifacts into app/brain/artifacts/:
  - policy-v2.json        the learned Q table (the policy artifact)
  - training-manifest.json provenance: synthetic twin episodes only,
                          the seed, the episode count, the profile
                          the twin was shaped by, and the state /
                          action / reward definitions version
  - report-card.json      the Report Card computed at the end of the
                          run (app/brain/evaluate.py) — what the
                          owner reviews at the promotion gate
"""
from __future__ import annotations
import json, random
from datetime import datetime, timezone
from pathlib import Path

from . import env as brain_env
from .policy import TabularPolicy

ARTIFACT_DIR = Path(__file__).resolve().parent / "artifacts"
POLICY_PATH = ARTIFACT_DIR / "policy-v2.json"
MANIFEST_PATH = ARTIFACT_DIR / "training-manifest.json"
REPORT_CARD_PATH = ARTIFACT_DIR / "report-card.json"

DEFAULT_SEED = 20261125
# Tuned 2026-11-25 (see docs/BRAIN_LAB.md): at 6,000 episodes the
# policy plateaued below the rules baseline on jobs resolved; 40,000
# episodes at alpha 0.1 converges past it while escalating far less.
DEFAULT_EPISODES = 40000
ALPHA = 0.1
GAMMA = 0.95
EPSILON_START = 1.0
EPSILON_END = 0.05


def train(seed: int = DEFAULT_SEED, episodes: int = DEFAULT_EPISODES,
          horizon: int = brain_env.HORIZON, profile: dict | None = None,
          alpha: float = ALPHA, gamma: float = GAMMA) -> tuple[TabularPolicy, dict]:
    """One full training run. Returns (policy, run info) where the run
    info carries the learning curve (mean episode return per block)
    and the manifest fields. Deterministic in `seed`."""
    profile = profile or brain_env.university_profile()
    rng = random.Random(seed)
    policy = TabularPolicy()
    block = max(1, episodes // 20)
    curve: list[float] = []
    block_return = 0.0
    block_n = 0
    for ep in range(episodes):
        frac = ep / max(1, episodes - 1)
        epsilon = EPSILON_START + (EPSILON_END - EPSILON_START) * frac
        episode = brain_env.Episode(rng, profile, horizon=horizon)
        total = 0.0
        done = False
        while not done:
            state = episode.features()
            allowed = brain_env.allowed_actions(state)
            action = policy.act(state, allowed, rng, epsilon)
            reward, _deltas, done = episode.step(action)
            next_state = episode.features()
            policy.update(state, action, reward, next_state,
                          brain_env.allowed_actions(next_state), done,
                          alpha, gamma)
            total += reward
        block_return += total
        block_n += 1
        if block_n == block:
            curve.append(round(block_return / block_n, 3))
            block_return, block_n = 0.0, 0
    if block_n:
        curve.append(round(block_return / block_n, 3))
    manifest = {
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "provenance": "synthetic twin episodes only — no real records, "
                      "no live data, no student or staff content",
        "seed": seed, "episodes": episodes, "horizon": horizon,
        "alpha": alpha, "gamma": gamma,
        "epsilon_start": EPSILON_START, "epsilon_end": EPSILON_END,
        "definitions_version": brain_env.DEFINITIONS_VERSION,
        "state_features": list(brain_env.FEATURE_NAMES),
        "actions": list(brain_env.ACTIONS),
        "reward_weights": dict(brain_env.REWARD_WEIGHTS),
        "profile_source": profile["source"],
        "profile_modules": [{"id": m["id"], "fail_rate": m["fail_rate"],
                             "threshold": m["threshold"],
                             "pass_mark": m.get("pass_mark")}
                            for m in profile["modules"]],
        "states_visited": len(policy.q),
    }
    info = {"manifest": manifest, "learning_curve": curve}
    return policy, info


def write_artifacts(policy: TabularPolicy, info: dict,
                    report_card: dict) -> dict:
    """Persist the run: policy artifact + manifest + report card.
    Returns the paths written."""
    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    artifact = policy.to_artifact(info["manifest"])
    POLICY_PATH.write_text(json.dumps(artifact, indent=1, sort_keys=True))
    MANIFEST_PATH.write_text(json.dumps(info["manifest"], indent=1,
                                        sort_keys=True))
    REPORT_CARD_PATH.write_text(json.dumps(report_card, indent=1,
                                           sort_keys=True))
    return {"policy": str(POLICY_PATH), "manifest": str(MANIFEST_PATH),
            "report_card": str(REPORT_CARD_PATH)}
