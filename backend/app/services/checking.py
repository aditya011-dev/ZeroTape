"""Assessment checking (beta.44, keyless since beta.48) — teacher-
uploaded work, checked, cross-checked and evaluated, with the
teacher deciding every mark.

The owner's design (2026-12-08, before the D2L connection; the
answer key removed on his order of 2026-12-09): a teacher uploads
one assessment's submissions — code and text files as the evidence
engine already reads them, PLUS photographed or scanned handwritten
pages (images) and PDFs — together with the QUESTIONS (pasted, or
uploaded as the question paper, or simply printed on the sheets
themselves, in which case the evaluation reads them from the work).
There is NO answer key: the AI checks each piece against the
question and its own knowledge of the subject, under the teacher's
marking notes, her live rules, and her earlier corrections. ZeroTape
then works in three passes:

  1. READ — text kinds are read directly; images are read through
     the configured AI provider's vision. With no live provider the
     page is recorded as COULD NOT BE READ, with the reason — its
     contents are never invented. PDFs get a best-effort stdlib
     text extraction and the same honest failure when it finds
     nothing.
  2. CHECK (deterministic) — the existing similarity evidence
     across the class set (cross-check one: work compared against
     each other, per method, never blended, never a verdict), plus
     per-question presence findings against the questions, word
     counts, and the checking rules code can apply itself (the late
     deduction, computed on the suggested mark, in the open).
  3. EVALUATE (AI, advisory) — a second, independent pass: the AI
     provider marks each read submission against the questions
     under the teacher's notes, rules and remembered corrections,
     and returns per-question findings and a SUGGESTED mark with
     its reasoning. A finding the AI is unsure of is marked as
     needing the teacher's eye, never stated flatly. Where the
     question paper prints no marks, the evaluation proposes the
     split and the report says so, in the open.

CORRECTION MEMORY (beta.48): when the teacher, while confirming,
changes a suggested mark, marks a finding as wrong, or writes a
correction in her own words, the correction is stored as a lesson
— hers, for that course — and audit-chained. The lesson re-runs
the still-unconfirmed reports in the same batch (a report it
changes is marked "adjusted by your correction"), rides into
every later checking job of hers for that course as an explicit
instruction, and is cited in each report it shapes. She can retire
a lesson at any time; a retired lesson stops applying from that
moment, and the retirement is chained too. A lesson never reaches
another teacher, or another of her courses.

Master Spec law holds throughout: no auto final grades, no
plagiarism verdict. A suggested mark is advice. Only the teacher's
own confirmation records a final mark, and that confirmation is
written into the hash-chained proof chain. With the local provider
the deterministic passes still run and the evaluation is labelled
as waiting for a live provider — never fabricated.
"""
from __future__ import annotations
import base64, json, re, uuid, zlib
from pydantic import BaseModel

from .. import db
from ..ai.provider import ProviderError, get_provider, plain_failure_reason
from . import evidence as evidence_service
from . import policy_compiler
from . import teacher_rules as teacher_rules_service

DISCLAIMER = ("Every mark here is a suggestion for the teacher. ZeroTape never "
              "records a final mark on its own — the teacher confirms or "
              "changes each one, and only that confirmation enters the record.")
TEXT_KINDS = {"text", "code", "notebook"}
MAX_TEXT_CHARS = 512_000
MAX_IMAGE_B64_CHARS = 2_800_000  # ~2 MB of image, as base64
# beta.51: whatever a file yields, what ZeroTape stores and sends
# onward is bounded and clean. A scanned PDF once yielded over
# twelve million characters of extraction garbage, which was stored
# whole and broke every AI evaluation for that job. Never again:
# extraction is capped at read time, garbage reads as an honest
# could-not-read, and no stored text exceeds this bound.
MAX_EXTRACTED_CHARS = 60_000

def clean_text(text: str) -> str:
    """Text fit to store and to send to a provider: control
    characters and lone surrogates removed (they break provider
    calls at the encoding step), everything else untouched."""
    if not text:
        return ""
    out = []
    for ch in text:
        o = ord(ch)
        if ch in "\n\t":
            out.append(ch)
        elif o < 32 or 0x7F <= o <= 0x9F or 0xD800 <= o <= 0xDFFF:
            continue
        else:
            out.append(ch)
    return "".join(out)

def _bounded(text: str) -> str:
    return clean_text(text)[:MAX_EXTRACTED_CHARS]

def _looks_like_garbage(text: str) -> bool:
    """Is this extracted text really writing, or the noise a PDF
    reader pulls out of scanned pages and embedded fonts? Judged
    on a sample: real writing is mostly letters and spaces, in
    word-sized tokens that do not repeat endlessly."""
    sample = (text or "")[:20_000]
    if len(sample.strip()) < 20:
        return True
    letters = sum(1 for ch in sample if ch.isalpha())
    spaces = sum(1 for ch in sample if ch.isspace())
    if (letters + spaces) / len(sample) < 0.55:
        return True
    tokens = sample.split()
    if not tokens:
        return True
    if sum(len(t) for t in tokens) / len(tokens) > 25:
        return True
    if len(tokens) >= 500 and len(set(tokens)) / len(tokens) < 0.02:
        return True
    return False
_OCR_PROMPT = ("Transcribe this student's handwritten answer page exactly as "
               "written, keeping the question order and any working shown. "
               "Where a word cannot be read, write [unclear]. Return only "
               "the transcription.")
_MEDIA_BY_EXT = {".jpg": "image/jpeg", ".jpeg": "image/jpeg",
                 ".png": "image/png", ".webp": "image/webp"}

# ------------------------------------------------------------- the questions

