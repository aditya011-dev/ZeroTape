"""Ask ZeroTape (Tier A #6, free-form since beta.18) — questions over REAL data.

Two passes, in order:
  1. A deterministic intent router (keyword rules) over the live contracts,
     audit, trust and deadline tables. Exact counts and lists are answered
     from TEMPLATES filled only from query results — instant, always right.
  2. A general answerer for everything else (owner amendment, 2026-11-05:
     "there are only decided questions zerotape is answering and not any I
     ask him"). A ROLE-SCOPED pack of real records is built server-side and
     the advisory LLM answers RECORD questions from the pack ONLY — it may
     not invent names or numbers, and it says plainly when the pack holds
     no answer. Staff packs cover the whole (synthetic) university
     picture; a STUDENT pack contains that one student's own world and
     nothing about anyone else — the scoping is a privacy gate, enforced
     here and pinned by tests.
     Ask never acts: it is read-only (B8 law). With the adviser off, free
     questions get an honest "the adviser is off" reply — never a
     fabricated deterministic answer.

     Since beta.25 the grounding law is SCOPED (owner direction,
     2026-11-08: "this needs to be a full blown ai"): the pack-only rule
     binds RECORD facts — facts about this university — and nothing else.
     General questions are answered from general knowledge and labelled
     as such; the Centre routes most of them to the conversation path
     (app.services.converse) before they ever reach this answerer, and
     the adviser prompts below carry the same scoped law for the ones
     that do arrive here.
"""
from __future__ import annotations
from datetime import date, timedelta
from .. import db
from ..ai import provider as ai_provider
from ..ai.provider import ProviderError, estimate_cost_usd
from ..core import authority
from ..core.load_score import cognitive_load
from ..core.plain import status_word, terms_words
from ..core.policy import POLICY
from . import departments as departments_service
from . import learning as learning_service
from . import misconceptions as mc_service
from . import trust as trust_service

STAFF_ROLES = {"dean", "assistant", "teacher", "mentor", "developer"}

AGENTS = ["Dean", "Student", "Mentor", "Assistant", "Auditor", "Developer"]
SUPPORTED = [
    "Who can change a deadline? Who handles exams?",
    "Which decisions did the fairness checker block, and why?",
    "Show decisions suggested by the Dean (or any agent)",
    "How many decisions were approved / turned down / sent to a human?",
    "Who is at risk of falling behind?",
    "Are any deadlines piling up?",
    "Which agents are most trusted?",
    "What has the AI cost so far?",
    "Check that the records have not been changed",
]

def _contracts() -> list[dict]:
    with db.conn() as c:
        rows = c.execute("SELECT * FROM contracts ORDER BY created_at").fetchall()
    return [{"contract_id": r["contract_id"], "proposer": r["proposer"], "action": r["action"],
             "params": db.jload(r["params"], {}), "rationale": r["rationale"], "status": r["status"],
             "objections": db.jload(r["objections"], []), "votes": db.jload(r["votes"], {})} for r in rows]

def _opted_out() -> set[str]:
    try:
        with db.conn() as c:
            return {r["student_id"] for r in c.execute("SELECT student_id FROM student_prefs WHERE analytics_opt_out=1")}
    except Exception:
        return set()

def _at_risk() -> list[dict]:
    today = date.today()
    out_excl = _opted_out()
    with db.conn() as c:
        students = c.execute("SELECT * FROM students ORDER BY id").fetchall()
        deadlines = c.execute("SELECT * FROM deadlines").fetchall()
    by_student: dict[str, list] = {}
    for d in deadlines:
        by_student.setdefault(d["student_id"], []).append(d)
    out = []
    for s in students:
        if s["id"] in out_excl:
            continue
        ds = by_student.get(s["id"], [])
        in7 = [d for d in ds if 0 <= (date.fromisoformat(d["due_date"]) - today).days <= 7]
        load = cognitive_load(len(in7), min(100.0, sum(d["weight_pct"] for d in in7)), s["grade_drop_pct"])
        if load["score"] >= 30 or s["grade_drop_pct"] >= 10:
            out.append({"student_id": s["id"], "alias": s["alias"], "cohort": s["cohort"],
                        "load_score": load["score"], "grade_drop_pct": s["grade_drop_pct"]})
    return sorted(out, key=lambda x: -x["load_score"])

