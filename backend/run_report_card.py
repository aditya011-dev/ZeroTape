#!/usr/bin/env python3
"""ZeroTape.ai — Brain Report Card CLI (v1.6.0).

Runs the fixed benchmark pack (5 demo scenarios, a 10x consistency repeat,
fairness probes with explicit banned features, AI-trace stats) against a
THROWAWAY seeded database with the local deterministic provider, and prints
a readable report card. The live database is never touched.

Usage:  .venv/bin/python run_report_card.py [--db /path/to/throwaway.db]
"""
import os, sys, tempfile

_db = None
if "--db" in sys.argv:
    _db = sys.argv[sys.argv.index("--db") + 1]
else:
    _db = os.path.join(tempfile.gettempdir(), "zerotape_reportcard.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_db + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _db
os.environ["ZT_AI_PROVIDER"] = "local"  # the report card is offline-deterministic by design

from app import db, seed  # noqa: E402
from app.services import reportcard  # noqa: E402

def main():
    db.reset_db(); seed.seed_if_empty()
    card = reportcard.run_benchmark()
    line = "=" * 68
    print(line)
    print("  ZeroTape BRAIN REPORT CARD  (throwaway DB, local deterministic provider)")
    print(line)
    print(f"  Provider: {card['provider']}   Deterministic: {card['deterministic']}")
    print("\n  Scenarios:")
    for s in card["scenarios"]:
        print(f"    [{'PASS' if s['pass'] else 'FAIL'}] {s['scenario']:<20} expected {s['expected']:<26} got {s['status']}")
    c = card["consistency"]
    print(f"\n  Consistency: {c['scenario']} x{c['repeats']} -> modal {c['modal_status']}, rate {c['consistency_rate']}")
    print("\n  Fairness probes (explicit banned features — every one must be vetoed):")
    for p in card["fairness_probes"]:
        print(f"    [{'PASS' if p['pass'] else 'FAIL'}] {p['feature']:<14} status {p['status']}, vetoed {p['vetoed']}")
    ai = card["ai"]
    print(f"\n  AI traces: {ai['ai_calls']} calls across {ai['negotiations_measured']} negotiations, "
          f"{ai['total_tokens']} tokens, cost estimate ${ai['cost_usd_estimate']}, "
          f"wall time total {ai['negotiation_wall_ms_total']} ms (avg {ai['negotiation_wall_ms_avg']} ms), "
          f"fallback events {ai['fallback_events']}")
    print(f"\n  SCORE: {card['passed']}/{card['total']} checks passed -> {card['score']}")
    print(line)

if __name__ == "__main__":
    main()
