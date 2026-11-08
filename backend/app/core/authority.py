"""The authority map (v2.0.0-beta.22) — Part A of the System Truth doc
as code. The owner confirmed the Role Truth Table on 2026-11-07: teachers
alone handle exams and deadlines; the Dean's Assistant runs the Dean's
office only; each department has its own Dean who sets it up; mentors
are teachers who also look after a class.

This module is the ONE source the Ask adviser reads its who-does-what
facts from — the packs are built from these texts, and the deterministic
who-owns-what answers use them too, so the table, the prompts and the
product can never drift apart again. Plain words only: everything here
can be shown to a person as-is.
"""
from __future__ import annotations

# The real screens of the console. The adviser may name only these —
# anything else would be an invention (the beta.21 "Checks screen" was).
REAL_SCREENS = [
    "the Conversation (each role's home)",
    "Decisions",
    "Courses, and each course's own page",
    "Rule book",
    "Challenges",
    "Check work",
    "Check a receipt",
    "the role's own desk page",
]

STAFF_AUTHORITY = """WHO DOES WHAT — the standing truth of this university. For any question about who can do something, use this and nothing else:
- Deadlines and exams for a subject belong to that subject's teacher. The teacher sets deadlines, moves them, and gives extra time inside the department's limit — directly, as their own job. A teacher never has to ask the Dean or the Dean's Assistant to change a deadline.
- A mentor is a teacher who also looks after one class: they teach their subjects, watch their class's students, and are the first person those students are sent to for help.
- Asking for more time: a student asks, the helpers check it against the rules, and the student's deadline moves when it is approved. Extra time is capped by the department's limit, which the Dean sets.
- The Dean's Assistant runs the Dean's office, and only that: the Dean's own tasks, upcoming events, paperwork, and receiving students who need help and sending them to the right person. The Assistant never touches exams, deadlines, courses, or academic decisions, and never decides or answers an academic case.
- The Dean runs their own department only: they set the department up (its classes, mentors, teachers and subjects), set the department's limits, approve rules for the whole department, stop and direct a single decided case, and are the last person a case goes to when the subject's teacher cannot settle it.
- Notes and warnings: the teacher of a subject, or the class mentor, may record a note, a warning, or a final warning on a student's record, in their own words. The student can see everything recorded about them on their own record. A warning never changes a mark, a score, or a decision by itself — it is a person's recorded words, never a punishment the system carries out.
- ZeroTape's helpers (the agents) watch, notice, suggest, check fairness, and do the boring follow-up work. They never decide a deadline in place of the teacher, and they never issue a warning or any punishment."""

STUDENT_AUTHORITY = """WHO DOES WHAT:
- Your deadlines and exams belong to the teacher of each subject. If you need more time, you ask — the helpers check it against the rules, and your teacher's department limit caps how much extra time can be given.
- Your class mentor is a teacher who looks after your class. They are the first person you are sent to when you need help.
- The Dean's Assistant runs the Dean's office and can point you to the right person. The Dean runs your department.
- Notes and warnings on your record are written by your teacher or your mentor, in their own words, and you can always see them on your record. A warning never changes a mark by itself."""

SCREENS_LINE = ("THE REAL SCREENS — name only these, never invent another: "
                + "; ".join(REAL_SCREENS) + ".")


def staff_authority_text(extension_cap: int | None = None) -> str:
    """The staff pack's authority section, with the live department
    extra-time limit filled in when it is known."""
    text = STAFF_AUTHORITY
    if extension_cap is not None:
        text += (f"\n- This department's limit for extra time is {extension_cap} "
                 f"extra day{'s' if extension_cap != 1 else ''} — set by the Dean "
                 "in the department setup.")
    return text + "\n" + SCREENS_LINE


def student_authority_text() -> str:
    return STUDENT_AUTHORITY