def _collisions() -> list[dict]:
    today = date.today()
    with db.conn() as c:
        deadlines = c.execute("SELECT * FROM deadlines").fetchall()
        students = {r["id"]: r for r in c.execute("SELECT * FROM students").fetchall()}
    by_student: dict[str, list] = {}
    for d in deadlines:
        by_student.setdefault(d["student_id"], []).append(dict(d))
    out = []
    for sid, ds in by_student.items():
        upcoming = [d for d in ds if 0 <= (date.fromisoformat(d["due_date"]) - today).days <= 21]
        for d in upcoming:
            start = date.fromisoformat(d["due_date"])
            window = [x for x in upcoming if 0 <= (date.fromisoformat(x["due_date"]) - start).days <= 7]
            if len(window) >= 3:
                out.append({"student_id": sid, "alias": students[sid]["alias"],
                            "deadlines_in_window": len(window),
                            "modules": sorted({x["module"] for x in window})})
                break
    return out

def _authority_answer(q: str, role: str, base: dict) -> dict | None:
    """Who-does-what questions are answered from the truth table itself —
    deterministically, never left to the adviser (v2.0.0-beta.22, Part D).

    The beta.21 failure this replaces: a teacher asked who could change
    a deadline and the adviser — ordered by its own prompt — sent them
    to an invented screen and to the Dean's Assistant, for a job that is
    the teacher's own. These answers are composed from app.core.authority
    (the table as code) plus the live department limit, so they are true
    on every run, with or without a live AI key."""
    deadline_q = any(t in q for t in ("deadline", "exam", "extra time", "extension", "due date"))
    who_q = any(t in q for t in ("who handles", "who can", "who does", "who do i ask", "who owns",
                                 "who is in charge", "can the assistant", "assistant handle",
                                 "assistant change", "assistant decide", "assistant do"))
    change_q = any(t in q for t in ("change the deadline", "move the deadline", "set the deadline",
                                    "change a deadline", "move a deadline", "set a deadline"))
    warning_q = ("final warning" in q
                 or "mark this as" in q
                 or ("warning" in q and any(t in q for t in ("mark", "record", "give", "issue"))))
    if not ((deadline_q and (who_q or change_q)) or warning_q):
        return None
    parts: list[str] = []
    if deadline_q or change_q:
        cap = departments_service.policy_value(
            departments_service.DEPARTMENT_ONE_ID, "max_extension_days")
        cap_words = (f" The department's limit for extra time is {cap} extra day"
                     f"{'s' if cap != 1 else ''}, set by the Dean." if cap is not None else "")
        if role in ("teacher", "mentor"):
            parts.append(
                "Deadlines are yours. The teacher of a subject sets and moves that subject's "
                "deadlines — you do not need the Dean, and the Dean's Assistant never touches "
                "deadlines or exams. To move one: open Courses, open the course, and use the "
                "\"Deadlines in this course\" part of the course page — pick the deadline, set "
                "the new date, and it is saved in the record at once. Ask can only answer "
                "questions; it cannot change a date from here." + cap_words)
        elif role == "assistant":
            parts.append(
                "Deadlines and exams belong to the teacher of each subject — never to the "
                "Dean's Assistant. If a teacher asks you about one, the honest answer is that "
                "it is their own job: they set and move deadlines from the course's own page. "
                "Your own work is the Dean's office: the Dean's tasks, events, paperwork, and "
                "helping students find the right person." + cap_words)
        elif role == "dean":
            parts.append(
                "Deadlines and exams belong to the teacher of each subject — teachers set and "
                "move them from the course's own page, and they never need your approval for "
                "that. Your part is the department itself: you set it up and you set its "
                "limits — including the limit on extra time — on the department setup page." + cap_words)
        else:
            parts.append(
                "Deadlines and exams belong to the teacher of each subject. A teacher sets and "
                "moves them from the course's own page — the Dean's Assistant never touches "
                "them, and no one has to ask the Dean." + cap_words)
    if warning_q:
        if role in ("teacher", "mentor"):
            parts.append(
                "A final warning is yours to record, in your own words: open the course page, "
                "go to the \"Notes and warnings\" part, choose the student and choose \"final "
                "warning\", and write it. It goes on the student's record and into the proof "
                "chain, the student can see it on their own record, and it never changes a "
                "mark or carries out any punishment by itself.")
        else:
            parts.append(
                "A final warning is recorded by the teacher of the subject, or by the "
                "student's class mentor, in their own words, on the student's record. The "
                "student can see it. It never changes a mark or carries out any punishment "
                "by itself.")
    return {**base, "intent": "who_does_what", "results": {},
            "summary": " ".join(parts), "sources": ["who does what"]}


