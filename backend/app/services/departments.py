"""Department Setup (v2.0.0-beta.22 — Part C, first honest version).

A university is many departments and each department has its own Dean.
A Dean does not inherit a hardcoded world: they set up THEIR department
— name, classes, people, subjects, ceilings — and the queues, rules,
Ask and escalations scope to it. This module holds the additive model
(departments / classes / people / subject_teachers / department_policy),
the one-time import of the seeded world as Department 1, and the
lookups the rest of the system now resolves through it ("the teacher of
CS201" is a lookup, not a guess):

- teacher_of(module)          -> the subject's teacher (a people row)
- escalation_owner(params)    -> who an unsettled case waits on: the
                                 subject's teacher first, the class
                                 mentor for a student's case, then the
                                 department's Dean (register R7)
- effective_limit_for(...)    -> policy layering: global floor, then
                                 the department's ceiling, then a
                                 teacher's own working rule (tightest
                                 wins for the extra-days limit)
"""
from __future__ import annotations
import re
from .. import db

DEPARTMENT_ONE_ID = "dept-1"
DEPARTMENT_ONE_NAME = "Centre for Global Education — Computer Science"

# The ceilings a Dean may set for their department (Part C layering).
CEILING_KEYS = ("max_extension_days", "ta_budget_cap", "ta_max_weeks")
CEILING_WORDS = {
    "max_extension_days": "the biggest amount of extra time a teacher may give on their own, in days",
    "ta_budget_cap": "the most teaching assistants for one subject in a term",
    "ta_max_weeks": "the most weeks a teaching assistant may stay",
}


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")


# ---------------------------------------------------------------- seed

def ensure_seed_department() -> bool:
    """Import the seeded world as Department 1, once. Idempotent: does
    nothing when a department already exists (or when there are no
    students to import yet). The demo story is unchanged — it just
    gains an address: classes from the student cohort strings, named
    people for the Dean, the Assistant, the class mentors and each
    subject's teacher, and the department's starting ceilings."""
    with db.conn() as c:
        if c.execute("SELECT COUNT(*) n FROM departments").fetchone()["n"]:
            return False
        students = c.execute("SELECT * FROM students ORDER BY id").fetchall()
        if not students:
            return False
        c.execute("INSERT INTO departments VALUES(?,?,?,?)",
                  (DEPARTMENT_ONE_ID, DEPARTMENT_ONE_NAME, "dean", db.now()))
        # People: the Dean, the Assistant, one mentor per class year,
        # one teacher per subject.
        c.execute("INSERT INTO people(id,name,role,department_id) VALUES(?,?,?,?)",
                  ("dean-1", "The Dean", "dean", DEPARTMENT_ONE_ID))
        c.execute("INSERT INTO people(id,name,role,department_id) VALUES(?,?,?,?)",
                  ("assistant-1", "The Dean's Assistant", "assistant", DEPARTMENT_ONE_ID))
        cohorts = sorted({s["cohort"] for s in students})
        mentor_by_year: dict[str, str] = {}
        for cohort in cohorts:
            year = cohort.split("-")[1] if "-" in cohort else cohort
            mid = f"mentor-{year}"
            if mid not in mentor_by_year.values():
                c.execute("INSERT OR IGNORE INTO people(id,name,role,department_id) VALUES(?,?,?,?)",
                          (mid, f"Mentor of the {year} classes", "mentor", DEPARTMENT_ONE_ID))
            mentor_by_year[cohort] = mid
            c.execute("INSERT INTO classes VALUES(?,?,?,?,?)",
                      (f"class-{_slug(cohort)}", DEPARTMENT_ONE_ID,
                       f"York 2+2 — {cohort}", "York 2+2", mid))
        for s in students:
            c.execute("UPDATE students SET class_id=? WHERE id=?",
                      (f"class-{_slug(s['cohort'])}", s["id"]))
        modules = c.execute("SELECT * FROM modules ORDER BY id").fetchall()
        for m in modules:
            tid = f"teacher-{_slug(m['id'])}"
            c.execute("INSERT OR IGNORE INTO people(id,name,role,department_id) VALUES(?,?,?,?)",
                      (tid, f"Teacher of {m['id']}", "teacher", DEPARTMENT_ONE_ID))
            c.execute("INSERT OR IGNORE INTO subject_teachers VALUES(?,?)", (m["id"], tid))
            year = "2028" if "2028" in (m["cohort"] or "") else "2027"
            mentor_name = f"Mentor of the {year} classes"
            c.execute("UPDATE modules SET department_id=?, teacher=?, mentor=? WHERE id=?",
                      (DEPARTMENT_ONE_ID, f"Teacher of {m['id']}", mentor_name, m["id"]))
        for key, value in (("max_extension_days", 7), ("ta_budget_cap", 1), ("ta_max_weeks", 6)):
            c.execute("INSERT OR REPLACE INTO department_policy VALUES(?,?,?)",
                      (DEPARTMENT_ONE_ID, key, db.jdump(value)))
    db.audit_append({"kind": "department_setup", "department_id": DEPARTMENT_ONE_ID,
                     "text": f"The starting data was set up as one department: {DEPARTMENT_ONE_NAME}"})
    return True


