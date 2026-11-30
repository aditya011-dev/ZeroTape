"""Synthetic seed data — aliases only, no real people. Seeded on startup if
the students table is empty. Deadline dates are relative to seed day so the
collision radar always has a live next-21-days picture.

Dataset switch (2026-11-25): with ZT_DATASET=demo-class in the
environment at seed time, the demo class dataset (app/demo_seed.py —
the owner's York-batch Semester 1 class shape, generated demo data)
is planted instead. The default below is the dataset the test suite
pins; the switch is read once, here, at seed time only."""
from __future__ import annotations
import os, uuid
from datetime import date, timedelta
from . import db
from .services import evidence as ev

STUDENTS = [
    # id, alias, cohort, grade_drop_pct, modules
    ("s-001", "Student A", "BSc-2027-A", 12.0, ["CS201", "MA101"]),
    ("s-002", "Student B", "BSc-2027-A", 3.0,  ["CS201", "CS102"]),
    ("s-003", "Student C", "BSc-2027-B", 15.0, ["CS201", "CS205"]),
    ("s-004", "Student D", "BSc-2027-B", 8.0,  ["CS201", "MA101"]),
    ("s-005", "Student E", "BSc-2028-A", 1.0,  ["CS102", "MA101"]),
    ("s-006", "Student F", "BSc-2028-A", 18.0, ["CS205", "CS201"]),
    ("s-007", "Student G", "BSc-2028-B", 5.0,  ["CS102", "CS205"]),
    ("s-008", "Student H", "BSc-2028-B", 9.0,  ["MA101", "CS205"]),
]
MODULES = [
    ("CS201", "Data Structures", 0.34, 0.20, 180, "BSc-2027"),
    ("CS102", "Programming Fundamentals", 0.11, 0.20, 220, "BSc-2028"),
    ("CS205", "Databases", 0.18, 0.20, 150, "BSc-2027"),
    ("MA101", "Discrete Mathematics", 0.09, 0.20, 200, "all"),
]
# student -> [(offset_days, module, title, weight)]
DEADLINES = {
    "s-001": [(3, "CS201", "CS201 Assignment 3", 30), (5, "MA101", "MA101 Quiz", 20), (6, "CS201", "CS201 Lab Test", 25), (18, "MA101", "MA101 Assignment", 15)],
    "s-002": [(9, "CS201", "CS201 Assignment 3", 30), (20, "CS102", "CS102 Project", 40)],
    "s-003": [(2, "CS201", "CS201 Assignment 3", 30), (4, "CS205", "CS205 ERD Submission", 25), (5, "CS201", "CS201 Lab Test", 25), (14, "CS205", "CS205 Assignment", 20)],
    "s-004": [(11, "CS201", "CS201 Assignment 3", 30), (19, "MA101", "MA101 Assignment", 15)],
    "s-005": [(16, "CS102", "CS102 Project", 40)],
    "s-006": [(3, "CS205", "CS205 ERD Submission", 25), (4, "CS201", "CS201 Assignment 3", 30), (6, "CS205", "CS205 Assignment", 20)],
    "s-007": [(12, "CS102", "CS102 Project", 40), (21, "CS205", "CS205 Assignment", 20)],
    "s-008": [(8, "MA101", "MA101 Quiz", 20), (17, "CS205", "CS205 Assignment", 20)],
}
SAMPLE_CODE_A = "def solve(nums, target):\n    seen = {}\n    for i, x in enumerate(nums):\n        need = target - x\n        if need in seen:\n            return [seen[need], i]\n        seen[x] = i\n    return []\n"
SAMPLE_CODE_B = "def solve(nums, target):\n    seen = {}\n    for i, x in enumerate(nums):\n        need = target - x\n        if need in seen:\n            return [seen[need], i]\n        seen[x] = i\n    return []\n"
SAMPLE_CODE_C = "def solve(nums, target):\n    for i in range(len(nums)):\n        for j in range(i + 1, len(nums)):\n            if nums[i] + nums[j] == target:\n                return [i, j]\n    return [-1, -1]\n"
STARTER = "def solve(nums, target):\n    # TODO: implement two-sum\n    pass\n"