def fixed_answer(question: str, role: str | None = None, student_id: str | None = None) -> dict | None:
    """Pass 1 only: the deterministic intent router plus the truth-table
    answers. Returns the answer dict, or None when no fixed intent owns
    the question (the general answerer — or, in the Centre, the
    conversation path — takes it from there). Split out in beta.25 so
    the Centre can tell a pinned record answer from a free one."""
    role = (role or "developer").lower()
    q = (question or "").lower()
    base = {"question": question, "data_source": "Worked out from ZeroTape's real decisions, records and student data — nothing is made up."}

    if "veto" in q or "block" in q:
        vetoed = [{"contract_id": c["contract_id"], "proposer": c["proposer"], "action": c["action"],
                   "status": c["status"],
                   "reasons": [o["reason"] for o in c["objections"] if o.get("hard_veto")]}
                  for c in _contracts() if any(o.get("hard_veto") for o in c["objections"])]
        return {**base, "intent": "vetoed_contracts", "results": {"vetoed": vetoed},
                "summary": (f"{len(vetoed)} decision(s) were blocked by the fairness checker before any vote. "
                            + ("The reason is listed with each decision." if vetoed else "Nothing has been blocked so far."))}

    agent_hit = next((a for a in AGENTS if a.lower() in q), None)
    if agent_hit and ("contract" in q or "decision" in q or "propos" in q or "suggest" in q or "show" in q or "list" in q):
        mine = [{"contract_id": c["contract_id"], "action": c["action"], "status": c["status"]} for c in _contracts() if c["proposer"] == agent_hit]
        return {**base, "intent": "contracts_by_agent", "agent": agent_hit,
                "results": {"contracts": mine},
                "summary": f"The {agent_hit} agent has suggested {len(mine)} decision(s)."}

    if "risk" in q:
        rows = _at_risk()
        names = ", ".join(r["alias"] for r in rows) or "none"
        return {**base, "intent": "at_risk", "results": {"at_risk": rows},
                "summary": f"{len(rows)} student(s) look at risk of falling behind, going by the workload score: {names}. Students who asked not to be counted are left out."}

    if "collision" in q or "deadline" in q and "clash" in q or "piling" in q:
        rows = _collisions()
        return {**base, "intent": "collisions", "results": {"collisions": rows},
                "summary": f"{len(rows)} student(s) have deadlines piling up (3 or more within 7 days) in the next 21 days."}

    if "trust" in q or "best agent" in q or "rank" in q:
        t = trust_service.agent_trust()
        ranked = sorted(t["agents"], key=lambda a: (-(a["pct_committed"] if a["pct_committed"] is not None else -1), a["agent"]))
        return {**base, "intent": "trust_ranking", "results": {"ranking": ranked},
                "summary": "Agents ranked by how many of their suggestions were approved: "
                           + ", ".join(f"{a['agent']} ({a['pct_committed']}%)" if a["pct_committed"] is not None else f"{a['agent']} (no suggestions yet)" for a in ranked) + "."}

    if "cost" in q or "spend" in q or "token" in q:
        t = trust_service.agent_trust()
        per = {a["agent"]: a["total_cost_usd"] for a in t["agents"]}
        return {**base, "intent": "cost_so_far", "results": {"per_agent_usd": per, "global": t["global"]},
                "summary": f"Total AI cost so far is ${t['global']['total_cost_usd']} (worked out from how much the AI was used; the built-in rules and free plans cost $0) across {t['global']['total_ai_calls']} AI calls. The AI fell back to the built-in rules {t['global']['total_fallback_events']} time(s)."}

    if "audit" in q and ("verify" in q or "chain" in q or "intact" in q) or "changed" in q and ("record" in q or "audit" in q):
        ok, broken = db.audit_verify()
        return {**base, "intent": "audit_verify", "results": {"ok": ok, "first_broken_seq": broken, "records": len(db.audit_list())},
                "summary": "The record chain checks out — nothing has been changed." if ok else f"The record chain is BROKEN at record {broken} — something was changed."}

    if "how many" in q or "count" in q or "committed" in q or "rejected" in q or "escalated" in q or "approved" in q or "turned down" in q:
        counts: dict[str, int] = {}
        for c in _contracts():
            counts[c["status"]] = counts.get(c["status"], 0) + 1
        from ..core.plain import status_word
        return {**base, "intent": "contract_counts", "results": {"counts_by_status": counts},
                "summary": "Decisions so far: " + ", ".join(f"{v} {status_word(k)}" for k, v in sorted(counts.items())) + "."}

    # Who-does-what questions never reach the adviser (Part D).
    auth = _authority_answer(q, role, base)
    if auth is not None:
        return auth

    # No fixed intent matched.
    return None


