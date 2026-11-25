#!/usr/bin/env python3
"""ZeroTape.ai — build the demo class database (2026-11-25).

Plants the demo class dataset (app/demo_seed.py — the owner's
York-batch Semester 1 class shape: 30 students, five subjects, the
named people of his world in their seats) into a database file of
your choosing, and prints the roster summary plus how to run the
console on it. The dataset is generated demo data — invented marks,
invented classmates — with the two real names the owner ordered in
(Aditya Sharma, Pranjay Gurung). It never touches the default seed
database.

Usage:  python3 run_demo_class.py [--db /path/to/demo-class.db]
Then:   ZT_DB_PATH=/path/to/demo-class.db python3 -m uvicorn app.main:app --port 8000
"""
import os, sys

_db = None
if "--db" in sys.argv:
    _db = sys.argv[sys.argv.index("--db") + 1]
else:
    _db = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                       "demo-class.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_db + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _db
os.environ["ZT_DATASET"] = "demo-class"
os.environ["ZT_AI_PROVIDER"] = "local"

from app import db, seed  # noqa: E402
from app.services import departments as dept_service  # noqa: E402


def main():
    db.reset_db(); seed.seed_if_empty()
    with db.conn() as c:
        students = c.execute("SELECT COUNT(*) n FROM students").fetchone()["n"]
        modules = c.execute("SELECT id, fail_rate FROM modules "
                            "ORDER BY id").fetchall()
        people = c.execute("SELECT name, role FROM people "
                           "ORDER BY role, id").fetchall()
        deadlines = c.execute("SELECT COUNT(*) n FROM deadlines").fetchone()["n"]
    print("=" * 68)
    print("  ZeroTape DEMO CLASS — York 2+2, Semester 1 (generated demo data)")
    print("=" * 68)
    print(f"  Students: {students} · deadlines: {deadlines}")
    print("  Subjects (fail rate computed from the generated marks):")
    for m in modules:
        print(f"    {m['id']:<4} {m['fail_rate']}")
    print("  People:")
    for p in people:
        print(f"    {p['role']:<10} {p['name']}")
    print(f"\n  Database: {_db}")
    print("  Run the console on it:")
    print(f"    ZT_DB_PATH={_db} python3 -m uvicorn app.main:app --port 8000")
    print("=" * 68)


if __name__ == "__main__":
    main()
