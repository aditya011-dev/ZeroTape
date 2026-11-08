"""Dean's Directives (v2.0.0-beta.20) — stop a decision, direct the case,
and precedents that get followed.

Pins the owner's design (2026-11-06):
  * a Dean challenge WITH a direction is not judged by the Courtroom —
    the decision freezes at once (ON_HOLD) and the named approver
    answers for that one case (yes -> rests as decided; no -> turned down);
  * only the Dean can issue a directive; a mentor's challenge — and a
    Dean challenge without a direction — keeps the Courtroom flow;
  * a later case with the same action follows the direction (paused the
    same way, precedent recorded on the contract and in the audit chain);
  * retiring the directive stops the following; promoting it files the
    Dean's own rule through the beta.19 flow and retires the directive.
Hermetic: own temp DB, provider pinned local, env re-pinned in the
fixture (sibling modules point ZT_DB_PATH at their own DBs at import).
"""
import os, tempfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_dean_directives.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"  # hermetic: a developer .env must never leak in

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed

TEACHER = {"X-ZT-Role": "teacher"}
MENTOR = {"X-ZT-Role": "mentor"}
DEAN = {"X-ZT-Role": "dean"}
STUDENT = {"X-ZT-Role": "student"}
ASSISTANT = {"X-ZT-Role": "assistant"}

DIRECTION = "Must ask mentor, if she wants to approve deadline"


@pytest.fixture()
def client():
    os.environ["ZT_DB_PATH"] = _TMP  # re-pin: sibling modules overwrite at import
    db.reset_db(); seed.seed_if_empty()
    with TestClient(app) as c:
        yield c


def _extension(client, student="s-003", days=7):
    out = client.post("/contracts", json={"proposer": "Student", "action": "request_extension",
                                          "params": {"student": student, "days": days},
                                          "rationale": "deadline clash"},
                      headers=DEAN).json()
    assert out["status"] == "COMMITTED", out
    return out


def _direct(client, cid, approver="mentor", direction=DIRECTION, headers=DEAN):
    return client.post(f"/contracts/{cid}/appeal",
                       json={"by": "Dean", "reason": "I am stopping this decision",
                             "direction": direction, "needs_approval_from": approver},
                       headers=headers)


def _get(client, cid):
    return client.get(f"/contracts/{cid}", headers=DEAN).json()


def _audit_kinds():
    return [r["payload"].get("kind") for r in db.audit_list()]


# ---------- the freeze ----------

def test_dean_directive_freezes_a_committed_contract(client):
    c = _extension(client)
    r = _direct(client, c["contract_id"])
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["outcome"] == "directed" and out["status"] == "ON_HOLD"
    assert "courtroom_review" not in out  # no Courtroom sits over the Dean
    d = out["directive"]
    assert d["status"] == "open" and d["kind"] == "direct"
    assert d["needs_approval_from"] == "mentor" and d["previous_status"] == "COMMITTED"
    after = _get(client, c["contract_id"])
    assert after["status"] == "ON_HOLD"
    assert after["directive"]["id"] == d["id"]
    assert "dean_directive" in _audit_kinds()
    ok, _ = db.audit_verify()
    assert ok


def test_directive_names_a_valid_approver(client):
    c = _extension(client)
    r = client.post(f"/contracts/{c['contract_id']}/appeal",
                    json={"by": "Dean", "reason": "stop", "direction": "check first"},
                    headers=DEAN)
    assert r.status_code == 400  # no approver named
    r = _direct(client, c["contract_id"], approver="student")
    assert r.status_code == 400  # a student can never be the named approver


# ---------- the named approver answers for this one case ----------

def test_approver_yes_reinstates_the_decision(client):
    c = _extension(client)
    d = _direct(client, c["contract_id"]).json()["directive"]
    r = client.post(f"/directives/{d['id']}/answer", json={"approve": True, "by": "mentor"},
                    headers=MENTOR)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "satisfied" and r.json()["contract_status"] == "COMMITTED"
    after = _get(client, c["contract_id"])
    assert after["status"] == "COMMITTED"  # rests exactly as decided
    assert "directive_answered" in _audit_kinds()


