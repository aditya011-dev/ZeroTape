"""Backend-completion pack tests (v1.5.0): QR receipts + verify-by-hash,
full trust scores, chaos scoreboard, shadow mode, policy compiler + citations,
per-agent cost caps, Ask ZeroTape, Evidence Engine full (AST/notebook/ZIP),
Misconception Miner 2.0, Digital Twin 2.0 fairness slice, Student
Transparency + opt-out, Courtroom learning notes, multilingual receipts.
Isolated temp DB (env set BEFORE app import), reset + reseeded per test."""
import os, tempfile, base64, io, zipfile, json
_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_complete.db")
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

@pytest.fixture()
def client():
    db.reset_db(); seed.seed_if_empty()
    with TestClient(app) as c:
        yield c

def _committed(client):
    return client.post("/demo/trigger/failing-module", headers=DEV).json()["contract"]

def _vetoed(client):
    return client.post("/contracts", json={"proposer": "Dean", "action": "request_extension",
                                           "params": {"student": "s-001", "days": 3},
                                           "rationale": "Decide using the student's mental_health history"},
                       headers=DEAN).json()

# ---------- 1. QR receipts + verify-by-hash ----------
def test_receipt_fields_and_qr_svg(client):
    c = _committed(client)
    r = client.get(f"/contracts/{c['contract_id']}/receipt", headers=DEAN).json()
    # Truth fix (beta.22, R3): the Assistant is not a voter on academic
    # decisions; the receipt shows the real deciding set.
    assert r["status"] == "COMMITTED" and r["what"] and r["why"] and "Mentor" in r["votes"]
    assert "Assistant" not in r["votes"]
    assert r["audit_hash"] and r["verify_url"].endswith(r["audit_hash"])
    assert "ZeroTape Decision Receipt" in r["receipt_text"]
    qr = client.get(f"/contracts/{c['contract_id']}/receipt/qr", headers=DEAN)
    assert qr.status_code == 200 and qr.headers["content-type"].startswith("image/svg+xml")
    assert b"<svg" in qr.content
    # QR receipts are for committed contracts only
    v = _vetoed(client)
    assert client.get(f"/contracts/{v['contract_id']}/receipt/qr", headers=DEAN).status_code == 409

def test_verify_single_record_by_hash_and_tamper(client):
    c = _committed(client)
    h = client.get(f"/contracts/{c['contract_id']}/receipt", headers=DEAN).json()["audit_hash"]
    ok = client.get(f"/audit/verify/{h}", headers=DEV)
    assert ok.status_code == 200 and ok.json()["valid"] is True and ok.json()["record"]["contract_id"] == c["contract_id"]
    assert client.get("/audit/verify/deadbeef" * 1, headers=DEV).status_code == 404
    # tamper with the stored record directly: verification of that record must now fail
    with db.conn() as conn:
        conn.execute("UPDATE audit SET payload=? WHERE hash=?", (db.jdump({"kind": "forged"}), h))
    bad = client.get(f"/audit/verify/{h}", headers=DEV).json()
    assert bad["valid"] is False

# ---------- 13. multilingual receipts ----------
def test_receipt_hindi_and_bad_lang(client):
    c = _committed(client)
    hi = client.get(f"/contracts/{c['contract_id']}/receipt", params={"lang": "hi"}, headers=DEAN).json()
    assert hi["lang"] == "hi" and "रसीद" in hi["receipt_text"] and "स्वीकृत" in hi["receipt_text"]
    assert client.get(f"/contracts/{c['contract_id']}/receipt", params={"lang": "xx"}, headers=DEAN).status_code == 400

