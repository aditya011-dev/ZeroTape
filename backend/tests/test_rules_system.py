"""Rules system (v2.0.0-beta.19) — suggest -> Dean approves -> live.

Pins the owner's design (2026-11-06):
  * a teacher (and, by parity, a mentor) suggests a rule in simple words;
  * a mapped rule is NOT live until the Dean approves it — then a
    negotiation that breaks it is capped by it;
  * the Dean's own rule is live at once (active-by-dean);
  * students can never suggest rules (403);
  * a rejection carries a reason the suggester can read back;
  * words the compiler cannot turn into a numbered limit travel as an
    honestly-labelled guidance note — never fake-enforced.
Hermetic: own temp DB, provider pinned local (same pattern as the suite),
and the fixture restores the live POLICY dict around every test.
"""
import os, tempfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_rules_system.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"  # hermetic: a developer .env must never leak in

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed
from app.core.policy import POLICY, restore_builtin_policy

TEACHER = {"X-ZT-Role": "teacher"}
MENTOR = {"X-ZT-Role": "mentor"}
DEAN = {"X-ZT-Role": "dean"}
STUDENT = {"X-ZT-Role": "student"}


@pytest.fixture()
def client():
    restore_builtin_policy()
    db.reset_db(); seed.seed_if_empty()
    with TestClient(app) as c:
        yield c
    restore_builtin_policy()


def _extension(client, days, headers=DEAN):
    return client.post("/contracts", json={"proposer": "Student", "action": "request_extension",
                                           "params": {"student": "s-001", "days": days},
                                           "rationale": "deadline clash"},
                       headers=headers).json()


def _propose(client, text, headers, by=None):
    body = {"text": text}
    if by:
        body["by"] = by
    return client.post("/rules/propose", json=body, headers=headers)


# ---------- the main flow: waiting -> approved -> bites ----------

def test_teacher_rule_waits_then_bites_after_dean_approves(client):
    r = _propose(client, "don't give more than 3 extra days", TEACHER)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["understood"] == {"max_extension_days": 3}
    assert out["understood_nothing"] is False
    p = out["proposal"]
    assert p["status"] == "waiting" and p["kind"] == "limit"
    assert p["mapped_rule"] == {"max_extension_days": 3}

    # NOT live yet: 7 days is still within the built-in limit of 7.
    c = _extension(client, 7)
    assert c["status"] == "COMMITTED" and c["params"]["days"] == 7

    d = client.post(f"/rules/proposals/{p['id']}/decide",
                    json={"approve": True, "reason": ""}, headers=DEAN)
    assert d.status_code == 200, d.text
    assert d.json()["status"] == "approved" and d.json()["policy_version"]

    # Live now: the same ask is capped to the approved limit.
    c2 = _extension(client, 7)
    assert c2["params"]["days"] == 3, c2
    objections = " ".join(o.get("reason", "") for o in c2["objections"])
    assert "limit is 3 days" in objections


def test_dean_rule_is_live_at_once(client):
    r = _propose(client, "no more than 3 days extra", DEAN)
    assert r.status_code == 200, r.text
    p = r.json()["proposal"]
    assert p["status"] == "active-by-dean" and p["policy_version"]
    # No decide call needed — the cap already bites.
    c = _extension(client, 7)
    assert c["params"]["days"] == 3
    active = client.get("/rules/active", headers=DEAN).json()
    rule = {x["key"]: x for x in active["rules"]}["max_extension_days"]
    assert rule["value"] == 3 and rule["tag"] == "by the Dean"


def test_approved_teacher_rule_is_tagged_in_active_rules(client):
    p = _propose(client, "at most 2 teaching assistants", TEACHER).json()["proposal"]
    client.post(f"/rules/proposals/{p['id']}/decide",
                json={"approve": True, "reason": ""}, headers=DEAN)
    active = client.get("/rules/active", headers=TEACHER).json()
    rule = {x["key"]: x for x in active["rules"]}["ta_budget_cap"]
    assert rule["value"] == 2
    assert rule["tag"] == "suggested by teacher · approved by the Dean"
    builtin = {x["key"]: x for x in active["rules"]}["ta_max_weeks"]
    assert builtin["tag"] == "built-in"


# ---------- who may do what ----------

def test_student_can_never_suggest_a_rule(client):
    r = _propose(client, "give everyone 30 extra days", STUDENT)
    assert r.status_code == 403
    # and the refusal itself is written into the audit chain
    with db.conn() as c:
        rows = c.execute("SELECT payload FROM audit").fetchall()
    assert any("rule" in r["payload"].lower() and "student" in r["payload"].lower()
               for r in rows)