_QMARK = re.compile(r"(?im)^\s*(?:q(?:uestion)?\s*)?(\d{1,2})\s*[\.\)\:\-]\s*")
_MARKS = re.compile(r"(\d+(?:\.\d+)?)\s*marks?\b", re.I)
_STOP = {"the", "a", "an", "of", "to", "and", "or", "in", "on", "for", "is",
         "are", "was", "were", "be", "by", "with", "as", "at", "from", "that",
         "this", "it", "its", "what", "when", "which", "who", "how", "why"}

def parse_questions(questions_text: str) -> list[dict]:
    """Split a question paper into its questions: [{label, text,
    marks}]. A question starts at a line opening with Q1 / Question
    2 / 3. — the shapes teachers actually write. Marks are read
    from the question's own text when it states them ("(5 marks)").
    There is no answer key any more (beta.48): this parses the
    questions, and only the questions."""
    text = questions_text or ""
    starts = [m for m in _QMARK.finditer(text)]
    if not starts:
        return []
    out = []
    for i, m in enumerate(starts):
        end = starts[i + 1].start() if i + 1 < len(starts) else len(text)
        seg = text[m.start():end].strip()
        mk = _MARKS.search(seg)
        out.append({"label": f"Q{m.group(1)}", "text": seg,
                    "marks": float(mk.group(1)) if mk else None})
    return out

# The beta.44 name, kept for anything that still imports it.
parse_key = parse_questions

def _key_terms(text: str) -> set[str]:
    return {t for t in re.findall(r"[a-z0-9]+", (text or "").lower())
            if len(t) >= 4 and t not in _STOP}

def _question_findings(questions: list[dict], work: str) -> list[dict]:
    """Deterministic presence findings: does the written work show
    an answer for each question on the paper? A question counts as
    shown when its label appears in the work, or when a good share
    of the question's own key terms do. This is a finding for the
    teacher to weigh — never a mark and never a verdict."""
    low = (work or "").lower()
    work_terms = set(re.findall(r"[a-z0-9]+", low))
    out = []
    for q in questions:
        label_hit = re.search(rf"\bq\s*{re.escape(q['label'][1:])}\b", low) is not None
        terms = _key_terms(q["text"])
        share = (len(terms & work_terms) / len(terms)) if terms else 0.0
        present = bool(label_hit or share >= 0.6)
        out.append({"label": q["label"], "present": present,
                    "finding": (f"An answer for {q['label']} is there in the work."
                                if present else
                                f"No answer for {q['label']} could be found in the "
                                "work — worth the teacher's own look.")})
    return out

# ---------------------------------------------------------------- reading

def _pdf_text(data: bytes) -> str | None:
    """Best-effort text from a PDF with the standard library only:
    pull the content streams (FlateDecode via zlib), read the text
    they draw. Plenty of real PDFs (scanned images, exotic fonts)
    yield nothing — or worse, megabytes of noise (beta.51: a
    scanned paper yielded over twelve million characters of it).
    Extraction is therefore bounded at every step, and noise is
    refused as no text at all — the caller records that honestly
    and the teacher is pointed at page photographs instead."""
    try:
        parts: list[str] = []
        total = 0
        for m in re.finditer(rb"stream\r?\n(.*?)endstream", data, re.S):
            if total >= MAX_EXTRACTED_CHARS:
                break
            raw = m.group(1)
            try:
                # Bounded decompression: a stream may not expand
                # without limit into memory.
                chunk = zlib.decompressobj().decompress(raw, 2_000_000)
            except Exception:
                chunk = raw[:2_000_000]
            for s in re.findall(rb"\((?:[^()\\]|\\.)*\)", chunk):
                t = s[1:-1].replace(rb"\(", b"(").replace(rb"\)", b")") \
                           .replace(rb"\\", b"\\").replace(rb"\n", b" ")
                piece = t.decode("latin-1", errors="replace")
                parts.append(piece)
                total += len(piece) + 1
                if total >= MAX_EXTRACTED_CHARS:
                    break
        text = _bounded(" ".join(p for p in parts if p.strip()))
        if len(text.strip()) < 20 or _looks_like_garbage(text):
            return None
        return text
    except Exception:
        return None

def _read(sub: dict, provider) -> tuple[str, str, str]:
    """-> (extracted_text, read_status, read_note) for one submission.
    read_status is "read" or "could not be read". The note is short
    (beta.51 de-slop): empty when the file simply read, one plain
    line when it could not. Whatever the kind, the text that comes
    back is bounded and clean — nothing stored or sent onward can
    be megatext or encoding poison."""
    kind = sub.get("kind", "text")
    if kind in TEXT_KINDS:
        content = sub.get("content") or ""
        if kind == "notebook":
            nb = evidence_service._notebook_text(content)
            if nb is None:
                return "", "could not be read", "This notebook file could not be read."
            return _bounded(nb), "read", ""
        return _bounded(content), "read", ""
    if kind == "image":
        b64 = sub.get("content_b64") or ""
        if not b64:
            return "", "could not be read", "No photo arrived with this page."
        if len(b64) > MAX_IMAGE_B64_CHARS:
            return "", "could not be read", "This photo is too large (about 2 MB at most)."
        media = sub.get("media_type") or _MEDIA_BY_EXT.get(
            "." + (sub.get("filename", "").rsplit(".", 1)[-1].lower() if "." in sub.get("filename", "") else ""),
            "image/jpeg")
        try:
            text = provider.read_image(b64, media, _OCR_PROMPT)
        except ProviderError as e:
            # The provider's own error wording is machinery and stays
            # in the proof chain (beta.29 law); the teacher gets the
            # real reason in plain words (beta.51).
            return "", "could not be read", (
                f"This page could not be read — {plain_failure_reason(e)}. "
                "Its words were not guessed.")
        if not (text or "").strip():
            return "", "could not be read", "No writing could be made out on this page."
        return _bounded(text), "read", "Read from the photographed page."
    if kind == "pdf":
        b64 = sub.get("content_b64") or ""
        if not b64:
            return "", "could not be read", "No file arrived with this PDF."
        try:
            raw = base64.b64decode(b64, validate=True)
        except Exception:
            return "", "could not be read", "This file could not be read as a PDF."
        text = _pdf_text(raw)
        if text is None:
            return "", "could not be read", (
                "This PDF looks like a scanned picture of pages, so there "
                "is no text to pull out. Send photos of the pages instead "
                "— the AI reader can read those.")
        return text, "read", ""
    return "", "could not be read", f"ZeroTape cannot read a '{kind}' file yet."

