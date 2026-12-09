"""beta.50 — understanding-first question answering. The owner's
architecture order (2026-12-09): "We don't want it this way, we
need the verdict." The pattern-matching gatekeeper as the FIRST
reader is rejected: with a live provider, the AI reads the
question, chooses which record tools answer it, and composes
the final answer ONLY from tool-returned facts — fluent in the
connective language, verbatim in every name, number and
verdict. A grounding check traces every number and name in the
composition back to a tool fact; anything untraceable is
rejected and the tools' deterministic rendering is shown.

This module drives the whole flow through a scripted
test-double provider (no live key exists on this machine):
the double's tool choices are scripted per question, and its
compositions are scripted too — including the trap
compositions that invent a number or a name, which the
grounding check must catch. The offline floor (local provider)
is pinned to the deterministic net, unchanged.

Demo truths as in test_beta49: SCM 7 of 30 under the line;
SCM's top is a four-way tie at 19 of 20; the teacher's world
is SCM only; Aisha (s-028) is under the line in SCM.
"""
import os, tempfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_beta50.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed
from app.ai.provider import ProviderError
from app.services import ask as ask_service
from app.services import understand as understand_service

DEAN = {"X-ZT-Role": "dean"}
TEACHER = {"X-ZT-Role": "teacher"}
MENTOR = {"X-ZT-Role": "mentor"}
ADITYA = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-001"}
AISHA = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-028"}


class ScriptedProvider:
    """A test double that plays a live provider: scripted tool
    choices for the selection step, scripted compositions for
    the composition step, and a clean decline for the Centre's
    order-interpretation step."""

    name = "scripted_double"
    model = "double-1"
    last_latency_ms = 1.0
    last_tokens = 10
    last_prompt_tokens = 6
    last_completion_tokens = 4

    def __init__(self):
        self.routes = []      # (needle in the question, selection JSON)
        self.composers = []   # (needle in the facts, composed text)
        self.selection_reply = '{"tools": []}'
        self.raise_on_selection = False

    def select(self, needle, *tools):
        import json as _json
        self.routes.append((needle, _json.dumps({"tools": [
            {"tool": t, "course": c, "person": p}
            for (t, c, p) in tools]})))

    def compose_with(self, needle, text):
        self.composers.append((needle, text))

    def chat(self, system, user):
        if "tool-selection step" in system:
            if self.raise_on_selection:
                raise ProviderError("scripted double: selection down")
            for needle, reply in self.routes:
                if needle in user:
                    return reply
            return self.selection_reply
        if "composition step" in system:
            for needle, text in self.composers:
                if needle in user:
                    return text
            return "unused composition"
        return '{"action": null}'


@pytest.fixture()
def demo_client(monkeypatch):
    monkeypatch.setenv("ZT_DATASET", "demo-class")
    db.reset_db()
    seed.seed_if_empty()
    monkeypatch.delenv("ZT_DATASET", raising=False)
    return TestClient(app)


@pytest.fixture()
def double(monkeypatch):
    d = ScriptedProvider()
    monkeypatch.setattr(ask_service.ai_provider, "get_provider", lambda: d)
    return d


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


Q1 = "how many are failing in my subject , whats the percentage and actual number"
Q2 = "who is scoring maximum right now"
Q1_FLUENT = ("In SCM (Source Code Management), seven of thirty students "
             "are under the pass mark — 23% of the class, about one in four.")
Q2_FLUENT = ("Aarav Kapoor, Ananya Iyer, Ishita Bose and Rohan Malhotra "
             "are tied at the top in SCM (Source Code Management) — "
             "19 of 20 right (95%) each.")


def _owner_double(double):
    double.select("failing in my subject", ("failing_count", "SCM", None))
    double.select("scoring maximum", ("top_scorer", "SCM", None))
    double.compose_with("Facts from the failing_count tool", Q1_FLUENT)
    double.compose_with("Facts from the top_scorer tool", Q2_FLUENT)
    return double


# ------------------------------------------------- the owner's questions

def test_owner_questions_through_the_ai_path(demo_client, double):
    _owner_double(double)
    for ans in (_ask(demo_client, Q1, TEACHER),
                _centre(demo_client, Q1, TEACHER)):
        assert ans["intent"] == "failing_count"
        assert ans["results"]["tools_used"] == ["failing_count"]
        assert ans["results"]["rendering"] == "ai composed"
        assert ans["summary"] == Q1_FLUENT
    for ans in (_ask(demo_client, Q2, TEACHER),
                _centre(demo_client, Q2, TEACHER)):
        assert ans["intent"] == "top_scorer"
        assert ans["results"]["tools_used"] == ["top_scorer"]
        assert ans["results"]["rendering"] == "ai composed"
        assert ans["summary"] == Q2_FLUENT


