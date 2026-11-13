"""In-process telemetry event bus (docs/events.md). Events are persisted to the
telemetry table (for GET /telemetry/recent and restart-safe history) and kept in
a small in-memory ring for the WebSocket poller."""
from __future__ import annotations
import uuid, json, re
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


# ------------------------------------------- what a user may see (beta.29.1)
# Provider-failure narration is machinery: "AI provider groq failed
# in chat (groq: HTTP 429: {...organisation id...}); fell back to
# local deterministic provider". In beta.29 those events flowed
# verbatim into the Dean's home story, repeated once per failure.
# The owner's ruling: user roles never see them — no HTTP codes, no
# error bodies, no organisation ids. The Developer surface keeps the
# raw events untouched; for everyone else the failures collapse to
# at most ONE plain line per day, and an identical story line is
# never repeated.

_NOISE_TEXT = re.compile(
    r"AI provider .* failed|fell back to (the )?local|HTTP \d{3}", re.I)

PROVIDER_BUSY_LINE = ("The outside AI service was busy earlier — the "
                      "built-in rules carried on as usual.")


def is_provider_noise(evt: dict) -> bool:
    if (evt or {}).get("kind") == "fallback":
        return True
    return bool(_NOISE_TEXT.search((evt or {}).get("text") or ""))


def user_view(events: list[dict]) -> list[dict]:
    """The story list for a non-developer role: provider noise
    removed (one plain busy line per day stands in for all of it,
    sitting where the day's latest failure sat), exact duplicates
    removed. Order is preserved — recent() is chronological."""
    out: list[dict] = []
    seen: set = set()
    markers: dict[str, dict] = {}
    for evt in events or []:
        if is_provider_noise(evt):
            day = (evt.get("ts") or "")[:10]
            if not day:
                continue
            if day in markers:
                out.remove(markers[day])
            marker = {"ts": evt.get("ts"), "agent": "ZeroTape",
                      "kind": "provider_busy", "text": PROVIDER_BUSY_LINE,
                      "contract_id": None, "data": {}}
            markers[day] = marker
            out.append(marker)
            continue
        key = (evt.get("kind"), evt.get("text"))
        if key in seen:
            continue
        seen.add(key)
        out.append(evt)
    return out
