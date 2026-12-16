"""beta.51 — the checking fix pass + Check work de-slop.

The owner's live test (2026-12-16/17): a maths question paper and
a scanned student PDF went into Check work on his Mac; the plain
checks ran, but the AI evaluation always waited behind a generic
"no live AI provider" line. Root cause, proven from his stored
record: the PDF reader had pulled 12,618,224 characters of
extraction garbage out of the scanned paper, stored it whole, and
the garbage broke every evaluation call — while the real refusal
reason was swallowed. His order: fix the backend so any type of
file gets done, and cut the Check work words to simple and minimal.

Pinned here:
- garbage PDF extraction reads as an honest could-not-read (never
  stored, never fed onward); a typed PDF still reads;
- stored extracted text is bounded and clean for EVERY kind
  (text, code, notebook, PDF, photo reading, pasted questions);
- no submission content can break a provider call: the evaluation
  prompt is cleaned of control characters and lone surrogates;
- the report note carries the REAL failure reason in plain words
  (free limit, refused key, timeout, missing model, no live AI) —
  never the old generic line when a live provider refused;
- page reading routes to a vision-capable provider when the main
  one is text-only and a Gemini key is configured;
- chat and page reading get a long timeout in code;
- grammar: one piece of work, never "one pieces";
- the de-slopped Check work copy: the narration essays are gone.

Live providers run on the owner's machine with his keys; here the
evaluations and page readings run against in-repo test doubles.
"""
import base64, os, tempfile, zlib
from pathlib import Path

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_beta51.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed
from app.ai import provider as provider_mod
from app.ai.provider import (FallbackProvider, ProviderError,
                             plain_failure_reason)
from app.services import checking as checking_service

TEACHER = {"X-ZT-Role": "teacher"}
QUESTIONS = "Q1. What is mitosis? (5 marks)\nQ2. What is meiosis? (5 marks)"
WORK = ("Q1 Mitosis is cell division producing two identical daughter cells. "
        "Q2 Meiosis is cell division producing four varied daughter cells.")


@pytest.fixture()
def client():
    db.reset_db()
    seed.seed_if_empty()
    return TestClient(app)


def _job(client, subs, **kw):
    body = {"created_by": "teacher-1", "title": "Biology test 1",
            "module": None, "questions": kw.get("questions", QUESTIONS),
            "criteria": "", "submissions": subs}
    if "questions_file" in kw:
        body["questions_file"] = kw["questions_file"]
    return client.post("/checking/jobs", json=body, headers=TEACHER)


def _pdf_bytes(stream_text: str) -> bytes:
    stream = zlib.compress(f"BT /F1 12 Tf ({stream_text}) Tj ET".encode())
    return (b"%PDF-1.4\n4 0 obj\n<< /Length " + str(len(stream)).encode()
            + b" /Filter /FlateDecode >>\nstream\n" + stream
            + b"\nendstream\nendobj\n%%EOF")


def _garbage_pdf_bytes() -> bytes:
    """A scanned-paper stand-in: streams full of the noise a reader
    pulls out of page images and embedded fonts — long, letter-poor,
    token-poor. The shape that produced twelve million characters
    of stored garbage on the owner's machine."""
    noise = "".join(chr(33 + (i * 37) % 60) for i in range(4000))
    stream = zlib.compress(
        (" ".join(f"({noise[i:i+80]}) Tj" for i in range(0, 4000, 80))
         ).encode("latin-1", errors="replace"))
    return (b"%PDF-1.4\n4 0 obj\n<< /Length " + str(len(stream)).encode()
            + b" /Filter /FlateDecode >>\nstream\n" + stream
            + b"\nendstream\nendobj\n%%EOF")