# ---------------------------------------------------------------- rules

def _exact_texts() -> dict[str, str]:
    """The exact words of the live rules, recovered from the rule
    proposals that carried them (the compiled set stores who set a
    rule; the proposal keeps what they wrote). Literal enforcement
    starts with citing the rule as written, never a paraphrase."""
    out: dict[str, str] = {}
    try:
        with db.conn() as c:
            rows = c.execute(
                "SELECT text FROM rule_proposals WHERE status IN "
                "('active-by-dean', 'active-by-teacher', 'approved') "
                "ORDER BY created_at").fetchall()
    except Exception:
        return out
    for r in rows:
        for key in policy_compiler.parse_rules(r["text"]):
            out[key] = r["text"]
    return out

def checking_rules() -> dict:
    """The live assessment-checking rules: the compiled rule set's
    checking_* keys plus the pass mark, each {value, source,
    exact_text}. Only rules a teacher suggested and the Dean
    approved (or the Dean set) are here — the same approval path
    as every rule in the system."""
    _version, compiled = policy_compiler.active_rules()
    exact = _exact_texts()
    out = {}
    for k, e in compiled.items():
        if k.startswith("checking_") or k == "pass_mark_pct":
            entry = dict(e)
            if k in exact:
                entry["exact_text"] = exact[k]
            out[k] = entry
    return out

def _rules_for(module_norm: str | None) -> tuple[dict, list[dict]]:
    """The rules binding on one checking job: the core checking
    rules, overlaid with the course teacher's own live tier
    (beta.46) — her compiled values bind per key, and every live
    rule's exact words are gathered for the AI instructions and
    the reports' citations."""
    rules = checking_rules()
    teacher_texts: list[dict] = []
    if module_norm:
        for key, entry in teacher_rules_service.compiled_for_module(
                module_norm).items():
            if key.startswith("checking_") or key == "pass_mark_pct":
                rules[key] = entry
        teacher_texts = teacher_rules_service.live_texts_for_module(
            module_norm)
    return rules, teacher_texts

def _rule_line(entry: dict, text: str) -> str:
    exact = entry.get("exact_text")
    if exact:
        return f'Rule applied{text} — the rule as written: "{exact}"'
    src = entry.get("source")
    return f"Rule applied{text} (rule from: {src})." if src else f"Rule applied{text}."

# ------------------------------------------------------- correction memory

def _live_lessons(teacher: str, module: str | None) -> list[dict]:
    """The teacher's live lessons for one course — what rides into
    her next checking job there. A lesson belongs to the teacher
    who taught it and to that course; it never travels further.
    A job with no course chosen is its own scope: its lessons
    apply to her later course-less jobs, never to a coursed one
    (and a coursed lesson never leaks into a course-less job)."""
    if not teacher:
        return []
    with db.conn() as c:
        if module:
            rows = c.execute(
                "SELECT * FROM checking_lessons WHERE teacher=? AND module=? "
                "AND status='live' ORDER BY created_at",
                (teacher, module)).fetchall()
        else:
            rows = c.execute(
                "SELECT * FROM checking_lessons WHERE teacher=? "
                "AND module IS NULL AND status='live' "
                "ORDER BY created_at", (teacher,)).fetchall()
    return [dict(r) for r in rows]

def list_lessons(teacher: str) -> list[dict]:
    """All of one teacher's lessons, live and retired, newest
    first — the list she sees on the Check work page."""
    with db.conn() as c:
        rows = c.execute(
            "SELECT * FROM checking_lessons WHERE teacher=? "
            "ORDER BY created_at DESC", (teacher,)).fetchall()
    return [dict(r) for r in rows]

def _store_lesson(teacher: str, module: str | None, text: str, kind: str,
                  attaches_to: str, job_id: str, report_id: str) -> dict:
    lid = f"chl-{uuid.uuid4().hex[:6]}"
    with db.conn() as c:
        c.execute("INSERT INTO checking_lessons VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                  (lid, teacher, module, text, kind, attaches_to,
                   job_id, report_id, "live", db.now(), None))
    lesson = {"id": lid, "teacher": teacher, "module": module, "text": text,
              "kind": kind, "attaches_to": attaches_to, "job_id": job_id,
              "report_id": report_id, "status": "live"}
    db.audit_append({"kind": "checking_lesson", "lesson_id": lid,
                     "teacher": teacher, "module": module, "text": text,
                     "lesson_kind": kind, "attaches_to": attaches_to,
                     "job_id": job_id,
                     "note": "A correction the teacher taught ZeroTape while "
                             "confirming a mark. It applies to her later "
                             "checking for this course until she retires it."})
    return lesson

def retire_lesson(lesson_id: str, teacher: str) -> dict:
    """The teacher retires one of her own lessons: it stops
    applying from this moment, and the retirement is chained.
    Only the teacher who taught it can retire it."""
    with db.conn() as c:
        r = c.execute("SELECT * FROM checking_lessons WHERE id=?",
                      (lesson_id,)).fetchone()
        if not r:
            raise ValueError("no such lesson")
        if r["teacher"] != teacher:
            raise ValueError("that lesson belongs to another teacher")
        if r["status"] == "retired":
            return dict(r)
        c.execute("UPDATE checking_lessons SET status='retired', "
                  "retired_at=? WHERE id=?", (db.now(), lesson_id))
        r = c.execute("SELECT * FROM checking_lessons WHERE id=?",
                      (lesson_id,)).fetchone()
    db.audit_append({"kind": "checking_lesson_retired", "lesson_id": lesson_id,
                     "teacher": teacher, "module": r["module"],
                     "text": r["text"],
                     "note": "A remembered correction was retired by the "
                             "teacher who taught it; it no longer applies."})
    return dict(r)

