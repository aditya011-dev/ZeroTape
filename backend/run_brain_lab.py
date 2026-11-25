#!/usr/bin/env python3
"""ZeroTape.ai — RL Brain Lab training run (2026-11-25).

A DELIBERATE training run: the tabular Q-policy learns follow-up
choices (wait / nudge / suggest / escalate) inside the digital twin,
on synthetic episodes only, with a fixed seed — the same seed always
produces the same policy. The run writes its artifacts into
app/brain/artifacts/ (policy + provenance manifest + report card).
The live database is never trained on and never touched: training
reads the twin's university profile from a THROWAWAY seeded database.

Usage:  .venv/bin/python run_brain_lab.py [--episodes 40000] [--seed 20261125]
        [--dataset demo-class]   shape the twin by the demo class instead
"""
import os, sys, tempfile

_episodes = 40000
_seed = 20261125
if "--episodes" in sys.argv:
    _episodes = int(sys.argv[sys.argv.index("--episodes") + 1])
if "--seed" in sys.argv:
    _seed = int(sys.argv[sys.argv.index("--seed") + 1])
if "--dataset" in sys.argv:
    os.environ["ZT_DATASET"] = sys.argv[sys.argv.index("--dataset") + 1]

_db = os.path.join(tempfile.gettempdir(), "zerotape-brainlab.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_db + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _db
os.environ["ZT_AI_PROVIDER"] = "local"

from app import db, seed  # noqa: E402
from app.brain import env as brain_env  # noqa: E402
from app.brain import train as brain_train, evaluate as brain_evaluate  # noqa: E402


def main():
    db.reset_db(); seed.seed_if_empty()
    profile = brain_env.university_profile()
    print(f"Twin profile ({profile['source']}): "
          + ", ".join(f"{m['id']} fail {m['fail_rate']}" for m in profile["modules"]))
    policy, info = brain_train.train(seed=_seed, episodes=_episodes,
                                     profile=profile)
    card = brain_evaluate.report_card(policy, profile=profile)
    paths = brain_train.write_artifacts(policy, info, card)
    line = "=" * 68
    print(line)
    print("  ZeroTape RL BRAIN LAB — training run complete (twin only)")
    print(line)
    print(f"  Seed {_seed} · episodes {_episodes} · "
          f"states visited {info['manifest']['states_visited']}")
    print(f"  Learning curve (mean return per block): {info['learning_curve']}")
    print("\n  REPORT CARD — held-out twin episodes, components separately")
    for who in ("baseline", "policy"):
        pe = card[who]["per_episode"]
        print(f"  {who:<9} resolved {pe['jobs_resolved']:>6} · "
              f"misses avoided {pe['misses_avoided']:>6} · "
              f"extra nudges {pe['notification_fatigue']:>6} · "
              f"escalations {pe['escalations']:>6} · "
              f"missed deadlines {pe['missed_deadlines']:>6}")
    print(f"  Policy agrees with the rules baseline "
          f"{card['agreement_with_baseline']} of the time")
    print(f"\n  Artifacts: {paths['policy']}")
    print(f"             {paths['manifest']}")
    print(f"             {paths['report_card']}")
    print("  " + card["promotion"])
    print(line)


if __name__ == "__main__":
    main()