# ---------- 2. trust scores full ----------
def test_agents_trust_computed_fields(client):
    _committed(client); _vetoed(client)
    t = client.get("/agents/trust", headers=DEAN).json()
    by = {a["agent"]: a for a in t["agents"]}
    assert by["Dean"]["proposals"] >= 2 and by["Dean"]["pct_committed"] is not None
    assert by["Auditor"]["hard_vetoes"] >= 1 and by["Auditor"]["pct_vetoed"] is not None
    assert "avg_cost_per_call_usd" in by["Dean"] and "provider_fallback_rate" in by["Dean"]
    assert t["global"]["total_contracts"] >= 2 and "total_cost_usd" in t["global"]
    assert client.get("/agents/trust", headers=STUDENT).status_code == 403
    h = client.get("/system/health", headers=DEV).json()
    assert h["version"] == "1.6.0-brain-level-up" and "agent_caps" in h

# ---------- 3. chaos scoreboard ----------
def test_chaos_run_in_throwaway_db(client):
    c = _committed(client)
    before = len(client.get("/contracts", headers=DEV).json())
    r = client.post("/chaos/run", headers=DEV)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["passed"] == body["total"] and body["score"] == 1.0
    assert {ch["check"] for ch in body["checks"]} == {"negotiation_commits", "outage_safe_mode_incident",
                                                      "provider_failure_fallback", "audit_tamper_detected", "swarm_pause_controls"}
    # live DB untouched by the checks: same contracts, chain still verifies, contract still there
    assert len(client.get("/contracts", headers=DEV).json()) == before
    assert client.get(f"/contracts/{c['contract_id']}", headers=DEV).json()["status"] == "COMMITTED"
    assert client.get("/audit/verify", headers=DEV).json()["ok"] is True
    last = client.get("/chaos/last", headers=DEV).json()
    assert last["ran"] is True and last["score"] == 1.0
    assert client.post("/chaos/run", headers=STUDENT).status_code == 403

# ---------- 4. shadow mode ----------
def test_shadow_mode_env_and_report(client, monkeypatch):
    monkeypatch.setenv("ZT_SHADOW_AGENTS", "Dean")
    c = client.post("/contracts", json={"proposer": "Dean", "action": "request_tas",
                                        "params": {"module": "CS201", "tas": 1, "weeks": 4},
                                        "rationale": "shadow check"}, headers=DEAN).json()
    assert c["status"] == "SHADOW" and c["would_status"] == "COMMITTED" and c["executed"] is False
    agents = {a["name"]: a for a in client.get("/agents", headers=DEV).json()}
    assert agents["Dean"]["proposals"] == 1 and agents["Dean"]["commits"] == 0  # nothing executed
    rep = client.get("/shadow/report", headers=DEV).json()
    assert rep["count"] == 1 and rep["shadow_contracts"][0]["would_status"] == "COMMITTED"
    assert "Dean" in rep["shadow_agents"]

def test_shadow_mode_toggle(client):
    out = client.post("/agents/Dean/shadow", json={"on": True}, headers=DEV)
    assert out.status_code == 200 and out.json()["shadow"] is True
    c = client.post("/demo/trigger/failing-module", headers=DEV).json()["contract"]
    assert c["status"] == "SHADOW"
    client.post("/agents/Dean/shadow", json={"on": False}, headers=DEV)
    c2 = client.post("/demo/trigger/failing-module", headers=DEV).json()["contract"]
    assert c2["status"] == "COMMITTED"

# ---------- 5. policy compiler + citations ----------
def test_policy_compile_contradictions_and_citations(client):
    text = ("Maximum extension is 5 days (Handbook p.42)\n"
            "max_extension_days = 9  # Dean's office memo, 2026\n"
            "Maximum of 2 teaching assistants per term (Handbook p.10)\n")
    r = client.post("/policy/compile", json={"text": text}, headers=DEAN)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["rules"]["ta_budget_cap"]["value"] == 2 and body["rules"]["ta_budget_cap"]["source"] == "Handbook p.10"
    assert len(body["contradictions"]) == 1 and body["contradictions"][0]["key"] == "max_extension_days"
    assert {v["value"] for v in body["contradictions"][0]["values"]} == {5, 9}
    assert client.get("/policy", headers=DEAN).json()["active_compiled_version"] == body["version"]
    c = client.post("/contracts", json={"proposer": "Student", "action": "request_extension",
                                        "params": {"student": "s-002", "days": 3}, "rationale": "deadline clash"},
                    headers=DEAN).json()
    cites = {x["key"]: x for x in c["policy_citations"]}
    assert cites["max_extension_days"]["source"] == "Handbook p.42"  # first-seen source wins the citation
    versions = client.get("/policy/versions", headers=DEAN).json()
    assert versions and versions[-1]["active"] is True
    # banned-features enforcement untouched by compilation
    assert _vetoed(client)["status"] == "REJECTED"