class _Double:
    name = "test-double"

    def __init__(self, chat_error=None, image_text=WORK, capture=None):
        self.chat_error = chat_error
        self.image_text = image_text
        self.capture = capture

    def read_image(self, image_b64, media_type, prompt):
        if isinstance(self.image_text, Exception):
            raise self.image_text
        return self.image_text

    def chat(self, system, user):
        if self.capture is not None:
            self.capture.append(user)
        if self.chat_error is not None:
            raise self.chat_error
        return ('{"per_question": [{"question": "Q1", "state": "matches", '
                '"finding": "Right.", "unsure": false, "mark": 5, '
                '"out_of": 5}], "suggested_mark": 9, "out_of": 10, '
                '"reasoning": "Sound work.", "rules_applied": []}')


# ---------------------------------------------------------- garbage PDFs

def test_garbage_pdf_is_honest_could_not_read(client):
    bad = base64.b64encode(_garbage_pdf_bytes()).decode()
    r = _job(client, [{"student_alias": "Student A", "kind": "pdf",
                       "content_b64": bad, "filename": "scan.pdf"}])
    assert r.status_code == 200, r.text
    rep = r.json()["reports"][0]
    assert rep["read_status"] == "could not be read"
    assert "scanned picture" in rep["read_note"]
    assert "photos of the pages" in rep["read_note"]
    assert rep["suggested_mark"] is None
    with db.conn() as c:
        row = c.execute("SELECT extracted_text FROM checking_reports").fetchone()
    assert row["extracted_text"] == ""  # no megatext stored, ever


def test_typed_pdf_still_reads(client, monkeypatch):
    monkeypatch.setattr(checking_service, "get_provider", lambda: _Double())
    good = base64.b64encode(_pdf_bytes(WORK)).decode()
    r = _job(client, [{"student_alias": "Student A", "kind": "pdf",
                       "content_b64": good, "filename": "work.pdf"}])
    rep = r.json()["reports"][0]
    assert rep["read_status"] == "read"
    assert rep["read_note"] == ""  # de-slop: no narration when it just reads
    assert rep["report"]["evaluation"]["status"] == "done"


def test_garbage_question_paper_falls_back_to_the_sheets(client, monkeypatch):
    monkeypatch.setattr(checking_service, "get_provider", lambda: _Double())
    bad = base64.b64encode(_garbage_pdf_bytes()).decode()
    r = _job(client, [{"student_alias": "Student A", "kind": "text",
                       "content": WORK}],
             questions="",
             questions_file={"student_alias": "paper", "kind": "pdf",
                             "content_b64": bad, "filename": "paper.pdf"})
    out = r.json()
    assert out["summary"]["questions_source"] == "the sheets themselves"
    assert "could not be read" in out["summary"]["questions_note"]
    with db.conn() as c:
        row = c.execute("SELECT questions FROM checking_jobs").fetchone()
    assert len(row["questions"]) <= checking_service.MAX_EXTRACTED_CHARS


# --------------------------------------------------- bounded, clean, always

def test_extracted_text_bounded_for_every_kind(client, monkeypatch):
    huge = "word " * 60_000  # 300,000 characters
    monkeypatch.setattr(checking_service, "get_provider",
                        lambda: _Double(image_text=huge))
    nb = ('{"cells": [{"cell_type": "code", "source": ["'
          + "x = 1\\n" * 40_000 + '"]}]}')
    subs = [
        {"student_alias": "Text", "kind": "text", "content": huge},
        {"student_alias": "Code", "kind": "code", "content": huge},
        {"student_alias": "Notebook", "kind": "notebook", "content": nb},
        {"student_alias": "Photo", "kind": "image",
         "content_b64": base64.b64encode(b"\xff\xd8fake").decode(),
         "filename": "page.jpg", "media_type": "image/jpeg"},
    ]
    r = _job(client, subs, questions="Q1. Anything? " + huge)
    assert r.status_code == 200, r.text
    with db.conn() as c:
        rows = c.execute(
            "SELECT extracted_text FROM checking_reports").fetchall()
        q = c.execute("SELECT questions FROM checking_jobs").fetchone()
    assert rows and all(
        len(row["extracted_text"]) <= checking_service.MAX_EXTRACTED_CHARS
        for row in rows)
    assert len(q["questions"]) <= checking_service.MAX_EXTRACTED_CHARS


