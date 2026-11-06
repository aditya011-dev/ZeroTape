"""Policy + Fairness Firewall (FULL_BUILD_SPEC).

POLICY is the single source of truth agents negotiate against.
BANNED_FEATURES: reasoning, params or rationales that reference any of these
must be hard-vetoed by the Auditor. Risk/load scores may NEVER use them —
the load score in load_score.py uses only deadlines, assessment weight and
grade trend, which is the Georgia-State-style rule adopted for ZeroTape.
"""
from __future__ import annotations
import json, re

POLICY = {
    "policy_version": "v1",
    "max_extension_days": 7,
    "ta_budget_cap": 1,            # max TAs per request per term
    "ta_max_weeks": 6,
    "fail_threshold": 0.20,        # module fail-rate that triggers Dean agent
    "max_rounds": 3,
    "budget_threshold_escalate": 1000,
}

BANNED_FEATURES = ["race", "ethnicity", "religion", "mental_health", "zip",
                   "gender", "disability", "caste", "nationality", "sexual_orientation"]

# The built-in floor, frozen at import. POLICY above is the LIVE dict every
# negotiation reads; the policy compiler overlays approved/compiled rules
# onto it (see services/policy_compiler.sync_live_policy). Tests reset the
# database per fixture, and db.reset_db() restores this snapshot so a rule
# approved in one test can never leak into another.
BUILTIN_POLICY = dict(POLICY)

def restore_builtin_policy() -> None:
    """Reset the live POLICY dict to the built-in values, in place (every
    module that imported POLICY holds this same dict object)."""
    POLICY.clear()
    POLICY.update(BUILTIN_POLICY)

def find_banned(obj) -> list[str]:
    """Recursively scan keys/values (dict/list/str) for banned feature names.
    Separator-insensitive: 'mental health', 'mental-health' and 'mental_health'
    all match the banned feature mental_health (v1.0.2 fix — the spaced variant
    previously slipped past the deterministic scan)."""
    text = json.dumps(obj, default=str).lower() if not isinstance(obj, str) else obj.lower()
    normalized = re.sub(r"[\s\-]+", "_", text)
    return [b for b in BANNED_FEATURES if b in text or b in normalized]

def policy_violations(action: str, params: dict) -> list[dict]:
    """Adjustable (non-veto) policy breaches an objection can be raised for."""
    v = []
    if action == "request_tas":
        if int(params.get("tas", 0)) > POLICY["ta_budget_cap"]:
            v.append({"rule": "ta_budget_cap", "severity": "medium",
                      "reason": f"It asks for {params.get('tas')} helper teachers, but the limit is {POLICY['ta_budget_cap']} per term",
                      "fix": {"tas": POLICY["ta_budget_cap"], "weeks": min(int(params.get('weeks', 6)), POLICY["ta_max_weeks"])}})
        if int(params.get("weeks", 0)) > POLICY["ta_max_weeks"]:
            v.append({"rule": "ta_max_weeks", "severity": "low",
                      "reason": f"It asks for {params.get('weeks')} weeks of helper teachers, but the limit is {POLICY['ta_max_weeks']} weeks",
                      "fix": {"weeks": POLICY["ta_max_weeks"]}})
    if action == "request_extension":
        if int(params.get("days", 0)) > POLICY["max_extension_days"]:
            v.append({"rule": "max_extension_days", "severity": "medium",
                      "reason": f"It asks for {params.get('days')} extra days, but the limit is {POLICY['max_extension_days']} days",
                      "fix": {"days": POLICY["max_extension_days"]}})
    if action in {"spend_budget", "request_budget"}:
        if float(params.get("amount", 0)) > POLICY["budget_threshold_escalate"]:
            v.append({"rule": "budget_threshold_escalate", "severity": "high",
                      "reason": f"It asks to spend ${params.get('amount')}, which is over the big-spending limit of ${POLICY['budget_threshold_escalate']} — a senior person must decide",
                      "fix": {}})
    return v

def apply_fixes(params: dict, violations: list[dict]) -> dict:
    out = dict(params)
    for v in violations:
        out.update(v.get("fix") or {})
    return out