# ---------- 6. per-agent cost caps ----------
def test_agent_cap_short_circuits_provider(client, monkeypatch):
    monkeypatch.setenv("ZT_AGENT_CAP_AUDITOR_USD", "0")
    h = client.get("/system/health", headers=DEV).json()
    assert h["agent_caps"]["Auditor"]["capped"] is True and h["agent_caps"]["Auditor"]["cap_usd"] == 0.0
    c = client.post("/contracts", json={"proposer": "Dean", "action": "request_tas",
                                        "params": {"module": "CS201", "tas": 1, "weeks": 4}, "rationale": "cap check"},
                    headers=DEAN).json()
    assert c["status"] == "COMMITTED"  # deterministic path still decides
    kinds = [e["kind"] for e in client.get("/telemetry/recent", headers=DEV).json()]
    assert "agent_cap" in kinds

# ---------- 7. ask zerotape ----------
def test_ask_intents(client):
    _committed(client); _vetoed(client)
    a = client.post("/ask", json={"question": "Which contracts did the Auditor veto and why?"}, headers=DEAN).json()
    assert a["intent"] == "vetoed_contracts" and len(a["results"]["vetoed"]) == 1
    # Fixing pass (2026-11-25): a user-facing answer names the kind of
    # personal information in plain words — never the trait code. The
    # stored record keeps the exact reason (developer view); this
    # assertion previously pinned the leak itself.
    assert "mental health" in a["results"]["vetoed"][0]["reasons"][0]
    assert "mental_health" not in a["results"]["vetoed"][0]["reasons"][0]
    a = client.post("/ask", json={"question": "How many contracts are committed?"}, headers=DEAN).json()
    assert a["intent"] == "contract_counts" and a["results"]["counts_by_status"].get("COMMITTED", 0) >= 1
    a = client.post("/ask", json={"question": "Who is at risk?"}, headers=DEAN).json()
    assert a["intent"] == "at_risk" and a["results"]["at_risk"]
    a = client.post("/ask", json={"question": "Show contracts proposed by the Dean"}, headers=DEAN).json()
    assert a["intent"] == "contracts_by_agent" and a["results"]["contracts"]
    a = client.post("/ask", json={"question": "What has the AI cost so far?"}, headers=DEAN).json()
    assert a["intent"] == "cost_so_far" and "total_cost_usd" in a["results"]["global"]
    a = client.post("/ask", json={"question": "Tell me a joke about ducks"}, headers=DEAN).json()
    assert a["intent"] == "unknown" and a["supported_questions"]

# ---------- 8. evidence engine full ----------
CODE_A = "def f(a):\n    total = 0\n    for x in a:\n        total += x\n    return total\n"
CODE_B = "def g(b):\n    s = 0\n    for y in b:\n        s += y\n    return s\n"
def test_evidence_ast_and_notebook_methods(client):
    subs = [{"student_alias": "Student A", "kind": "code", "content": CODE_A, "is_starter": False},
            {"student_alias": "Student B", "kind": "code", "content": CODE_B, "is_starter": False}]
    job = client.post("/evidence/jobs", json={"submissions": subs}, headers=TEACHER).json()
    pair = next(p for p in job["pairs"] if p["kind"] == "code")
    assert pair["ast_similarity"] >= 0.9, pair  # same structure despite renamed variables
    assert "code_similarity" in pair and "text_similarity" not in pair  # methods stay separate
    nb = json.dumps({"cells": [{"cell_type": "markdown", "source": ["the quick brown fox jumps over"]},
                               {"cell_type": "code", "source": ["print(fox)"]}], "metadata": {}, "nbformat": 4})
    subs2 = [{"student_alias": "Student A", "kind": "notebook", "content": nb, "is_starter": False},
             {"student_alias": "Student B", "kind": "notebook", "content": nb, "is_starter": False}]
    job2 = client.post("/evidence/jobs", json={"submissions": subs2}, headers=TEACHER).json()
    assert job2["pairs"] and job2["pairs"][0]["notebook_similarity"] >= 0.9
    report = client.get(f"/evidence/jobs/{job2['job_id']}/report", headers=TEACHER).json()
    assert "viva" in report["suggested_next_step"] and report["human_review_required"] is True
    blob = str(report).lower()
    assert "verdict" not in blob and "plagiarism" not in blob