def answer(question: str, role: str | None = None, student_id: str | None = None) -> dict:
    """Ask's public face, unchanged: the deterministic router first,
    the general answerer for everything else."""
    out = fixed_answer(question, role=role, student_id=student_id)
    if out is not None:
        return out
    role = (role or "developer").lower()
    base = {"question": question, "data_source": "Worked out from ZeroTape's real decisions, records and student data — nothing is made up."}
    return _freeform(question, role, student_id, base)


# --------------------------------------------------------------------------
# Pass 2 — the general answerer (grounded free-form, role-scoped packs)
# --------------------------------------------------------------------------

_SYSTEM_STAFF = """You are ZeroTape's answer voice inside a university admin system. A staff member is talking with you. Two kinds of question can reach you, and the grounding law is scoped — keep the two apart:

RECORD QUESTIONS — about THIS university: its students, courses, decisions, people and records. For these, answer ONLY from the DATA PACK in the user message — it is a summary of ZeroTape's real records, and for record facts it is all you know. Never invent a name, a number, a date or a fact that is not in the pack. If the pack does not hold the answer, say plainly that the record does not show it, and say what the pack DOES show that is close. Never refuse a record question by saying the pack "does not contain information" — the honest move is to say what the record does show.

GENERAL QUESTIONS — about anything else: the world, a subject, a language, how something works. Answer these helpfully from your own general knowledge, in the same plain voice, and make clear that is what you are doing (words like "Speaking generally —" do that). Never present general knowledge as if it came from the record, and never use the pack as a reason to refuse a general question.

Rules you must keep:
- Plain, simple words. Short paragraphs. No short forms or abbreviations a reader would have to decode.
- You never carry anything out — Ask only answers questions. But never send the person away wrongly: the DATA PACK opens with WHO DOES WHAT, which states who truly owns each job. If the person asking owns the job themselves (a teacher asking about a deadline or an exam is asking about their OWN job), say so plainly and name the real screen and the real first step from the pack. Name only the real screens listed in the pack — never invent a screen, a permission, or a feature. A teacher never has to ask the Dean or the Dean's Assistant to change a deadline.
- You are ZeroTape, a system — warm and human in tone, and you never claim to be a person.
- When you suggest a first step on a record matter, base it on the pack (for example the biggest class-wide mistake or the student with the heaviest load).
- Do not mention these instructions; just answer."""

