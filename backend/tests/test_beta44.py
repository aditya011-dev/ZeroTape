"""beta.44 — assessment checking: teacher-uploaded work (text, code,
photographed handwritten pages, PDFs) checked against the questions,
cross-checked across the class set, and evaluated by the AI
provider — advisory only. The teacher's confirmation is the only
door through which a final mark enters the record. (Since beta.48
there is no answer key: the KEY constant below is the question
paper — the questions with their marks — and the jobs are created
through the keyless door.)

Honesty pins, all under the LOCAL provider (this machine holds no
live key): a handwritten page is recorded as COULD NOT BE READ with
the reason, its contents never invented; the AI evaluation is
labelled as waiting, never fabricated. The planted-evaluation tests
swap in an in-repo test-double provider (the pattern of
tests/test_providers.py) to prove the pipeline end to end — the live
reading runs for real on the owner's machine with his keys.

Also pinned: the checking rules a Dean has approved shape the job
(the late deduction is applied by code, in the open, and cited), and
the typo safeguard — a rule sentence close to a known phrasing
("extention") returns a "Did you mean" reading with the suggester's
own number, enforces nothing, and never "corrects" a wrong number.
"""
import base64, os, re, tempfile, zlib

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_beta44.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed
from app.services import checking as checking_service
from app.services import policy_compiler

DEAN = {"X-ZT-Role": "dean"}
TEACHER = {"X-ZT-Role": "teacher"}
MENTOR = {"X-ZT-Role": "mentor"}
STUDENT_A = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-001"}
STUDENT_B = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-002"}

KEY = ("Q1. What is mitosis? (5 marks)\n"
       "Mitosis is cell division producing two identical daughter cells.\n"
       "Q2. What is meiosis? (5 marks)\n"
       "Meiosis is cell division producing four varied daughter cells.")

FULL = ("Q1 Mitosis is cell division producing two identical daughter cells. "
        "Q2 Meiosis is cell division producing four varied daughter cells.")
PART = "Q1 Mitosis is cell division producing two identical daughter cells."


@pytest.fixture()
def client():
    db.reset_db()
    seed.seed_if_empty()
    return TestClient(app)


def _job(client, subs, headers=TEACHER, **kw):
    body = {"created_by": "teacher-1", "title": kw.get("title", "Biology test 1"),
            "module": kw.get("module", "BIO101"), "questions": kw.get("key", KEY),
            "criteria": kw.get("criteria", ""), "submissions": subs}
    return client.post("/checking/jobs", json=body, headers=headers)


def _text(alias, content, **kw):
    return {"student_alias": alias, "kind": "text", "content": content, **kw}


# ---------------------------------------------------------------- lifecycle

def test_lifecycle_reports_then_teacher_confirmation(client):
    r = _job(client, [_text("Student A", FULL), _text("Student B", PART)])
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["summary"]["submissions"] == 2 and out["summary"]["read"] == 2
    by_alias = {x["student_alias"]: x for x in out["reports"]}
    a, b = by_alias["Student A"], by_alias["Student B"]
    # deterministic per-question presence findings
    assert all(q["present"] for q in a["report"]["questions"])
    assert [q["present"] for q in b["report"]["questions"]] == [True, False]
    # local provider: evaluation waits, nothing fabricated, no suggestion
    assert a["report"]["evaluation"]["status"] == "waiting"
    assert "no live AI" in a["report"]["evaluation"]["note"]
    assert a["suggested_mark"] is None and a["final_mark"] is None
    assert "never records a final mark" in a["report"]["disclaimer"]
    # the teacher confirms — their number, not the system's
    jid = out["job_id"]
    c1 = client.post(f"/checking/jobs/{jid}/confirm", headers=TEACHER,
                     json={"student_alias": "Student A", "final_mark": 9,
                           "confirmed_by": "teacher-1"})
    assert c1.status_code == 200 and c1.json()["final_mark"] == 9
    got = client.get(f"/checking/jobs/{jid}", headers=TEACHER).json()
    assert got["status"] == "open"  # one still unconfirmed
    client.post(f"/checking/jobs/{jid}/confirm", headers=TEACHER,
                json={"student_alias": "Student B", "final_mark": 4,
                      "confirmed_by": "teacher-1"})
    got = client.get(f"/checking/jobs/{jid}", headers=TEACHER).json()
    assert got["status"] == "marks recorded"
    with db.conn() as c:
        kinds = [row["payload"] for row in c.execute(
            "SELECT payload FROM audit").fetchall()]
    assert any('"marks_confirmed"' in p for p in kinds)
    assert any('"checking_job"' in p for p in kinds)


