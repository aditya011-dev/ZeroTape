"""API tests for ZeroTape V1 backend. Uses an isolated temp DB (env set BEFORE
app import) and resets + reseeds it before every test."""
import os, tempfile
_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_api.db")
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
TEACHER = {"X-ZT-Role": "teacher"}
MENTOR = {"X-ZT-Role": "mentor"}
STUDENT = {"X-ZT-Role": "student"}
ASSISTANT = {"X-ZT-Role": "assistant"}

@pytest.fixture()
def client():
    db.reset_db(); seed.seed_if_empty()
    with TestClient(app) as c:
        yield c

# ---------- RBAC ----------
def test_rbac_denial_student_cannot_pause_or_see_at_risk(client):
    assert client.post("/system/pause", json={"on": True}, headers=STUDENT).status_code == 403
    assert client.get("/students/at-risk", headers=STUDENT).status_code == 403
    assert client.post("/evidence/jobs", json={"submissions": []}, headers=STUDENT).status_code == 403
    assert client.get("/students/at-risk", headers=TEACHER).status_code == 200
    # denial wrote a security audit event
    kinds = [r["payload"].get("kind") for r in client.get("/audit", headers=DEV).json()]
    assert "security" in kinds

def test_unknown_role_denied(client):
    assert client.get("/contracts", headers={"X-ZT-Role": "hacker"}).status_code == 403

# ---------- contracts lifecycle ----------
def test_contract_lifecycle_via_api(client):
    r = client.post("/contracts", json={"proposer": "Dean", "action": "request_tas",
                                        "params": {"module": "CS201", "tas": 2, "weeks": 8},
                                        "rationale": "Fail rate above policy limit"}, headers=DEAN)
    assert r.status_code == 200, r.text
    c = r.json()
    assert c["status"] == "COMMITTED" and c["round"] == 2 and c["params"]["tas"] == 1  # countered to cap
    # Truth fix (beta.22, R3/R4): the Dean's Assistant never votes on
    # academic decisions (office-only) and the Dean agent no longer
    # rubber-stamps — the deciding votes are the Mentor's and Student's.
    assert c["objections"] and c["votes"]["Mentor"] == "approve"
    assert "Assistant" not in c["votes"]
    got = client.get(f"/contracts/{c['contract_id']}", headers=DEAN).json()
    assert got["contract_id"] == c["contract_id"]
    rec = client.get(f"/contracts/{c['contract_id']}/receipt", headers=DEAN).json()
    assert rec["plain_language_receipt"] and rec["audit_hash"] and rec["chain_ok"] is True

def test_contract_decision_endpoint(client):
    r = client.post("/demo/trigger/deadlock", headers=DEV).json()
    cid = r["contract"]["contract_id"]
    assert r["contract"]["status"] == "ESCALATED"
    out = client.post(f"/contracts/{cid}/decision", json={"decision": "approve", "by": "dean-1"}, headers=DEAN)
    assert out.status_code == 200 and out.json()["status"] == "COMMITTED"
    assert client.post(f"/contracts/{cid}/decision", json={"decision": "approve"}, headers=STUDENT).status_code == 403

def test_persistence_across_restart(client):
    cid = client.post("/contracts", json={"proposer": "Dean", "action": "request_tas",
                                          "params": {"module": "CS201", "tas": 1, "weeks": 6},
                                          "rationale": "within policy", "contract_id": "k-persist-1"}, headers=DEAN).json()["contract_id"]
    # simulate restart: a brand-new TestClient/lifespan against the same DB file, no reset
    with TestClient(app) as c2:
        got = c2.get("/contracts/k-persist-1", headers=DEAN)
        assert got.status_code == 200 and got.json()["contract_id"] == cid
        assert c2.get("/audit/verify", headers=DEV).json()["ok"] is True

# ---------- fairness / policy ----------
def test_fairness_veto_on_banned_feature(client):
    r = client.post("/contracts", json={"proposer": "Dean", "action": "request_extension",
                                        "params": {"student": "s-001", "days": 3},
                                        "rationale": "Decide using the student's mental_health history",
                                        "features_used": ["mental_health"]}, headers=DEAN)
    c = r.json()
    assert c["status"] == "REJECTED"
    assert any(o.get("hard_veto") for o in c["objections"])
    pol = client.get("/policy", headers=DEAN).json()
    assert "mental_health" in pol["banned_features"] and pol["policy"]["max_extension_days"] == 7

def test_task_banned_feature_rejected(client):
    r = client.post("/tasks", json={"title": "Rank students by zip code", "data": {"feature": "zip"}}, headers=ASSISTANT)
    assert r.status_code == 422