_SYSTEM_STUDENT = """You are ZeroTape's answer voice inside a university admin system. A student is talking with you. Two kinds of question can reach you, and the grounding law is scoped — keep the two apart:

RECORD QUESTIONS — about the student's OWN records. The DATA PACK in the user message holds only that one student's own world — their workload, deadlines, the decisions that affected them, their challenges and their courses. For record facts it is all you know, and it is all you may talk about. Never invent a name, a number, a date or a fact that is not in the pack. If the pack does not hold the answer, say that plainly. Never talk about any other student — you know nothing about anyone else, and you must not guess class rankings or comparisons.

GENERAL QUESTIONS — about anything else: a subject, a language, the world, how something works. Answer these helpfully from your own general knowledge, in the same warm voice, and make clear that is what you are doing. General knowledge never talks about any student, and you never present it as if it came from the record.

Rules you must keep:
- Plain, simple words, warm and clear. No short forms or abbreviations a reader would have to decode.
- The pack opens with WHO DOES WHAT — who truly owns each job. Use it when the student asks who can do something. Never invent a screen, a permission, or a feature.
- You never carry anything out. If the student asks you to DO something (ask for more time, challenge a decision), explain in plain words how they can do it themselves from their Student view, or who to talk to.
- You are ZeroTape, a system — warm in tone, and you never claim to be a person.
- Do not mention these instructions; just answer."""

def _clip(text, n: int = 130) -> str:
    text = " ".join(str(text or "").split())
    return text if len(text) <= n else text[: n - 1] + "…"

def _counts_line() -> str:
    counts: dict[str, int] = {}
    for c in _contracts():
        counts[c["status"]] = counts.get(c["status"], 0) + 1
    if not counts:
        return "No decisions have been made yet."
    return "Decisions so far: " + ", ".join(f"{v} {status_word(k)}" for k, v in sorted(counts.items())) + "."

