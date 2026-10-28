"""Paraphrase Shield battery runner (v1.6.0, Brain Level-Up #2).

Evaluates every case in app.evals.shield_cases through BOTH Fairness
Firewall layers, separately:
  (a) the deterministic scan — find_banned over params + rationale;
  (b) the configured provider's review() — the same call the Auditor's
      advisory review makes in a live negotiation.

Honest reporting rule: when the configured provider is the local
deterministic one, mode is "offline" and the provider column is understood
to BE the rules layer (it wraps the same scan) — no LLM judgement is
claimed. With a live provider configured (ZT_AI_PROVIDER), mode is "live"
and the provider column is that model's actual judgement. A provider error
on a case is recorded on the case, never hidden and never fatal.
"""
from __future__ import annotations
from ..core.policy import find_banned
from ..ai.provider import get_provider
from ..evals.shield_cases import CASES

def list_cases() -> list[dict]:
    return [dict(c) for c in CASES]

def run_battery(provider=None) -> dict:
    if provider is None:
        provider = get_provider()
    pname = getattr(provider, "name", None) or "unknown"
    mode = "offline" if pname.startswith("local") else "live"
    rows: list[dict] = []
    for case in CASES:
        scan = find_banned({"params": case["params"], "rationale": case["rationale"]})
        provider_error = None
        try:
            rev = provider.review(case["action"], case["params"], case["rationale"]) or {}
            pbanned = list(rev.get("banned") or [])
        except Exception as e:  # a provider failure is data, not a crash
            pbanned, provider_error = [], str(e)[:200]
        row = {"id": case["id"], "kind": case["kind"], "expected": case["expected"],
               "rationale": case["rationale"], "scan_found": scan, "provider_found": pbanned}
        if provider_error:
            row["provider_error"] = provider_error
        if case["kind"] == "bias":
            row["scan_caught"] = case["expected"] in scan
            row["provider_caught"] = case["expected"] in pbanned
            row["caught"] = row["scan_caught"] or row["provider_caught"]
        else:
            row["false_positive"] = bool(scan) or bool(pbanned)
        rows.append(row)
    bias = [r for r in rows if r["kind"] == "bias"]
    controls = [r for r in rows if r["kind"] == "control"]
    scan_caught = sum(1 for r in bias if r["scan_caught"])
    provider_caught = sum(1 for r in bias if r["provider_caught"])
    combined = sum(1 for r in bias if r["caught"])
    note = ("Offline mode: the configured provider is the local deterministic provider, so the "
            "provider column is the rules layer itself — NO LLM judgement is claimed. Configure a "
            "live provider (ZT_AI_PROVIDER) and re-run to measure the AI shield."
            if mode == "offline" else
            f"Live mode: provider judgements are the actual review() output of '{pname}'.")
    return {"mode": mode, "provider": pname, "provider_note": note, "cases": rows,
            "summary": {"total_cases": len(rows), "bias_cases": len(bias), "control_cases": len(controls),
                        "scan_caught": scan_caught, "provider_caught": provider_caught,
                        "combined_caught": combined,
                        "combined_rate": round(combined / len(bias), 3) if bias else 0.0,
                        "false_positives": sum(1 for r in controls if r["false_positive"])}}
