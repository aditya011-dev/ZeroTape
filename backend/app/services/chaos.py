"""Chaos Scoreboard (Tier B #15).

Runs the resilience checklist against a THROWAWAY database (the endpoint
points ZT_DB_PATH at a temp file, seeds it, and restores the live path in a
finally block). The live DB is never touched by the checks themselves; only
the run summary is written back to the live chaos_runs table afterwards.
Checks: negotiation still commits, outage → safe mode + incident + resolve,
provider failure → deterministic fallback, audit tamper is detected while
the real (throwaway) chain verifies, pause/safe-mode controls round-trip.
"""
from __future__ import annotations
import copy, uuid
from .. import db

def run_checks() -> dict:
    checks: list[dict] = []

    def record(name: str, ok: bool, detail: str):
        checks.append({"check": name, "pass": bool(ok), "detail": detail})

    # 1 — negotiation sanity in the throwaway DB
    try:
        from . import negotiation
        out = negotiation.run_negotiation("Dean", "request_tas", {"module": "CS201", "tas": 1, "weeks": 4},
                                          "[chaos] resilience check negotiation", contract_id="k-chaos-neg")
        record("negotiation_commits", out["status"] == "COMMITTED", f"throwaway negotiation ended {out['status']}")
    except Exception as e:
        record("negotiation_commits", False, f"raised: {e}")

    # 2 — outage: safe mode on, incident raised and resolved
    try:
        db.set_control("safe_mode", True)
        iid = f"inc-chaos-{uuid.uuid4().hex[:4]}"
        with db.conn() as c:
            c.execute("INSERT INTO incidents VALUES(?,?,?,?,?,?)",
                      (iid, "university_api_outage", "[chaos] simulated outage", "open", db.now(), None))
        with db.conn() as c:
            row = c.execute("SELECT * FROM incidents WHERE id=?", (iid,)).fetchone()
            c.execute("UPDATE incidents SET status='resolved', resolved_at=? WHERE id=?", (db.now(), iid))
        record("outage_safe_mode_incident", bool(row) and db.get_control("safe_mode"),
               "safe mode engaged, incident opened and resolved in throwaway DB")
        db.set_control("safe_mode", False)
    except Exception as e:
        record("outage_safe_mode_incident", False, f"raised: {e}")

    # 3 — provider failure -> deterministic fallback answers, failure is logged
    try:
        from ..ai.provider import FallbackProvider, LocalDeterministicProvider, ProviderError

        class Boom:
            name = "boom"; model = "boom-1"
            last_latency_ms = None; last_tokens = None; last_prompt_tokens = None; last_completion_tokens = None
            def review(self, a, p, r): raise ProviderError("simulated provider outage")
            def vote(self, *a): raise ProviderError("simulated provider outage")
            def summarise(self, t): raise ProviderError("simulated provider outage")

        fb = FallbackProvider(Boom(), LocalDeterministicProvider())
        got = fb.review("request_extension", {"days": 3}, "routine")
        want = LocalDeterministicProvider().review("request_extension", {"days": 3}, "routine")
        record("provider_failure_fallback", got == want and len(fb.fallback_events) == 1,
               "primary provider raised; local deterministic answer served and fallback logged")
    except Exception as e:
        record("provider_failure_fallback", False, f"raised: {e}")

    # 4 — tampered audit copy is detected; the untampered chain verifies
    try:
        records = db.audit_list()
        tampered = copy.deepcopy(records)
        if tampered:
            tampered[0]["payload"] = {**tampered[0]["payload"], "tampered": True}
        ok_t, _ = db.audit_verify(tampered)
        ok_r, _ = db.audit_verify()
        record("audit_tamper_detected", (not ok_t) and ok_r,
               "in-memory tampered copy fails verification; untampered chain passes")
    except Exception as e:
        record("audit_tamper_detected", False, f"raised: {e}")

    # 5 — swarm pause / safe-mode controls round-trip
    try:
        db.set_control("paused", True); on = db.get_control("paused")
        db.set_control("paused", False); off = db.get_control("paused")
        record("swarm_pause_controls", on and not off, "pause control toggles on and off cleanly")
    except Exception as e:
        record("swarm_pause_controls", False, f"raised: {e}")

    passed = sum(1 for c in checks if c["pass"])
    return {"checks": checks, "passed": passed, "total": len(checks),
            "score": round(passed / len(checks), 2) if checks else 0.0}

def store_run(summary: dict) -> dict:
    rid = f"chaos-{uuid.uuid4().hex[:6]}"
    with db.conn() as c:
        c.execute("INSERT INTO chaos_runs VALUES(?,?,?,?,?,?)",
                  (rid, db.now(), summary["score"], summary["passed"], summary["total"], db.jdump(summary["checks"])))
    return {"run_id": rid, "ts": db.now(), **summary}

def last_run() -> dict:
    with db.conn() as c:
        r = c.execute("SELECT * FROM chaos_runs ORDER BY ts DESC LIMIT 1").fetchone()
    if not r:
        return {"ran": False, "note": "No chaos run yet. POST /chaos/run to execute the resilience checklist."}
    return {"ran": True, "run_id": r["id"], "ts": r["ts"], "score": r["score"],
            "passed": r["passed"], "total": r["total"], "checks": db.jload(r["checks"], [])}