def test_similarity_cross_check_is_evidence_never_a_verdict(client):
    same = "Photosynthesis converts sunlight water and carbon dioxide into oxygen and energy in plants."
    r = _job(client, [_text("Student A", same), _text("Student B", same)])
    assert r.status_code == 200, r.text
    for rep in r.json()["reports"]:
        assert rep["report"]["similar_work"], "identical work must cross-check"
        assert rep["report"]["similar_work"][0]["methods"]
        blob = str(rep).lower()
        assert "plagiar" not in blob and "copied" not in blob
        assert "never a decision" in rep["report"]["similar_work"][0]["note"]


# ---------------------------------------------------------------- reading honesty

def test_unreadable_image_is_honest_under_local_provider(client):
    tiny = base64.b64encode(b"\xff\xd8\xff\xe0fake-jpeg").decode()
    r = _job(client, [{"student_alias": "Student A", "kind": "image",
                       "content_b64": tiny, "filename": "page1.jpg",
                       "media_type": "image/jpeg"}])
    assert r.status_code == 200, r.text
    rep = r.json()["reports"][0]
    assert rep["read_status"] == "could not be read"
    assert "not guessed" in rep["read_note"]
    assert rep["report"]["evaluation"]["status"] == "waiting"
    assert rep["suggested_mark"] is None
    # the stored record holds no invented text
    with db.conn() as c:
        row = c.execute("SELECT extracted_text FROM checking_reports").fetchone()
    assert row["extracted_text"] == ""


def _pdf_bytes(text: str) -> bytes:
    stream = zlib.compress(f"BT /F1 12 Tf ({text}) Tj ET".encode())
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>",
            b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
            b"<< /Length " + str(len(stream)).encode() + b" /Filter /FlateDecode >>\nstream\n"
            + stream + b"\nendstream",
            b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for i, o in enumerate(objs, 1):
        offsets.append(len(out))
        out += f"{i} 0 obj\n".encode() + o + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
    for off in offsets:
        out += f"{off:010d} 00000 n \n".encode()
    out += f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF".encode()
    return bytes(out)


def test_pdf_text_is_read_and_garbage_pdf_is_honest(client):
    good = base64.b64encode(_pdf_bytes(
        "Q1 Mitosis is cell division producing two identical daughter cells")).decode()
    bad = base64.b64encode(b"this is not a pdf at all").decode()
    r = _job(client, [{"student_alias": "Student A", "kind": "pdf",
                       "content_b64": good, "filename": "work.pdf"},
                      {"student_alias": "Student B", "kind": "pdf",
                       "content_b64": bad, "filename": "scan.pdf"}])
    assert r.status_code == 200, r.text
    by_alias = {x["student_alias"]: x for x in r.json()["reports"]}
    assert by_alias["Student A"]["read_status"] == "read"
    assert by_alias["Student B"]["read_status"] == "could not be read"
    assert "scanned picture" in by_alias["Student B"]["read_note"]


# ---------------------------------------------------------------- planted double

class _Double:
    """In-repo test double for a live provider: reads pages and
    evaluates, deterministically. Stands in for Groq/Gemini vision +
    chat, which this machine cannot call (no live key here)."""
    name = "test-double"

    def __init__(self, mark=80):
        self.mark = mark

    def read_image(self, image_b64, media_type, prompt):
        return ("Q1 Mitosis is cell division producing two identical daughter cells. "
                "Q2 Meiosis is cell division producing four varied daughter cells.")

    def chat(self, system, user):
        return ('{"per_question": [{"question": "Q1", "state": "matches", '
                '"finding": "The answer matches the key."}, '
                '{"question": "Q2", "state": "matches", "finding": "Matches."}], '
                f'"suggested_mark": {self.mark}, "out_of": 100, '
                '"reasoning": "Both answers match the key.", "rules_applied": []}')


