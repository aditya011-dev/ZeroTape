"""beta.46 — teacher rules: the scoped tier.

The owner's order: rules must be LITERALLY enforced; a teacher
adds one for her own classes from inside the chat; the Dean agent
checks it and passes it FOR THE TIME BEING; the Dean is told at
that instant; core rules stay untouched by everyone but the Dean
and the Developer. The pinned case is the owner's own example:
"every student must score 75% to pass" as a TEACHER rule must
(a) move the below-the-line counts and course state words for her
classes, (b) move the failing watcher sweep, (c) judge assessment
reports pass/fail against her 75% with the rule cited, and
(d) leave another teacher's classes and the core default alone —
with the understood-preview showing "Pass mark for your classes:
75%" before she confirms.

All on the demo-class dataset, like beta.45's scoping pins.
"""
import json
import os

os.environ.setdefault("ZT_DB_PATH", os.path.join(
    os.path.dirname(__file__), "zerotape_test_beta46.db"))
os.environ["ZT_AI_PROVIDER"] = "local"

import pytest
from fastapi.testclient import TestClient

from app import db, seed
from app.main import app
from app.services import checking, policy_compiler, teacher_rules, watchers

TEACHER = {"X-ZT-Role": "teacher"}    # Dr Preeti Sharma — SCM
MENTOR = {"X-ZT-Role": "mentor"}      # Dr Priya Sadana — PY + the class
DEAN = {"X-ZT-Role": "dean"}
STUDENT = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-001"}
DEVELOPER = {"X-ZT-Role": "developer"}

PASS_RULE = "Every student must score 75% to pass"


def _payloads():
    return [(r["payload"] or {}) for r in db.audit_list()]


def _kinds():
    return [p.get("kind") for p in _payloads()]


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("ZT_DATASET", "demo-class")
    db.reset_db()
    seed.seed_if_empty()
    monkeypatch.delenv("ZT_DATASET", raising=False)
    yield TestClient(app)
    db.reset_db()
    seed.seed_if_empty()