def test_clean_text_and_garbage_detection():
    dirty = "real\x00 words\x07 here\ud800 and\udfff there\tkept\nlines"
    cleaned = checking_service.clean_text(dirty)
    assert "\x00" not in cleaned and "\ud800" not in cleaned
    assert "\t" in cleaned and "\n" in cleaned
    assert checking_service._looks_like_garbage("!@#$%^&*()_+" * 200)
    assert checking_service._looks_like_garbage("x" * 5000)
    assert not checking_service._looks_like_garbage(WORK * 20)


def test_submission_content_cannot_break_the_provider_call(client, monkeypatch):
    captured = []
    monkeypatch.setattr(checking_service, "get_provider",
                        lambda: _Double(capture=captured))
    poisoned = "Q1 answer \x00\x01\ud800\udfff with control chars \x07\x0b"
    # Sent as raw JSON bytes: lone surrogates ride in as \ud800
    # escapes, exactly as a browser would send them.
    import json as _json
    body = {"created_by": "teacher-1", "title": "Biology test 1",
            "module": None, "questions": QUESTIONS, "criteria": "",
            "submissions": [{"student_alias": "Student A", "kind": "text",
                             "content": poisoned}]}
    r = client.post("/checking/jobs",
                    content=_json.dumps(body).encode("utf-8"),
                    headers={**TEACHER, "Content-Type": "application/json"})
    rep = r.json()["reports"][0]
    assert rep["report"]["evaluation"]["status"] == "done"
    prompt = captured[0]
    assert not any(ord(ch) < 32 and ch not in "\n\t" for ch in prompt)
    assert not any(0xD800 <= ord(ch) <= 0xDFFF for ch in prompt)
    prompt.encode("utf-8")  # the encoding step that used to die


# ------------------------------------------------------- the real reason

@pytest.mark.parametrize("error,words", [
    (ProviderError("groq: adviser unavailable (groq: HTTP 429: rate limit)"),
     "free limit"),
    (ProviderError("groq: HTTP 401: invalid api key"), "key was refused"),
    (ProviderError("groq: request failed: timed out"), "too long"),
    (ProviderError("groq: HTTP 404: model not found"), "model name"),
    (ProviderError("local_deterministic: free-form chat is not available "
                   "from this provider"), "no live AI"),
])
def test_evaluation_note_carries_the_real_reason(client, monkeypatch,
                                                 error, words):
    monkeypatch.setattr(checking_service, "get_provider",
                        lambda: _Double(chat_error=error))
    r = _job(client, [{"student_alias": "Student A", "kind": "text",
                       "content": WORK}])
    ev = r.json()["reports"][0]["report"]["evaluation"]
    assert ev["status"] == "waiting"
    assert words in ev["note"]
    assert "no live AI provider is answering" not in ev["note"]


def test_image_failure_note_carries_the_real_reason(client, monkeypatch):
    monkeypatch.setattr(
        checking_service, "get_provider",
        lambda: _Double(image_text=ProviderError("gemini: HTTP 429: quota")))
    r = _job(client, [{"student_alias": "Student A", "kind": "image",
                       "content_b64": base64.b64encode(b"\xff\xd8x").decode(),
                       "filename": "page.jpg", "media_type": "image/jpeg"}])
    rep = r.json()["reports"][0]
    assert rep["read_status"] == "could not be read"
    assert "free limit" in rep["read_note"]
    assert "not guessed" in rep["read_note"]


def test_plain_failure_reason_never_leaks_machinery():
    for raw in ("groq: HTTP 500: {\"error\": \"internal\"}",
                "httpx.ConnectError: [Errno 61] Connection refused"):
        note = plain_failure_reason(ProviderError(raw))
        assert "HTTP" not in note and "groq" not in note and "{" not in note


# ------------------------------------------------------------ vision route