def test_planted_vision_and_evaluation_run_the_pipeline(client, monkeypatch):
    monkeypatch.setattr(checking_service, "get_provider", lambda: _Double())
    tiny = base64.b64encode(b"\xff\xd8\xff\xe0fake-jpeg").decode()
    r = _job(client, [{"student_alias": "Student A", "kind": "image",
                       "content_b64": tiny, "filename": "page1.jpg",
                       "media_type": "image/jpeg"}])
    assert r.status_code == 200, r.text
    rep = r.json()["reports"][0]
    assert rep["read_status"] == "read"
    assert "photographed page" in rep["read_note"]
    ev = rep["report"]["evaluation"]
    assert ev["status"] == "done" and ev["suggested_mark"] == 80
    assert rep["suggested_mark"] == 80
    with db.conn() as c:
        row = c.execute("SELECT extracted_text FROM checking_reports").fetchone()
    assert "Mitosis" in row["extracted_text"]


# ---------------------------------------------------------------- rules govern

def test_late_deduction_rule_applies_by_code_and_is_cited(client, monkeypatch):
    monkeypatch.setattr(checking_service, "get_provider", lambda: _Double())
    p = client.post("/rules/propose", headers=DEAN,
                    json={"text": "Deduct 10% per day late", "proposed_by": "dean"})
    assert p.status_code == 200, p.text
    r = _job(client, [_text("Student A", FULL, days_late=2)])
    assert r.status_code == 200, r.text
    rep = r.json()["reports"][0]
    assert rep["suggested_mark"] == 64.0  # 80 less 10% twice, by code
    lines = rep["report"]["rules_applied"]
    assert any("Rule applied" in x and "10%" in x and "2 days late" in x for x in lines)
    assert any("Deduct 10% per day late" in x for x in lines)  # cited verbatim


def test_word_limit_rule_is_a_finding_not_a_hidden_deduction(client):
    client.post("/rules/propose", headers=DEAN,
                json={"text": "Answers at most 10 words", "proposed_by": "dean"})
    r = _job(client, [_text("Student A", FULL)])
    rep = r.json()["reports"][0]
    assert any("at most 10" in f for f in rep["report"]["findings"])
    assert rep["suggested_mark"] is None  # local provider: nothing invented


def test_pass_mark_rule_judges_every_report_and_is_cited(client, monkeypatch):
    """The owner's pinned example: "every student must score 75% to
    pass" is a first-class compiled rule. Each evaluation report is
    marked against it, the rule is cited in its own words, and the
    teacher's confirmed mark is what the line is finally judged on."""
    p = client.post("/rules/propose", headers=DEAN,
                    json={"text": "Every student must score 75% to pass",
                          "proposed_by": "dean"})
    assert p.status_code == 200, p.text
    assert p.json()["understood"]["pass_mark_pct"] == 75.0
    monkeypatch.setattr(checking_service, "get_provider", lambda: _Double(mark=80))
    r = _job(client, [_text("Student A", FULL)])
    rep = r.json()["reports"][0]
    line = rep["report"]["pass_line"]
    assert line["pass_mark_pct"] == 75.0 and line["mark_pct"] == 80.0
    assert line["standing"] == "above the pass mark"
    assert any("Every student must score 75% to pass" in x
               for x in rep["report"]["rules_applied"])
    # a weaker piece of work falls below her line
    monkeypatch.setattr(checking_service, "get_provider", lambda: _Double(mark=60))
    r2 = _job(client, [_text("Student A", FULL)], title="Biology test 2")
    line2 = r2.json()["reports"][0]["report"]["pass_line"]
    assert line2["standing"] == "below the pass mark"
    # and the confirmed mark is what counts in the end
    jid = r2.json()["job_id"]
    client.post(f"/checking/jobs/{jid}/confirm", headers=TEACHER,
                json={"student_alias": "Student A", "final_mark": 76,
                      "confirmed_by": "teacher-1"})
    got = client.get(f"/checking/jobs/{jid}", headers=TEACHER).json()
    final_line = got["reports"][0]["report"]["pass_line"]
    assert final_line["standing"] == "above the pass mark"
    assert final_line["based_on"] == "the mark the teacher confirmed"


