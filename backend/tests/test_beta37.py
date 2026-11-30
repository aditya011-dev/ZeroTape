"""beta.37 (2026-11-27) — counts in words on the home, pinned.

The beta.36 Dean frame caught it: the home status panel spoke in
real counts ("seven of thirty students are under the pass mark")
while the needs-you card headline — composed server-side by the
routine check-in — still said "23 out of 100 students are failing
it": a percentage dressed up as a count of students. The beta.36
law is counts in words, never the /100 score, so the composers
(the check-in assignment proposal, the briefing recommendation,
the briefing check, the demo proposal reason, and the console's
own alert sentence) now all speak the panel's voice.

Pinned here: the word helper itself, the Dean's demo-class card
headline word for word, and a sweep of the real home/briefing
payloads — on demo-class-shaped data and on the default seed —
that fails if any user-facing sentence says "out of 100".
Developer surfaces keep their raw numbers, as before.
"""
import os, tempfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_beta37.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed
from app.core import plain
from app.services import briefing as briefing_service
from app.services import meets as meets_service
from app.services import routine as routine_service

DEAN = {"X-ZT-Role": "dean"}
TEACHER = {"X-ZT-Role": "teacher"}
MENTOR = {"X-ZT-Role": "mentor"}
ASSISTANT = {"X-ZT-Role": "assistant"}
STUDENT = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-001"}


@pytest.fixture()
def client():
    db.reset_db()
    seed.seed_if_empty()
    return TestClient(app)


@pytest.fixture()
def demo_client(monkeypatch):
    monkeypatch.setenv("ZT_DATASET", "demo-class")
    db.reset_db()
    seed.seed_if_empty()
    monkeypatch.delenv("ZT_DATASET", raising=False)
    return TestClient(app)


def _strings(node):
    if isinstance(node, str):
        yield node
    elif isinstance(node, dict):
        for v in node.values():
            yield from _strings(v)
    elif isinstance(node, (list, tuple)):
        for v in node:
            yield from _strings(v)


def _answer_of(client, text, headers=DEAN):
    r = client.post("/centre", json={"text": text, "history": []},
                    headers=headers)
    assert r.status_code == 200, r.text
    for t in r.json()["turns"]:
        if t.get("answer"):
            return t["answer"]
    return None


# ------------------------------------------------------------- the words

def test_count_words_voice():
    cases = {0: "no", 1: "one", 7: "seven", 12: "twelve",
             13: "thirteen", 19: "nineteen", 20: "twenty",
             23: "twenty-three", 30: "thirty", 61: "sixty-one",
             99: "ninety-nine", 100: "100", 180: "180", None: "no"}
    for n, words in cases.items():
        assert plain.count_words(n) == words, (n, plain.count_words(n))


# ------------------------------------------------- demo class (the frame)

def test_demo_dean_checkin_headline_speaks_in_counts(demo_client):
    ident = meets_service.identity_for("dean")
    got = routine_service.checkins_for(ident, "dean", None, set())
    props = [c for c in got if c["kind"] == "assignment_proposal"]
    assert len(props) == 1, got
    say = props[0]["say"]
    # The exact headline the beta.36 frame got wrong, now in the
    # status panel's own voice: SCM, seven of thirty, in words.
    assert say.startswith("SCM (Source Code Management) is past its "
                          "failing line — seven of thirty students are "
                          "under the pass mark"), say
    assert "out of 100" not in say


def test_demo_briefing_recommendation_speaks_in_counts(demo_client):
    ident = meets_service.identity_for("dean")
    line = briefing_service.recommendation_for(ident, "dean", None)
    assert line and "seven of thirty students are under the pass mark" in line, line
    assert "out of 100" not in line


def test_demo_home_payloads_have_no_out_of_100(demo_client):
    for headers in (DEAN, TEACHER, MENTOR, ASSISTANT, STUDENT):
        r = demo_client.get("/briefing", headers=headers)
        assert r.status_code == 200, r.text
        for s in _strings(r.json()):
            assert "out of 100" not in s, (headers, s)
    ans = _answer_of(demo_client, "is everything okay?")
    assert ans and ans["intent"] == "check", ans
    assert "seven of thirty students are under the pass mark" in ans["summary"]
    for s in _strings(ans):
        assert "out of 100" not in s, s


# ------------------------------------------------------- the default seed

def test_default_seed_check_line_speaks_in_counts(client):
    ans = _answer_of(client, "is everything okay?")
    assert ans and ans["intent"] == "check", ans
    # CS201 in the seed: 180 students, 34 in 100 failing on the
    # record — spoken as the real count: sixty-one of 180.
    assert ans["results"]["lines"][0].startswith(
        "CS201 is past its failing line — sixty-one of 180 students "
        "are under the pass mark."), ans["results"]["lines"]
    for s in _strings(ans):
        assert "out of 100" not in s, s


def test_default_seed_home_payloads_have_no_out_of_100(client):
    for headers in (DEAN, TEACHER, MENTOR, ASSISTANT, STUDENT):
        r = client.get("/briefing", headers=headers)
        assert r.status_code == 200, r.text
        for s in _strings(r.json()):
            assert "out of 100" not in s, (headers, s)