# ---------------------------------------------------------------- evaluation

class _EvalQuestion(BaseModel):
    question: str
    finding: str
    state: str = ""
    unsure: bool = False
    mark: float | None = None
    out_of: float | None = None

class _EvalOut(BaseModel):
    per_question: list[_EvalQuestion] = []
    suggested_mark: float | None = None
    out_of: float | None = None
    reasoning: str = ""
    rules_applied: list[str] = []

_EVAL_SYSTEM = (
    "You are an assessment evaluator inside a university admin system. "
    "You ADVISE the teacher: you never decide a final mark, and you never "
    "accuse a student of copying — similarity evidence is attached for the "
    "teacher to weigh, and it is not part of your marking. There is NO "
    "answer key: judge each answer against the question itself and your "
    "own knowledge of the subject, applying the teacher's marking notes, "
    "the checking rules, her own rules for the class, and her earlier "
    "corrections — all exactly as written. Where the questions were not "
    "supplied separately, read them from the student's work itself (they "
    "are printed or written on the sheets) and judge the answers you find "
    "there. If you are not sure about a finding, say so: set \"unsure\" to "
    "true for that question instead of stating the finding flatly. Return "
    "ONLY a JSON object: {\"per_question\": [{\"question\": \"Q1\", \"state\": "
    "\"matches|partly|missing|wrong\", \"finding\": \"what the work shows\", "
    "\"unsure\": false, \"mark\": <number or null>, \"out_of\": <number or "
    "null>}], \"suggested_mark\": <number>, \"out_of\": <number>, "
    "\"reasoning\": \"short plain reasoning\", \"rules_applied\": [\"each "
    "rule or correction you applied, in words\"]}")

def _evaluate(provider, *, title: str, questions_text: str,
              questions_source: str, questions: list[dict], criteria: str,
              findings: list[dict], work: str, rules: dict,
              teacher_texts: list[dict] | None = None,
              lessons: list[dict] | None = None,
              marks_split: dict | None = None) -> dict:
    """The AI pass for one submission. Any provider failure — above
    all the local provider, which cannot do this at all — returns the
    honest waiting state; an evaluation is never fabricated."""
    rule_lines = []
    for k, e in rules.items():
        # The rule's exact words ride into the evaluation word-for-
        # word (literal enforcement): the AI marks under the rule as
        # the teacher wrote it, not under a paraphrase.
        written = e.get("exact_text") or e.get("source", "the rule book")
        rule_lines.append(f'- {k} = {e["value"]} — rule as written: "{written}"')
    det = "\n".join(f"- {f['finding']}" for f in findings)
    # beta.46: the class teacher's own rules ride into the
    # evaluation in her EXACT words — literal enforcement, part (b).
    teacher_block = ""
    if teacher_texts:
        joined = "\n".join(f'- "{t["text"]}" (rule by {t["teacher_name"]})'
                           for t in teacher_texts)
        teacher_block = ("\nTEACHER'S OWN RULES FOR THIS CLASS, IN HER "
                         "EXACT WORDS — judge by them as written:\n"
                         f"{joined}\n")
    # beta.48: her remembered corrections ride in the same way —
    # explicit instructions, in her own words.
    lesson_block = ""
    if lessons:
        joined = "\n".join(f'- "{l["text"]}"' for l in lessons)
        lesson_block = ("\nTEACHER'S EARLIER CORRECTIONS FOR THIS COURSE — "
                        "she taught ZeroTape these while confirming earlier "
                        "marks. Apply them as written:\n"
                        f"{joined}\n")
    if questions_text.strip():
        questions_block = f"THE QUESTIONS:\n{questions_text[:6000]}"
    else:
        questions_block = ("THE QUESTIONS: none were supplied separately — "
                           "they are printed or written on the student's "
                           "sheets. Read them from the work below and judge "
                           "the answers you find there.")
    split = marks_split or {}
    if split.get("per_question"):
        marks_block = ("MARKS: the split is settled — "
                       + ", ".join(f"{p['label']} is worth {p['marks']:g} marks"
                                   for p in split["per_question"])
                       + f" ({split.get('total'):g} in all). Give each "
                         "question a mark inside its own marks.")
    else:
        marks_block = ("MARKS: no marks split was given. Propose a fair "
                       "split yourself: give each question a mark and the "
                       "marks it is out of, and a suggested mark out of "
                       "the whole.")
    user = (f"Assessment: {title}\n\n{questions_block}\n\n"
            f"MARKING NOTES FROM THE TEACHER:\n{criteria or '(none)'}\n\n"
            f"CHECKING RULES IN FORCE:\n{chr(10).join(rule_lines) or '(none)'}\n"
            f"{teacher_block}{lesson_block}\n"
            f"{marks_block}\n\n"
            f"WHAT THE PLAIN CHECKS FOUND:\n{det or '(nothing to note)'}\n\n"
            f"THE STUDENT'S WORK, AS READ:\n{work[:12000]}")
    # beta.51: nothing a submission contains may break the provider
    # call itself — the whole prompt is cleaned before it is sent.
    user = clean_text(user)
    try:
        raw = provider.chat(_EVAL_SYSTEM, user)
    except ProviderError as e:
        # The real reason, in plain words (beta.51) — a rate limit,
        # a refused key and a missing key are different problems
        # with different fixes, and the report now says which.
        return {"status": "waiting",
                "note": (f"AI evaluation waiting — {plain_failure_reason(e)}. "
                         "The plain checks above are complete.")}
    try:
        start, end = raw.find("{"), raw.rfind("}")
        if start == -1:
            raise ValueError("no JSON object in the evaluation")
        out = _EvalOut(**json.loads(raw[start:end + 1]))
    except Exception:
        return {"status": "waiting",
                "note": ("AI evaluation waiting — the AI answered in a shape "
                         "ZeroTape could not read, so nothing from it is "
                         "recorded. The plain checks above stand.")}
    return {"status": "done",
            "per_question": [q.model_dump() for q in out.per_question],
            "suggested_mark": out.suggested_mark, "out_of": out.out_of,
            "reasoning": out.reasoning, "rules_applied": out.rules_applied}

