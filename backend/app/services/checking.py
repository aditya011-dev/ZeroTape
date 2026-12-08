"""Assessment checking (beta.44) — teacher-uploaded work, checked,
cross-checked and evaluated, with the teacher deciding every mark.

The owner's interim design (2026-12-08, before the D2L connection):
a teacher uploads one assessment's submissions — code and text files
as the evidence engine already reads them, PLUS photographed or
scanned handwritten pages (images) and PDFs — together with the
answer key / marking criteria. ZeroTape then works in three passes:

  1. READ — text kinds are read directly; images are read through
     the configured AI provider's vision. With no live provider the
     page is recorded as COULD NOT BE READ, with the reason — its
     contents are never invented. PDFs get a best-effort stdlib text
     extraction and the same honest failure when it finds nothing.
  2. CHECK (deterministic) — the existing similarity evidence across
     the class set (cross-check one: work compared against each
     other, per method, never blended, never a verdict), plus
     per-question presence findings against the key, word counts,
     and the checking rules code can apply itself (the late
     deduction, computed on the suggested mark, in the open).
  3. EVALUATE (AI, advisory) — a second, independent pass: the AI
     provider marks each read submission against the key/criteria
     under the teacher's approved checking rules and returns
     per-question findings and a SUGGESTED mark with its reasoning.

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
from ..ai.provider import ProviderError, get_provider
from . import evidence as evidence_service
from . import policy_compiler
from . import teacher_rules as teacher_rules_service

DISCLAIMER = ("Every mark here is a suggestion for the teacher. ZeroTape never "
              "records a final mark on its own — the teacher confirms or "
              "changes each one, and only that confirmation enters the record.")
TEXT_KINDS = {"text", "code", "notebook"}
MAX_TEXT_CHARS = 512_000
MAX_IMAGE_B64_CHARS = 2_800_000  # ~2 MB of image, as base64
_OCR_PROMPT = ("Transcribe this student's handwritten answer page exactly as "
               "written, keeping the question order and any working shown. "
               "Where a word cannot be read, write [unclear]. Return only "
               "the transcription.")
_MEDIA_BY_EXT = {".jpg": "image/jpeg", ".jpeg": "image/jpeg",
                 ".png": "image/png", ".webp": "image/webp"}

# ---------------------------------------------------------------- the key

_QMARK = re.compile(r"(?im)^\s*(?:q(?:uestion)?\s*)?(\d{1,2})\s*[\.\)\:\-]\s*")
_MARKS = re.compile(r"(\d+(?:\.\d+)?)\s*marks?\b", re.I)
_STOP = {"the", "a", "an", "of", "to", "and", "or", "in", "on", "for", "is",
         "are", "was", "were", "be", "by", "with", "as", "at", "from", "that",
         "this", "it", "its", "what", "when", "which", "who", "how", "why"}

def parse_key(answer_key: str) -> list[dict]:
    """Split an answer key into its questions: [{label, text, marks}].
    A question starts at a line opening with Q1 / Question 2 / 3. —
    the shapes teachers actually write. Marks are read from the
    question's own text when it states them ("(5 marks)")."""
    text = answer_key or ""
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

def _key_terms(text: str) -> set[str]:
    return {t for t in re.findall(r"[a-z0-9]+", (text or "").lower())
            if len(t) >= 4 and t not in _STOP}