# ---------------------------------------------------------------- reads

def _person(r) -> dict | None:
    if r is None:
        return None
    return {"id": r["id"], "name": r["name"], "role": r["role"],
            "department_id": r["department_id"],
            "email": r["email"] if "email" in r.keys() else None}


def list_departments() -> list[dict]:
    with db.conn() as c:
        rows = c.execute("SELECT * FROM departments ORDER BY created_at, id").fetchall()
        counts = {}
        for r in rows:
            counts[r["id"]] = {
                "classes": c.execute("SELECT COUNT(*) n FROM classes WHERE department_id=?", (r["id"],)).fetchone()["n"],
                "people": c.execute("SELECT COUNT(*) n FROM people WHERE department_id=?", (r["id"],)).fetchone()["n"],
                "subjects": c.execute("SELECT COUNT(*) n FROM modules WHERE department_id=?", (r["id"],)).fetchone()["n"],
            }
    return [{"id": r["id"], "name": r["name"], "created_by": r["created_by"],
             "created_at": r["created_at"], **counts[r["id"]]} for r in rows]


def ceilings(department_id: str) -> dict:
    with db.conn() as c:
        rows = c.execute("SELECT key, value FROM department_policy WHERE department_id=?",
                         (department_id,)).fetchall()
    return {r["key"]: db.jload(r["value"], None) for r in rows}


def get_department(department_id: str) -> dict | None:
    with db.conn() as c:
        d = c.execute("SELECT * FROM departments WHERE id=?", (department_id,)).fetchone()
        if not d:
            return None
        people = {r["id"]: _person(r) for r in
                  c.execute("SELECT * FROM people WHERE department_id=? ORDER BY role, name", (department_id,)).fetchall()}
        class_rows = c.execute("SELECT * FROM classes WHERE department_id=? ORDER BY name", (department_id,)).fetchall()
        mod_rows = c.execute("SELECT * FROM modules WHERE department_id=? ORDER BY id", (department_id,)).fetchall()
        teacher_rows = c.execute("SELECT * FROM subject_teachers").fetchall()
    teachers_by_module: dict[str, list[str]] = {}
    for t in teacher_rows:
        teachers_by_module.setdefault(t["module_id"], []).append(t["person_id"])
    classes = []
    for r in class_rows:
        mentor = people.get(r["mentor_id"])
        with db.conn() as c:
            n_students = c.execute("SELECT COUNT(*) n FROM students WHERE class_id=?", (r["id"],)).fetchone()["n"]
        classes.append({"id": r["id"], "name": r["name"], "pathway": r["pathway"],
                        "mentor_id": r["mentor_id"],
                        "mentor": mentor["name"] if mentor else None,
                        "students": n_students})
    subjects = [{"id": m["id"], "name": m["name"], "cohort": m["cohort"],
                 "teacher_ids": teachers_by_module.get(m["id"], []),
                 "teachers": [people[p]["name"] for p in teachers_by_module.get(m["id"], []) if p in people],
                 "mentor": m["mentor"]}
                for m in mod_rows]
    return {"id": d["id"], "name": d["name"], "created_by": d["created_by"],
            "created_at": d["created_at"], "classes": classes,
            "people": list(people.values()), "subjects": subjects,
            "ceilings": ceilings(department_id)}