def seed_if_empty():
    db.init_db()
    with db.conn() as c:
        if c.execute("SELECT COUNT(*) n FROM students").fetchone()["n"]:
            return False
    if os.environ.get("ZT_DATASET") == "demo-class":
        from . import demo_seed
        return demo_seed.seed_demo_class()
    with db.conn() as c:
        c.executemany("INSERT INTO modules(id,name,fail_rate,threshold,students,cohort) VALUES(?,?,?,?,?,?)", MODULES)
        for sid, alias, cohort, drop, mods in STUDENTS:
            c.execute("INSERT INTO students(id,alias,cohort,grade_drop_pct,modules) VALUES(?,?,?,?,?)", (sid, alias, cohort, drop, db.jdump(mods)))
        today = date.today()
        n = 0
        for sid, items in DEADLINES.items():
            cohort = next(s[2] for s in STUDENTS if s[0] == sid)
            for off, mod, title, w in items:
                n += 1
                c.execute("INSERT INTO deadlines VALUES(?,?,?,?,?,?,?)",
                          (f"d-{n:03d}", sid, cohort, mod, title, (today + timedelta(days=off)).isoformat(), w))
        c.executemany("INSERT INTO cohorts VALUES(?,?,?,?,?,?,?,?)", [
            ("coh-1", "CS201", "Q7 — recursion base case", "Students omit the base case in recursive functions",
             db.jdump(["s-001", "s-003", "s-004"]), "open", None, None),
            ("coh-2", "CS102", "Q3 — loop bounds", "Off-by-one errors in loop bounds",
             db.jdump(["s-002", "s-005", "s-007"]), "open", None, None),
        ])
        # Misconception Miner 2.0: synthetic per-question results (aliases only).
        # (student, module, question, topic, correct) — clusters form on the wrong answers.
        qresults = [
            ("s-001", "CS201", "Q7 — recursion base case", "recursion base case", 0),
            ("s-003", "CS201", "Q7 — recursion base case", "recursion base case", 0),
            ("s-004", "CS201", "Q7 — recursion base case", "recursion base case", 0),
            ("s-006", "CS201", "Q7 — recursion base case", "recursion base case", 0),
            ("s-002", "CS201", "Q7 — recursion base case", "recursion base case", 1),
            ("s-005", "CS201", "Q7 — recursion base case", "recursion base case", 1),
            ("s-007", "CS201", "Q7 — recursion base case", "recursion base case", 1),
            ("s-008", "CS201", "Q7 — recursion base case", "recursion base case", 1),
            ("s-002", "CS102", "Q3 — loop bounds", "loop bounds", 0),
            ("s-005", "CS102", "Q3 — loop bounds", "loop bounds", 0),
            ("s-007", "CS102", "Q3 — loop bounds", "loop bounds", 0),
            ("s-001", "CS102", "Q3 — loop bounds", "loop bounds", 1),
            ("s-003", "CS102", "Q3 — loop bounds", "loop bounds", 1),
            ("s-004", "CS205", "Q5 — SQL joins", "sql join types", 0),
            ("s-003", "CS205", "Q5 — SQL joins", "sql join types", 0),
            ("s-006", "CS205", "Q5 — SQL joins", "sql join types", 0),
            ("s-008", "CS205", "Q5 — SQL joins", "sql join types", 0),
            ("s-001", "CS205", "Q5 — SQL joins", "sql join types", 1),
            ("s-002", "CS205", "Q5 — SQL joins", "sql join types", 1),
        ]
        for i, (sid, mod, q, topic, correct) in enumerate(qresults, 1):
            c.execute("INSERT INTO question_results VALUES(?,?,?,?,?,?,?)",
                      (f"qr-{i:03d}", sid, mod, q, topic, correct, db.now()))
        # Truth table (v2.0.0-beta.22): academic work belongs to teachers
        # and mentors. The Dean's Assistant's tasks are office work only —
        # the Dean's own tasks, events, paperwork, helping students find
        # the right person.
        for tid, title, typ, owner, status in [
            ("t-001", "Review the CS201 spike in students failing", "admin", "teacher", "InProgress"),
            ("t-002", "Book a mentor meeting for the students who are slipping", "support", "mentor", "Open"),
            ("t-003", "Prepare Dean briefing on CS205", "admin", "assistant", "Open"),
            ("t-004", "Parents' evening — room bookings and letters home", "event", "assistant", "Open"),
            ("t-005", "File the term's paperwork with the university office", "paperwork", "assistant", "Open"),
            ("t-006", "Welcome desk — send students who come for help to the right person", "support", "assistant", "Open"),
        ]:
            c.execute("INSERT INTO tasks VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                      (tid, title, typ, owner, status, "high", None, None, db.jdump({}), db.now(), db.now()))
        c.execute("INSERT INTO feedback VALUES(?,?,?,?,?,?,?,?,?,?)",
                  ("f-001", None, "teacher-1", "teacher", "Extension approvals for labs should mention the lab test clash.",
                   "workflow", "unreviewed", None, 0, db.now()))
    # sample evidence job (computed, starter excluded)
    subs = [{"student_alias": "Student A", "kind": "code", "content": SAMPLE_CODE_A, "is_starter": False},
            {"student_alias": "Student B", "kind": "code", "content": SAMPLE_CODE_B, "is_starter": False},
            {"student_alias": "Student C", "kind": "code", "content": SAMPLE_CODE_C, "is_starter": False},
            {"student_alias": "template", "kind": "code", "content": STARTER, "is_starter": True}]
    result = ev.compare(subs)
    with db.conn() as c:
        c.execute("INSERT INTO evidence_jobs VALUES(?,?,?,?,?,?,?)",
                  ("ev-seed-1", "teacher-1", db.jdump(subs), db.jdump(result), "open", None, db.now()))
    db.audit_append({"kind": "seed", "text": "Synthetic seed data loaded (8 students, 4 modules, deadlines, cohorts, evidence job)"})
    # Department Setup (Part C): the seeded world becomes Department 1.
    from .services import departments as _dept
    _dept.ensure_seed_department()
    return True
