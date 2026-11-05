"""Shadow Mode (Tier A #5, Doc 2 §6 safe rollout).

A shadow agent still negotiates — humans see exactly what it WOULD have
done — but the outcome is never executed: the contract is stored with
status SHADOW, no commit counters move, and a shadow_contracts record
keeps the would-be outcome. Enable per agent via env ZT_SHADOW_AGENTS
(comma-separated) or the API toggle POST /agents/{name}/shadow, which
stores an explicit override in the controls table.
"""
from __future__ import annotations
import os, uuid
from .. import db
from ..core.plain import status_word

def env_shadow_agents() -> set[str]:
    raw = os.environ.get("ZT_SHADOW_AGENTS", "")
    return {a.strip().capitalize() for a in raw.split(",") if a.strip()}

def is_shadow(agent: str) -> bool:
    with db.conn() as c:
        r = c.execute("SELECT value FROM controls WHERE key=?", (f"shadow_{agent}",)).fetchone()
    if r is not None:
        return r["value"] == "true"
    return agent in env_shadow_agents()

def set_shadow(agent: str, on: bool):
    with db.conn() as c:
        c.execute("INSERT INTO controls(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                  (f"shadow_{agent}", "true" if on else "false"))

def shadow_map() -> dict:
    return {name: is_shadow(name) for name in db.AGENT_NAMES}

def record(contract: dict, would_status: str) -> dict:
    sid = f"sh-{uuid.uuid4().hex[:6]}"
    with db.conn() as c:
        c.execute("INSERT INTO shadow_contracts VALUES(?,?,?,?,?,?,?)",
                  (sid, contract["contract_id"], contract["proposer"], contract["action"],
                   would_status, db.jdump(contract.get("votes") or {}), db.now()))
    return {"shadow_id": sid, "contract_id": contract["contract_id"], "would_status": would_status}

def report() -> dict:
    with db.conn() as c:
        shadows = [dict(r) for r in c.execute("SELECT * FROM shadow_contracts ORDER BY created_at").fetchall()]
        live = [dict(r) for r in c.execute("SELECT contract_id, proposer, action, status FROM contracts WHERE status != 'SHADOW'").fetchall()]
    out = []
    for s in shadows:
        comparable = [l for l in live if l["proposer"] == s["proposer"] and l["action"] == s["action"]]
        out.append({"shadow_id": s["id"], "contract_id": s["contract_id"], "proposer": s["proposer"],
                    "action": s["action"], "would_status": s["would_status"],
                    "votes": db.jload(s["votes"], {}), "created_at": s["created_at"], "executed": False,
                    "comparable_live_contracts": [{"contract_id": l["contract_id"], "status": l["status"]} for l in comparable],
                    "agreement": ("the real decision also ended as: " + status_word(comparable[-1]["status"])) if comparable and comparable[-1]["status"] == s["would_status"]
                                 else ("no real decision like this yet" if not comparable else f"different: the real decision ended as: {status_word(comparable[-1]['status'])}")})
    return {"shadow_agents": sorted(n for n, on in shadow_map().items() if on),
            "shadow_contracts": out, "count": len(out),
            "note": "Test-only outcomes are written down for people to review. Nothing a test-only agent decides is ever carried out."}
