"""The demo class dataset (owner-specified, 2026-11-25).

The owner's own class shape — his York-batch Semester 1 at Chitkara —
as generated demo data: 30 students (28 generated classmates plus
Aditya Sharma and Pranjay Gurung, the two real names the owner
explicitly ordered in), five subjects, a realistic spread of marks,
and the people of his world in their seats: Dean Harpreet Kaur
(Centre for Global Education), Dr Preeti Sharma (Source Code
Management), Dr Priya Sadana (Python — and the class mentor;
mentors are teachers in this system), generated demo teachers for
the other subjects, and a generated Dean's Assistant.

This is DEMO data, labelled as such: the marks are invented, the
classmates are invented, and it exists so the console, the briefing,
the check intent and the Brain Lab's twin have a real-shaped class
to work on until the owner's actual class data lands (which will
replace it the same way, as a local data pack).

Selected by environment: ZT_DATASET=demo-class at seed time (see
app/seed.py). The default seed — the one the test suite pins — is
untouched. Generation is deterministic (one seeded random stream),
so the dataset is identical on every build: same roster, same marks,
same fail rates, which are COMPUTED from the generated marks, never
asserted separately.
"""
from __future__ import annotations
import random
from datetime import date, timedelta

from . import db
from .services import evidence as ev

DEPARTMENT_ID = "dept-1"
DEPARTMENT_NAME = "Centre for Global Education — York 2+2"
CLASS_ID = "class-york-sem1"
CLASS_NAME = "York 2+2 — Semester 1"
COHORT = "York-2027"

# code, name, teacher person id, teacher name, credits, hard topic
SUBJECTS = [
    ("SCM", "Source Code Management", "teacher-1-scm", "Dr Preeti Sharma", 3,
     "rebasing"),
    ("EVS", "Environmental Studies", "teacher-2-evs", "Dr Vikram Sethi", 2,
     "water pollution"),
    ("PY", "Python", "teacher-py", "Dr Priya Sadana", 4,
     "loops and conditionals"),
    ("DCA", "Maths (DCA)", "teacher-3-dca", "Dr Neha Gupta", 4,
     "logic and proofs"),
    ("PHY", "Physics", "teacher-4-phy", "Dr Arjun Mehta", 3,
     "Newton's laws"),
]
TOPICS = {
    "SCM": ["branching and merging", "rebasing", "commit history",
            "remote workflows"],
    "EVS": ["water pollution", "air quality indices", "waste management",
            "climate policy"],
    "PY": ["loops and conditionals", "functions", "lists and dictionaries",
           "file handling"],
    "DCA": ["sets and relations", "logic and proofs", "graph theory",
            "combinatorics"],
    "PHY": ["kinematics", "Newton's laws", "work and energy",
            "rotational motion"],
}
MENTOR_ID = "teacher-py"            # Dr Priya Sadana — Python teacher
MENTOR_NAME = "Dr Priya Sadana"     # and the class mentor
DEAN_NAME = "Harpreet Kaur"
ASSISTANT_NAME = "Anjali Mehta"     # generated demo persona

