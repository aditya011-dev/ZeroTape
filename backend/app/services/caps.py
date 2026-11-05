"""Per-agent daily cost caps (Tier B, from Doc 2 §6 cost discipline).

Configure with env: ZT_AGENT_CAP_<AGENT>_USD (e.g. ZT_AGENT_CAP_AUDITOR_USD=0.50).
Spend = the sum of cost_usd on that agent's AI traces in the audit chain for
today (UTC). When an agent is at/over its cap, provider-backed calls for that
agent short-circuit to the local deterministic provider and a telemetry event
(kind=agent_cap) is emitted. Uncapped agents report cap_usd=None.
"""
from __future__ import annotations
import os
from datetime import datetime, timezone
from .. import db

def cap_for(agent: str) -> float | None:
    raw = os.environ.get(f"ZT_AGENT_CAP_{agent.upper()}_USD")
    if raw is None or raw == "":
        return None
    try:
        return float(raw)
    except ValueError:
        return None

def spent_today(agent: str) -> float:
    today = datetime.now(timezone.utc).date().isoformat()
    total = 0.0
    for rec in db.audit_list():
        p = rec["payload"]
        if p.get("kind") == "ai_trace" and p.get("agent") == agent and rec["ts"][:10] == today:
            total += float(p.get("cost_usd") or 0.0)
    return round(total, 6)

def is_capped(agent: str) -> bool:
    cap = cap_for(agent)
    return cap is not None and spent_today(agent) >= cap

def summary() -> dict:
    out = {}
    for name in db.AGENT_NAMES:
        cap = cap_for(name)
        spent = spent_today(name)
        out[name] = {"cap_usd": cap, "spent_today_usd": spent,
                     "capped": cap is not None and spent >= cap,
                     "note": "no daily limit set" if cap is None else "daily limit reached — the built-in rules answer instead of the AI" if spent >= cap else "within the daily limit"}
    return out
