"""Audit chain concurrency tests (beta.17): parallel audit_append calls
must serialise instead of colliding on audit.seq (UNIQUE constraint) or
failing with "database is locked". Isolated temp DB (env set BEFORE app
import) — same hermetic pattern as the other suites."""
import os, tempfile, threading
_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_audit_concurrency.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"  # hermetic: a developer .env (e.g. groq) must never leak into tests

from app import db

THREADS = 8
APPENDS_PER_THREAD = 15


def test_audit_append_parallel_no_collisions_no_gaps():
    # Re-pin: db_path() reads the env dynamically and sibling test modules
    # point it at their own temp DBs at import time.
    os.environ["ZT_DB_PATH"] = _TMP
    db.reset_db()  # empty audit chain: seq must come out as exactly 1..N

    total = THREADS * APPENDS_PER_THREAD
    barrier = threading.Barrier(THREADS)
    errors: list[Exception] = []
    results: list[dict] = []
    lock = threading.Lock()

    def worker(tid: int):
        try:
            barrier.wait(timeout=30)  # release every thread at once: maximum contention
            for i in range(APPENDS_PER_THREAD):
                rec = db.audit_append({"kind": "concurrency_probe", "thread": tid, "i": i})
                with lock:
                    results.append(rec)
        except Exception as e:  # collected, then asserted empty below
            with lock:
                errors.append(e)

    threads = [threading.Thread(target=worker, args=(t,)) for t in range(THREADS)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=120)

    assert not any(t.is_alive() for t in threads), "a worker thread hung"
    assert errors == [], f"parallel audit_append raised: {errors!r}"
    assert len(results) == total
    assert {r["seq"] for r in results} == set(range(1, total + 1))  # no gaps, no duplicates

    records = db.audit_list()
    assert [r["seq"] for r in records] == list(range(1, total + 1))
    assert db.audit_verify() == (True, None)  # hash chain intact end to end


def test_audit_append_return_shape_unchanged():
    os.environ["ZT_DB_PATH"] = _TMP
    db.reset_db()
    rec = db.audit_append({"kind": "shape_probe"})
    assert set(rec) == {"seq", "prev_hash", "hash", "payload"}
    assert rec["seq"] == 1 and rec["payload"] == {"kind": "shape_probe"}
    rec2 = db.audit_append({"kind": "shape_probe_2"})
    assert rec2["seq"] == 2 and rec2["prev_hash"] == rec["hash"]
    assert db.audit_verify() == (True, None)