def _question_findings(questions: list[dict], work: str) -> list[dict]:
    """Deterministic presence findings: does the written work show an
    answer for each question in the key? A question counts as shown
    when its label appears in the work, or when a good share of the
    key's own key terms for it do. This is a finding for the teacher
    to weigh — never a mark and never a verdict."""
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
    yield nothing — the caller records that honestly."""
    try:
        parts: list[str] = []
        for m in re.finditer(rb"stream\r?\n(.*?)endstream", data, re.S):
            raw = m.group(1)
            try:
                chunk = zlib.decompress(raw)
            except Exception:
                chunk = raw
            for s in re.findall(rb"\((?:[^()\\]|\\.)*\)", chunk):
                t = s[1:-1].replace(rb"\(", b"(").replace(rb"\)", b")") \
                           .replace(rb"\\", b"\\").replace(rb"\n", b" ")
                parts.append(t.decode("latin-1", errors="replace"))
        text = " ".join(p for p in parts if p.strip())
        return text if len(text.strip()) >= 20 else None
    except Exception:
        return None

def _read(sub: dict, provider) -> tuple[str, str, str]:
    """-> (extracted_text, read_status, read_note) for one submission.
    read_status is "read" or "could not be read"; the note always says
    plainly how the text was got, or why there is none."""
    kind = sub.get("kind", "text")
    if kind in TEXT_KINDS:
        content = sub.get("content") or ""
        if kind == "notebook":
            nb = evidence_service._notebook_text(content)
            if nb is None:
                return "", "could not be read", "The notebook file could not be read as a notebook."
            return nb, "read", "Read from the notebook's cells."
        return content, "read", "Read from the file as sent."
    if kind == "image":
        b64 = sub.get("content_b64") or ""
        if not b64:
            return "", "could not be read", "No image data arrived with this page."
        if len(b64) > MAX_IMAGE_B64_CHARS:
            return "", "could not be read", "The image is larger than ZeroTape can take in (about 2 MB)."
        media = sub.get("media_type") or _MEDIA_BY_EXT.get(
            "." + (sub.get("filename", "").rsplit(".", 1)[-1].lower() if "." in sub.get("filename", "") else ""),
            "image/jpeg")
        try:
            text = provider.read_image(b64, media, _OCR_PROMPT)
        except ProviderError:
            # The provider's own error wording is machinery — it is
            # logged in the proof chain by the provider cascade and
            # never shown in a user view (beta.29 law).
            return "", "could not be read", (
                "This handwritten page could not be read here: ZeroTape's AI "
                "reader is not live on this machine, so the page's words were "
                "not guessed at. The page itself is kept with the job, and it "
                "can be read once a live AI key is set.")
        if not (text or "").strip():
            return "", "could not be read", "The AI reader looked at this page and could make out no writing on it."
        return text, "read", "Read from the photographed page by the AI reader. Wording is the reader's best reading of the handwriting."
    if kind == "pdf":
        b64 = sub.get("content_b64") or ""
        if not b64:
            return "", "could not be read", "No file data arrived with this PDF."
        try:
            raw = base64.b64decode(b64, validate=True)
        except Exception:
            return "", "could not be read", "The file that arrived is not readable as a PDF."
        text = _pdf_text(raw)
        if text is None:
            return "", "could not be read", (
                "No readable text could be pulled out of this PDF here — it may "
                "be a scanned picture of pages rather than written text. It is "
                "kept with the job; sending the pages as photographs lets the "
                "AI reader read them once a live AI key is set.")
        return text, "read", "The PDF's own text was pulled out and read."
    return "", "could not be read", f"ZeroTape does not know how to read a '{kind}' submission."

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

def _rule_line(entry: dict, text: str) -> str:
    exact = entry.get("exact_text")
    if exact:
        return f'Rule applied{text} — the rule as written: "{exact}"'
    src = entry.get("source")
    return f"Rule applied{text} (rule from: {src})." if src else f"Rule applied{text}."

# ---------------------------------------------------------------- evaluation

class _EvalQuestion(BaseModel):
    question: str
    finding: str
    state: str = ""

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
    "teacher to weigh, and it is not part of your marking. Mark the work "
    "against the answer key and criteria you are given, question by "
    "question, applying the checking rules you are given. Return ONLY a "
    "JSON object: {\"per_question\": [{\"question\": \"Q1\", \"state\": "
    "\"matches|partly|missing|wrong\", \"finding\": \"what the work shows\"}], "
    "\"suggested_mark\": <number>, \"out_of\": <number>, \"reasoning\": "
    "\"short plain reasoning\", \"rules_applied\": [\"each rule you applied, "
    "in words\"]}")

def _evaluate(provider, *, title: str, key_text: str, criteria: str,
              questions: list[dict], findings: list[dict], work: str,
              rules: dict, teacher_texts: list[dict] | None = None) -> dict:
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
    user = (f"Assessment: {title}\n\nANSWER KEY:\n{key_text[:6000]}\n\n"
            f"MARKING NOTES FROM THE TEACHER:\n{criteria or '(none)'}\n\n"
            f"CHECKING RULES IN FORCE:\n{chr(10).join(rule_lines) or '(none)'}\n"
            f"{teacher_block}\n"
            f"WHAT THE PLAIN CHECKS FOUND:\n{det or '(nothing to note)'}\n\n"
            f"THE STUDENT'S WORK, AS READ:\n{work[:12000]}")
    try:
        raw = provider.chat(_EVAL_SYSTEM, user)
    except ProviderError:
        return {"status": "waiting",
                "note": ("The AI evaluation has not run: no live AI provider is "
                         "answering on this machine. The plain checks above are "
                         "complete, and the evaluation will run where a live AI "
                         "key is set.")}
    try:
        start, end = raw.find("{"), raw.rfind("}")
        if start == -1:
            raise ValueError("no JSON object in the evaluation")
        out = _EvalOut(**json.loads(raw[start:end + 1]))
    except Exception:
        return {"status": "waiting",
                "note": ("The AI evaluation answered in a shape ZeroTape could "
                         "not read, so nothing from it is recorded. The plain "
                         "checks above stand.")}
    return {"status": "done",
            "per_question": [q.model_dump() for q in out.per_question],
            "suggested_mark": out.suggested_mark, "out_of": out.out_of,
            "reasoning": out.reasoning, "rules_applied": out.rules_applied}

# ---------------------------------------------------------------- the job

def create_job(created_by: str, title: str, module: str | None,
               answer_key: str, criteria: str, submissions: list[dict]) -> dict:
    title = (title or "").strip()
    if not title:
        raise ValueError("the assessment needs a name")
    if not (answer_key or "").strip():
        raise ValueError("the answer key is needed — the checking is done against it")
    subs = [s for s in (submissions or []) if isinstance(s, dict)]
    if not subs:
        raise ValueError("send at least one piece of student work to check")
    for s in subs:
        if len(s.get("content") or "") > MAX_TEXT_CHARS:
            raise ValueError(f"one file is too large to check: {s.get('filename') or s.get('student_alias') or 'a submission'}")
    provider = get_provider()
    rules = checking_rules()
    # beta.46: the teacher tier overlays the core FOR THIS CLASS —
    # her compiled values bind per key (pass mark included), and
    # every live rule's exact words are gathered for the AI
    # instructions and the reports' citations.
    module_norm = (module or "").strip().upper() or None
    teacher_texts: list[dict] = []
    if module_norm:
        for key, entry in teacher_rules_service.compiled_for_module(
                module_norm).items():
            if key.startswith("checking_") or key == "pass_mark_pct":
                rules[key] = entry
        teacher_texts = teacher_rules_service.live_texts_for_module(
            module_norm)
    questions = parse_key(answer_key)
    # Per-question marks: the key's own numbers win; the marks-per-
    # question rule fills in when the key does not state them.
    mpq = (rules.get("checking_marks_per_question") or {}).get("value")
    out_of = None
    if questions:
        if all(q["marks"] is not None for q in questions):
            out_of = sum(q["marks"] for q in questions)
        elif mpq:
            out_of = float(mpq) * len(questions)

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
    late_rule = rules.get("checking_late_deduction_pct_per_day")
    word_rule = rules.get("checking_word_limit")
    working_rule = rules.get("checking_missing_working_deduction")
    reports = []
    counts = {"read": 0, "unread": 0, "evaluated": 0, "waiting": 0}
    with db.conn() as c:
        c.execute("INSERT INTO checking_jobs VALUES(?,?,?,?,?,?,?,?,?)",
                  (jid, created_by, title, (module or "").strip().upper() or None,
                   answer_key, criteria or "", "open", db.now(), None))
        for r in read_rows:
            s = r["sub"]
            alias = s.get("student_alias") or "a student"
            report: dict = {"questions": [], "findings": [], "similar_work": [],
                            "rules_applied": [], "evaluation": None,
                            "disclaimer": DISCLAIMER}
            suggested = None
            if r["read_status"] != "read":
                counts["unread"] += 1
                report["evaluation"] = {"status": "waiting",
                                        "note": "There is nothing to evaluate until this work can be read."}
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
                ev = _evaluate(provider, title=title, key_text=answer_key,
                               criteria=criteria or "", questions=questions,
                               findings=qf, work=work, rules=rules,
                               teacher_texts=teacher_texts)
                report["evaluation"] = ev
                for t in teacher_texts:
                    if ev.get("status") == "done":
                        report["rules_applied"].append(
                            f'Teacher\'s rule for this class: "{t["text"]}" '
                            f'(by {t["teacher_name"]}) — carried into the '
                            "AI evaluation word for word.")
                    else:
                        report["rules_applied"].append(
                            f'Teacher\'s rule for this class: "{t["text"]}" '
                            f'(by {t["teacher_name"]}) — will be carried '
                            "into the AI evaluation word for word when a "
                            "live AI is connected.")
                if ev.get("status") == "done":
                    counts["evaluated"] += 1
                    suggested = ev.get("suggested_mark")
                    ev_out = ev.get("out_of") or out_of
                    if suggested is not None:
                        days_late = int(s.get("days_late") or 0)
                        if late_rule and days_late > 0:
                            pct = float(late_rule["value"])
                            before = float(suggested)
                            suggested = round(max(0.0, before - before * pct / 100.0 * days_late), 2)
                            report["rules_applied"].append(_rule_line(
                                late_rule,
                                f": {pct:g}% off per day late — this work was "
                                f"{days_late} day{'s' if days_late != 1 else ''} late, "
                                f"so the suggested mark moves from {before:g} to {suggested:g}"))
                        if working_rule:
                            report["rules_applied"].append(_rule_line(
                                working_rule,
                                f": {working_rule['value']} marks off if the working "
                                "is not shown — applied inside the AI evaluation"))
                    report["suggested_out_of"] = ev_out
                    pass_rule = rules.get("pass_mark_pct")
                    if pass_rule and suggested is not None and ev_out:
                        pct = round(float(suggested) / float(ev_out) * 100.0, 1)
                        mark = float(pass_rule["value"])
                        above = pct >= mark
                        report["pass_line"] = {
                            "pass_mark_pct": mark, "mark_pct": pct,
                            "standing": ("above the pass mark" if above
                                         else "below the pass mark"),
                            "based_on": "the suggested mark — the teacher's "
                                        "confirmed mark is what counts"}
                        report["rules_applied"].append(_rule_line(
                            pass_rule,
                            f": the pass mark is {mark:g}% — the suggested mark "
                            f"({pct:g}%) sits {'above' if above else 'below'} it"))
                else:
                    counts["waiting"] += 1
                    if working_rule:
                        report["rules_applied"].append(_rule_line(
                            working_rule,
                            f": {working_rule['value']} marks off if the working "
                            "is not shown — it will apply when the AI evaluation runs"))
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
    summary = {"submissions": len(read_rows), **counts, "confirmed": 0}
    with db.conn() as c:
        c.execute("UPDATE checking_jobs SET summary=? WHERE id=?",
                  (db.jdump(summary), jid))
    db.audit_append({"kind": "checking_job", "job_id": jid, "by": created_by,
                     "title": title, "module": (module or "").strip().upper() or None,
                     **counts})
    return {"job_id": jid, "status": "open", "title": title,
            "module": (module or "").strip().upper() or None,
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
    out["answer_key"] = r["answer_key"]
    out["criteria"] = r["criteria"]
    out["reports"] = [_report_row(x) for x in reps]
    out["disclaimer"] = DISCLAIMER
    return out

def confirm_mark(jid: str, student_alias: str, final_mark: float,
                 confirmed_by: str) -> dict:
    """The ONLY way a final mark enters the record: the teacher's own
    confirmation (their number — they may keep the suggestion or
    change it). Written into the proof chain."""
    with db.conn() as c:
        r = c.execute("SELECT * FROM checking_reports WHERE job_id=? AND "
                      "student_alias=?", (jid, student_alias)).fetchone()
        if not r:
            raise ValueError("no checked work for that student in this job")
        # The pass line is re-judged on the mark the TEACHER confirmed
        # — that is the mark that counts.
        report = db.jload(r["report"], {})
        pass_rule = checking_rules().get("pass_mark_pct")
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
        job = c.execute("SELECT summary FROM checking_jobs WHERE id=?", (jid,)).fetchone()
        summary = db.jload(job["summary"], {}) if job else {}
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
    return _report_row(r2)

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