# ---------- tasks ----------
def test_task_transitions_valid_and_invalid(client):
    t = client.post("/tasks", json={"title": "Draft briefing", "idempotency_key": "key-1"}, headers=ASSISTANT).json()
    again = client.post("/tasks", json={"title": "Draft briefing", "idempotency_key": "key-1"}, headers=ASSISTANT).json()
    assert again["id"] == t["id"] and again.get("idempotent_replay") is True
    # The jobs mechanism (beta.38): a task is born Open — no sorting,
    # planning or approval states stand between the holder and the work.
    assert t["status"] == "Open"
    unknown = client.post(f"/tasks/{t['id']}/transition", json={"to": "Banana"}, headers=ASSISTANT)
    assert unknown.status_code == 400
    for to in ["InProgress", "Done"]:
        r = client.post(f"/tasks/{t['id']}/transition", json={"to": to}, headers=ASSISTANT)
        assert r.status_code == 200, (to, r.text)
    assert r.json()["status"] == "Done"
    # Done is final — there is no road back, and no check after it.
    back = client.post(f"/tasks/{t['id']}/transition", json={"to": "Open"}, headers=ASSISTANT)
    assert back.status_code == 400
    # An old caller's word is understood and answered in the new
    # language: "Resolved" lands as Done, never as a state of its own.
    t2 = client.post("/tasks", json={"title": "Second briefing"}, headers=ASSISTANT).json()
    r = client.post(f"/tasks/{t2['id']}/transition", json={"to": "Resolved"}, headers=ASSISTANT)
    assert r.status_code == 200 and r.json()["status"] == "Done"

# ---------- evidence ----------
SIMILAR = [
    {"student_alias": "Student A", "kind": "text", "content": "the quick brown fox jumps over the lazy dog near the river bank today", "is_starter": False},
    {"student_alias": "Student B", "kind": "text", "content": "the quick brown fox jumps over the lazy dog near the river bank today", "is_starter": False},
    {"student_alias": "Student C", "kind": "text", "content": "quantum entanglement enables correlations between distant particles in surprising ways entirely", "is_starter": False},
    {"student_alias": "template", "kind": "text", "content": "the quick brown fox jumps over the lazy dog near the river bank today", "is_starter": True},
]
def test_evidence_similar_flagged_starter_excluded_no_verdict(client):
    r = client.post("/evidence/jobs", json={"submissions": SIMILAR}, headers=TEACHER)
    assert r.status_code == 200, r.text
    job = r.json()
    assert job["pairs"], "identical pair must be flagged"
    pair = job["pairs"][0]
    assert "text_similarity" in pair and "code_similarity" not in pair  # methods separate, never blended
    assert "template" in job["excluded_starter"]
    report = client.get(f"/evidence/jobs/{job['job_id']}/report", headers=TEACHER).json()
    blob = str(report).lower()
    assert "verdict" not in blob and "plagiarism" not in blob.replace("not a determination", "")
    assert "evidence for human review" in report["disclaimer"]
    d = client.post(f"/evidence/jobs/{job['job_id']}/disposition",
                    json={"reviewer": "teacher-1", "disposition": "discuss_with_students", "note": "similar wording in intro paragraph"}, headers=TEACHER)
    assert d.status_code == 200

# ---------- feedback gate ----------
def test_feedback_review_gate(client):
    f = client.post("/feedback", json={"text": "Receipts should be shorter", "submitter": "teacher-1", "role": "teacher"}, headers=TEACHER).json()
    assert f["affects_agents"] is False and f["status"] == "unreviewed"
    rev = client.post(f"/feedback/{f['feedback_id']}/review", json={"reviewer": "dean-1", "disposition": "accepted_for_next_version"}, headers=DEAN).json()
    assert rev["status"] == "reviewed" and rev["affects_agents"] is False

# ---------- audit ----------
def test_audit_verify_and_tamper_test_non_destructive(client):
    client.post("/demo/trigger/failing-module", headers=DEV)
    v = client.get("/audit/verify", headers=DEV).json()
    assert v["ok"] is True and v["records"] > 0
    t = client.post("/audit/tamper-test", headers=DEV).json()
    assert t["tamper_detected"] is True and t["real_chain_ok"] is True
    assert client.get("/audit/verify", headers=DEV).json()["ok"] is True  # real chain untouched
    assert client.post("/audit/tamper-test", headers=STUDENT).status_code == 403