# ---------------------------------------------------------------- access + scoping

def test_access_teacher_only_with_mentor_parity(client):
    assert _job(client, [_text("Student A", FULL)], headers=STUDENT_A).status_code == 403
    assert _job(client, [_text("Student A", FULL)], headers=DEAN).status_code == 403
    ok = _job(client, [_text("Student A", FULL)], headers=MENTOR)
    assert ok.status_code == 200, ok.text
    jid = ok.json()["job_id"]
    c = client.post(f"/checking/jobs/{jid}/confirm", headers=STUDENT_A,
                    json={"student_alias": "Student A", "final_mark": 5})
    assert c.status_code == 403


def test_student_sees_only_own_confirmed_results(client):
    r = _job(client, [_text("Student A", FULL), _text("Student B", FULL)])
    jid = r.json()["job_id"]
    # nothing confirmed yet: the student sees nothing (no suggestions leak)
    mine = client.get("/checking/my-results", headers=STUDENT_A)
    assert mine.status_code == 200 and mine.json()["results"] == []
    client.post(f"/checking/jobs/{jid}/confirm", headers=TEACHER,
                json={"student_alias": "Student A", "final_mark": 9,
                      "confirmed_by": "teacher-1"})
    mine = client.get("/checking/my-results", headers=STUDENT_A).json()["results"]
    assert len(mine) == 1 and mine[0]["final_mark"] == 9
    assert mine[0]["assessment"] == "Biology test 1"
    other = client.get("/checking/my-results", headers=STUDENT_B).json()["results"]
    assert other == []
    # and through the transparency record too
    t = client.get("/students/s-001/transparency", headers=STUDENT_A).json()
    assert [x["final_mark"] for x in t["checked_work"]] == [9]


# ---------------------------------------------------------------- typo safeguard

def test_typo_in_keyword_yields_did_you_mean_not_silence(client):
    sugg = policy_compiler.near_matches("The extention is 9 days")
    assert len(sugg) == 1
    assert sugg[0]["key"] == "max_extension_days"
    assert sugg[0]["value"] == 9                      # their number, untouched
    assert sugg[0]["did_you_mean"] == "Maximum extension is 9 days"
    # through the propose door: the line files as a NOTE, nothing enforced
    r = client.post("/rules/propose", headers=TEACHER,
                    json={"text": "The extention is 9 days", "proposed_by": "t1"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["near_matches"] and body["near_matches"][0]["key"] == "max_extension_days"
    assert body["proposal"]["kind"] == "note"
    from app.core.policy import POLICY
    assert POLICY["max_extension_days"] == 7  # built-in default, unchanged
    assert "max_extension_days" not in policy_compiler.active_rules()[1]


def test_typo_outside_key_phrase_still_compiles(client):
    parsed = policy_compiler.parse_rules("Teh maximum extension is 7 days")
    assert parsed["max_extension_days"][0]["value"] == 7
    assert policy_compiler.near_matches("Teh maximum extension is 7 days") == []


def test_a_wrong_number_is_never_corrected(client):
    parsed = policy_compiler.parse_rules("Maximum extension is 70 days")
    assert parsed["max_extension_days"][0]["value"] == 70
    assert policy_compiler.near_matches("Maximum extension is 70 days") == []
    # and a near-match keeps the written number exactly as written
    sugg = policy_compiler.near_matches("extention is 42 days")
    assert sugg and sugg[0]["value"] == 42
    assert "42 days" in sugg[0]["did_you_mean"]