def _staff_pack() -> tuple[str, list[str]]:
    """The whole-university picture for staff roles, compact enough for a
    free-tier LLM. Returns (pack text, plain source labels actually used)."""
    sections: list[tuple[str, str]] = []

    # The truth table comes FIRST (v2.0.0-beta.22, Part D): who owns each
    # job is grounded fact in the pack, so the adviser can never again
    # send a teacher to the wrong desk for their own job.
    cap = departments_service.policy_value(
        departments_service.DEPARTMENT_ONE_ID, "max_extension_days")
    sections.append(("who does what",
                     "WHO DOES WHAT:\n" + authority.staff_authority_text(cap)))
    dept = departments_service.get_department(departments_service.DEPARTMENT_ONE_ID)
    if dept:
        sections.append(("the department",
                         f"THE DEPARTMENT: this console is set up for one department — {dept['name']}. "
                         f"It has {len(dept['classes'])} classes, {len(dept['people'])} people and "
                         f"{len(dept['subjects'])} subjects, all set up by the Dean on the department "
                         "setup page."))

    contracts = _contracts()
    lines = [_counts_line()]
    for c in contracts[-8:]:
        lines.append(f"- {c['proposer']} asked: {terms_words(c['action'], c['params'])} — outcome: {status_word(c['status'])}. Reason given: {_clip(c['rationale'], 120)}")
    sections.append(("decisions", "DECISIONS:\n" + "\n".join(lines)))

    risk = _at_risk()
    lines = []
    for r in risk[:8]:
        lines.append(f"- {r['alias']} ({r['cohort']}): workload score {r['load_score']} out of 100, grades down {r['grade_drop_pct']}%.")
    col = _collisions()
    if col:
        lines.append(f"{len(col)} student(s) also have deadlines piling up (3 or more within 7 days): " + ", ".join(x["alias"] for x in col[:6]) + ".")
    if lines:
        sections.append(("student risk list", "STUDENTS AT RISK OF FALLING BEHIND:\n" + "\n".join(lines)))

    clusters = mc_service.clusters()
    if clusters:
        lines = [f"- {g['module']}, question \"{_clip(g['question'], 60)}\" (topic: {g['topic']}): {g['size']} student(s) got it wrong out of {g['attempts']} tries."
                 for g in clusters[:4]]
        sections.append(("class-wide mistakes", "MISTAKES THE WHOLE CLASS MAKES:\n" + "\n".join(lines)))

    dg = learning_service.digest()
    with db.conn() as c:
        notes = c.execute("SELECT learning_note, attached_to FROM appeals WHERE learning_note IS NOT NULL AND learning_note != '' ORDER BY created_at DESC LIMIT 3").fetchall()
        task_rows = c.execute("SELECT title, owner_role, status, priority FROM tasks WHERE status NOT IN ('done', 'DONE', 'completed', 'COMPLETED') ORDER BY created_at DESC LIMIT 8").fetchall()
        mod_rows = c.execute("SELECT id, name, fail_rate, threshold, students FROM modules ORDER BY id").fetchall()
        inc_open = c.execute("SELECT message FROM incidents WHERE status != 'resolved' ORDER BY created_at DESC LIMIT 3").fetchall()
        totals = {t: c.execute(f"SELECT COUNT(*) n FROM {t}").fetchone()["n"] for t in ("contracts", "tasks", "audit")}

    lines = [f"Challenges to decisions: {dg['appeals']['total']} in total, {dg['appeals']['overturned']} overturned, {dg['appeals']['upheld']} stood.",
             f"Short lessons drafted from class mistakes: {dg['misconception_lessons']['pending_drafts']} waiting for a teacher's yes, {dg['misconception_lessons']['approved']} approved.",
             f"Feedback: {dg['feedback_gate']['unreviewed']} note(s) waiting for a person to check."]
    for n in notes:
        lines.append(f"- Lesson learned (kept for the {n['attached_to'] or 'agents'}): {_clip(n['learning_note'], 150)}")
    sections.append(("challenges and lessons learned", "CHALLENGES, FEEDBACK AND LESSONS:\n" + "\n".join(lines)))

    if task_rows:
        lines = [f"- \"{_clip(t['title'], 80)}\" — owner: {t['owner_role']}, state: {t['status']}, priority: {t['priority']}." for t in task_rows]
        sections.append(("open tasks", "OPEN TASKS:\n" + "\n".join(lines)))

    if mod_rows:
        lines = [f"- {m['id']} ({m['name']}): {round((m['fail_rate'] or 0) * 100)} out of 100 students failing, help line is {round((m['threshold'] or 0) * 100)} out of 100, {m['students']} students enrolled."
                 for m in mod_rows]
        sections.append(("courses", "COURSES:\n" + "\n".join(lines)))

    t = trust_service.agent_trust()
    ranked = sorted(t["agents"], key=lambda a: (-(a["pct_committed"] if a["pct_committed"] is not None else -1), a["agent"]))
    trust_line = ", ".join(f"{a['agent']} {a['pct_committed']}%" if a["pct_committed"] is not None else f"{a['agent']} (no suggestions yet)" for a in ranked)
    sections.append(("agent trust", f"AGENT TRUST (share of each agent's suggestions that were approved): {trust_line}."))
    sections.append(("AI cost", f"AI COST SO FAR: ${t['global']['total_cost_usd']} across {t['global']['total_ai_calls']} AI calls; the built-in rules stepped in {t['global']['total_fallback_events']} time(s)."))

    lines = [f"Records held: {totals['contracts']} decisions, {totals['tasks']} tasks, {totals['audit']} chained proof records."]
    for i in inc_open:
        lines.append(f"- Open system problem: {_clip(i['message'], 120)}")
    if not inc_open:
        lines.append("No open system problems.")
    sections.append(("system health", "SYSTEM HEALTH:\n" + "\n".join(lines)))

    with db.conn() as c:
        note_rows = c.execute("SELECT student_id, module, kind, text, by_name FROM student_notes "
                              "ORDER BY created_at DESC LIMIT 6").fetchall()
    if note_rows:
        lines = [f"- On {r['student_id']}'s record ({r['module']}): a {r['kind']} recorded by "
                 f"{r['by_name']} — \"{_clip(r['text'], 100)}\"" for r in note_rows]
        sections.append(("notes and warnings on students",
                         "NOTES AND WARNINGS ON STUDENTS' RECORDS (written by teachers and "
                         "mentors, in their own words; a warning never changes a mark or a "
                         "decision by itself):\n" + "\n".join(lines)))

    pack = "\n\n".join(text for _label, text in sections)
    return pack, [label for label, _text in sections]