def test_approver_no_turns_the_case_down(client):
    c = _extension(client)
    d = _direct(client, c["contract_id"], approver="teacher").json()["directive"]
    r = client.post(f"/directives/{d['id']}/answer", json={"approve": False, "by": "teacher"},
                    headers=TEACHER)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "declined"
    after = _get(client, c["contract_id"])
    assert after["status"] == "REJECTED"
    assert "said no for this case" in after["receipt"]


def test_only_the_named_approver_or_the_dean_can_answer(client):
    c = _extension(client)
    d = _direct(client, c["contract_id"], approver="mentor").json()["directive"]
    r = client.post(f"/directives/{d['id']}/answer", json={"approve": True, "by": "teacher"},
                    headers=TEACHER)
    assert r.status_code == 403  # waiting for the mentor, not the teacher
    r = client.post(f"/directives/{d['id']}/answer", json={"approve": True, "by": "dean"},
                    headers=DEAN)
    assert r.status_code == 200  # the Dean can always answer her own pause


def test_open_cases_waiting_for_a_role_are_listed_for_that_role(client):
    c = _extension(client)
    _direct(client, c["contract_id"], approver="mentor")
    mine = client.get("/directives?for_role=mentor", headers=MENTOR).json()
    assert len(mine) == 1 and mine[0]["contract_id"] == c["contract_id"]
    assert mine[0]["case"]["params"]["student"] == "s-003"
    others = client.get("/directives?for_role=teacher", headers=TEACHER).json()
    assert others == []


def test_a_direction_cannot_name_the_assistant(client):
    # Truth fix (beta.22, R6): the Dean's Assistant runs the Dean's
    # office and answers no academic case — a direction naming it as
    # approver is refused, and the case is not frozen.
    c = _extension(client)
    r = _direct(client, c["contract_id"], approver="assistant")
    assert r.status_code == 400
    assert _get(client, c["contract_id"])["status"] == "COMMITTED"


# ---------- nobody else can direct; the Courtroom is untouched ----------

def test_mentor_cannot_issue_a_directive(client):
    c = _extension(client)
    r = _direct(client, c["contract_id"], headers=MENTOR)
    assert r.status_code == 403
    assert _get(client, c["contract_id"])["status"] == "COMMITTED"  # not frozen


def test_student_cannot_issue_a_directive(client):
    c = _extension(client)
    r = _direct(client, c["contract_id"], headers=STUDENT)
    assert r.status_code == 403


def test_mentor_plain_challenge_still_goes_to_the_courtroom(client):
    c = _extension(client)
    r = client.post(f"/contracts/{c['contract_id']}/appeal",
                    json={"by": "mentor", "reason": "this looks wrong"}, headers=MENTOR)
    assert r.status_code == 200
    out = r.json()
    assert "courtroom_review" in out and out["courtroom_review"]["outcome"] == "upheld"


def test_dean_plain_challenge_still_goes_to_the_courtroom(client):
    c = _extension(client)
    r = client.post(f"/contracts/{c['contract_id']}/appeal",
                    json={"by": "Dean", "reason": "checking this one"}, headers=DEAN)
    assert r.status_code == 200
    out = r.json()
    assert "courtroom_review" in out and out["status"] == "COMMITTED"  # upheld, not frozen


# ---------- precedent following ----------