GENERATED_NAMES = [
    "Aarav Kapoor", "Ananya Iyer", "Rohan Malhotra", "Sneha Reddy",
    "Kabir Anand", "Ishita Bose", "Arjun Menon", "Meera Joshi",
    "Vikram Chauhan", "Tara Bhatt", "Nikhil Rao", "Riya Verma",
    "Aditi Kulkarni", "Sahil Qureshi", "Dev Patel", "Kavya Pillai",
    "Manav Gupta", "Tanvi Desai", "Yash Thakur", "Zara Sheikh",
    "Harsh Vardhan", "Naina Sethi", "Rahul Yadav", "Simran Gill",
    "Kunal Bansal", "Aisha Rahman", "Varun Shetty", "Diya Nambiar",
]
# The struggling band's weak subjects — where each of the eight is
# below the 50% failing line. SCM collects the most (7 of 30 below
# the line there), so exactly one course sits past its fail-rate
# threshold and the briefing / check material is real.
WEAK_SETS = [
    {"SCM"}, {"SCM", "PY"}, {"SCM"}, {"PY"},
    {"SCM", "DCA"}, {"SCM", "EVS"}, {"SCM", "PHY"}, {"PY", "SCM"},
]
# Aditya's and Pranjay's demo marks (percent per subject) — the
# owner's own specification: his in the upper-middle band, his
# teammate's middle-to-good. Demo numbers, not real marks.
FIXED_MARKS = {
    "s-001": {"SCM": 80, "EVS": 70, "PY": 85, "DCA": 65, "PHY": 75},
    "s-002": {"SCM": 65, "EVS": 55, "PY": 75, "DCA": 60, "PHY": 70},
}
QUESTIONS_PER_SUBJECT = 20

# (subject, offset days from seed day, title, weight %) — one day
# carries two subjects (SCM + PY at +6) so the clash material exists.
ASSESSMENTS = [
    ("SCM", 6, "SCM Practical File Submission", 20),
    ("PY", 6, "Python Lab Assignment", 30),
    ("EVS", 10, "EVS Case Study Draft", 20),
    ("DCA", 13, "Maths (DCA) Problem Set", 25),
    ("SCM", 16, "SCM Unit Test", 25),
    ("PHY", 19, "Physics Lab Report", 20),
    ("PY", 20, "Python Project Milestone", 25),
    ("DCA", 21, "Maths (DCA) Unit Test", 20),
]


def _roster(rng: random.Random) -> list[dict]:
    pool = [f"2610994{n:03d}" for n in range(1, 100)
            if f"2610994{n:03d}" not in ("2610994033", "2610994058")]
    rng.shuffle(pool)
    students = [
        {"id": "s-001", "name": "Aditya Sharma", "roll": "2610994033",
         "band": "middle"},
        {"id": "s-002", "name": "Pranjay Gurung", "roll": "2610994058",
         "band": "middle"},
    ]
    for i, name in enumerate(GENERATED_NAMES):
        band = "strong" if i < 6 else "middle" if i < 20 else "struggling"
        students.append({"id": f"s-{i + 3:03d}", "name": name,
                         "roll": pool[i], "band": band})
    return students


def _marks_for(rng: random.Random, student: dict,
               weak: set[str]) -> dict[str, int]:
    """Percent per subject for one student, by band. Fixed rows for
    the two named students; generated rows keep the band promises:
    strong 75–95, middle 50–75 everywhere, struggling below 50 in
    their weak subjects (and only ever there or on a random dip)."""
    if student["id"] in FIXED_MARKS:
        return dict(FIXED_MARKS[student["id"]])
    out = {}
    for code, *_rest in SUBJECTS:
        if student["band"] == "strong":
            out[code] = rng.choice([75, 80, 85, 90, 95])
        elif student["band"] == "middle":
            out[code] = rng.choice([50, 55, 60, 65, 70, 75])
        else:  # struggling
            if code in weak:
                out[code] = rng.choice([30, 35, 40, 45])
            elif rng.random() < 0.25:
                out[code] = rng.choice([40, 45])
            else:
                out[code] = rng.choice([50, 55, 60, 65])
    return out