def test_offline_floor_is_the_deterministic_net(demo_client):
    # No double: the suite's provider is the local one, so the
    # understanding layer steps aside entirely and the widened
    # deterministic net (beta.49) answers — never worse than before.
    assert understand_service.understanding_answer(
        Q1, role="teacher", student_id=None) is None
    a = _ask(demo_client, Q1, TEACHER)
    assert a["intent"] == "failing_count"
    assert "seven of thirty" in a["summary"]
    assert "tools_used" not in a["results"]
    b = _centre(demo_client, Q2, TEACHER)
    assert b["intent"] == "top_scorer"
    assert "tied at the top" in b["summary"]


# ------------------------------------------------------- the trap tests

def test_untraceable_number_is_rejected(demo_client, double):
    _owner_double(double)
    double.composers = [("Facts from the failing_count tool",
                         "It is worse than it looks: forty two students "
                         "are failing your subject right now.")]
    a = _ask(demo_client, Q1, TEACHER)
    assert a["intent"] == "failing_count"
    assert a["results"]["rendering"] == "deterministic"
    assert "seven of thirty" in a["summary"]       # the tool's own words
    assert "forty" not in a["summary"] and "42" not in a["summary"]


def test_untraceable_name_is_rejected(demo_client, double):
    _owner_double(double)
    double.composers = [("Facts from the failing_count tool",
                         "Harpreet Kaur has the most students under the "
                         "pass mark in SCM (Source Code Management) — "
                         "seven of thirty students.")]
    a = _ask(demo_client, Q1, TEACHER)
    assert a["results"]["rendering"] == "deterministic"
    assert "Harpreet Kaur" not in a["summary"]
    assert "seven of thirty" in a["summary"]


def test_tool_outside_the_seat_world_stays_scoped(demo_client, double):
    # The AI asks the failing-count tool about Physics for the
    # SCM teacher. The tool itself refuses (not her course), and
    # that refusal is the only fact the composer ever sees —
    # Physics' real count (three of thirty) can never appear.
    double.select("failing in physics", ("failing_count", "PHY", None))
    double.compose_with("Facts from the failing_count tool",
                        "Physics is not one of your courses, so its "
                        "numbers are not yours to see.")
    a = _ask(demo_client, "how many are failing in physics", TEACHER)
    assert a["intent"] == "failing_count"
    assert "three of thirty" not in a["summary"]
    assert "not one of your courses" in a["summary"]


def test_student_tool_choice_cannot_name_a_classmate(demo_client, double):
    # For a student seat the top-scorer tool returns her own best
    # only. A composition that names the class topper is
    # untraceable against those facts and is rejected.
    double.select("scoring maximum", ("top_scorer", None, None))
    double.compose_with("Facts from the top_scorer tool",
                        "Aarav Kapoor is scoring the most right now.")
    a = _ask(demo_client, Q2, ADITYA)
    assert a["intent"] == "top_scorer"
    assert a["results"]["rendering"] == "deterministic"
    assert "Aarav" not in a["summary"]
    assert "Your own best" in a["summary"]


def test_malformed_selection_degrades_to_the_pattern_path(demo_client, double):
    double.selection_reply = "I think the failing count tool would help here."
    a = _ask(demo_client, Q1, TEACHER)
    assert a["intent"] == "failing_count"          # the pattern path's own
    assert "seven of thirty" in a["summary"]
    assert "tools_used" not in a["results"]        # not the AI path


def test_provider_failure_degrades_to_the_pattern_path(demo_client, double):
    double.raise_on_selection = True
    a = _ask(demo_client, Q2, TEACHER)
    assert a["intent"] == "top_scorer"
    assert "tied at the top" in a["summary"]
    assert "tools_used" not in a["results"]


def test_no_tool_chosen_leaves_the_question_to_the_normal_flow(demo_client, double):
    # The double chooses nothing (a question no record tool owns):
    # the understanding layer returns None and /ask's general
    # answerer takes it, exactly as before beta.50.
    assert understand_service.understanding_answer(
        "what is the wifi password", role="teacher",
        student_id=None) is None
    a = _ask(demo_client, "what is the wifi password", TEACHER)
    assert a["intent"] == "free_form"


