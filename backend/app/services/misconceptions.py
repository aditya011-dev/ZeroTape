"""Misconception Miner 2.0 (Tier B #8).

Clusters students by the EXACT question/topic they failed (from the
synthetic question_results table) and ranks the clusters. For a cluster,
a 5-minute micro-lesson is AUTO-DRAFTED from deterministic templates over
the question-bank data (3 key points, a worked example, a 3-question
check) and stored as DRAFT. A teacher approves/edits it through the same
review pattern as feedback (PATCH with reviewer + disposition). Drafts
change nothing for students until approved.
"""
from __future__ import annotations
import hashlib, uuid
from .. import db

# Deterministic question bank: topic -> teaching material + check questions.
QUESTION_BANK = {
    "recursion base case": {
        "key_points": [
            "Every recursive function needs a base case that stops the recursion — without it, the calls never end.",
            "The base case handles the smallest input directly (for example, an empty list or n == 0).",
            "Each recursive call must move the input closer to the base case, or the base case is never reached.",
        ],
        "worked_example": ("Counting down: countdown(3) -> prints 3, then calls countdown(2), countdown(1), "
                           "countdown(0). The base case 'if n == 0: return' is what stops the chain. "
                           "Delete that line and the function calls itself forever (stack overflow)."),
        "check": [
            {"q": "What happens if a recursive function has no base case?", "answer": "It recurses until the call stack overflows."},
            {"q": "In factorial(n), what is the base case and its value?", "answer": "n == 0 (or n == 1), returning 1."},
            {"q": "True or false: the recursive call must always use a smaller/simpler input.", "answer": "True — otherwise the base case is never reached."},
        ],
    },
    "loop bounds": {
        "key_points": [
            "range(n) produces 0..n-1 — the stop value is excluded. Most off-by-one errors start here.",
            "When indexing a list of length n, valid indexes are 0..n-1; index n is out of range.",
            "Decide first whether a loop should run n or n-1 times, then write the bound to match that decision.",
        ],
        "worked_example": ("Print every element of items = ['a','b','c'] with indexes: for i in range(len(items)) "
                           "gives i = 0,1,2 — correct. range(len(items)+1) adds i = 3 and items[3] raises IndexError."),
        "check": [
            {"q": "range(5) produces which values?", "answer": "0, 1, 2, 3, 4."},
            {"q": "A list has 10 elements. What is the last valid index?", "answer": "9."},
            {"q": "for i in range(1, len(a)) — how many iterations for len(a) == 4?", "answer": "3 (i = 1, 2, 3)."},
        ],
    },
    "sql join types": {
        "key_points": [
            "INNER JOIN keeps only rows that match on both sides; unmatched rows disappear.",
            "LEFT JOIN keeps every left-side row, filling NULLs where the right side has no match.",
            "If row counts explode after a join, the join key is probably not unique on one side (many-to-many fan-out).",
        ],
        "worked_example": ("students LEFT JOIN submissions ON students.id = submissions.student_id lists every "
                           "student, including those who submitted nothing (NULL submission columns). "
                           "The same query with INNER JOIN silently drops the non-submitters."),
        "check": [
            {"q": "Which join keeps students who have submitted nothing?", "answer": "LEFT JOIN (with students on the left)."},
            {"q": "INNER JOIN drops which rows?", "answer": "Rows with no match on the other side."},
            {"q": "A join returns far more rows than either table. Likely cause?", "answer": "The join key matches many rows on both sides (fan-out)."},
        ],
    },
}
_GENERIC = {
    "key_points": [
        "Name the exact step where the common answer goes wrong, in one sentence.",
        "Contrast the correct rule with the tempting wrong rule side by side.",
        "Practise on the smallest possible example before the general case.",
    ],
    "worked_example": "Work the smallest example by hand, line by line, showing where the common mistake changes the result.",
    "check": [
        {"q": "State the rule this question tests, in your own words.", "answer": "(Teacher marks against the topic definition.)"},
        {"q": "Where exactly does the common wrong answer diverge?", "answer": "(Teacher marks the identified step.)"},
        {"q": "Solve the smallest example of this type.", "answer": "(Teacher verifies the worked result.)"},
    ],
}

def cluster_id(module: str, question: str) -> str:
    return "mc-" + hashlib.sha1(f"{module}|{question}".encode()).hexdigest()[:6]

