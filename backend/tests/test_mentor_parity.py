"""Mentor = Teacher RBAC parity (owner-approved 2026-11-05).

Product rule: Mentor and Teacher are EQUAL — identical access everywhere.
The console rebuild found the backend disagreed on Evidence (mentor got 403
on /evidence/jobs), micro-lesson review, and — on sweep — contract decisions,
cohort launch, feedback review, the digital twin and the learning digest.
These tests pin parity on every fixed gate: mentor gets exactly what teacher
gets, and nobody else's access widened (student/assistant still 403 where
they were 403).
Isolated temp DB (env set BEFORE app import), reset + reseeded per test."""
import os, tempfile, base64, io, zipfile
_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_parity.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"  # hermetic: a developer .env must never leak into tests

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

SUBS = [{"student_alias": "Student A", "kind": "text",
         "content": "the quick brown fox jumps over the lazy dog again and again", "is_starter": False},
        {"student_alias": "Student B", "kind": "text",
         "content": "the quick brown fox jumps over the lazy dog again and again", "is_starter": False}]

def _zip_b64(files: dict) -> str:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, content in files.items():
            z.writestr(name, content)
    return base64.b64encode(buf.getvalue()).decode()

# ---------- evidence: the gates the console caught ----------
def test_mentor_evidence_create_and_list_parity(client):
    made = client.post("/evidence/jobs", json={"submissions": SUBS}, headers=MENTOR)
    assert made.status_code == 200, made.text
    assert client.get("/evidence/jobs", headers=MENTOR).status_code == 200
    assert client.get("/evidence/jobs", headers=TEACHER).status_code == 200
    # not widened: student + assistant stay out of evidence
    assert client.post("/evidence/jobs", json={"submissions": SUBS}, headers=STUDENT).status_code == 403
    assert client.post("/evidence/jobs", json={"submissions": SUBS}, headers=ASSISTANT).status_code == 403
    assert client.get("/evidence/jobs", headers=STUDENT).status_code == 403
    assert client.get("/evidence/jobs", headers=ASSISTANT).status_code == 403

def test_mentor_evidence_zip_intake_parity(client):
    good = _zip_b64({"StudentA.txt": "alpha beta gamma delta epsilon zeta eta theta",
                     "StudentB.txt": "alpha beta gamma delta epsilon zeta eta theta"})
    r = client.post("/evidence/jobs/zip", json={"zip_base64": good}, headers=MENTOR)
    assert r.status_code == 200, r.text
    assert client.post("/evidence/jobs/zip", json={"zip_base64": good}, headers=STUDENT).status_code == 403

def test_mentor_evidence_report_and_disposition_parity(client):
    job = client.post("/evidence/jobs", json={"submissions": SUBS}, headers=TEACHER).json()
    rep = client.get(f"/evidence/jobs/{job['job_id']}/report", headers=MENTOR)
    assert rep.status_code == 200, rep.text
    assert client.get(f"/evidence/jobs/{job['job_id']}/report", headers=STUDENT).status_code == 403
    assert client.get(f"/evidence/jobs/{job['job_id']}/report", headers=ASSISTANT).status_code == 403
    d = client.post(f"/evidence/jobs/{job['job_id']}/disposition",
                    json={"reviewer": "mentor-1", "disposition": "viva_recommended",
                          "note": "Reviewed by a mentor — parity check."}, headers=MENTOR)
    assert d.status_code == 200, d.text
    assert client.post(f"/evidence/jobs/{job['job_id']}/disposition",
                       json={"reviewer": "s-001", "disposition": "viva_recommended"},
                       headers=STUDENT).status_code == 403

