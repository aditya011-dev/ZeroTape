"""Precedents on read (beta.17): stored contracts returned by GET /contracts
and GET /contracts/{cid} carry the same `precedents` / `precedent_note`
fields the live negotiation response returns (computed by
negotiation._precedents_for: up to 3 previously DECIDED contracts with the
same action, most recent first, informational only). Isolated temp DB
(env set BEFORE app import), reset + reseeded per test — same hermetic
pattern as the other suites."""
import os, tempfile
_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_precedents_read.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"  # hermetic: a developer .env (e.g. groq) must never leak into tests

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed

DEV = {"X-ZT-Role": "developer"}
DEAN = {"X-ZT-Role": "dean"}


@pytest.fixture()
def client():
    # Re-pin: db_path() reads the env dynamically and sibling test modules
    # point it at their own temp DBs at import time.
    os.environ["ZT_DB_PATH"] = _TMP
    db.reset_db(); seed.seed_if_empty()
    with TestClient(app) as c:
        yield c


def _benign_contract(client, action="request_extension", days=3):
    return client.post("/contracts", json={"proposer": "Dean", "action": action,
                                           "params": {"student": "s-001", "days": days},
                                           "rationale": "Routine scheduling adjustment"},
                       headers=DEAN).json()


def _listed(client, cid):
    return next(c for c in client.get("/contracts", headers=DEV).json()
                if c["contract_id"] == cid)


def test_list_and_detail_carry_precedent_fields_when_no_past_decisions(client):
    a = _benign_contract(client)
    assert a["status"] == "COMMITTED"  # live response (pre-existing behaviour)

    listed = _listed(client, a["contract_id"])
    assert listed["precedents"] == [] and listed["precedent_note"] == "No similar past contracts"

    detail = client.get(f"/contracts/{a['contract_id']}", headers=DEV).json()
    assert detail["precedents"] == [] and detail["precedent_note"] == "No similar past contracts"


def test_second_same_action_decided_contract_cites_first_on_read(client):
    a = _benign_contract(client)
    assert _listed(client, a["contract_id"])["precedents"] == []

    b = _benign_contract(client)
    assert b["status"] == "COMMITTED"

    for got in (_listed(client, b["contract_id"]),
                client.get(f"/contracts/{b['contract_id']}", headers=DEV).json()):
        assert [p["contract_id"] for p in got["precedents"]] == [a["contract_id"]]
        p = got["precedents"][0]
        assert p["proposer"] == "Dean" and p["action"] == "request_extension" \
            and p["status"] == "COMMITTED" and "rounds" in p
        assert got["precedent_note"] == "1 similar past contract: 1 approved"


def test_different_action_gets_no_precedents_on_read(client):
    _benign_contract(client)
    other = client.post("/contracts", json={"proposer": "Student", "action": "book_mentor",
                                            "params": {"student": "s-001", "topic": "recursion"},
                                            "rationale": "Needs help with recursion"},
                        headers=DEAN).json()
    detail = client.get(f"/contracts/{other['contract_id']}", headers=DEV).json()
    assert detail["precedents"] == [] and detail["precedent_note"] == "No similar past contracts"


def test_shadow_contract_carries_precedent_fields_on_read(client, monkeypatch):
    a = _benign_contract(client)  # a real DECIDED contract on record
    monkeypatch.setenv("ZT_SHADOW_AGENTS", "Dean")
    shadowed = _benign_contract(client)
    assert shadowed["status"] == "SHADOW"

    for got in (_listed(client, shadowed["contract_id"]),
                client.get(f"/contracts/{shadowed['contract_id']}", headers=DEV).json()):
        assert got["status"] == "SHADOW"
        assert [p["contract_id"] for p in got["precedents"]] == [a["contract_id"]]
        assert got["precedent_note"] == "1 similar past contract: 1 approved"
