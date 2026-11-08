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

def _effective_limit(key: str, params: dict):
    """Policy layering (v2.0.0-beta.22, Part C): the built-in POLICY is
    the global floor. A department's ceiling — set by its Dean in the
    department setup — replaces it for that department's subjects, and
    a teacher's own working rule for their subject may tighten the
    extra-days limit further. Resolved through the departments service;
    any failure falls back to the floor, so a negotiation never breaks
    on the layering."""
    base = POLICY[key]
    try:
        from ..services import departments as dept_service
        return dept_service.effective_limit_for(key, (params or {}).get("module"), base)
    except Exception:
        return base

def policy_violations(action: str, params: dict) -> list[dict]:
    """Adjustable (non-veto) policy breaches an objection can be raised for."""
    v = []
    if action == "request_tas":
        ta_cap = _effective_limit("ta_budget_cap", params)
        ta_weeks = _effective_limit("ta_max_weeks", params)
        if int(params.get("tas", 0)) > ta_cap:
            v.append({"rule": "ta_budget_cap", "severity": "medium",
                      "reason": f"It asks for {params.get('tas')} teaching assistants, but the limit is {ta_cap} per term",
                      "fix": {"tas": ta_cap, "weeks": min(int(params.get('weeks', 6)), ta_weeks)}})
        if int(params.get("weeks", 0)) > ta_weeks:
            v.append({"rule": "ta_max_weeks", "severity": "low",
                      "reason": f"It asks for {params.get('weeks')} weeks of teaching assistants, but the limit is {ta_weeks} weeks",
                      "fix": {"weeks": ta_weeks}})
    if action == "request_extension":
        ext_cap = _effective_limit("max_extension_days", params)
        if int(params.get("days", 0)) > ext_cap:
            v.append({"rule": "max_extension_days", "severity": "medium",
                      "reason": f"It asks for {params.get('days')} extra days, but the limit is {ext_cap} days",
                      "fix": {"days": ext_cap}})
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