def test_an_order_is_never_answered_by_the_understanding_layer(demo_client, double):
    # Even with a double that would select a tool for anything,
    # an ORDER in the Centre goes through the governed order
    # flows — the understanding layer only ever answers questions
    # routed to it.
    double.selection_reply = ('{"tools": [{"tool": "failing_count",'
                              ' "course": "SCM", "person": null}]}')
    r = demo_client.post("/centre", headers=TEACHER,
                         json={"text": "move the SCM deadline to friday"})
    assert r.status_code == 200, r.text
    for t in r.json()["turns"]:
        assert (t.get("answer") or {}).get("intent") != "failing_count"


# --------------------------------------- the battery through the AI path

# (seat, question, tool, course, composed, must contain)
BATTERY = [
    (DEAN, "how are students doing across the department",
     "course_status", None,
     "Across the department, SCM (Source Code Management) has seven "
     "of thirty students under the pass mark, and EVS (Environmental "
     "Studies) has two of thirty.",
     ["seven of thirty", "two of thirty"]),
    (AISHA, "am I in trouble in any subject",
     "standing", None,
     "You are under the pass mark in SCM (Source Code Management) "
     "at 30%, so that subject needs your attention first.",
     ["under the pass mark", "30%"]),
    (TEACHER, "what is the pass mark for my course",
     "rules_in_force", None,
     "For SCM (Source Code Management), the pass mark is the "
     "built-in 50%.",
     ["built-in 50%"]),
    (DEAN, "how many decisions have been taken",
     "decision_counts", None,
     "No decisions have been recorded yet.",
     ["No decisions have been recorded yet."]),
    (TEACHER, "did the mentor agree to the meeting",
     "meet_status", None,
     "There is no meeting in the record, so nothing has been "
     "agreed yet.",
     ["no meeting in the record"]),
    (MENTOR, "what is waiting on me",
     "jobs", None,
     "You have no jobs on the record at the moment.",
     ["no jobs on the record"]),
    (DEAN, "is the record chain intact",
     "audit_chain", None,
     "The record chain checks out — nothing has been changed.",
     ["checks out"]),
    (ADITYA, "did my work get checked",
     "checking_results", None,
     "None of your work has a confirmed checking result yet.",
     ["None of your work"]),
    (TEACHER, "who is falling behind in my subject",
     "falling_behind", "SCM",
     "Seven of thirty students are under the pass mark in SCM "
     "(Source Code Management), Aisha Rahman among them.",
     ["Aisha Rahman", "Seven of thirty"]),
]


@pytest.mark.parametrize("headers,question,tool,course,composed,contains",
                         BATTERY)
def test_battery_through_the_ai_path(demo_client, double, headers,
                                     question, tool, course, composed,
                                     contains):
    double.select(question[:20], (tool, course, None))
    double.compose_with(f"Facts from the {tool} tool", composed)
    a = _ask(demo_client, question, headers)
    assert a["results"]["tools_used"] == [tool], a
    assert a["results"]["rendering"] == "ai composed", a
    assert a["summary"] == composed
    for bit in contains:
        assert bit in a["summary"]


# ------------------------------------------------------- the units

def test_selection_parser_is_strict():
    p = understand_service._parse_selection
    assert p('{"tools": [{"tool": "failing_count", "course": "SCM",'
             ' "person": null}]}') == [
        {"tool": "failing_count", "course": "SCM", "person": None}]
    assert p('```json\n{"tools": []}\n```') == []
    assert p("not json at all") is None
    assert p('{"action": null}') is None            # the order step's shape
    assert p('{"tools": "failing_count"}') is None
    # an unknown tool is skipped; known ones survive
    out = p('{"tools": [{"tool": "teleport"}, {"tool": "cost"}]}')
    assert [t["tool"] for t in out] == ["cost"]
    # capped at three
    out = p('{"tools": [{"tool": "cost"}, {"tool": "vetoed"},'
            ' {"tool": "at_risk"}, {"tool": "jobs"}]}')
    assert len(out) == 3


def test_grounding_check_traces_numbers_names_and_codes():
    g = understand_service._grounded
    corpus = ("Worked out from the record — SCM (Source Code "
              "Management): seven of thirty students are under the "
              "pass mark — 23% of the class. Aarav Kapoor is at "
              "19 of 20.")
    assert g("Seven of thirty students are under the pass mark "
             "in SCM.", corpus)
    assert g("Aarav Kapoor is at 19 of 20 in SCM "
             "(Source Code Management).", corpus)
    assert not g("Eight of thirty students are under the pass "
                 "mark.", corpus)                    # invented count
    assert not g("42 students are under the pass mark.", corpus)
    assert not g("Priya Sharma is at 19 of 20.", corpus)   # invented name
    assert not g("Seven of thirty students in PHY are under "
                 "the pass mark.", corpus)          # invented course
    assert not g("", corpus)