def test_vision_routes_to_the_vision_provider():
    text_only = _Double(image_text=ProviderError(
        "groq: image reading unavailable (groq: HTTP 400: model "
        "does not support images)"))
    vision = _Double(image_text="Q1 read from the page")
    wrapped = FallbackProvider(text_only, vision_fallback=vision)
    assert wrapped.read_image("aGVsbG8=", "image/jpeg", "read") == \
        "Q1 read from the page"


def test_vision_both_fail_stays_honest():
    wrapped = FallbackProvider(
        _Double(image_text=ProviderError("groq: HTTP 400")),
        vision_fallback=_Double(image_text=ProviderError("gemini: HTTP 429")))
    with pytest.raises(ProviderError):
        wrapped.read_image("aGVsbG8=", "image/jpeg", "read")


def test_get_provider_wires_gemini_vision_beside_groq(monkeypatch):
    monkeypatch.setenv("ZT_AI_PROVIDER", "groq")
    monkeypatch.setenv("ZT_LLM_API_KEY", "test-key")
    monkeypatch.setenv("ZT_GEMINI_API_KEY", "test-gemini-key")
    p = provider_mod.get_provider()
    assert isinstance(p, FallbackProvider)
    assert p.vision_fallback is not None
    assert p.vision_fallback.name == "gemini"
    monkeypatch.delenv("ZT_GEMINI_API_KEY")
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    p2 = provider_mod.get_provider()
    assert p2.vision_fallback is None


def test_chat_and_vision_get_a_long_timeout(monkeypatch):
    monkeypatch.delenv("ZT_LLM_TIMEOUT", raising=False)
    monkeypatch.delenv("ZT_LLM_CHAT_TIMEOUT", raising=False)
    seen = {}

    class _Capture(provider_mod._LLMProvider):
        name = "capture"

        def _chat(self, system, user, timeout=None):
            seen["chat"] = timeout
            return "ok"

        def _vision(self, image_b64, media_type, prompt, timeout=None):
            seen["vision"] = timeout
            return "ok"

    p = _Capture()
    assert p.timeout == 15  # negotiation calls stay brisk
    p.chat("s", "u")
    p.read_image("aGVsbG8=", "image/jpeg", "read")
    assert seen["chat"] >= 90 and seen["vision"] >= 90


# ---------------------------------------------------- grammar + de-slop UI

def _checking_panel_source() -> str:
    here = Path(__file__).resolve()
    candidates = [
        here.parents[2] / "frontend" / "src" / "components" / "CheckingPanel.jsx",
        here.parents[2].parent / "zerotape-frontend" / "src" / "components"
        / "CheckingPanel.jsx",
    ]
    for c in candidates:
        if c.is_file():
            # In the dev tree the frontend source of truth is the
            # sibling zerotape-frontend tree; in a clone it is the
            # repo's own frontend. Prefer whichever is newer only
            # when both exist is fragile — the sibling wins in dev,
            # and does not exist in a clone.
            if "zerotape-frontend" in str(c):
                return c.read_text(encoding="utf-8")
    for c in candidates:
        if c.is_file():
            return c.read_text(encoding="utf-8")
    raise AssertionError("CheckingPanel.jsx not found beside the backend")


def test_one_piece_of_work_never_one_pieces():
    src = _checking_panel_source()
    assert "piece${n === 1 ? '' : 's'} of work" in src
    assert "} pieces of work`" not in src


def test_check_work_copy_is_de_slopped():
    src = _checking_panel_source()
    for banned in ("pulled out and read",
                   "What ZeroTape remembers from your corrections",
                   "Start the checking",
                   "Your number is the one that goes on the record",
                   "Tell ZeroTape what to remember",
                   "photographed pages are read by the AI reader",
                   "waiting for the AI evaluation",
                   "There is no answer key: the AI checks each piece"):
        assert banned not in src, banned
    # capability kept: form, confirm, correction, lessons, retire
    for kept in ("Check it", "Confirm this mark", "Correction to remember",
                 "Remembered corrections", "Retire", "question paper"):
        assert kept in src, kept