def clusters() -> list[dict]:
    with db.conn() as c:
        rows = c.execute("SELECT * FROM question_results").fetchall()
    groups: dict[tuple, dict] = {}
    for r in rows:
        key = (r["module"], r["question"])
        g = groups.setdefault(key, {"cluster_id": cluster_id(*key), "module": r["module"], "question": r["question"],
                                    "topic": r["topic"], "students_wrong": [], "attempts": 0, "wrong": 0})
        g["attempts"] += 1
        if not r["correct"]:
            g["wrong"] += 1
            g["students_wrong"].append(r["student_id"])
    out = []
    for g in groups.values():
        if g["wrong"] == 0:
            continue
        g["students_wrong"] = sorted(set(g["students_wrong"]))
        g["fail_rate"] = round(g["wrong"] / g["attempts"], 3) if g["attempts"] else 0.0
        g["size"] = len(g["students_wrong"])
        out.append(g)
    return sorted(out, key=lambda g: (-g["size"], -g["fail_rate"], g["cluster_id"]))

def get_cluster(cid: str) -> dict | None:
    return next((g for g in clusters() if g["cluster_id"] == cid), None)

def draft_lesson(cluster: dict, created_by: str = "mentor-agent") -> dict:
    bank = QUESTION_BANK.get(cluster["topic"], _GENERIC)
    lid = f"ml-{uuid.uuid4().hex[:6]}"
    lesson = {"id": lid, "cluster_id": cluster["cluster_id"], "module": cluster["module"],
              "question": cluster["question"],
              "title": f"5-minute fix: {cluster['topic']} ({cluster['module']})",
              "key_points": bank["key_points"], "worked_example": bank["worked_example"],
              "check_questions": bank["check"], "status": "DRAFT", "created_by": created_by,
              "review": None, "created_at": db.now(),
              "audience": cluster["students_wrong"],
              "note": "Auto-drafted from the question bank by template. A teacher must approve (PATCH) before this is used with students."}
    with db.conn() as c:
        c.execute("INSERT INTO micro_lessons VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                  (lid, cluster["cluster_id"], cluster["module"], cluster["question"], lesson["title"],
                   db.jdump(lesson["key_points"]), lesson["worked_example"], db.jdump(lesson["check_questions"]),
                   "DRAFT", created_by, None, lesson["created_at"]))
    db.audit_append({"kind": "micro_lesson_drafted", "lesson_id": lid, "cluster_id": cluster["cluster_id"],
                     "students": cluster["students_wrong"]})
    return lesson

def _lesson_dict(r) -> dict:
    return {"id": r["id"], "cluster_id": r["cluster_id"], "module": r["module"], "question": r["question"],
            "title": r["title"], "key_points": db.jload(r["key_points"], []),
            "worked_example": r["worked_example"], "check_questions": db.jload(r["check_questions"], []),
            "status": r["status"], "created_by": r["created_by"], "review": db.jload(r["review"], None),
            "created_at": r["created_at"]}

def list_lessons() -> list[dict]:
    with db.conn() as c:
        rows = c.execute("SELECT * FROM micro_lessons ORDER BY created_at").fetchall()
    return [_lesson_dict(r) for r in rows]

def review_lesson(lesson_id: str, reviewer: str, disposition: str, edits: dict | None = None) -> dict | None:
    """Teacher review, mirroring the feedback review flow. disposition:
    'approved' | 'approved_with_edits' (edits may replace title/key_points/
    worked_example/check_questions) | 'rejected'."""
    with db.conn() as c:
        r = c.execute("SELECT * FROM micro_lessons WHERE id=?", (lesson_id,)).fetchone()
        if not r:
            return None
        status = "APPROVED" if disposition.startswith("approved") else "REJECTED" if disposition == "rejected" else r["status"]
        review = {"reviewer": reviewer, "disposition": disposition, "ts": db.now(),
                  "note": "Approval is a human teaching decision; the draft alone never reaches students."}
        title, kp, we, cq = r["title"], r["key_points"], r["worked_example"], r["check_questions"]
        if edits and status == "APPROVED":
            title = edits.get("title", title)
            kp = db.jdump(edits.get("key_points", db.jload(kp, [])))
            we = edits.get("worked_example", we)
            cq = db.jdump(edits.get("check_questions", db.jload(cq, [])))
        c.execute("UPDATE micro_lessons SET status=?, review=?, title=?, key_points=?, worked_example=?, check_questions=? WHERE id=?",
                  (status, db.jdump(review), title, kp, we, cq, lesson_id))
        r = c.execute("SELECT * FROM micro_lessons WHERE id=?", (lesson_id,)).fetchone()
    db.audit_append({"kind": "micro_lesson_reviewed", "lesson_id": lesson_id, **review})
    return _lesson_dict(r)
