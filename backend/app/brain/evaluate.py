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
    by_kind: dict = {}
    arrived = open_end = 0
    bursts = rule_events = 0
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
        _merge_slices(by_kind, st.get("by_kind") or {})
        arrived += st["arrived"]
        open_end += st["open_at_end"]
        bursts += st.get("bursts") or 0
        rule_events += len(st.get("rule_events") or [])
    return {"totals": totals,
            "per_episode": {k: round(totals[k] / episodes, 3)
                            for k in brain_env.COMPONENTS},
            "arrived_per_episode": round(arrived / episodes, 2),
            "open_at_end_per_episode": round(open_end / episodes, 2),
            "by_course": _slice_rates(by_course),
            "by_role": _slice_rates(by_role),
            "by_kind": _slice_rates(by_kind),
            "sync_bursts_per_episode": round(bursts / episodes, 2),
            "rule_events_per_episode": round(rule_events / episodes, 2),
            "agreement_with_baseline": (round(agree / steps, 3)
                                        if track_agreement and steps
                                        else None)}


def _rule_replays(policy: TabularPolicy, profile: dict, seed: int,
                  horizon: int = brain_env.HORIZON,
                  want: int = 3, scan: int = 40) -> list[dict]:
    """Named held-out episodes where a teacher rule changed the
    world mid-episode (Report Card v2): what the rule event was,
    and how the policy's choices in the twelve steps after it
    differed from the baseline's on the SAME episode seed. The
    honest evidence for 'the policy's choices changed because of
    a teacher rule' — replays, not adjectives."""
    from collections import Counter
    master = random.Random(seed + 777)
    out: list[dict] = []
    for _ in range(scan):
        if len(out) >= want:
            break
        ep_seed = master.randrange(1 << 30)
        runs = {}
        events = None
        for who, choose in (
                ("policy", lambda s, a: policy.greedy(s, a)),
                ("baseline", lambda s, a: brain_env.rules_action(s))):
            episode = brain_env.Episode(random.Random(ep_seed), profile,
                                        horizon=horizon)
            done = False
            while not done:
                state = episode.features()
                action = choose(state, brain_env.allowed_actions(state))
                _r, _d, done = episode.step(action)
            st = episode.stats()
            if st["rule_events"]:
                events = st["rule_events"]
                first = events[0]["step"]
                window = [a for (s, a) in episode.log
                          if first <= s < first + 12]
                runs[who] = {"actions_after_first_event": dict(Counter(window)),
                             "resolved": st["components"]["jobs_resolved"],
                             "escalations": st["components"]["escalations"]}
        if events and len(runs) == 2:
            out.append({"episode_seed": ep_seed, "events": events,
                        "policy": runs["policy"],
                        "baseline": runs["baseline"]})
    return out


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
        # Twin v2 (beta.47): the world this card was earned in —
        # per-teacher pass marks, the checking kinds on the spine,
        # rule events and sync bursts — and the named replays where
        # a teacher rule changed the policy's choices.
        "world": {
            "pass_marks": {m["id"]: m.get("pass_mark")
                           for m in profile["modules"]},
            "item_kinds": list(brain_env.ITEM_KINDS),
            "rule_events": ("teacher rules go provisionally live "
                            "and retire mid-episode"),
            "sync_bursts": ("D2L-shaped batches land at once, a "
                            "few times an episode"),
        },
        "rule_replays": _rule_replays(policy, profile, seed, horizon),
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