def _judged_against(questions_source: str, criteria: str, rules: dict,
                    teacher_texts: list[dict], lessons: list[dict]) -> str:
    """The plain line every report carries: what this work was
    judged against. There is no answer key — the line says what
    stood in its place."""
    if questions_source == "the sheets themselves":
        parts = ["the questions printed on the sheets themselves"]
    elif questions_source == "the uploaded question paper":
        parts = ["the questions on the uploaded question paper"]
    else:
        parts = ["the questions"]
    if (criteria or "").strip():
        parts.append("your marking notes")
    if rules or teacher_texts:
        parts.append("your rules")
    if lessons:
        parts.append("your earlier corrections")
    return ("Checked against " + ", ".join(parts)
            + " — no answer key was used.")

def _run_pass(provider, *, title: str, questions_text: str,
              questions_source: str, questions: list[dict], criteria: str,
              work: str, sub: dict, rules: dict,
              teacher_texts: list[dict], lessons: list[dict],
              report: dict) -> tuple[dict, float | None]:
    """The AI pass plus everything code itself applies on top of it
    (the late deduction, the pass line, the citations), over a
    report whose deterministic parts are already filled. Used when
    a job is created and again when a fresh correction re-runs a
    batch-mate's evaluation — one path, so a re-run can never drift
    from the original run. Returns (report, suggested_mark)."""
    report["judged_against"] = _judged_against(
        questions_source, criteria, rules, teacher_texts, lessons)
    ev = _evaluate(provider, title=title, questions_text=questions_text,
                   questions_source=questions_source, questions=questions,
                   criteria=criteria or "",
                   findings=report.get("questions") or [], work=work,
                   rules=rules, teacher_texts=teacher_texts,
                   lessons=lessons, marks_split=report.get("marks_split"))
    report["evaluation"] = ev
    applied: list[str] = []
    for t in teacher_texts:
        if ev.get("status") == "done":
            applied.append(
                f'Teacher\'s rule for this class: "{t["text"]}" '
                f'(by {t["teacher_name"]}) — carried into the '
                "AI evaluation word for word.")
        else:
            applied.append(
                f'Teacher\'s rule for this class: "{t["text"]}" '
                f'(by {t["teacher_name"]}) — will be carried '
                "into the AI evaluation word for word when a "
                "live AI is connected.")
    report["lessons_applied"] = [
        (f'Applied from your earlier correction: "{l["text"]}"'
         if ev.get("status") == "done" else
         f'From your earlier correction: "{l["text"]}" — it will be '
         "carried into the AI evaluation when a live AI is connected.")
        for l in lessons]
    suggested = None
    late_rule = rules.get("checking_late_deduction_pct_per_day")
    working_rule = rules.get("checking_missing_working_deduction")
    # The marks split the evaluation proposed, when none was settled
    # beforehand — shown to the teacher as proposed, in the open.
    split = report.get("marks_split") or {"source": None,
                                          "per_question": [], "total": None}
    if ev.get("status") == "done" and not split.get("per_question"):
        proposed = [{"label": q["question"], "marks": q["out_of"]}
                    for q in ev.get("per_question") or []
                    if q.get("out_of") is not None]
        if proposed:
            split = {"source": "proposed by the AI evaluation",
                     "per_question": proposed,
                     "total": ev.get("out_of")
                     or sum(p["marks"] for p in proposed)}
            report["marks_split"] = split
    if ev.get("status") == "done":
        suggested = ev.get("suggested_mark")
        out_of = ev.get("out_of") or split.get("total")
        if suggested is not None:
            days_late = int(sub.get("days_late") or 0)
            if late_rule and days_late > 0:
                pct = float(late_rule["value"])
                before = float(suggested)
                suggested = round(max(0.0, before - before * pct / 100.0 * days_late), 2)
                applied.append(_rule_line(
                    late_rule,
                    f": {pct:g}% off per day late — this work was "
                    f"{days_late} day{'s' if days_late != 1 else ''} late, "
                    f"so the suggested mark moves from {before:g} to {suggested:g}"))
            if working_rule:
                applied.append(_rule_line(
                    working_rule,
                    f": {working_rule['value']} marks off if the working "
                    "is not shown — applied inside the AI evaluation"))
        report["suggested_out_of"] = out_of
        pass_rule = rules.get("pass_mark_pct")
        if pass_rule and suggested is not None and out_of:
            pct = round(float(suggested) / float(out_of) * 100.0, 1)
            mark = float(pass_rule["value"])
            above = pct >= mark
            report["pass_line"] = {
                "pass_mark_pct": mark, "mark_pct": pct,
                "standing": ("above the pass mark" if above
                             else "below the pass mark"),
                "based_on": "the suggested mark — the teacher's "
                            "confirmed mark is what counts"}
            applied.append(_rule_line(
                pass_rule,
                f": the pass mark is {mark:g}% — the suggested mark "
                f"({pct:g}%) sits {'above' if above else 'below'} it"))
    else:
        if working_rule:
            applied.append(_rule_line(
                working_rule,
                f": {working_rule['value']} marks off if the working "
                "is not shown — it will apply when the AI evaluation runs"))
    report["rules_applied"] = applied
    return report, suggested