def seed_demo_class() -> bool:
    """Plant the demo class into an EMPTY database (seed_if_empty
    has already checked). Mirrors app/seed.py's shape: modules,
    students, deadlines, per-question results the marks machinery
    reads, the department with its named people, office tasks, one
    feedback note, one sample evidence job."""
    rng = random.Random(20261125)
    students = _roster(rng)
    weak_by_id = {}
    struggling = [s for s in students if s["band"] == "struggling"]
    for s, weak in zip(struggling, WEAK_SETS):
        weak_by_id[s["id"]] = weak
    marks = {s["id"]: _marks_for(rng, s, weak_by_id.get(s["id"], set()))
             for s in students}
    module_codes = [c for c, *_ in SUBJECTS]
    below = {code: sum(1 for s in students if marks[s["id"]][code] < 50)
             for code in module_codes}
    today = date.today()

    with db.conn() as c:
        # --- subjects, with fail rates computed from the marks ---
        for code, name, tid, tname, credits, _hard in SUBJECTS:
            c.execute(
                "INSERT INTO modules(id,name,fail_rate,threshold,students,"
                "cohort,credits,semester,teacher,mentor,description,"
                "department_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                (code, name, round(below[code] / len(students), 3), 0.20,
                 len(students), COHORT, credits, "Semester 1", tname,
                 MENTOR_NAME,
                 f"{name} — Semester 1 of the York 2+2 batch.",
                 DEPARTMENT_ID))
        # --- students ---
        for s in students:
            pcts = marks[s["id"]].values()
            avg = sum(pcts) / len(pcts)
            drop = (round(max(0.0, min(24.0, (72 - avg) * 0.55)), 1)
                    if s["id"] not in FIXED_MARKS else
                    6.0 if s["id"] == "s-001" else 9.0)
            c.execute(
                "INSERT INTO students(id,alias,cohort,grade_drop_pct,modules,"
                "class_id,roll_no) VALUES(?,?,?,?,?,?,?)",
                (s["id"], s["name"], COHORT, drop, db.jdump(module_codes),
                 CLASS_ID, s["roll"]))
        # --- deadlines: every assessment, for every student ---
        n = 0
        for code, off, title, w in ASSESSMENTS:
            for s in students:
                n += 1
                c.execute(
                    "INSERT INTO deadlines(id,student_id,cohort,module,title,"
                    "due_date,weight_pct) VALUES(?,?,?,?,?,?,?)",
                    (f"d-demo-{n:03d}", s["id"], COHORT, code, title,
                     (today + timedelta(days=off)).isoformat(), w))
        # --- per-question results: the marks, question by question ---
        qn = 0
        wrong_on_hard: dict[str, list[str]] = {}
        for code, _name, _tid, _tname, _cr, hard in SUBJECTS:
            topics = TOPICS[code]
            questions = [(f"Q{i + 1} — {topics[i // 5]}", topics[i // 5])
                         for i in range(QUESTIONS_PER_SUBJECT)]
            for s in students:
                pct = marks[s["id"]][code]
                wrong_n = QUESTIONS_PER_SUBJECT - pct // 5
                # Wrong answers cluster on the hard topic first — the
                # misconception miner's material, honestly generated.
                order = sorted(
                    range(QUESTIONS_PER_SUBJECT),
                    key=lambda i: (questions[i][1] != hard, rng.random()))
                wrong = set(order[:wrong_n])
                for i, (q, topic) in enumerate(questions):
                    qn += 1
                    correct = 0 if i in wrong else 1
                    if not correct and topic == hard:
                        wrong_on_hard.setdefault(code, []).append(s["id"])
                    c.execute(
                        "INSERT INTO question_results(id,student_id,module,"
                        "question,topic,correct,created_at) "
                        "VALUES(?,?,?,?,?,?,?)",
                        (f"qr-demo-{qn:04d}", s["id"], code, q, topic,
                         correct, db.now()))
        # --- misconception clusters, from the generated wrongs ---
        for j, (code, _n, _t, _tn, _cr, hard) in enumerate(SUBJECTS, 1):
            ids = sorted(set(wrong_on_hard.get(code, [])))
            heavy = [sid for sid in ids
                     if wrong_on_hard[code].count(sid) >= 3]
            if len(heavy) >= 3:
                c.execute(
                    "INSERT INTO cohorts VALUES(?,?,?,?,?,?,?,?)",
                    (f"coh-demo-{j}", code, f"Q — {hard}",
                     f"Students struggle with {hard} in {code}",
                     db.jdump(heavy), "open", None, None))
        # --- the department and its named people ---
        c.execute("INSERT INTO departments VALUES(?,?,?,?)",
                  (DEPARTMENT_ID, DEPARTMENT_NAME, "dean", db.now()))
        people = [("dean-1", DEAN_NAME, "dean"),
                  ("assistant-1", ASSISTANT_NAME, "assistant"),
                  (MENTOR_ID, MENTOR_NAME, "mentor")]
        people += [(tid, tname, "teacher")
                   for _c, _n, tid, tname, _cr, _h in SUBJECTS
                   if tid != MENTOR_ID]
        for pid, pname, prole in people:
            c.execute("INSERT INTO people(id,name,role,department_id) "
                      "VALUES(?,?,?,?)", (pid, pname, prole, DEPARTMENT_ID))
        c.execute("INSERT INTO classes VALUES(?,?,?,?,?)",
                  (CLASS_ID, DEPARTMENT_ID, CLASS_NAME, "York 2+2",
                   MENTOR_ID))
        for code, _n, tid, _t, _cr, _h in SUBJECTS:
            c.execute("INSERT OR IGNORE INTO subject_teachers VALUES(?,?)",
                      (code, tid))
        for key, value in (("max_extension_days", 7), ("ta_budget_cap", 1),
                           ("ta_max_weeks", 6)):
            c.execute("INSERT OR REPLACE INTO department_policy VALUES(?,?,?)",
                      (DEPARTMENT_ID, key, db.jdump(value)))
        # --- tasks + one feedback note (truth-table shaped) ---
        for tid, title, typ, owner, status in [
            ("t-demo-1",
             f"Review the SCM marks — {below['SCM']} students are below "
             "the pass line", "admin", "teacher", "InProgress"),
            ("t-demo-2", "Book a mentor meeting for the students who are "
             "slipping", "support", "mentor", "Triaged"),
            ("t-demo-3", "Prepare the Dean's briefing on the Semester 1 "
             "class", "admin", "assistant", "New"),
            ("t-demo-4", "Parents' evening — room bookings and letters "
             "home", "event", "assistant", "New"),
        ]:
            c.execute("INSERT INTO tasks VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                      (tid, title, typ, owner, status, "high", None, None,
                       db.jdump({}), db.now(), db.now()))
        c.execute("INSERT INTO feedback VALUES(?,?,?,?,?,?,?,?,?,?)",
                  ("f-demo-1", None, "teacher-1-scm", "teacher",
                   "The SCM practical file and the Python lab land on the "
                   "same day — the class will feel that clash.",
                   "workflow", "unreviewed", None, 0, db.now()))
    # --- one sample evidence job, as the classic seed carries ---
    from .seed import SAMPLE_CODE_A, SAMPLE_CODE_B, SAMPLE_CODE_C, STARTER
    subs = [{"student_alias": students[2]["name"], "kind": "code",
             "content": SAMPLE_CODE_A, "is_starter": False},
            {"student_alias": students[3]["name"], "kind": "code",
             "content": SAMPLE_CODE_B, "is_starter": False},
            {"student_alias": students[4]["name"], "kind": "code",
             "content": SAMPLE_CODE_C, "is_starter": False},
            {"student_alias": "template", "kind": "code",
             "content": STARTER, "is_starter": True}]
    result = ev.compare(subs)
    with db.conn() as c:
        c.execute("INSERT INTO evidence_jobs VALUES(?,?,?,?,?,?,?)",
                  ("ev-demo-1", "teacher-1-scm", db.jdump(subs),
                   db.jdump(result), "open", None, db.now()))
    db.audit_append({"kind": "seed",
                     "text": "Demo class dataset loaded (30 students, "
                             "5 subjects — York 2+2 Semester 1; generated "
                             "demo data)"})
    return True