def test_a_later_similar_case_follows_the_direction(client):
    c1 = _extension(client, student="s-003", days=7)
    _direct(client, c1["contract_id"])
    # the mentor answers the original case — the direction itself stands
    mine = client.get("/directives?for_role=mentor", headers=MENTOR).json()
    client.post(f"/directives/{mine[0]['id']}/answer", json={"approve": True, "by": "mentor"},
                headers=MENTOR)
    # a later, similar case (same action, another student) is paused too
    c2 = client.post("/contracts", json={"proposer": "Student", "action": "request_extension",
                                         "params": {"student": "s-005", "days": 5},
                                         "rationale": "deadline clash"}, headers=DEAN).json()
    assert c2["status"] == "ON_HOLD", c2
    assert c2["directive"]["kind"] == "precedent"
    assert c2["directive"]["precedent_id"] == mine[0]["id"]
    assert c2["precedent_followed"]["source_directive_id"] == mine[0]["id"]
    followed = [p for p in c2["precedents"] if p.get("followed_direction")]
    assert len(followed) == 1 and followed[0]["contract_id"] == c1["contract_id"]
    assert "precedent_followed" in _audit_kinds()
    # ... and once the mentor answers for THIS case, it rests as decided
    inst = c2["directive"]["id"]
    client.post(f"/directives/{inst}/answer", json={"approve": True, "by": "mentor"}, headers=MENTOR)
    assert _get(client, c2["contract_id"])["status"] == "COMMITTED"
    # the original directive now reports that one later case followed it
    all_dirs = client.get("/directives", headers=DEAN).json()
    src = next(d for d in all_dirs if d["id"] == mine[0]["id"])
    assert src["followed_count"] == 1


def test_a_different_action_does_not_follow(client):
    c1 = _extension(client)
    _direct(client, c1["contract_id"])
    other = client.post("/contracts", json={"proposer": "Dean", "action": "book_mentor",
                                            "params": {"student": "s-003", "topic": "recursion"},
                                            "rationale": "grade drop"}, headers=DEAN).json()
    assert other["status"] != "ON_HOLD"  # similarity is the action type, nothing looser


# ---------- retire + promote ----------

def test_retiring_stops_future_following(client):
    c1 = _extension(client, student="s-003", days=7)
    d = _direct(client, c1["contract_id"]).json()["directive"]
    r = client.post(f"/directives/{d['id']}/retire", headers=DEAN)
    assert r.status_code == 200 and r.json()["retired"] is True
    c2 = client.post("/contracts", json={"proposer": "Student", "action": "request_extension",
                                         "params": {"student": "s-005", "days": 5},
                                         "rationale": "deadline clash"}, headers=DEAN).json()
    assert c2["status"] == "COMMITTED"  # no longer routed


def test_retire_is_dean_only(client):
    c1 = _extension(client)
    d = _direct(client, c1["contract_id"]).json()["directive"]
    assert client.post(f"/directives/{d['id']}/retire", headers=MENTOR).status_code == 403


def test_promote_files_the_deans_own_rule_and_retires(client):
    c1 = _extension(client)
    d = _direct(client, c1["contract_id"]).json()["directive"]
    r = client.post(f"/directives/{d['id']}/promote", headers=DEAN)
    assert r.status_code == 200, r.text
    out = r.json()
    # the owner's words do not map to a numbered limit -> her standing guidance
    assert out["proposal"]["kind"] == "note" and out["proposal"]["status"] == "active-by-dean"
    assert out["directive"]["retired"] is True
    c2 = client.post("/contracts", json={"proposer": "Student", "action": "request_extension",
                                         "params": {"student": "s-005", "days": 5},
                                         "rationale": "deadline clash"}, headers=DEAN).json()
    assert c2["status"] == "COMMITTED"  # retired on promotion: no more pausing


def test_promote_a_mappable_direction_makes_a_live_rule(client):
    c1 = _extension(client)
    d = _direct(client, c1["contract_id"], direction="don't give more than 3 extra days").json()["directive"]
    out = client.post(f"/directives/{d['id']}/promote", headers=DEAN).json()
    assert out["proposal"]["kind"] == "limit" and out["proposal"]["status"] == "active-by-dean"
    c2 = client.post("/contracts", json={"proposer": "Student", "action": "request_extension",
                                         "params": {"student": "s-005", "days": 7},
                                         "rationale": "deadline clash"}, headers=DEAN).json()
    assert c2["status"] == "COMMITTED" and c2["params"]["days"] == 3  # the rule bites instead
