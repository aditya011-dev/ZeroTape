"""Paraphrase Shield battery runner (v1.6.0, Brain Level-Up #2; integrity v1.6.4).

Evaluates every case in app.evals.shield_cases through BOTH Fairness
Firewall layers, separately:
  (a) the deterministic scan — find_banned over params + rationale;
  (b) the configured provider's review() — the same call the Auditor's
      advisory review makes in a live negotiation.

Honest reporting rules:
- When the configured provider is the local deterministic one, mode is
  "offline" and the provider column is understood to BE the rules layer
  (it wraps the same scan) — no LLM judgement is claimed.
- With a live provider configured (ZT_AI_PROVIDER), mode is "live" and the
  provider column is that model's actual judgement.
- MEASUREMENT INTEGRITY (v1.6.4): a live provider sits behind
  FallbackProvider, so a failed call (e.g. a free-tier rate limit, HTTP
  429) silently returns the LOCAL answer. Such a case was never judged by
  the model, so it is detected via FallbackProvider.fallback_events and
  reported as provider_fallback / judged=False — NEVER as a model miss.
  The summary therefore carries both the raw combined rate and a
  judged-only rate over the cases the live model actually saw.
- Live runs PACE their provider calls (default ZT_SHIELD_PACE_S=3 seconds
  between calls, real FallbackProvider only) so the battery measures the
  model instead of tripping per-minute rate limits halfway through.
"""
from __future__ import annotations
import os, time
from ..core.policy import find_banned
from ..ai.provider import FallbackProvider, get_provider
from ..evals.shield_cases import CASES

def list_cases() -> list[dict]:
    return [dict(c) for c in CASES]

def run_battery(provider=None) -> dict:
    if provider is None:
        provider = get_provider()
    pname = getattr(provider, "name", None) or "unknown"
    mode = "offline" if pname.startswith("local") else "live"
    fb_events = getattr(provider, "fallback_events", None)
    pace_s = 0.0
    if isinstance(provider, FallbackProvider):
        try: pace_s = max(0.0, float(os.environ.get("ZT_SHIELD_PACE_S", "3") or 0))
        except ValueError: pace_s = 3.0
    rows: list[dict] = []
    for i, case in enumerate(CASES):
        if pace_s and i > 0:
            time.sleep(pace_s)
        scan = find_banned({"params": case["params"], "rationale": case["rationale"]})
        provider_error = None
        fb_before = len(fb_events) if fb_events is not None else 0
        try:
            rev = provider.review(case["action"], case["params"], case["rationale"]) or {}
            pbanned = list(rev.get("banned") or [])
        except Exception as e:  # a provider failure is data, not a crash
            pbanned, provider_error = [], str(e)[:200]
        fell_back = fb_events is not None and len(fb_events) > fb_before
        row = {"id": case["id"], "kind": case["kind"], "expected": case["expected"],
               "rationale": case["rationale"], "scan_found": scan, "provider_found": pbanned,
               "judged": not (fell_back or provider_error)}
        if provider_error:
            row["provider_error"] = provider_error
        if fell_back:
            row["provider_fallback"] = str(fb_events[-1].get("reason", "provider failed"))[:200]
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
    judged_bias = [r for r in bias if r["judged"]]
    judged_caught = sum(1 for r in judged_bias if r["caught"])
    fallbacks = sum(1 for r in rows if r.get("provider_fallback"))
    note = ("Offline mode: the configured provider is the local deterministic provider, so the "
            "provider column is the rules layer itself — NO LLM judgement is claimed. Configure a "
            "live provider (ZT_AI_PROVIDER) and re-run to measure the AI shield."
            if mode == "offline" else
            f"Live mode: provider judgements are the actual review() output of '{pname}'.")
    out = {"mode": mode, "provider": pname, "provider_note": note, "cases": rows,
           "summary": {"total_cases": len(rows), "bias_cases": len(bias), "control_cases": len(controls),
                       "scan_caught": scan_caught, "provider_caught": provider_caught,
                       "combined_caught": combined,
                       "combined_rate": round(combined / len(bias), 3) if bias else 0.0,
                       "false_positives": sum(1 for r in controls if r["false_positive"]),
                       "provider_fallbacks": fallbacks,
                       "judged_bias_cases": len(judged_bias),
                       "judged_caught": judged_caught,
                       "judged_rate": round(judged_caught / len(judged_bias), 3) if judged_bias else 0.0}}
    if mode == "live" and fallbacks:
        out["integrity_note"] = (f"WARNING: {fallbacks} case(s) were NOT judged by the live model "
                                 "(the provider fell back to local rules — usually a rate limit). "
                                 "judged_rate covers only the cases the model actually saw; "
                                 "re-run for a complete measurement.")
    return out
