"""beta.49 — the record-answering sweep. The owner's live test
(2026-12-09, Teacher seat, demo class) produced two deflections:

- "how many are failing in my subject , whats the percentage and
  actual number" → "Decisions so far: ." (a generic count intent
  grabbed the question; the record holds seven of thirty under
  the pass mark in SCM);
- "who is scoring maximum right now" → the general-knowledge
  path ("That detail is not in ZeroTape's record yet…"), though
  the record holds the marks.

His standing instruction the same morning: the examples are
SYMPTOMS, not the scope — cross-verify every aspect of the
surface and fix it. So this module is the sweep itself, kept
permanent: every record-question family the Centre can be asked,
tried with multiple human paraphrases (casual wording, typos,
word-order changes, seat-relative "my subject / my class"
phrasings), for every seat, on BOTH /centre and /ask, against
the demo class. The failure classes found and fixed at the
class level (routing precedence, signal design, answer
builders — not instance patches):

- a counting word stealing a marks question (the whole
  failing-count family had no owner; the decision-count branch
  now owns only decision-world questions, and an empty count is
  a plain sentence, never "Decisions so far: .");
- fall-through to general knowledge for a record fact (top
  scorer, student standing, pass mark / rules in force, jobs,
  checking results, per-student marks for staff);
- a course named by its NAME ("physics", "python", "maths")
  resolving to nothing, and rankings answering a named course
  from the overall aggregate (wrong scope);
- seat-scope leaks: the planner and clash answers reading a
  teacher the whole department's deadlines with names; the
  at-risk and deadline-collision branches handing a student
  seat other students' names;
- wrong-intent capture: "list the students failing…" stolen by
  the agent branch ("The Student agent has suggested 0
  decision(s)"); "who can change a deadline" stolen by the
  Centre's deadline-move matcher ("To when?"); "did the mentor
  agree to the meeting" stolen by the meeting-request flow.

Demo truths (from the record): SCM 7 of 30 under the line,
DCA 4, PY 3, PHY 3, EVS 2; SCM's top is a four-way tie at
19 of 20 (Aarav Kapoor, Ananya Iyer, Ishita Bose, Rohan
Malhotra); the teacher seat's world is SCM only; Aditya
(s-001) is over the line everywhere; Aisha (s-028) is under
it in SCM, DCA and EVS.
"""
import os, tempfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_beta49.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed
from app.services import ask as ask_service
from app.services import meets as meets_service

DEAN = {"X-ZT-Role": "dean"}
TEACHER = {"X-ZT-Role": "teacher"}
MENTOR = {"X-ZT-Role": "mentor"}
ASSISTANT = {"X-ZT-Role": "assistant"}
DEV = {"X-ZT-Role": "developer"}
ADITYA = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-001"}
AISHA = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-028"}
SEATS = {"DEAN": DEAN, "TEACHER": TEACHER, "MENTOR": MENTOR,
         "ASSISTANT": ASSISTANT, "DEV": DEV, "ADITYA": ADITYA,
         "AISHA": AISHA}


@pytest.fixture()
def demo_client(monkeypatch):
    monkeypatch.setenv("ZT_DATASET", "demo-class")
    db.reset_db()
    seed.seed_if_empty()
    monkeypatch.delenv("ZT_DATASET", raising=False)
    return TestClient(app)


@pytest.fixture()
def plain_client():
    db.reset_db()
    seed.seed_if_empty()
    return TestClient(app)


def _centre(client, text, headers):
    r = client.post("/centre", json={"text": text}, headers=headers)
    assert r.status_code == 200, r.text
    for t in r.json()["turns"]:
        if t.get("answer"):
            return t["answer"]
    raise AssertionError(f"no answer turn for {text!r}: {r.json()}")