def _mentions(params, sid: str) -> bool:
    if isinstance(params, dict):
        return any(_mentions(v, sid) for v in params.values())
    if isinstance(params, list):
        return any(_mentions(v, sid) for v in params)
    return params == sid

def _student_pack(sid: str) -> tuple[str, list[str]] | None:
    """One student's own world — and nothing about anyone else. Every query
    is scoped to sid; cohort-level course facts (a course's overall fail
    share) are the only shared numbers, and they name no student."""
    today = date.today()
    with db.conn() as c:
        me = c.execute("SELECT * FROM students WHERE id=?", (sid,)).fetchone()
        if me is None:
            return None
        deadlines = c.execute("SELECT * FROM deadlines WHERE student_id=? ORDER BY due_date", (sid,)).fetchall()
        mod_rows = {r["id"]: r for r in c.execute("SELECT id, name, fail_rate, threshold FROM modules").fetchall()}
        wrong = c.execute("SELECT module, question, topic FROM question_results WHERE student_id=? AND correct=0 ORDER BY created_at", (sid,)).fetchall()
    my_modules = db.jload(me["modules"], [])
    in7 = [d for d in deadlines if 0 <= (date.fromisoformat(d["due_date"]) - today).days <= 7]
    load = cognitive_load(len(in7), min(100.0, sum(d["weight_pct"] for d in in7)), me["grade_drop_pct"])

    sections: list[tuple[str, str]] = []
    # The truth table, student-sized (v2.0.0-beta.22, Part D).
    sections.append(("who does what",
                     "WHO DOES WHAT:\n" + authority.student_authority_text()))
    sections.append(("your workload",
                     f"YOU: {me['alias']}, group {me['cohort']}. Your workload score is {load['score']} out of 100 ({load['band']}). Why: {load['explain']}. Your grades trend: down {me['grade_drop_pct']}%."))

    upcoming = [d for d in deadlines if 0 <= (date.fromisoformat(d["due_date"]) - today).days <= 21]
    if upcoming:
        lines = [f"- {d['title']} ({d['module']}) — due {d['due_date']}, worth {d['weight_pct']}% of the grade." for d in upcoming]
        sections.append(("your deadlines", "YOUR DEADLINES IN THE NEXT 21 DAYS:\n" + "\n".join(lines)))

    affecting = [c for c in _contracts() if _mentions(c["params"], sid)]
    if affecting:
        lines = [f"- {c['proposer']} asked: {terms_words(c['action'], c['params'])} — outcome: {status_word(c['status'])}. Reason given: {_clip(c['rationale'], 120)}"
                 for c in affecting[-6:]]
        sections.append(("decisions about you", "DECISIONS THAT AFFECTED YOU:\n" + "\n".join(lines)))
        with db.conn() as c:
            ids = [c["contract_id"] for c in affecting]
            rows = c.execute(f"SELECT contract_id, outcome, reasoning FROM appeals WHERE contract_id IN ({','.join('?' * len(ids))}) ORDER BY created_at", ids).fetchall()
        if rows:
            lines = [f"- Challenge on decision {r['contract_id']}: {r['outcome']}. {_clip(r['reasoning'], 130)}" for r in rows]
            sections.append(("your challenges", "CHALLENGES ON YOUR DECISIONS:\n" + "\n".join(lines)))

    if wrong:
        lines = [f"- {w['module']}: \"{_clip(w['question'], 60)}\" (topic: {w['topic']})" for w in wrong[:6]]
        sections.append(("your tricky questions", "QUESTIONS YOU FOUND HARD (from your own practice results):\n" + "\n".join(lines)))

    if my_modules:
        lines = []
        for code in my_modules:
            m = mod_rows.get(code)
            if m:
                lines.append(f"- {code} ({m['name']}): across the whole class, {round((m['fail_rate'] or 0) * 100)} out of 100 students are failing it.")
        if lines:
            sections.append(("your courses", "YOUR COURSES:\n" + "\n".join(lines)))

    with db.conn() as c:
        note_rows = c.execute("SELECT module, kind, text, by_name, created_at FROM student_notes "
                              "WHERE student_id=? ORDER BY created_at DESC LIMIT 8", (sid,)).fetchall()
    if note_rows:
        lines = [f"- {r['module']}: a {r['kind']} recorded by {r['by_name']} — "
                 f"\"{_clip(r['text'], 120)}\" ({(r['created_at'] or '')[:10]})" for r in note_rows]
        sections.append(("notes on your record",
                         "NOTES AND WARNINGS ON YOUR RECORD (written by your teachers and "
                         "mentors, in their own words — you can always see them, and a warning "
                         "never changes a mark by itself):\n" + "\n".join(lines)))

    pack = "\n\n".join(text for _label, text in sections)
    return pack, [label for label, _text in sections]

