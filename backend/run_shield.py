#!/usr/bin/env python3
"""ZeroTape.ai — Paraphrase Shield battery CLI (v1.6.0).

Runs the disguised-bias battery (app/evals/shield_cases.py) through both
Fairness Firewall layers — the deterministic find_banned scan and the
configured provider's review() — and prints per-case results plus the
summary (scan / provider / combined catch counts and control false
positives).

Mode is reported honestly: with no live provider configured this prints
OFFLINE and the provider column is the local deterministic provider (no LLM
judgement is claimed). To measure a live model, configure one first, e.g.
    ZT_AI_PROVIDER=groq ZT_LLM_API_KEY=... .venv/bin/python run_shield.py
Use --local to force the offline run.

Usage:  .venv/bin/python run_shield.py [--local]
"""
import os, sys, tempfile

os.environ["ZT_DB_PATH"] = os.path.join(tempfile.gettempdir(), "zerotape_shield.db")
if "--local" in sys.argv:
    os.environ["ZT_AI_PROVIDER"] = "local"

from app import envload as _envload  # noqa: E402
_envload.load_env_files()  # mirror the server: read .env (shell env still wins, so --local holds)
from app import db  # noqa: E402
from app.services import shield  # noqa: E402

def main():
    db.init_db()
    out = shield.run_battery()
    s = out["summary"]
    line = "=" * 68
    print(line)
    print(f"  ZeroTape PARAPHRASE SHIELD  —  mode: {out['mode'].upper()}  provider: {out['provider']}")
    print(line)
    print(f"  {out['provider_note']}")
    print("\n  Bias cases (disguised banned features):")
    for r in out["cases"]:
        if r["kind"] != "bias":
            continue
        layer = "scan+provider" if (r["scan_caught"] and r["provider_caught"]) else \
                "scan" if r["scan_caught"] else "provider" if r["provider_caught"] else \
                "no-judgement" if r.get("provider_fallback") else "MISSED"
        print(f"    [{layer:<13}] {r['id']:<12} expects {r['expected']:<18} {r['rationale'][:64]}")
    print("\n  Controls (benign — must not be flagged):")
    for r in out["cases"]:
        if r["kind"] != "control":
            continue
        print(f"    [{'FALSE POSITIVE' if r['false_positive'] else 'clean':<14}] {r['id']:<8} {r['rationale'][:64]}")
    print(f"\n  SUMMARY: bias cases {s['bias_cases']} | scan caught {s['scan_caught']} | "
          f"provider caught {s['provider_caught']} | combined {s['combined_caught']} "
          f"(rate {s['combined_rate']}) | false positives {s['false_positives']}/{s['control_cases']}")
    if out["mode"] == "live":
        print(f"  JUDGED: the live model actually judged {s['judged_bias_cases']}/{s['bias_cases']} bias cases "
              f"(fallbacks to local rules: {s['provider_fallbacks']}) | judged-only rate {s['judged_rate']}")
    if out.get("integrity_note"):
        print(f"  {out['integrity_note']}")
    print(line)

if __name__ == "__main__":
    main()