# ---------- misconception lesson review ----------
def test_mentor_micro_lesson_review_parity(client):
    cid = client.get("/misconceptions", headers=MENTOR).json()["clusters"][0]["cluster_id"]
    lesson = client.post(f"/misconceptions/{cid}/micro-lesson", headers=MENTOR).json()
    out = client.patch(f"/misconceptions/lessons/{lesson['id']}",
                       json={"reviewer": "mentor-1", "disposition": "approved"}, headers=MENTOR)
    assert out.status_code == 200, out.text
    assert out.json()["status"] == "APPROVED"
    assert client.patch(f"/misconceptions/lessons/{lesson['id']}",
                        json={"reviewer": "s-001", "disposition": "approved"},
                        headers=STUDENT).status_code == 403

# ---------- swept gates: decisions, cohort launch, feedback, twin, digest ----------
def test_mentor_contract_decision_parity(client):
    cid = client.post("/demo/trigger/deadlock", headers=DEV).json()["contract"]["contract_id"]
    out = client.post(f"/contracts/{cid}/decision", json={"decision": "approve", "by": "mentor-1"}, headers=MENTOR)
    assert out.status_code == 200, out.text
    assert out.json()["status"] == "COMMITTED"
    cid2 = client.post("/demo/trigger/deadlock", headers=DEV).json()["contract"]["contract_id"]
    assert client.post(f"/contracts/{cid2}/decision", json={"decision": "approve", "by": "s-001"},
                       headers=STUDENT).status_code == 403

def test_mentor_cohort_launch_parity(client):
    cohorts = client.get("/cohorts", headers=MENTOR).json()
    assert cohorts, "seed must provide a cohort"
    out = client.post(f"/cohorts/{cohorts[0]['id']}/launch", headers=MENTOR)
    assert out.status_code == 200, out.text
    assert out.json()["status"] == "launched"
    assert client.post(f"/cohorts/{cohorts[0]['id']}/launch", headers=STUDENT).status_code == 403

def test_mentor_feedback_review_parity(client):
    f = client.post("/feedback", json={"text": "Receipts should be shorter",
                                       "submitter": "teacher-1", "role": "teacher"}, headers=TEACHER).json()
    out = client.post(f"/feedback/{f['feedback_id']}/review",
                      json={"reviewer": "mentor-1", "disposition": "accepted_for_next_version"}, headers=MENTOR)
    assert out.status_code == 200, out.text
    f2 = client.post("/feedback", json={"text": "Second note", "submitter": "teacher-1",
                                        "role": "teacher"}, headers=TEACHER).json()
    # not widened: assistant was never a feedback reviewer
    assert client.post(f"/feedback/{f2['feedback_id']}/review",
                       json={"reviewer": "assistant-1", "disposition": "accepted_for_next_version"},
                       headers=ASSISTANT).status_code == 403
    assert client.post(f"/feedback/{f2['feedback_id']}/review",
                       json={"reviewer": "s-001", "disposition": "accepted_for_next_version"},
                       headers=STUDENT).status_code == 403

def test_mentor_digital_twin_and_digest_parity(client):
    twin = client.post("/digital-twin/simulate", json={"deadline_shift_days": 3, "module": "CS201"}, headers=MENTOR)
    assert twin.status_code == 200, twin.text
    assert client.post("/digital-twin/simulate", json={"deadline_shift_days": 3, "module": "CS201"},
                       headers=STUDENT).status_code == 403
    assert client.get("/learning/digest", headers=MENTOR).status_code == 200
    assert client.get("/learning/digest", headers=TEACHER).status_code == 200
    assert client.get("/learning/digest", headers=STUDENT).status_code == 403

# ---------- already-parity surfaces stay parity (console probe re-verified) ----------
def test_mentor_existing_parity_unchanged(client):
    assert client.get("/students/at-risk", headers=MENTOR).status_code == 200
    assert client.get("/misconceptions", headers=MENTOR).status_code == 200
    assert client.get("/misconceptions/lessons", headers=MENTOR).status_code == 200
    assert client.get("/feedback", headers=MENTOR).status_code == 200
    # the mentor dashboard calls list_evidence internally — it must load whole now
    dash = client.get("/dashboard/mentor", headers=MENTOR)
    assert dash.status_code == 200, dash.text
    assert "evidence_jobs" in dash.json()["panels"]
