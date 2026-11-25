"""The Brain Lab Report Card: the learned policy against the
deterministic rules baseline, on held-out twin episodes.

House style, kept here too: the reward components are reported
SEPARATELY — jobs resolved, misses avoided, notification fatigue,
escalations, missed deadlines — never blended into one score.
Fairness slices are by course and by counterpart role (the twin
fairness guard's own shape); a slice by a banned trait is impossible
by construction — items carry no such field, and a test pins the
slice keys against the Fairness Firewall's list.

The card is a REPORT, not a gate that opens anything: promotion is
never automatic. The owner reads this card and decides; until then
the policy runs in shadow only.
"""
from __future__ import annotations
import json, random
from pathlib import Path

from . import env as brain_env
from .policy import TabularPolicy, POLICY_VERSION
from . import train as brain_train

EVAL_SEED = 987654
EVAL_EPISODES = 300

PROMOTION_NOTE = ("Not promoted — this policy runs in shadow only. "
                  "Promotion needs the owner's review of this card; "
                  "nothing here promotes automatically, and the "
                  "deterministic rules keep deciding live work.")


def _merge_slices(store: dict, extra: dict) -> None:
    for key, vals in extra.items():
        s = store.setdefault(key, {"arrived": 0, "resolved": 0, "missed": 0})
        for f in ("arrived", "resolved", "missed"):
            s[f] += vals[f]


def _slice_rates(store: dict) -> dict:
    out = {}
    for key in sorted(store):
        s = store[key]
        n = max(1, s["arrived"])
        out[key] = {**s,
                    "resolved_rate": round(s["resolved"] / n, 3),
                    "missed_rate": round(s["missed"] / n, 3)}
    return out


def run_episodes(choose, episodes: int, seed: int, profile: dict,
                 horizon: int = brain_env.HORIZON,
                 track_agreement: bool = False) -> dict:
    """Run `episodes` twin episodes under one chooser (a function of
    state + allowed actions). Episode seeds come from one master
    stream, so the policy and the baseline face the SAME episode
    seeds — a paired comparison."""
    master = random.Random(seed)
    totals = {k: 0 for k in brain_env.COMPONENTS}
    by_course: dict = {}
    by_role: dict = {}
    arrived = open_end = 0
    agree = steps = 0
    for _ in range(episodes):
        ep_seed = master.randrange(1 << 30)
        episode = brain_env.Episode(random.Random(ep_seed), profile,
                                    horizon=horizon)
        done = False
        while not done:
            state = episode.features()
            allowed = brain_env.allowed_actions(state)
            action = choose(state, allowed)
            if track_agreement:
                steps += 1
                if action == brain_env.rules_action(state):
                    agree += 1
            _r, _d, done = episode.step(action)
        st = episode.stats()
        for k in brain_env.COMPONENTS:
            totals[k] += st["components"][k]
        _merge_slices(by_course, st["by_course"])
        _merge_slices(by_role, st["by_role"])
        arrived += st["arrived"]
        open_end += st["open_at_end"]
    return {"totals": totals,
            "per_episode": {k: round(totals[k] / episodes, 3)
                            for k in brain_env.COMPONENTS},
            "arrived_per_episode": round(arrived / episodes, 2),
            "open_at_end_per_episode": round(open_end / episodes, 2),
            "by_course": _slice_rates(by_course),
            "by_role": _slice_rates(by_role),
            "agreement_with_baseline": (round(agree / steps, 3)
                                        if track_agreement and steps
                                        else None)}


def report_card(policy: TabularPolicy, episodes: int = EVAL_EPISODES,
                seed: int = EVAL_SEED, profile: dict | None = None,
                horizon: int = brain_env.HORIZON) -> dict:
    profile = profile or brain_env.university_profile()
    pol = run_episodes(lambda s, a: policy.greedy(s, a), episodes, seed,
                       profile, horizon, track_agreement=True)
    base = run_episodes(lambda s, a: brain_env.rules_action(s), episodes,
                        seed, profile, horizon)
    return {
        "kind": "brain_lab_report_card",
        "definitions_version": brain_env.DEFINITIONS_VERSION,
        "policy_version": POLICY_VERSION,
        "episodes": episodes, "eval_seed": seed, "horizon": horizon,
        "profile_source": profile["source"],
        "profile_modules": [m["id"] for m in profile["modules"]],
        "components": list(brain_env.COMPONENTS),
        "policy": pol, "baseline": base,
        "agreement_with_baseline": pol["agreement_with_baseline"],
        "promotion": PROMOTION_NOTE,
    }


# ------------------------------------------------------------ stored run

def load_policy() -> TabularPolicy:
    data = json.loads(Path(brain_train.POLICY_PATH).read_text())
    return TabularPolicy.from_artifact(data)


def load_manifest() -> dict | None:
    try:
        return json.loads(Path(brain_train.MANIFEST_PATH).read_text())
    except Exception:
        return None


def load_report_card() -> dict:
    """The stored Report Card from the last deliberate training run —
    what the Developer view shows and the owner reviews."""
    try:
        card = json.loads(Path(brain_train.REPORT_CARD_PATH).read_text())
        card["ran"] = True
        return card
    except Exception:
        return {"ran": False,
                "note": "No Brain Lab training run has been stored yet — "
                        "run backend/run_brain_lab.py to train the policy "
                        "in the twin and produce its report card."}