# ---------------------------------------------------------------- the job

def create_job(created_by: str, title: str, module: str | None,
               questions_text: str, criteria: str, submissions: list[dict],
               questions_file: dict | None = None) -> dict:
    title = (title or "").strip()
    if not title:
        raise ValueError("the assessment needs a name")
    subs = [s for s in (submissions or []) if isinstance(s, dict)]
    if not subs:
        raise ValueError("send at least one piece of student work to check")
    for s in subs:
        if len(s.get("content") or "") > MAX_TEXT_CHARS:
            raise ValueError(f"one file is too large to check: {s.get('filename') or s.get('student_alias') or 'a submission'}")
    provider = get_provider()
    module_norm = (module or "").strip().upper() or None
    rules, teacher_texts = _rules_for(module_norm)
    # Her remembered corrections for this course ride into the job
    # from the first report (beta.48).
    lessons = _live_lessons(created_by, module_norm)

    # THE QUESTIONS — pasted, uploaded as the question paper, or
    # left to the sheets themselves. No answer key exists anywhere
    # in this flow (the owner's order, 2026-12-09).
    # beta.51: the questions are bounded and clean however they
    # arrive — pasted, or read from an uploaded paper (a scanned
    # paper once stored 62,441 characters of extraction noise as
    # the questions).
    questions_text = _bounded(questions_text or "")
    criteria = _bounded(criteria or "")
    questions_source = "the pasted question paper"
    questions_note = None
    if questions_file:
        ftext, fstatus, fnote = _read(questions_file, provider)
        if fstatus == "read" and ftext.strip():
            questions_text = ftext
            questions_source = "the uploaded question paper"
        else:
            questions_note = ("The question paper could not be read, so "
                              "the questions will be read from the "
                              "students' sheets.")
            questions_source = "the sheets themselves"
    if not questions_text.strip():
        questions_source = "the sheets themselves"
    questions = parse_questions(questions_text)
    # Per-question marks: the paper's own numbers win; the marks-
    # per-question rule fills in when the paper does not state them;
    # otherwise the evaluation proposes the split and the report
    # shows it as proposed.
    mpq = (rules.get("checking_marks_per_question") or {}).get("value")
    if questions and all(q["marks"] is not None for q in questions):
        marks_split = {"source": "the question paper",
                       "per_question": [{"label": q["label"],
                                          "marks": q["marks"]}
                                         for q in questions],
                       "total": sum(q["marks"] for q in questions)}
    elif questions and mpq:
        marks_split = {"source": "your marks-per-question rule",
                       "per_question": [{"label": q["label"],
                                          "marks": float(mpq)}
                                         for q in questions],
                       "total": float(mpq) * len(questions)}
    else:
        marks_split = {"source": None, "per_question": [], "total": None}

    # READ every submission first — the checks and the cross-check
    # both work on what was actually read.
    read_rows = []
    for s in subs:
        text, status, note = _read(s, provider)
        read_rows.append({"sub": s, "text": text, "read_status": status,
                          "read_note": note})

    # CROSS-CHECK (deterministic): the class set compared against
    # itself with the evidence engine — per method, never blended.
    compare_set = []
    for r in read_rows:
        if r["read_status"] != "read":
            continue
        kind = r["sub"].get("kind", "text")
        compare_set.append({"student_alias": r["sub"].get("student_alias"),
                            "kind": kind if kind in TEXT_KINDS else "text",
                            "content": r["text"],
                            "is_starter": bool(r["sub"].get("is_starter"))})
    similar_by_alias: dict[str, list[dict]] = {}
    if len(compare_set) >= 2:
        result = evidence_service.compare(compare_set)
        for pair in result.get("pairs", []):
            scores = {k: v for k, v in pair.items() if k.endswith("_similarity")}
            for me, other in ((pair["a"], pair["b"]), (pair["b"], pair["a"])):
                similar_by_alias.setdefault(me, []).append(
                    {"with": other, "methods": scores,
                     "note": "Shown as evidence for the teacher to weigh — "
                             "never a decision about either student."})

    jid = f"chk-{uuid.uuid4().hex[:6]}"
    word_rule = rules.get("checking_word_limit")
    reports = []
    counts = {"read": 0, "unread": 0, "evaluated": 0, "waiting": 0}
    with db.conn() as c:
        c.execute("INSERT INTO checking_jobs VALUES(?,?,?,?,?,?,?,?,?,?)",
                  (jid, created_by, title, module_norm,
                   "", criteria or "", "open", db.now(), None,
                   questions_text))
        for r in read_rows:
            s = r["sub"]
            alias = s.get("student_alias") or "a student"
            report: dict = {"questions": [], "findings": [], "similar_work": [],
                            "rules_applied": [], "lessons_applied": [],
                            "evaluation": None, "marks_split": marks_split,
                            "questions_source": questions_source,
                            "days_late": int(s.get("days_late") or 0),
                            "disclaimer": DISCLAIMER}
            suggested = None
            if r["read_status"] != "read":
                counts["unread"] += 1
                report["evaluation"] = {"status": "waiting",
                                        "note": "Nothing to evaluate until this work can be read."}
                report["judged_against"] = _judged_against(
                    questions_source, criteria or "", rules,
                    teacher_texts, lessons)
            else:
                counts["read"] += 1
                work = r["text"]
                qf = _question_findings(questions, work) if questions else []
                report["questions"] = qf
                wc = len(re.findall(r"[A-Za-z0-9']+", work))
                report["word_count"] = wc
                if word_rule and wc > int(word_rule["value"]):
                    report["findings"].append(
                        f"The answer runs to about {wc} words; the rule in force "
                        f"expects at most {int(word_rule['value'])}.")
                report["similar_work"] = similar_by_alias.get(alias, [])
                report, suggested = _run_pass(
                    provider, title=title, questions_text=questions_text,
                    questions_source=questions_source, questions=questions,
                    criteria=criteria or "", work=work, sub=s, rules=rules,
                    teacher_texts=teacher_texts, lessons=lessons,
                    report=report)
                if (report.get("evaluation") or {}).get("status") == "done":
                    counts["evaluated"] += 1
                else:
                    counts["waiting"] += 1
            rid = f"chr-{uuid.uuid4().hex[:6]}"
            student_id = s.get("student_id") or _resolve_student_id(alias)
            c.execute("INSERT INTO checking_reports VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                      (rid, jid, alias, student_id, s.get("kind", "text"),
                       s.get("filename"), r["read_status"], r["read_note"],
                       r["text"] if r["read_status"] == "read" else "",
                       db.jdump(report), suggested, None, None, None))
            reports.append({"report_id": rid, "student_alias": alias,
                            "student_id": student_id, "kind": s.get("kind", "text"),
                            "filename": s.get("filename"),
                            "read_status": r["read_status"], "read_note": r["read_note"],
                            "report": report, "suggested_mark": suggested,
                            "final_mark": None})
    summary = {"submissions": len(read_rows), **counts, "confirmed": 0,
               "questions_source": questions_source}
    if questions_note:
        summary["questions_note"] = questions_note
    with db.conn() as c:
        c.execute("UPDATE checking_jobs SET summary=? WHERE id=?",
                  (db.jdump(summary), jid))
    db.audit_append({"kind": "checking_job", "job_id": jid, "by": created_by,
                     "title": title, "module": module_norm,
                     "questions_source": questions_source,
                     "lessons_applied": len(lessons),
                     **counts})
    return {"job_id": jid, "status": "open", "title": title,
            "module": module_norm,
            "summary": summary, "reports": reports,
            "rules_in_force": {k: e["value"] for k, e in rules.items()},
            "disclaimer": DISCLAIMER}