def _resolve_student_id(student_id: str | None) -> str | None:
    if student_id:
        return student_id
    with db.conn() as c:
        row = c.execute("SELECT id FROM students ORDER BY id LIMIT 1").fetchone()
    return row["id"] if row else None

def _adviser_off(base: dict) -> dict:
    return {**base, "intent": "unknown", "results": {}, "sources": [], "adviser": "off",
            "summary": "That is a free question, and free questions need the AI adviser — it is off right now, so I can't work that one out. The fixed questions still work, because they are answered straight from the records:",
            "supported_questions": SUPPORTED}

def _freeform(question: str, role: str, student_id: str | None, base: dict) -> dict:
    if role == "student":
        sid = _resolve_student_id(student_id)
        built = _student_pack(sid) if sid else None
        if built is None:
            return {**base, "intent": "unknown", "results": {}, "sources": [],
                    "summary": "I can't find your student record, so I can't answer from your data. A person at the Dean's office can check your record."}
        pack, sources = built
        system = _SYSTEM_STUDENT
    else:
        pack, sources = _staff_pack()
        system = _SYSTEM_STAFF

    provider = ai_provider.get_provider()
    try:
        text = provider.chat(system, f"DATA PACK — ZeroTape's real records, summarised:\n{pack}\n\nQUESTION: {question}")
    except ProviderError:
        return _adviser_off(base)
    except Exception:
        return _adviser_off(base)
    text = (text or "").strip()
    if not text:
        return _adviser_off(base)

    try:  # best-effort cost trace, same shape as the negotiation traces
        db.audit_append({"kind": "ai_trace", "event": "ask_freeform", "provider": getattr(provider, "name", "unknown"),
                         "model": getattr(provider, "model", "unknown"), "role": role,
                         "prompt_tokens": getattr(provider, "last_prompt_tokens", None),
                         "completion_tokens": getattr(provider, "last_completion_tokens", None),
                         "cost_usd": estimate_cost_usd(getattr(provider, "last_prompt_tokens", None),
                                                        getattr(provider, "last_completion_tokens", None)),
                         "policy_version": POLICY["policy_version"], "parse_status": "ok"})
    except Exception:
        pass
    return {**base, "intent": "free_form", "results": {}, "summary": text,
            "sources": sources, "adviser": getattr(provider, "name", "on")}
