#!/usr/bin/env python3
"""ZeroTape.ai V1 — CLI demo (no frontend, no server needed).

Walks the five demo scenarios through the real FastAPI app (TestClient) against
a throwaway seeded SQLite DB, printing each contract negotiation step by step,
then verifies the audit chain.

Usage:  .venv/bin/python run_demo.py [--db /path/to/demo.db]
"""
import os, sys, tempfile

_db = None
if "--db" in sys.argv:
    _db = sys.argv[sys.argv.index("--db") + 1]
else:
    _db = os.path.join(tempfile.gettempdir(), "zerotape_demo.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_db + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _db

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402
from app import db, seed  # noqa: E402

DEV = {"X-ZT-Role": "developer"}

def show_contract(title: str, contract: dict):
    print(f"\n=== {title} ===")
    print(f"Contract {contract['contract_id']}  proposer={contract['proposer']}  action={contract['action']}")
    for step in contract.get("timeline", []):
        print(f"  [{step['kind']:<9}] {step['agent']:<10} {step['text']}")
    if contract.get("votes"):
        print(f"  votes: {contract['votes']}")
    print(f"  STATUS: {contract['status']}  (round {contract['round']})  params={contract['params']}")
    print(f"  RECEIPT: {contract.get('receipt')}")

def main():
    db.reset_db(); seed.seed_if_empty()
    with TestClient(app) as c:
        h = c.get("/system/health", headers=DEV).json()
        print(f"ZeroTape.ai V1 demo — DB: {_db}")
        print(f"Health: {h['status']} | AI provider: {h['services']['ai_provider']} | Bedrock: {h['services']['bedrock']}")

        fm = c.post("/demo/trigger/failing-module", headers=DEV).json()
        show_contract("1) FAILING MODULE — CS201 fail rate spikes, Dean requests TAs, Auditor objects on budget, Dean counters", fm["contract"])

        gd = c.post("/demo/trigger/grade-drop", headers=DEV).json()
        show_contract("2) GRADE DROP — Student requests an extension (10d > 7d policy max, so it is countered) + mentor booking", gd["contract"])
        print(f"  Student C load score: {gd['student_load']}")

        dc = c.post("/demo/trigger/deadline-collision", headers=DEV).json()
        w = dc["radar"]["warnings"]
        print(f"\n=== 3) DEADLINE COLLISION RADAR ===\n  {len(w)} student(s) with 3+ deadlines in a 7-day window in the next 21 days:")
        for x in w: print(f"  - {x['alias']}: load {x['load_score']}, {len(x['cluster'])} clustered deadlines")
        if dc.get("contract"): show_contract("Collision negotiation", dc["contract"])

        ot = c.post("/demo/trigger/outage-test", headers=DEV).json()
        print(f"\n=== 4) OUTAGE TEST ===\n  safe_mode={ot['safe_mode']}  incident={ot['incident_id']}\n  {ot['fallback_message']}")
        res = c.post(f"/incidents/{ot['incident_id']}/resolve", headers=DEV).json()
        print(f"  Incident resolved: {res['status']} (safe mode off)")

        dl = c.post("/demo/trigger/deadlock", headers=DEV).json()
        show_contract("5) DEADLOCK — 3 rounds, no agreement, escalated to a human", dl["contract"])
        cid = dl["contract"]["contract_id"]
        dec = c.post(f"/contracts/{cid}/decision", json={"decision": "reject", "by": "dean-1"}, headers={"X-ZT-Role": "dean"}).json()
        print(f"  Human decision on escalated contract: {dec['status']}")

        v = c.get("/audit/verify", headers=DEV).json()
        t = c.post("/audit/tamper-test", headers=DEV).json()
        agents = c.get("/agents", headers=DEV).json()
        print(f"\n=== AUDIT & TRUST ===")
        print(f"  Audit verify: ok={v['ok']} records={v['records']}")
        print(f"  Tamper test (on a copy): detected={t['tamper_detected']} at seq {t['first_broken_seq']}; real chain still ok={t['real_chain_ok']}")
        for a in agents:
            print(f"  Agent {a['name']:<10} on={a['on']} proposals={a['proposals']} commits={a['commits']} vetoes={a['vetoes']} prompt={a['prompt_version']}")
        print("\nDemo complete. Start the API with: uvicorn app.main:app --port 8000  (docs at /docs)")

if __name__ == "__main__":
    main()