def _resolve_student_id(alias: str) -> str | None:
    if not alias:
        return None
    with db.conn() as c:
        r = c.execute("SELECT id FROM students WHERE alias=?", (alias,)).fetchone()
    return r["id"] if r else None

def _job_row(r) -> dict:
    return {"job_id": r["id"], "created_by": r["created_by"], "title": r["title"],
            "module": r["module"], "status": r["status"],
            "created_at": r["created_at"], "summary": db.jload(r["summary"], {})}

def _report_row(r) -> dict:
    return {"report_id": r["id"], "student_alias": r["student_alias"],
            "student_id": r["student_id"], "kind": r["kind"],
            "filename": r["filename"], "read_status": r["read_status"],
            "read_note": r["read_note"], "report": db.jload(r["report"], {}),
            "suggested_mark": r["suggested_mark"], "final_mark": r["final_mark"],
            "confirmed_by": r["confirmed_by"], "confirmed_at": r["confirmed_at"]}

def list_jobs() -> list[dict]:
    with db.conn() as c:
        rows = c.execute("SELECT * FROM checking_jobs ORDER BY created_at").fetchall()
    return [_job_row(r) for r in rows]

def get_job(jid: str) -> dict | None:
    with db.conn() as c:
        r = c.execute("SELECT * FROM checking_jobs WHERE id=?", (jid,)).fetchone()
        if not r:
            return None
        reps = c.execute("SELECT * FROM checking_reports WHERE job_id=? "
                         "ORDER BY student_alias", (jid,)).fetchall()
    out = _job_row(r)
    # beta.48: the job carries its questions, never an answer key.
    # Rows written before beta.48 hold the old key text in the
    # answer_key column; it is not surfaced as a key any more.
    out["questions"] = (r["questions"] if "questions" in r.keys()
                        else None) or ""
    out["criteria"] = r["criteria"]
    out["reports"] = [_report_row(x) for x in reps]
    out["disclaimer"] = DISCLAIMER
    return out

def _apply_lesson_to_batch(jid: str, lesson: dict, provider) -> int:
    """A fresh correction re-runs the still-unconfirmed, already-
    evaluated reports in the same batch with the lesson included.
    A report whose evaluation actually changes is marked as
    adjusted by the correction. Returns how many were adjusted."""
    with db.conn() as c:
        job = c.execute("SELECT * FROM checking_jobs WHERE id=?",
                        (jid,)).fetchone()
    if not job:
        return 0
    module_norm = job["module"]
    rules, teacher_texts = _rules_for(module_norm)
    lessons = _live_lessons(job["created_by"], module_norm)
    questions_text = (job["questions"] if "questions" in job.keys()
                      else "") or ""
    questions = parse_questions(questions_text)
    summary = db.jload(job["summary"], {})
    questions_source = summary.get("questions_source",
                                   "the pasted question paper")
    adjusted = 0
    with db.conn() as c:
        rows = c.execute(
            "SELECT * FROM checking_reports WHERE job_id=? AND "
            "final_mark IS NULL", (job["id"],)).fetchall()
    for r in rows:
        report = db.jload(r["report"], {})
        ev = report.get("evaluation") or {}
        if r["read_status"] != "read" or ev.get("status") != "done":
            continue
        before = (r["suggested_mark"],
                  json.dumps(ev.get("per_question") or [], sort_keys=True))
        # The re-run must reproduce the code-applied parts of the
        # original run — above all the late deduction, which is
        # computed from the submission's own days-late, kept on the
        # report for exactly this.
        sub = {"days_late": int(report.get("days_late") or 0)}
        new_report, new_suggested = _run_pass(
            provider, title=job["title"], questions_text=questions_text,
            questions_source=questions_source, questions=questions,
            criteria=job["criteria"] or "", work=r["extracted_text"] or "",
            sub=sub, rules=rules, teacher_texts=teacher_texts,
            lessons=lessons, report=dict(report))
        new_ev = new_report.get("evaluation") or {}
        after = (new_suggested,
                 json.dumps(new_ev.get("per_question") or [], sort_keys=True))
        if after != before:
            new_report["adjusted_by_correction"] = lesson["text"]
            adjusted += 1
        with db.conn() as c:
            c.execute("UPDATE checking_reports SET report=?, "
                      "suggested_mark=? WHERE id=?",
                      (db.jdump(new_report), new_suggested, r["id"]))
    if adjusted:
        db.audit_append({"kind": "checking_lesson_applied",
                         "lesson_id": lesson["id"], "job_id": job["id"],
                         "adjusted_reports": adjusted,
                         "note": "The teacher's fresh correction re-ran "
                                 "the unconfirmed reports in its batch; "
                                 "these are the ones it changed."})
    return adjusted