def test_mentor_parity_on_propose_and_visibility(client):
    mine = _propose(client, "at most 2 teaching assistants", MENTOR, by="mentor")
    assert mine.status_code == 200, mine.text
    mp = mine.json()["proposal"]
    assert mp["status"] == "waiting" and mp["mapped_rule"] == {"ta_budget_cap": 2}
    _propose(client, "no more than 3 extra days", TEACHER, by="teacher")
    mentor_list = client.get("/rules/proposals", headers=MENTOR).json()
    assert [x["id"] for x in mentor_list] == [mp["id"]]  # own only
    teacher_list = client.get("/rules/proposals", headers=TEACHER).json()
    assert all(x["proposer_role"] == "teacher" for x in teacher_list)
    dean_list = client.get("/rules/proposals", headers=DEAN).json()
    assert len(dean_list) == 2  # the Dean sees everything


def test_only_the_dean_can_decide(client):
    p = _propose(client, "at most 2 teaching assistants", TEACHER).json()["proposal"]
    r = client.post(f"/rules/proposals/{p['id']}/decide",
                    json={"approve": True, "reason": ""}, headers=TEACHER)
    assert r.status_code == 403
    still = client.get("/rules/proposals", headers=DEAN).json()
    assert still[0]["status"] == "waiting"


# ---------- rejection with a readable reason ----------

def test_dean_rejection_reason_is_readable_by_the_suggester(client):
    p = _propose(client, "don't give more than 3 extra days", TEACHER).json()["proposal"]
    r = client.post(f"/rules/proposals/{p['id']}/decide",
                    json={"approve": False, "reason": ""}, headers=DEAN)
    assert r.status_code == 400  # no reason, no rejection
    d = client.post(f"/rules/proposals/{p['id']}/decide",
                    json={"approve": False, "reason": "Exam week is already too tight"},
                    headers=DEAN)
    assert d.status_code == 200 and d.json()["status"] == "rejected"
    mine = client.get("/rules/proposals", headers=TEACHER).json()
    assert mine[0]["decision_reason"] == "Exam week is already too tight"
    # a rejected rule never goes live
    c = _extension(client, 7)
    assert c["params"]["days"] == 7


# ---------- honest guidance notes (never fake-enforced) ----------

def test_unmappable_teacher_words_become_a_note_for_the_dean(client):
    r = _propose(client, "Students should get a friendly reminder the day before a deadline",
                 TEACHER)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["understood_nothing"] is True and out["understood"] is None
    p = out["proposal"]
    assert p["kind"] == "note" and p["mapped_rule"] is None and p["status"] == "waiting"
    d = client.post(f"/rules/proposals/{p['id']}/decide",
                    json={"approve": True, "reason": ""}, headers=DEAN)
    assert d.status_code == 200 and d.json()["status"] == "approved"
    assert d.json()["policy_version"] is None  # nothing was applied to policy
    assert POLICY["max_extension_days"] == 7  # live limits untouched
    active = client.get("/rules/active", headers=DEAN).json()
    assert [g["text"] for g in active["guidance"]] == [p["text"]]
    assert active["guidance"][0]["tag"] == "suggested by teacher · approved by the Dean"


def test_dean_unmappable_words_become_guidance_at_once(client):
    r = _propose(client, "Be kind in every message to a struggling student", DEAN)
    assert r.status_code == 200, r.text
    p = r.json()["proposal"]
    assert p["kind"] == "note" and p["status"] == "active-by-dean"
    active = client.get("/rules/active", headers=DEAN).json()
    assert active["guidance"] and active["guidance"][0]["tag"] == "by the Dean"


# ---------- friendlier compiler words ----------

@pytest.mark.parametrize("text,mapped", [
    ("don't give more than 3 extra days", {"max_extension_days": 3}),
    ("no more than 3 days extra", {"max_extension_days": 3}),
    ("at most 2 teaching assistants", {"ta_budget_cap": 2}),
    ("only 2 teaching assistants per term", {"ta_budget_cap": 2}),
    ("teaching assistants can stay for at most 4 weeks", {"ta_max_weeks": 4}),
    ("more than 20 out of 100 failing means we act", {"fail_threshold": 0.2}),
    ("if more than 25 students are failing, step in", {"fail_threshold": 0.25}),
])
def test_teacher_phrasings_are_understood(client, text, mapped):
    r = _propose(client, text, TEACHER)
    assert r.status_code == 200, r.text
    assert r.json()["understood"] == mapped


def test_every_transition_is_in_the_audit_chain(client):
    p = _propose(client, "at most 2 teaching assistants", TEACHER).json()["proposal"]
    client.post(f"/rules/proposals/{p['id']}/decide",
                json={"approve": True, "reason": ""}, headers=DEAN)
    with db.conn() as c:
        payloads = [r["payload"] for r in c.execute("SELECT payload FROM audit").fetchall()]
    kinds = [db.jload(x, {}).get("kind") for x in payloads]
    assert "rule_proposed" in kinds and "rule_decided" in kinds
    assert client.get("/audit/verify", headers=DEAN).json()["ok"] is True