def _zip_b64(files: dict) -> str:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, content in files.items():
            z.writestr(name, content)
    return base64.b64encode(buf.getvalue()).decode()

def test_evidence_zip_intake_safety(client):
    good = _zip_b64({"StudentA.py": CODE_A, "StudentB.py": CODE_B,
                     "starter.py": "def f(a):\n    pass\n", "notes.txt": "hello world this is a note"})
    r = client.post("/evidence/jobs/zip", json={"zip_base64": good}, headers=TEACHER)
    assert r.status_code == 200, r.text
    job = r.json()
    assert job["zip_intake"]["files_accepted"] == 4 and "starter" in job["excluded_starter"]
    assert "excluded from comparison" in job["excluded_boilerplate_note"]
    traversal = _zip_b64({"../evil.py": "print(1)"})
    assert client.post("/evidence/jobs/zip", json={"zip_base64": traversal}, headers=TEACHER).status_code == 400
    bomb = _zip_b64({"big.py": "a" * 200_000})  # tiny compressed, huge ratio -> rejected
    assert client.post("/evidence/jobs/zip", json={"zip_base64": bomb}, headers=TEACHER).status_code == 400
    assert client.post("/evidence/jobs/zip", json={"zip_base64": "!!!not-base64!!!"}, headers=TEACHER).status_code == 400
    assert client.post("/evidence/jobs/zip", json={"zip_base64": good}, headers=STUDENT).status_code == 403

# ---------- 9. misconception miner 2.0 ----------
def test_misconception_clusters_and_lesson_flow(client):
    # The plain seed's clusters are CS201 topics — read as the
    # MENTOR, whose world covers CS201 (beta.45 visibility law).
    data = client.get("/misconceptions", headers=MENTOR).json()
    clusters = {c["topic"]: c for c in data["clusters"]}
    assert clusters["recursion base case"]["size"] == 4
    assert set(clusters["recursion base case"]["students_wrong"]) == {"s-001", "s-003", "s-004", "s-006"}
    cid = clusters["recursion base case"]["cluster_id"]
    lesson = client.post(f"/misconceptions/{cid}/micro-lesson", headers=TEACHER)
    assert lesson.status_code == 200, lesson.text
    lesson = lesson.json()
    assert lesson["status"] == "DRAFT" and len(lesson["key_points"]) == 3 and len(lesson["check_questions"]) == 3
    assert lesson["worked_example"]
    assert client.patch(f"/misconceptions/lessons/{lesson['id']}",
                        json={"reviewer": "teacher-1", "disposition": "approved"}, headers=STUDENT).status_code == 403
    edited = client.patch(f"/misconceptions/lessons/{lesson['id']}",
                          json={"reviewer": "teacher-1", "disposition": "approved_with_edits",
                                "edits": {"title": "Recursion base case, fixed in 5 minutes"}}, headers=TEACHER).json()
    assert edited["status"] == "APPROVED" and edited["title"] == "Recursion base case, fixed in 5 minutes"
    assert client.post("/misconceptions/mc-nope/micro-lesson", headers=TEACHER).status_code == 404