def _ask(client, question, headers):
    r = client.post("/ask", json={"question": question}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def _both(client, seat, question):
    return (_ask(client, question, SEATS[seat]),
            _centre(client, question, SEATS[seat]))


def _check(ans, intent, contains=(), not_contains=()):
    assert ans["intent"] == intent, ans
    say = ans["summary"]
    assert "Worked out from ZeroTape's real" in (ans.get("data_source") or ""), ans
    assert "general knowledge" not in str(ans).lower()
    assert "out of 100 students" not in say
    assert ": ." not in say and not say.rstrip().endswith(":")
    for bit in contains:
        assert bit in say, (bit, say)
    for bit in not_contains:
        assert bit not in say, (bit, say)


# (seat, question, intent, contains, not_contains)
CASES = [
    # ---- failing count (the owner's first family)
    ("TEACHER", "how many students are failing", "failing_count",
     ["seven of thirty"], ["Decisions so far"]),
    ("TEACHER", "how many students are failing in SCM", "failing_count",
     ["seven of thirty"], []),
    ("TEACHER", "how many are failing in physics", "failing_count",
     ["not one of your courses"], []),
    ("DEAN", "how many are failing in physics", "failing_count",
     ["three of thirty"], []),
    ("TEACHER", "what percentage of my class is failing", "failing_count",
     ["seven of thirty", "23% of the class", "about one in four"], []),
    ("TEACHER", "how many failed scm", "failing_count",
     ["seven of thirty"], []),
    ("TEACHER", "how many students failed in my subject", "failing_count",
     ["seven of thirty"], []),
    ("TEACHER", "number of students below the pass mark in my course",
     "failing_count", ["seven of thirty"], []),
    ("TEACHER", "how many of my students are below the line",
     "failing_count", ["seven of thirty"], []),
    ("TEACHER", "fail count in my subject", "failing_count",
     ["seven of thirty"], []),
    ("DEAN", "how many students are failing", "failing_count",
     ["seven of thirty", "four of thirty", "two of thirty"], []),
    ("ADITYA", "how many students are failing", "failing_count",
     ["Your own standing"], ["seven of thirty", "Aisha"]),
    # ---- top scorer (the owner's second family)
    ("TEACHER", "who scored the most in SCM", "top_scorer",
     ["tied at the top", "Aarav Kapoor"], []),
    ("TEACHER", "highest scorer in my subject", "top_scorer",
     ["SCM", "tied at the top"], []),
    ("TEACHER", "what's the highest score in my class", "top_scorer",
     ["SCM", "tied at the top"], []),
    ("MENTOR", "top scorer in python", "top_scorer",
     ["Kabir Anand", "19 of 20"], []),
    ("TEACHER", "top scorer in python", "top_scorer",
     ["not one of your courses"], []),
    ("DEAN", "who has the maximum marks", "top_scorer",
     ["Sneha Reddy"], []),
    ("ADITYA", "who is scoring maximum right now", "top_scorer",
     ["Your own best", "85%"], ["Aarav", "Sneha"]),
    ("TEACHER", "who is the topper in SCM", "student_rankings",
     ["in SCM", "19 of 20"], ["86 of 100"]),
    ("DEAN", "who got the highest marks in physics", "student_rankings",
     ["in PHY", "Ananya Iyer"], ["86 of 100"]),
    ("TEACHER", "best marks in my subject", "top_scorer",
     ["SCM", "tied at the top"], []),
    # ---- falling behind / names
    ("TEACHER", "list the students failing in my class", "falling_behind",
     ["seven of thirty", "Aisha Rahman"], ["Student agent has suggested"]),
    ("TEACHER", "names of students failing in scm", "falling_behind",
     ["Aisha Rahman", "Varun Shetty"], []),
    ("DEAN", "wich students are falling behind", "falling_behind",
     ["seven of thirty"], []),
    ("TEACHER", "students who are behind in my subject", "falling_behind",
     ["seven of thirty"], []),
    # ---- course status
    ("TEACHER", "status of my subject", "course_status", ["SCM"], []),
    ("MENTOR", "how are my classes doing", "course_status",
     ["SCM", "PHY", "EVS"], []),
    ("TEACHER", "how is physics doing", "course_status",
     ["not one of your courses"], []),
    ("MENTOR", "how is the class doing in python", "course_status",
     ["PY (Python)"], []),
    ("DEAN", "how is maths doing", "course_status", ["DCA"], []),
    # ---- student standing
    ("ADITYA", "how am I doing", "standing",
     ["Your own standing", "16 of 20 right (80%)"], []),
    ("ADITYA", "what are my marks", "standing", ["Your own standing"], []),
    ("AISHA", "am I failing", "standing", ["under the pass mark"], []),
    ("AISHA", "am I passing in scm", "standing",
     ["SCM", "under the pass mark"], []),
    ("ADITYA", "my score in python", "standing",
     ["PY (Python): 17 of 20 right (85%)"], []),
    ("ADITYA", "where do I stand", "standing", ["Your own standing"], []),
    ("ADITYA", "what did Aisha score in scm", "standing",
     ["That is Aisha Rahman's record, not yours"], ["right (30%)"]),
    ("TEACHER", "what did Aisha score in scm", "standing",
     ["Aisha Rahman's marked work", "6 of 20 right (30%)"],
     ["PY (Python)"]),
    # ---- meetings and their status
    ("TEACHER", "any meetings", "meetings", ["no meeting in the record"], []),
    ("MENTOR", "my meetings", "meetings", ["no meeting in the record"], []),
    ("ASSISTANT", "do I have any meetings", "meetings",
     ["no meeting in the record"], []),
    # ---- planner / what's coming (seat-scoped since the sweep)
    ("ADITYA", "whats due next", "planner", ["coming"], []),
    ("TEACHER", "what is due this week", "planner", ["coming"], []),
    ("TEACHER", "what is coming up", "planner",
     ["(SCM)"], ["(PY)", "(EVS)", "(DCA)", "(PHY)"]),
    ("DEAN", "upcoming deadlines", "planner", ["(PY)"], []),
    ("TEACHER", "next deadlines in my subjects", "planner",
     ["(SCM)"], ["(PY)"]),
    # ---- clashes
    ("ADITYA", "do my deadlines clash", "date_clashes", ["You"], []),
    ("ADITYA", "any deadline collisions", "collisions",
     ["Your"], ["Varun", "Aisha", "Naina"]),
    ("MENTOR", "any date clashes in my class", "date_clashes",
     ["clash"], []),
    # ---- decision counts (never a fragment, never a theft)
    ("DEAN", "how many decisions", "contract_counts",
     ["No decisions have been recorded yet."], []),
    ("DEAN", "decisions so far", "contract_counts",
     ["No decisions have been recorded yet."], []),
    ("DEAN", "how many proposals were approved", "contract_counts",
     ["No decisions have been recorded yet."], []),
    ("DEV", "how many contracts are committed", "contract_counts",
     ["No decisions have been recorded yet."], []),
    # ---- agents, cost, audit, risk, vetoes
    ("DEAN", "who is the best agent", "trust_ranking", ["Agents ranked"], []),
    ("DEAN", "rank the agents", "trust_ranking", ["Agents ranked"], []),
    ("DEAN", "how much have we spent", "cost_so_far", ["Total AI cost"], []),
    ("DEV", "how much on tokens", "cost_so_far", ["Total AI cost"], []),
    ("DEAN", "is the record chain intact", "audit_verify",
     ["checks out"], []),
    ("DEAN", "verify the audit chain", "audit_verify", ["checks out"], []),
    ("DEAN", "who has too much workload", "at_risk", ["at risk"], []),
    ("AISHA", "who is at risk", "at_risk",
     ["You are on the at-risk list"], ["Varun", "Naina", "Kunal"]),
    ("DEAN", "what was vetoed", "vetoed_contracts",
     ["caught by the fairness rules"], []),
    ("DEAN", "what did the mentor agent propose", "contracts_by_agent",
     ["Mentor agent has suggested"], []),
    # ---- brain triage / check
    ("TEACHER", "what needs me", "triage", ["What needs you"], []),
    ("DEAN", "is everything okay", "check", ["I checked your world"], []),
    # ---- authority (the Centre matcher theft)
    ("TEACHER", "who can change a deadline", "who_does_what",
     ["Deadlines are yours"], ["To when"]),
    ("DEAN", "can the assistant change deadlines", "who_does_what",
     ["belong to the teacher"], ["To when"]),
    # ---- rules in force / pass mark
    ("TEACHER", "what is the pass mark in SCM", "rules_in_force",
     ["built-in 50%"], []),
    ("TEACHER", "what rules apply to my class", "rules_in_force",
     ["SCM", "pass mark"], []),
    ("ADITYA", "what is the pass mark", "rules_in_force",
     ["pass mark is the built-in 50%"], []),
    # ---- jobs and checking (empty states on a fresh demo record)
    ("TEACHER", "my jobs", "jobs", ["no jobs on the record"], []),
    ("TEACHER", "what jobs are waiting on me", "jobs",
     ["no jobs on the record"], []),
    ("ADITYA", "my checking results", "checking_results",
     ["None of your work has a confirmed checking result"], []),
    ("ADITYA", "did my work get checked", "checking_results",
     ["None of your work has a confirmed checking result"], []),
]


@pytest.mark.parametrize("seat,question,intent,contains,not_contains",
                         CASES)
def test_sweep_battery_both_routes(demo_client, seat, question, intent,
                                   contains, not_contains):
    for ans in _both(demo_client, seat, question):
        _check(ans, intent, contains, not_contains)


# ------------------------------------------------ the owner's own words

def test_owner_question_one_verbatim(demo_client):
    q = "how many are failing in my subject , whats the percentage and actual number"
    for ans in _both(demo_client, "TEACHER", q):
        _check(ans, "failing_count",
               ["seven of thirty", "23% of the class", "about one in four"],
               ["Decisions so far"])


def test_owner_question_two_verbatim(demo_client):
    q = "who is scoring maximum right now"
    for ans in _both(demo_client, "TEACHER", q):
        _check(ans, "top_scorer",
               ["tied at the top", "Aarav Kapoor", "Ananya Iyer",
                "Ishita Bose", "Rohan Malhotra", "19 of 20"],
               ["general knowledge"])


def test_meet_status_question_both_routes(demo_client):
    a = _ask(demo_client, "did the mentor agree to the meeting", TEACHER)
    assert a["intent"] == "meet_status"
    assert "no meeting in the record" in a["summary"]
    c = _centre(demo_client, "did the mentor agree to the meeting", TEACHER)
    assert "no meeting in the record" in c["summary"]


# ------------------------------------------------ counts: the third lock

def test_absent_fact_is_not_a_decision_count(demo_client):
    # "How many teachers are on leave today" names another world:
    # the counts branch must not claim it, and no fragment may
    # appear whatever answers it.
    a = _ask(demo_client, "how many teachers are on leave today", DEAN)
    assert a["intent"] != "contract_counts"
    assert ": ." not in a["summary"]


def test_counts_on_plain_seed_are_real(plain_client):
    c = plain_client.post("/demo/trigger/failing-module",
                          headers=DEV).json()["contract"]
    assert c["status"] == "COMMITTED"
    a = _ask(plain_client, "how many decisions", DEAN)
    assert a["intent"] == "contract_counts"
    assert a["summary"].startswith("Decisions so far: ")
    assert not a["summary"].startswith("Decisions so far: .")
    a2 = _ask(plain_client, "How many contracts are committed?", DEAN)
    assert a2["intent"] == "contract_counts"
    assert a2["results"]["counts_by_status"].get("COMMITTED", 0) >= 1


# ------------------------------------------------ the pass-mark coherence

def test_teacher_rule_moves_counts_rankings_and_rules_answer(demo_client):
    r = demo_client.post("/teacher-rules", headers=TEACHER,
                         json={"text": "Every student must score 75% to pass"})
    assert r.status_code in (200, 201), r.text
    # the rules answer names her mark and her words
    a = _ask(demo_client, "what is the pass mark in SCM", TEACHER)
    assert a["intent"] == "rules_in_force"
    assert "75%" in a["summary"]
    assert "Every student must score 75% to pass" in a["summary"]
    # the failing count is judged by her line now — and the answer
    # agrees with the record's own marks, not a fixed number
    expected = len([x for x in ask_service._marks("SCM") if x["pct"] < 75])
    assert expected > 7  # her line is stricter than the built-in one
    a = _ask(demo_client, "how many students are failing in SCM", TEACHER)
    assert a["intent"] == "failing_count"
    row = a["results"]["courses"][0]
    assert row["pass_mark"] == 75.0 and row["below"] == expected
    # rankings' failing list is judged by the same line
    a = _ask(demo_client, "who is failing in SCM", TEACHER)
    assert a["intent"] == "student_rankings"
    assert "pass mark of 75%" in a["summary"]


# ------------------------------------------------ jobs with a real job

def test_jobs_answer_lists_an_arranged_job(demo_client):
    teacher = meets_service.identity_for("teacher", None)
    mentor = meets_service.identity_for("mentor", None)
    meets_service.create_request(
        requester=teacher, target=mentor, module="SCM",
        topic="the SCM practical file", when_words="tomorrow afternoon",
        day_offset=1, daypart="afternoon", virtual=False)
    a = _ask(demo_client, "my jobs", TEACHER)
    assert a["intent"] == "jobs"
    assert "Waiting: one" in a["summary"]
    assert "the SCM practical file" in a["summary"]
    b = _ask(demo_client, "what jobs are waiting on me", MENTOR)
    assert b["intent"] == "jobs"
    assert "Needs you: one" in b["summary"]


# ------------------------------------------------ checking with a result

def test_checking_answer_lists_a_confirmed_result(demo_client):
    body = {"created_by": "teacher", "title": "SCM TEST", "module": "SCM",
            "questions": "Q1. What is a branch in Git? (10 marks)",
            "criteria": "",
            "submissions": [{"student_alias": "Aditya Sharma",
                             "kind": "text",
                             "content": "Q1 A branch is a separate line "
                                        "of work in the same repository.",
                             "filename": "aditya.txt"}]}
    r = demo_client.post("/checking/jobs", json=body, headers=TEACHER)
    assert r.status_code == 200, r.text
    jid = r.json()["job_id"]
    c = demo_client.post(f"/checking/jobs/{jid}/confirm", headers=TEACHER,
                         json={"student_alias": "Aditya Sharma",
                               "final_mark": 9, "confirmed_by": "teacher"})
    assert c.status_code == 200, c.text
    a = _ask(demo_client, "my checking results", ADITYA)
    assert a["intent"] == "checking_results"
    assert "SCM TEST" in a["summary"] and "final mark 9" in a["summary"]
    # another student hears only the empty state — never his mark
    b = _ask(demo_client, "my checking results", AISHA)
    assert b["intent"] == "checking_results"
    assert "None of your work" in b["summary"]
    assert "SCM TEST" not in b["summary"]


# ------------------------------------------------ the student privacy net

def test_a_student_never_hears_a_classmate(demo_client):
    with db.conn() as c:
        aliases = [r["alias"] for r in
                   c.execute("SELECT alias FROM students").fetchall()]
    questions = [
        "how am I doing", "how many students are failing",
        "who is scoring maximum right now", "who is at risk",
        "who is the topper", "what did Aisha score in scm",
        "am I failing", "my checking results",
    ]
    for seat, sid in (("ADITYA", "s-001"), ("AISHA", "s-028")):
        with db.conn() as c:
            own = c.execute("SELECT alias FROM students WHERE id=?",
                            (sid,)).fetchone()["alias"]
        others = [a for a in aliases if a != own]
        for q in questions:
            # a name the asker themselves used may be echoed back in
            # the privacy sentence ("That is Aisha Rahman's record,
            # not yours") — her MARKS must still never appear, and
            # the CASES above pin that; every other name is forbidden.
            echoed = [a for a in others
                      if a.split()[0].lower() in q.lower()]
            forbidden = [a for a in others if a not in echoed]
            for ans in _both(demo_client, seat, q):
                for name in forbidden:
                    assert name not in ans["summary"], (seat, q, name)