def confirm_mark(jid: str, student_alias: str, final_mark: float,
                 confirmed_by: str, correction: str = "",
                 wrong_question: str | None = None) -> dict:
    """The ONLY way a final mark enters the record: the teacher's own
    confirmation (their number — they may keep the suggestion or
    change it). Written into the proof chain.

    A confirmation can also teach (beta.48): a correction in the
    teacher's words, a finding marked wrong, or a changed mark is
    stored as a lesson for her and this course, applied to the
    batch-mates still waiting and to her later jobs there."""
    correction = (correction or "").strip()
    with db.conn() as c:
        r = c.execute("SELECT * FROM checking_reports WHERE job_id=? AND "
                      "student_alias=?", (jid, student_alias)).fetchone()
        if not r:
            raise ValueError("no checked work for that student in this job")
        job = c.execute("SELECT * FROM checking_jobs WHERE id=?",
                        (jid,)).fetchone()
        # The pass line is re-judged on the mark the TEACHER confirmed
        # — that is the mark that counts.
        report = db.jload(r["report"], {})
        rules, _texts = _rules_for(job["module"] if job else None)
        pass_rule = rules.get("pass_mark_pct")
        out_of = report.get("suggested_out_of")
        if pass_rule and out_of:
            pct = round(float(final_mark) / float(out_of) * 100.0, 1)
            mark = float(pass_rule["value"])
            report["pass_line"] = {
                "pass_mark_pct": mark, "mark_pct": pct,
                "standing": ("above the pass mark" if pct >= mark
                             else "below the pass mark"),
                "based_on": "the mark the teacher confirmed"}
        c.execute("UPDATE checking_reports SET final_mark=?, confirmed_by=?, "
                  "confirmed_at=?, report=? WHERE id=?",
                  (float(final_mark), confirmed_by, db.now(),
                   db.jdump(report), r["id"]))
        left = c.execute("SELECT COUNT(*) n FROM checking_reports WHERE "
                         "job_id=? AND final_mark IS NULL", (jid,)).fetchone()["n"]
        done = c.execute("SELECT COUNT(*) n FROM checking_reports WHERE "
                         "job_id=? AND final_mark IS NOT NULL", (jid,)).fetchone()["n"]
        job_row = c.execute("SELECT summary FROM checking_jobs WHERE id=?", (jid,)).fetchone()
        summary = db.jload(job_row["summary"], {}) if job_row else {}
        summary["confirmed"] = done
        c.execute("UPDATE checking_jobs SET status=?, summary=? WHERE id=?",
                  ("marks recorded" if left == 0 else "open", db.jdump(summary), jid))
        r2 = c.execute("SELECT * FROM checking_reports WHERE id=?", (r["id"],)).fetchone()
    db.audit_append({"kind": "marks_confirmed", "job_id": jid,
                     "student_alias": student_alias,
                     "student_id": r["student_id"],
                     "final_mark": float(final_mark), "by": confirmed_by,
                     "text": "A final mark was recorded by the teacher's own "
                             "confirmation — the system's suggestion never "
                             "becomes a mark on its own."})
    out = _report_row(r2)
    # ---- the teaching moment: a correction becomes a lesson
    lesson = None
    suggested = r["suggested_mark"]
    teacher = job["created_by"] if job else confirmed_by
    module_norm = job["module"] if job else None
    if correction:
        lesson = _store_lesson(
            teacher, module_norm, correction, "words",
            wrong_question or "the whole paper", jid, r["id"])
    elif wrong_question:
        lesson = _store_lesson(
            teacher, module_norm,
            f"On the {job['title'] if job else 'assessment'} checking, the "
            f"finding for {wrong_question} was marked wrong by the teacher.",
            "finding", wrong_question, jid, r["id"])
    elif suggested is not None and float(final_mark) != float(suggested):
        lesson = _store_lesson(
            teacher, module_norm,
            f"On the {job['title'] if job else 'assessment'} checking, the "
            f"suggested mark of {float(suggested):g} was changed to "
            f"{float(final_mark):g} by the teacher.",
            "mark", "the mark", jid, r["id"])
    out["lesson"] = lesson
    out["adjusted_in_batch"] = 0
    if lesson and job:
        out["adjusted_in_batch"] = _apply_lesson_to_batch(
            jid, lesson, get_provider())
    return out

def results_for_student(student_id: str) -> list[dict]:
    """A student's own confirmed results — only marks a teacher has
    confirmed, only their own. Suggestions are never shown to
    students: until the teacher confirms, there is nothing to show."""
    if not student_id:
        return []
    with db.conn() as c:
        rows = c.execute(
            "SELECT cr.*, cj.title, cj.module FROM checking_reports cr "
            "JOIN checking_jobs cj ON cj.id = cr.job_id "
            "WHERE cr.student_id=? AND cr.final_mark IS NOT NULL "
            "ORDER BY cr.confirmed_at", (student_id,)).fetchall()
    return [{"job_id": r["job_id"], "assessment": r["title"], "module": r["module"],
             "final_mark": r["final_mark"], "confirmed_by": r["confirmed_by"],
             "confirmed_at": r["confirmed_at"]} for r in rows]