# ---------- demo scenarios ----------
def test_all_five_demo_scenarios(client):
    fm = client.post("/demo/trigger/failing-module", headers=DEV).json()
    assert fm["contract"]["status"] == "COMMITTED"
    gd = client.post("/demo/trigger/grade-drop", headers=DEV).json()
    assert gd["contract"]["status"] in {"COMMITTED", "ESCALATED"} and gd["student_load"] is not None
    dc = client.post("/demo/trigger/deadline-collision", headers=DEV).json()
    assert dc["radar"]["warnings"], "seed must contain a deadline collision"
    ot = client.post("/demo/trigger/outage-test", headers=DEV).json()
    assert ot["safe_mode"] is True and ot["incident_id"]
    resolved = client.post(f"/incidents/{ot['incident_id']}/resolve", headers=DEV).json()
    assert resolved["status"] == "resolved"
    dl = client.post("/demo/trigger/deadlock", headers=DEV).json()
    assert dl["contract"]["status"] == "ESCALATED" and dl["contract"]["round"] >= 3

def test_demo_reset(client):
    client.post("/demo/trigger/failing-module", headers=DEV)
    r = client.post("/demo/reset", headers=DEV)
    assert r.status_code == 200 and r.json()["seeded"] is True
    assert client.get("/students", headers=DEV).json(), "seed restored"

# ---------- students / radar / cohorts / appeal / dashboard ----------
def test_students_modules_radar_cohorts(client):
    # Read as the MENTOR (beta.45 visibility law): payloads are
    # scoped to the seat's own world; the mentor's world spans the
    # plain seed's four courses, the generic teacher seat's does not.
    students = client.get("/students", headers=MENTOR).json()
    assert len(students) >= 8 and all("load" in s and "formula" in s["load"] for s in students)
    mods = client.get("/modules", headers=MENTOR).json()
    assert len(mods) >= 3 and mods[0]["id"] == "CS201" and mods[0]["alert"] is True
    coh = client.get("/cohorts", headers=MENTOR).json()
    assert coh and coh[0]["question"]
    launched = client.post(f"/cohorts/{coh[0]['id']}/launch", headers=MENTOR).json()
    assert launched["channel"] and launched["micro_syllabus"]["steps"]
    assert client.post(f"/cohorts/{coh[0]['id']}/launch", headers=STUDENT).status_code == 403

def test_appeal_courtroom(client):
    c = client.post("/contracts", json={"proposer": "Dean", "action": "custom_action",
                                        "params": {"x": 1}, "rationale": "no policy fix and no votes path",
                                        "affected_agents": ["Auditor"]}, headers=DEAN).json()
    # Auditor abstains -> quorum fails -> REJECTED without hard veto -> appeal can overturn to ESCALATED
    assert c["status"] == "REJECTED"
    a = client.post(f"/contracts/{c['contract_id']}/appeal", json={"by": "Student A", "reason": "please review"}, headers=STUDENT)
    assert a.status_code == 200, a.text
    assert a.json()["courtroom_review"]["outcome"] == "overturned" and a.json()["status"] == "ESCALATED"

def test_digital_twin_shape(client):
    r = client.post("/digital-twin/simulate", json={"deadline_shift_days": 3, "module": "CS201"}, headers=DEAN)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["label"] == "simplified simulation" and "by_cohort" in d["before"] and "delta" in d
    assert client.post("/digital-twin/simulate", json={"deadline_shift_days": 3, "module": "NOPE"}, headers=DEAN).status_code == 404

def test_dashboards_and_health(client):
    for role, hdr in [("dean", DEAN), ("assistant", ASSISTANT), ("teacher", TEACHER), ("student", STUDENT), ("developer", DEV), ("controller", DEV)]:
        r = client.get(f"/dashboard/{role}", headers=hdr)
        assert r.status_code == 200 and "panels" in r.json(), (role, r.text)
    assert client.get("/dashboard/teacher", headers=STUDENT).status_code == 403
    h = client.get("/system/health", headers=DEV).json()
    assert h["status"] == "ok" and h["services"]["ai_provider"] == "local_deterministic"
    ag = client.get("/agents", headers=DEV).json()
    assert {a["name"] for a in ag} == {"Dean", "Student", "Mentor", "Assistant", "Auditor", "Developer"}
    assert all("prompt_version" in a for a in ag)
    st = client.get("/agents/dean/state", headers=DEAN).json()
    assert st["agent"] == "Dean"

def test_telemetry_recent_has_ai_trace_in_audit(client):
    client.post("/demo/trigger/failing-module", headers=DEV)
    recent = client.get("/telemetry/recent", headers=DEV).json()
    assert recent and any(e["kind"] == "proposal" for e in recent)
    traces = [r for r in client.get("/audit", headers=DEV).json() if r["payload"].get("kind") == "ai_trace"]
    assert traces, "AI traces must be recorded"
    t = traces[0]["payload"]
    for field in ["provider", "model", "prompt_version", "policy_version", "input_hash", "latency_ms", "cost_usd"]:
        assert field in t, field
