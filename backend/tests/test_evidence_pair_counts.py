"""Evidence pair summary counts (beta.18 fix #4) — the queue LIST headline
used to derive its flagged count from a `pairs_detail` field the list
serializer never sent, so a job whose pair crossed the line still read
"none crossed the line" in the list. The counts are now computed at job
creation, persisted on the job row with the comparison result, and served
by GET /evidence/jobs: pairs_checked (pairs the engine actually compared)
and pairs_flagged (pairs that crossed the line). Rows stored before the
summary existed must still list truthfully: flagged falls back to the
stored pairs list (which only ever holds flagged pairs) and checked is
None (unknown — never invented).
Hermetic: own temp DB, provider pinned local (same pattern as the suite).
"""
import base64, io, os, tempfile, zipfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_evidence_pair_counts.db")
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

SUBS_ONE_IDENTICAL_PAIR = [
    {"student_alias": "Student A", "kind": "text", "content": "the quick brown fox jumps over the lazy dog near the river bank today", "is_starter": False},
    {"student_alias": "Student B", "kind": "text", "content": "the quick brown fox jumps over the lazy dog near the river bank today", "is_starter": False},
    {"student_alias": "Student C", "kind": "text", "content": "quantum entanglement enables correlations between distant particles in surprising ways entirely", "is_starter": False},
]

SUBS_ALL_DIFFERENT = [
    {"student_alias": "Student A", "kind": "text", "content": "the quick brown fox jumps over the lazy dog near the river bank today", "is_starter": False},
    {"student_alias": "Student B", "kind": "text", "content": "quantum entanglement enables correlations between distant particles in surprising ways entirely", "is_starter": False},
    {"student_alias": "Student C", "kind": "text", "content": "photosynthesis converts sunlight water and carbon dioxide into oxygen and glucose inside leaves", "is_starter": False},
]

CODE_SAME = (
    "def total_marks(marks):\n"
    "    total = 0\n"
    "    for mark in marks:\n"
    "        total = total + mark\n"
    "    return total\n"
)
CODE_DIFFERENT = (
    "import math\n"
    "def circle_area(radius):\n"
    "    return math.pi * radius * radius\n"
    "print(circle_area(3))\n"
)


@pytest.fixture()
def client():
    db.reset_db(); seed.seed_if_empty()
    with TestClient(app) as c:
        yield c


def _row(client, jid):
    rows = client.get("/evidence/jobs", headers=TEACHER).json()
    return [j for j in rows if j["job_id"] == jid][0]


def test_identical_pair_is_flagged_in_the_list(client):
    r = client.post("/evidence/jobs", json={"submissions": SUBS_ONE_IDENTICAL_PAIR}, headers=TEACHER)
    assert r.status_code == 200, r.text
    # The creation response carries the summary too (additive).
    assert r.json()["pairs_checked"] == 3
    assert r.json()["pairs_flagged"] == 1
    row = _row(client, r.json()["job_id"])
    assert row["pairs_checked"] == 3
    assert row["pairs_flagged"] >= 1


def test_dissimilar_work_flags_nothing_in_the_list(client):
    r = client.post("/evidence/jobs", json={"submissions": SUBS_ALL_DIFFERENT}, headers=TEACHER)
    assert r.status_code == 200, r.text
    row = _row(client, r.json()["job_id"])
    assert row["pairs_checked"] == 3
    assert row["pairs_flagged"] == 0


def test_zip_created_job_carries_the_counts_too(client):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("asha.py", CODE_SAME)
        zf.writestr("bikram.py", CODE_SAME)
        zf.writestr("charu.py", CODE_DIFFERENT)
    r = client.post("/evidence/jobs/zip",
                    json={"zip_base64": base64.b64encode(buf.getvalue()).decode(), "created_by": "teacher"},
                    headers=TEACHER)
    assert r.status_code == 200, r.text
    row = _row(client, r.json()["job_id"])
    assert row["pairs_checked"] == 3
    assert row["pairs_flagged"] >= 1


def test_legacy_row_without_summary_still_lists_truthfully(client):
    # A row stored before the summary existed: the stored result JSON has a
    # pairs list (flagged pairs only, as always) but no count keys. The list
    # must not crash, must not hide the flagged pair, and must not invent a
    # checked count.
    legacy_result = {"pairs": [{"a": "Student A", "b": "Student B", "kind": "text",
                                "text_similarity": 0.91, "review_priority": "high"}],
                     "inventory": []}
    with db.conn() as c:
        c.execute("INSERT INTO evidence_jobs VALUES(?,?,?,?,?,?,?)",
                  ("ev-legacy-1", "teacher-1", db.jdump([]), db.jdump(legacy_result), "open", None, db.now()))
    row = _row(client, "ev-legacy-1")
    assert row["pairs_flagged"] == 1
    assert row["pairs_checked"] is None