def department_of_module(module_id: str | None) -> str | None:
    if not module_id:
        return None
    with db.conn() as c:
        r = c.execute("SELECT department_id FROM modules WHERE id=?", (module_id,)).fetchone()
    return (r["department_id"] if r else None) or DEPARTMENT_ONE_ID


def teacher_of(module_id: str | None) -> dict | None:
    """The named teacher of a subject — a lookup in subject_teachers."""
    if not module_id:
        return None
    with db.conn() as c:
        r = c.execute("SELECT p.* FROM subject_teachers st JOIN people p ON p.id = st.person_id "
                      "WHERE st.module_id=? ORDER BY p.id LIMIT 1", (module_id,)).fetchone()
    return _person(r)


def mentor_for_student(student_id: str | None) -> dict | None:
    if not student_id:
        return None
    with db.conn() as c:
        r = c.execute("SELECT p.* FROM students s JOIN classes cl ON cl.id = s.class_id "
                      "JOIN people p ON p.id = cl.mentor_id WHERE s.id=?", (student_id,)).fetchone()
    return _person(r)


def dean_of(department_id: str | None) -> dict | None:
    with db.conn() as c:
        r = c.execute("SELECT * FROM people WHERE role='dean' AND department_id=? ORDER BY id LIMIT 1",
                      (department_id or DEPARTMENT_ONE_ID,)).fetchone()
    return _person(r)


def escalation_owner(params: dict | None) -> dict:
    """Who an unsettled (escalated) case waits on (register R7): the
    subject's teacher first; for a student's own case, their class
    mentor; then the department's Dean. Returns the role, the person's
    name, and the plain words a receipt can carry."""
    params = params or {}
    module = params.get("module")
    teacher = teacher_of(module)
    if teacher:
        return {"role": "teacher", "name": teacher["name"],
                "words": f"the teacher of {module}"}
    mentor = mentor_for_student(params.get("student"))
    if mentor:
        return {"role": "mentor", "name": mentor["name"], "words": "their class mentor"}
    dean = dean_of(department_of_module(module))
    return {"role": "dean", "name": (dean or {}).get("name", "The Dean"),
            "words": "the Dean of the department"}


# ---------------------------------------------------------------- policy

def policy_value(department_id: str | None, key: str):
    if not department_id:
        return None
    with db.conn() as c:
        r = c.execute("SELECT value FROM department_policy WHERE department_id=? AND key=?",
                      (department_id, key)).fetchone()
    return db.jload(r["value"], None) if r else None


def teacher_extension_cap(module_id: str | None):
    """A teacher's own working rule for one subject (register R5): the
    newest live-at-once extra-days limit a teacher set for their own
    subject. Read straight from rule_proposals — the overlay the live
    policy reads, so the rule genuinely bites in negotiations."""
    if not module_id:
        return None
    with db.conn() as c:
        rows = c.execute("SELECT mapped_rule FROM rule_proposals WHERE scope='own' AND module=? "
                         "AND status='active-by-teacher' AND mapped_rule IS NOT NULL "
                         "ORDER BY created_at DESC, rowid DESC", (module_id,)).fetchall()
    for r in rows:
        mapped = db.jload(r["mapped_rule"], {}) or {}
        if "max_extension_days" in mapped:
            return mapped["max_extension_days"]
    return None


def effective_limit_for(key: str, module_id: str | None, fallback):
    """Policy layering for one limit, tightest applicable layer wins
    over the global floor: the department's ceiling (the Dean's) sits
    over the built-in policy, and a teacher's own working rule for
    their subject may only tighten the extra-days limit further."""
    cap = fallback
    dept_value = policy_value(department_of_module(module_id), key)
    if dept_value is not None:
        cap = dept_value
    if key == "max_extension_days":
        teacher_cap = teacher_extension_cap(module_id)
        if teacher_cap is not None:
            cap = min(cap, teacher_cap)
    return cap
