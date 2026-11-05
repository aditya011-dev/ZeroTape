"""Evidence disposition contract (beta.18 fix #3) — pins the exact request
shape the console's "Save my decision" button sends: { reviewer,
disposition, note }. The console used to post { decided_by, disposition,
reason } and every save bounced off the backend as a 422; this test keeps
the frontend/backend contract from drifting apart again, and pins the
422 body shape (a list of { loc, msg } objects) that the API client now
turns into plain words instead of "[object Object]".
Hermetic: own temp DB, provider pinned local (same pattern as the suite).
"""
import os, tempfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_evidence_disposition.db")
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
STUDENT = {"X-ZT-Role": "student"}

SUBS = [
    {"student_alias": "Student A", "kind": "text", "content": "the quick brown fox jumps over the lazy dog near the river bank today", "is_starter": False},
    {"student_alias": "Student B", "kind": "text", "content": "the quick brown fox jumps over the lazy dog near the river bank today", "is_starter": False},
    {"student_alias": "Student C", "kind": "text", "content": "quantum entanglement enables correlations between distant particles in surprising ways entirely", "is_starter": False},
]


@pytest.fixture()
def client():
    db.reset_db(); seed.seed_if_empty()
    with TestClient(app) as c:
        yield c


def _job(client, headers=TEACHER):
    r = client.post("/evidence/jobs", json={"submissions": SUBS}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["job_id"]


def test_disposition_accepts_the_frontend_shape_and_records_it(client):
    jid = _job(client)
    # Exactly what the fixed console posts — reviewer is the signed-in role.
    r = client.post(f"/evidence/jobs/{jid}/disposition",
                    json={"reviewer": "teacher", "disposition": "pass", "note": "nothing similar"},
                    headers=TEACHER)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["job_id"] == jid
    assert out["disposition"]["disposition"] == "pass"
    assert out["disposition"]["reviewer"] == "teacher"
    assert out["disposition"]["note"] == "nothing similar"
    # Recorded: the report shows it and the job leaves the "open" state.
    report = client.get(f"/evidence/jobs/{jid}/report", headers=TEACHER).json()
    assert report["status"] == "disposition_recorded"
    assert report["disposition"]["disposition"] == "pass"
    assert report["disposition"]["note"] == "nothing similar"
    row = [j for j in client.get("/evidence/jobs", headers=TEACHER).json() if j["job_id"] == jid][0]
    assert row["status"] == "disposition_recorded"
    assert row["disposition"]["reviewer"] == "teacher"


def test_disposition_note_is_optional_and_mentor_has_parity(client):
    jid = _job(client, headers=MENTOR)
    r = client.post(f"/evidence/jobs/{jid}/disposition",
                    json={"reviewer": "mentor", "disposition": "hold a short viva"},
                    headers=MENTOR)
    assert r.status_code == 200, r.text
    assert r.json()["disposition"]["note"] == ""


def test_the_old_frontend_shape_is_a_validation_error(client):
    # { decided_by, disposition, reason } — the shape the console used to
    # send — must 422, and the error body must be the list-of-objects shape
    # the API client formats as "reviewer: field required", never a string
    # the UI can only render as [object Object].
    jid = _job(client)
    r = client.post(f"/evidence/jobs/{jid}/disposition",
                    json={"decided_by": "teacher", "disposition": "pass", "reason": "nothing similar"},
                    headers=TEACHER)
    assert r.status_code == 422, r.text
    detail = r.json()["detail"]
    assert isinstance(detail, list) and detail
    fields = {".".join(str(p) for p in e["loc"]) for e in detail}
    assert any("reviewer" in f for f in fields)
    assert all(e.get("msg") for e in detail)


def test_disposition_missing_decision_is_a_validation_error(client):
    jid = _job(client)
    r = client.post(f"/evidence/jobs/{jid}/disposition",
                    json={"reviewer": "teacher"}, headers=TEACHER)
    assert r.status_code == 422, r.text


def test_disposition_role_gate_and_unknown_job(client):
    jid = _job(client)
    assert client.post(f"/evidence/jobs/{jid}/disposition",
                       json={"reviewer": "student", "disposition": "pass"},
                       headers=STUDENT).status_code == 403
    assert client.post("/evidence/jobs/ev-nope99/disposition",
                       json={"reviewer": "teacher", "disposition": "pass"},
                       headers=TEACHER).status_code == 404