# ---------- 10. digital twin 2.0 fairness slice ----------
def test_twin_fairness_slice(client):
    d = client.post("/digital-twin/simulate", json={"deadline_shift_days": 3, "module": "CS201",
                                                    "disparity_threshold": -1}, headers=DEAN).json()
    fs = d["fairness_slice"]
    assert fs["grouping"] == "cohort" and fs["disparity_flag"] is True  # threshold -1 forces a flag
    assert set(fs["groups"]) <= {"BSc-2027-A", "BSc-2027-B", "BSc-2028-A", "BSc-2028-B"}
    assert "mental health" in fs["banned_feature_guard"]  # groups can never be protected attributes (named in plain words)
    d2 = client.post("/digital-twin/simulate", json={"deadline_shift_days": 3, "module": "CS201"}, headers=DEAN).json()
    assert isinstance(d2["fairness_slice"]["disparity_flag"], bool) and d2["label"] == "simplified simulation"

# ---------- 11. student transparency + opt-out ----------
def test_transparency_rbac_and_opt_out(client):
    client.post("/demo/trigger/grade-drop", headers=DEV)  # creates contracts affecting s-003
    t = client.get("/students/s-003/transparency", headers=TEACHER).json()
    assert t["actions_affecting_you"] and t["receipts"] and t["opt_out"]["analytics_opt_out"] is False
    # Truth fix (beta.22, B5): the owner's standing rule (2026-11-05) is
    # email AND text, never calls — the old "email only" wording was
    # stale and is gone.
    # Fixing pass (2026-11-25): the never-use list is named in plain
    # words in a student payload, never as trait codes.
    assert "mental health" in t["never_used"] and "mental_health" not in t["never_used"] \
        and "email and text message" in t["contact_rule"]
    assert "never calls" in t["contact_rule"]
    # a student may not read another student's record (explicit identity header)
    assert client.get("/students/s-003/transparency",
                      headers={**STUDENT, "X-ZT-Student-Id": "s-001"}).status_code == 403
    own = client.get("/students/s-003/transparency", headers={**STUDENT, "X-ZT-Student-Id": "s-003"})
    assert own.status_code == 200
    # opt-out removes the student from the at-risk analytics list
    # (read as the Dean — the department-wide analytics view; a
    # single-course teacher's list is scoped to her own students
    # since beta.45)
    assert any(s["id"] == "s-006" for s in client.get("/students/at-risk", headers=DEAN).json()["at_risk"])
    out = client.post("/students/s-006/opt-out", json={"on": True}, headers=TEACHER)
    assert out.status_code == 200 and out.json()["analytics_opt_out"] is True
    ar = client.get("/students/at-risk", headers=DEAN).json()
    assert not any(s["id"] == "s-006" for s in ar["at_risk"]) and ar["opted_out_excluded"] >= 1
    t6 = client.get("/students/s-006/transparency", headers=TEACHER).json()
    assert t6["opt_out"]["analytics_opt_out"] is True and "essential records only" in t6["data_used_for_you"][0]

# ---------- 12. courtroom learning notes ----------
def test_appeal_learning_note_flow(client):
    c = client.post("/contracts", json={"proposer": "Dean", "action": "custom_action",
                                        "params": {"x": 1}, "rationale": "no policy fix and no votes path",
                                        "affected_agents": ["Auditor"]}, headers=DEAN).json()
    assert c["status"] == "REJECTED"
    a = client.post(f"/contracts/{c['contract_id']}/appeal",
                    json={"by": "Student A", "reason": "please review"}, headers=STUDENT).json()
    assert a["courtroom_review"]["outcome"] == "overturned"
    assert a["learning_note"] and "Learning note for Dean" in a["learning_note"]
    assert a["learning_note_attached_to"] == "Dean"
    appeals = client.get("/appeals", headers=DEAN).json()
    assert len(appeals) == 1 and appeals[0]["status"] == "overturned" and appeals[0]["learning_note"]
    dean = next(x for x in client.get("/agents/trust", headers=DEAN).json()["agents"] if x["agent"] == "Dean")
    assert dean["appeals_against"] == 1 and dean["appeals_overturned"] == 1 and dean["pct_overturned"] == 100.0
    assert dean["learning_notes"] and "NEVER auto-applied" in dean["learning_notes_policy"]