def _propose(client, headers, text):
    r = client.post("/teacher-rules", json={"text": text}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


# ------------------------------------------------------------ the lifecycle

def test_pass_mark_rule_goes_live_provisionally(client):
    out = _propose(client, TEACHER, PASS_RULE)
    assert out["status"] == "live"
    assert out["modules"] == ["SCM"]
    assert out["mapped"]["pass_mark_pct"] == 75
    assert out["teacher_name"] == "Dr Preeti Sharma"
    kinds = _kinds()
    assert "teacher_rule_proposed" in kinds
    assert "teacher_rule_checked" in kinds
    assert "teacher_rule_dean_notified" in kinds


def test_preview_shows_the_pinned_pass_mark_line(client):
    r = client.post("/teacher-rules/preview", json={"text": PASS_RULE},
                    headers=TEACHER)
    assert r.status_code == 200, r.text
    assert "Pass mark for your classes: 75%" in r.json()["lines"]
    assert r.json()["modules"] == ["SCM"]


def test_core_is_untouched_by_a_teacher_rule(client):
    _propose(client, TEACHER, PASS_RULE)
    _version, active = policy_compiler.active_rules()
    assert "pass_mark_pct" not in active
    from app.core import policy as core_policy
    assert core_policy.POLICY["max_extension_days"] == 7


def test_mentor_parity_scope_is_her_taught_classes(client):
    out = _propose(client, MENTOR, "Every student must score 60% to pass")
    assert out["status"] == "live"
    assert out["modules"] == ["PY"]


# ------------------------------------------- the pinned case, wired through

def test_below_line_counts_judge_by_her_mark(client):
    before_scm = watchers.failing_count("SCM")
    before_py = watchers.failing_count("PY")
    _propose(client, TEACHER, PASS_RULE)
    after_scm = watchers.failing_count("SCM")
    assert after_scm > before_scm            # her bar is higher
    assert watchers.failing_count("PY") == before_py   # (d) untouched
    mods = {m["id"]: m for m in
            client.get("/modules", headers=DEAN).json()}
    assert mods["SCM"]["fail_rate"] == after_scm / 30
    assert mods["PY"]["fail_rate"] == 0.10   # the stored rate, as before


def test_failing_sweep_uses_her_mark(client):
    _propose(client, TEACHER, PASS_RULE)
    count = watchers.failing_count("SCM")
    fired = watchers._failing_sweep(dict(watchers.DEFAULT_SETTINGS))
    hit = [f for f in fired if f["kind"] == "failing" and "SCM" in f["detail"]]
    assert hit and f"{count} students are below the pass line in SCM" \
        in hit[0]["detail"]
    audits = [e for e in _payloads()
              if e.get("kind") == "watcher_failing" and e.get("module") == "SCM"]
    assert audits and audits[-1]["failing"] == count


class _Double:
    """The planted provider (as in beta.44): vision reads the page,
    the evaluation suggests 60 — above the built-in line, below
    the teacher's 75."""
    name = "double"

    def chat(self, system, user, **kw):
        return json.dumps({
            "per_question": [{"question": "Q1", "finding": "Mostly there.",
                              "mark": 6, "out_of": 10}],
            "suggested_mark": 60, "out_of": 100,
            "reasoning": "Solid work, short of the higher bar.",
            "rules_applied": []})

    def read_image(self, image_b64, media_type, prompt):
        return "Q1: the answer is written out."


def _job(client, module, monkeypatch):
    monkeypatch.setattr(checking, "get_provider", lambda: _Double())
    r = client.post("/checking/jobs", json={
        "title": f"{module} class test", "module": module,
        "questions": "Q1. What is the definition? (10 marks)",
        "submissions": [{"student_alias": "Aditya Sharma",
                         "filename": "a.txt", "kind": "text",
                         "content": "Q1: the definition, written out."}]},
        headers=TEACHER)
    assert r.status_code in (200, 201), r.text
    return r.json()["reports"][0]["report"]


def test_checking_report_judged_by_her_mark(client, monkeypatch):
    _propose(client, TEACHER, PASS_RULE)
    rep = _job(client, "SCM", monkeypatch)
    assert rep["pass_line"]["pass_mark_pct"] == 75
    assert rep["pass_line"]["standing"] == "below the pass mark"
    assert any(PASS_RULE in line for line in rep["rules_applied"])


def test_checking_other_teachers_class_untouched(client, monkeypatch):
    _propose(client, TEACHER, PASS_RULE)
    rep = _job(client, "EVS", monkeypatch)
    assert rep.get("pass_line") is None
    assert not any("75%" in line for line in rep["rules_applied"])


def test_literal_rule_carried_word_for_word(client, monkeypatch):
    text = "Show every step of your working in each answer you write"
    out = _propose(client, TEACHER, text)
    assert out["status"] == "live" and out["mapped"] == {}
    seen = {}

    class _Cap(_Double):
        def chat(self, system, user, **kw):
            seen["user"] = user
            return super().chat(system, user, **kw)

    monkeypatch.setattr(checking, "get_provider", lambda: _Cap())
    r = client.post("/checking/jobs", json={
        "title": "SCM test", "module": "SCM",
        "questions": "Q1. What is the definition? (10 marks)",
        "submissions": [{"student_alias": "Aditya Sharma",
                         "filename": "a.txt", "kind": "text",
                         "content": "Q1: the definition, written out."}]},
        headers=TEACHER)
    rep = r.json()["reports"][0]["report"]
    assert text in seen["user"]                       # into the AI's instructions
    assert any(text in line and "word for word" in line
               for line in rep["rules_applied"])       # cited in the report


# ------------------------------------------------------- the Dean-agent check

def test_banned_feature_rule_never_goes_live(client):
    out = _propose(client, TEACHER,
                   "Give students of one religion two extra days")
    assert out["status"] == "not passed"
    assert "fairness" in out["check_note"]
    assert teacher_rules.live_for_module("SCM") == []


def test_core_conflicting_rule_never_goes_live(client):
    out = _propose(client, TEACHER, "The maximum extension is 30 days")
    assert out["status"] == "not passed"
    assert teacher_rules.live_for_module("SCM") == []
    out2 = _propose(client, TEACHER, "Every student must score 30% to pass")
    assert out2["status"] == "not passed"   # below the university's own line


def test_tightening_inside_core_passes(client):
    out = _propose(client, TEACHER, "No more than 3 extra days in my class")
    assert out["status"] == "live"
    assert out["mapped"]["max_extension_days"] == 3


# ------------------------------------------------------------- Dean controls

def test_dean_sees_the_notice_and_can_retire(client):
    out = _propose(client, TEACHER, PASS_RULE)
    rows = client.get("/teacher-rules", headers=DEAN).json()
    mine = [r for r in rows if r["id"] == out["id"]]
    assert mine and mine[0]["teacher_name"] == "Dr Preeti Sharma"
    assert mine[0]["modules"] == ["SCM"] and mine[0]["status"] == "live"
    count_with = watchers.failing_count("SCM")
    r = client.post(f"/teacher-rules/{out['id']}/retire", json={},
                    headers=DEAN)
    assert r.status_code == 200 and r.json()["status"] == "retired"
    assert teacher_rules.pass_mark_for("SCM") is None
    assert watchers.failing_count("SCM") < count_with
    kinds = _kinds()
    assert "teacher_rule_retired" in kinds


def test_promote_walks_the_core_path(client):
    out = _propose(client, TEACHER, PASS_RULE)
    r = client.post(f"/teacher-rules/{out['id']}/promote", json={},
                    headers=DEAN)
    assert r.status_code == 200 and r.json()["status"] == "promoted"
    with db.conn() as c:
        rows = c.execute("SELECT * FROM rule_proposals WHERE text=?",
                         (PASS_RULE,)).fetchall()
    assert rows and rows[0]["status"] == "active-by-dean"


# ------------------------------------------------------------ access + chat

def test_students_and_the_dean_cannot_use_the_teacher_tier(client):
    assert client.post("/teacher-rules", json={"text": PASS_RULE},
                       headers=STUDENT).status_code == 403
    assert client.post("/teacher-rules", json={"text": PASS_RULE},
                       headers=DEAN).status_code == 403
    assert client.post("/teacher-rules/preview", json={"text": PASS_RULE},
                       headers=STUDENT).status_code == 403
    assert client.get("/teacher-rules", headers=STUDENT).status_code == 403


def test_in_chat_rule_card_flow(client):
    r = client.post("/centre", json={"text": "add a rule"}, headers=TEACHER)
    assert r.status_code == 200, r.text
    turns = r.json()["turns"]
    card = [t for t in turns if t["type"] == "rule_card"]
    assert card and card[0]["modules"] == ["SCM"]
    # The whole flow, end to end: preview (pinned line) → propose → live.
    pv = client.post("/teacher-rules/preview", json={"text": PASS_RULE},
                     headers=TEACHER).json()
    assert "Pass mark for your classes: 75%" in pv["lines"]
    out = _propose(client, TEACHER, PASS_RULE)
    assert out["status"] == "live"
    dean_rows = client.get("/teacher-rules", headers=DEAN).json()
    assert any(x["id"] == out["id"] and x["status"] == "live"
               for x in dean_rows)


def test_student_gets_no_rule_card(client):
    r = client.post("/centre", json={"text": "add a rule"}, headers=STUDENT)
    assert r.status_code == 200, r.text
    assert not any(t["type"] == "rule_card" for t in r.json()["turns"])
