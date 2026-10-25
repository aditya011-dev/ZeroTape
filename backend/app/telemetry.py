"""In-process telemetry event bus (docs/events.md). Events are persisted to the
telemetry table (for GET /telemetry/recent and restart-safe history) and kept in
a small in-memory ring for the WebSocket poller."""
from __future__ import annotations
import uuid, json
from collections import deque
from . import db

_recent: deque = deque(maxlen=300)

def emit(agent: str, kind: str, text: str, contract_id: str | None = None, data: dict | None = None) -> dict:
    evt = {"ts": db.now(), "agent": agent, "kind": kind, "contract_id": contract_id,
           "text": text, "data": data or {}, "correlation_id": f"evt-{uuid.uuid4().hex[:10]}",
           "policy_version": "v1", "prompt_version": f"{agent.lower()}-v1"}
    try:
        with db.conn() as c:
            c.execute("INSERT INTO telemetry(ts,agent,kind,contract_id,text,data) VALUES(?,?,?,?,?,?)",
                      (evt["ts"], agent, kind, contract_id, text, db.jdump(evt["data"])))
    except Exception:
        pass
    _recent.append(evt)
    return evt

def recent(limit: int = 100) -> list[dict]:
    try:
        with db.conn() as c:
            rows = c.execute("SELECT ts,agent,kind,contract_id,text,data FROM telemetry ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
        return [{"ts": r["ts"], "agent": r["agent"], "kind": r["kind"], "contract_id": r["contract_id"],
                 "text": r["text"], "data": db.jload(r["data"], {})} for r in reversed(rows)]
    except Exception:
        return list(_recent)[-limit:]
