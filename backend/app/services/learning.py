"""Learning-loop digest (v1.6.0, Brain Level-Up #5).

One deterministic aggregation over REAL stored data — no LLM, no invented
numbers — answering "what has the system learned from humans lately?":

- appeals: totals, overturned vs upheld, overturn rate (Courtroom data);
- learning notes: the reviewed notes appeals attach to proposer agents,
  grouped by agent (informational only — never auto-applied, as always);
- feedback gate: submitted feedback counted by its review-gate status
  (unreviewed / reviewed) — the same feedback table POST /feedback writes;
- misconception lessons: micro-lesson drafts still pending teacher review
  vs approved (and rejected, for completeness).

An empty database returns zeros in every field; nothing here can crash on
missing data.
"""
from __future__ import annotations
from .. import db

def digest() -> dict:
    with db.conn() as c:
        appeal_rows = c.execute("SELECT outcome, learning_note, attached_to FROM appeals").fetchall()
        feedback_rows = c.execute("SELECT status, COUNT(*) AS n FROM feedback GROUP BY status").fetchall()
        lesson_rows = c.execute("SELECT status, COUNT(*) AS n FROM micro_lessons GROUP BY status").fetchall()

    total = len(appeal_rows)
    overturned = sum(1 for r in appeal_rows if r["outcome"] == "overturned")
    upheld = sum(1 for r in appeal_rows if r["outcome"] == "upheld")
    notes_by_agent: dict[str, int] = {}
    notes_total = 0
    for r in appeal_rows:
        if r["learning_note"]:
            notes_total += 1
            agent = r["attached_to"] or "unknown"
            notes_by_agent[agent] = notes_by_agent.get(agent, 0) + 1

    feedback = {r["status"]: r["n"] for r in feedback_rows}
    lessons = {r["status"]: r["n"] for r in lesson_rows}
    return {
        "appeals": {"total": total, "overturned": overturned, "upheld": upheld,
                    "overturn_rate": round(overturned / total, 3) if total else 0.0},
        "learning_notes": {"total": notes_total, "by_agent": notes_by_agent,
                           "policy": "Checked by a person, for information only — never applied to the agents on its own."},
        "feedback_gate": {"total": sum(feedback.values()), "by_status": feedback,
                          "unreviewed": feedback.get("unreviewed", 0),
                          "reviewed": feedback.get("reviewed", 0)},
        "misconception_lessons": {"total": sum(lessons.values()), "by_status": lessons,
                                  "pending_drafts": lessons.get("DRAFT", 0),
                                  "approved": lessons.get("APPROVED", 0),
                                  "rejected": lessons.get("REJECTED", 0)},
        "note": "Worked out only from stored appeals, feedback and short lessons. No AI wrote this, and nothing about the agents changes on its own because of it.",
    }
