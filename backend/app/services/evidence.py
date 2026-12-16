"""Evidence Engine (full) — similarity is EVIDENCE for human review.

Four methods are computed and reported SEPARATELY, never blended:
  * text_similarity      — 3-token shingles over prose tokens
  * code_similarity      — 5-token shingles over code tokens
  * ast_similarity       — shingles over the Python AST node-type sequence
                           (structure survives variable renaming)
  * notebook_similarity  — 3-token shingles over concatenated .ipynb cell sources

Starter/boilerplate submissions are excluded from comparison (and the
exclusion is reported). ZIP intake is defensive: path traversal and zip
bombs are rejected, size/ratio caps are enforced, and submitted code is
NEVER executed (ast.parse only builds a tree; nothing is imported or run).
No blended score is ever produced and no determination about any student
is ever made by this module — the suggested next step is a conversation
(a short viva / spot-check), not an accusation.
"""
from __future__ import annotations
import ast, io, json, re, zipfile

DISCLAIMER = ("These similarity scores are evidence for human review only. They do not "
              "decide anything about any student's work, and the separate score for each "
              "check must never be added up into a single percentage.")
SUGGESTED_NEXT_STEP = ("Hold a short viva (a brief talk) with the student(s) involved and ask them "
                       "to explain their work before deciding anything. Work looking similar "
                       "does not show how the work was made.")

# ---------------- tokenisers ----------------
def _tokens_text(content: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", content.lower())

def _tokens_code(content: str) -> list[str]:
    # strip comments, normalise whitespace; token-level (renames still share structure partially)
    lines = [re.sub(r"#.*|//.*", "", ln) for ln in content.splitlines()]
    return re.findall(r"[A-Za-z_][A-Za-z0-9_]*|\d+|==|!=|<=|>=|\+=|-=|[(){}[\]:;,.+\-*/%=<>]", " ".join(lines))

# beta.51: comparison work is bounded like everything else a file
# can feed. A huge or pathological submission must never blow the
# parser (MemoryError: parser stack overflow) or the tokenisers.
_MAX_COMPARE_CHARS = 120_000

def _ast_tokens(content: str) -> list[str] | None:
    """AST node-type sequence for Python source; None when it does not parse."""
    if len(content) > _MAX_COMPARE_CHARS:
        return None
    try:
        tree = ast.parse(content)
    except (SyntaxError, ValueError, MemoryError, RecursionError):
        return None
    return [type(n).__name__ for n in ast.walk(tree)]

def _notebook_text(content: str) -> str | None:
    """Concatenated cell sources of a .ipynb JSON document; None if invalid."""
    try:
        nb = json.loads(content)
        cells = nb.get("cells")
        if not isinstance(cells, list):
            return None
        parts = []
        for cell in cells:
            src = cell.get("source", [])
            parts.append("".join(src) if isinstance(src, list) else str(src))
        return "\n".join(parts)
    except Exception:
        return None

def _shingles(tokens: list[str], k: int) -> set[tuple]:
    return {tuple(tokens[i:i+k]) for i in range(max(0, len(tokens)-k+1))}

def _jaccard(a: set, b: set) -> float:
    if not a or not b: return 0.0
    return round(len(a & b) / len(a | b), 3)

def _excerpt(a_content: str, b_content: str, kind: str) -> str:
    toks_fn = _tokens_text if kind == "text" else _tokens_code
    a, b = toks_fn(a_content), toks_fn(b_content)
    k = 3 if kind == "text" else 5
    shared = _shingles(a, k) & _shingles(b, k)
    if not shared: return ""
    shingle = sorted(shared)[0]
    return " ".join(shingle)

def _parse_status(s: dict) -> str:
    kind = s.get("kind", "text")
    if kind == "notebook":
        return "ok" if _notebook_text(s.get("content", "")) is not None else "could not read it: not a proper notebook file"
    if kind == "code":
        return "ok" if _ast_tokens(s.get("content", "")) is not None else "ok (code structure not checked — the file is not readable Python code)"
    return "ok"

def compare(submissions: list[dict], threshold: float = 0.30) -> dict:
    """submissions: [{student_alias, kind, content, is_starter}] -> per-method
    pair scores above threshold. Methods stay separate in every pair."""
    submissions = [{**s, "content": (s.get("content") or "")[:_MAX_COMPARE_CHARS]}
                   for s in submissions]
    active = [s for s in submissions if not s.get("is_starter")]
    excluded = [s.get("student_alias") for s in submissions if s.get("is_starter")]
    inventory = [{"student_alias": s.get("student_alias"), "kind": s.get("kind", "text"),
                  "is_starter": bool(s.get("is_starter")), "parse_status": _parse_status(s)} for s in submissions]
    pairs = []
    pairs_checked = 0
    for i in range(len(active)):
        for j in range(i+1, len(active)):
            a, b = active[i], active[j]
            if a.get("kind") != b.get("kind"): continue
            kind = a.get("kind", "text")
            scores: dict[str, float] = {}
            if kind == "text":
                scores["text_similarity"] = _jaccard(_shingles(_tokens_text(a.get("content", "")), 3),
                                                     _shingles(_tokens_text(b.get("content", "")), 3))
            elif kind == "notebook":
                ta, tb = _notebook_text(a.get("content", "")), _notebook_text(b.get("content", ""))
                if ta is not None and tb is not None:
                    scores["notebook_similarity"] = _jaccard(_shingles(_tokens_text(ta), 3),
                                                             _shingles(_tokens_text(tb), 3))
            else:  # code
                scores["code_similarity"] = _jaccard(_shingles(_tokens_code(a.get("content", "")), 5),
                                                     _shingles(_tokens_code(b.get("content", "")), 5))
                aa, ab = _ast_tokens(a.get("content", "")), _ast_tokens(b.get("content", ""))
                if aa is not None and ab is not None:
                    scores["ast_similarity"] = _jaccard(_shingles(aa, 4), _shingles(ab, 4))
            if not scores:
                continue
            pairs_checked += 1
            if max(scores.values()) < threshold:
                continue
            best = max(scores.values())
            pair = {"a": a.get("student_alias"), "b": b.get("student_alias"), "kind": kind,
                    **scores,
                    "matched_excerpt": _excerpt(a.get("content", ""), b.get("content", ""), kind) if kind in {"text", "code"} else "",
                    "review_priority": "high" if best >= 0.6 else "medium",
                    "methods_note": "Each score stands on its own — never add them up into one number."}
            pairs.append(pair)
    pairs.sort(key=lambda p: -max(v for k, v in p.items() if k.endswith("_similarity")))
    return {"pairs": pairs,
            # Summary counts, persisted on the job row with this result so a
            # list view can say truthfully how many pairs were compared and
            # how many crossed the line — the pairs list itself only holds
            # the flagged ones.
            "pairs_checked": pairs_checked, "pairs_flagged": len(pairs),
            "excluded_starter": excluded,
            "excluded_boilerplate_note": (f"{len(excluded)} starter/template submission(s) were excluded from comparison: {excluded}. "
                                          "Everyone starts from the same starter code, so counting it would make every pair look alike.") if excluded else
                                         "No starter or template files were sent with this job.",
            "inventory": inventory,
            "methods_available": ["text_similarity", "code_similarity", "ast_similarity", "notebook_similarity"],
            "suggested_next_step": SUGGESTED_NEXT_STEP,
            "threshold": threshold, "disclaimer": DISCLAIMER}

# ---------------- safe ZIP intake ----------------
ZIP_MAX_ENTRIES = 50
ZIP_MAX_TOTAL_BYTES = 5_000_000
ZIP_MAX_FILE_BYTES = 512_000
ZIP_MAX_RATIO = 100  # uncompressed / compressed per file
_EXT_KIND = {".py": "code", ".txt": "text", ".md": "text", ".ipynb": "notebook"}

def intake_zip(data: bytes) -> dict:
    """Defensively unpack a submissions ZIP -> {submissions, skipped}.
    Raises ValueError with a human reason on any safety violation.
    Submitted code is only ever read as text — never executed."""
    try:
        zf = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        raise ValueError("not a valid ZIP file")
    infos = [i for i in zf.infolist() if not i.is_dir()]
    if len(infos) > ZIP_MAX_ENTRIES:
        raise ValueError(f"too many files in the ZIP ({len(infos)} — the limit is {ZIP_MAX_ENTRIES})")
    total = 0
    submissions, skipped = [], []
    for info in infos:
        name = info.filename.replace("\\", "/")
        parts = [p for p in name.split("/") if p not in {"", "."}]
        if name.startswith("/") or ".." in parts:
            raise ValueError(f"a file path in the ZIP tries to leave its folder — rejected: {info.filename}")
        total += info.file_size
        if info.file_size > ZIP_MAX_FILE_BYTES:
            raise ValueError(f"a file in the ZIP is too large: {info.filename}")
        if total > ZIP_MAX_TOTAL_BYTES:
            raise ValueError("the ZIP is too big once unpacked (the limit is 5 MB)")
        if info.compress_size > 0 and info.file_size / info.compress_size > ZIP_MAX_RATIO:
            raise ValueError(f"a file in the ZIP grows far too much when unpacked (possible zip bomb) — rejected: {info.filename}")
        base = parts[-1] if parts else name
        ext = "." + base.rsplit(".", 1)[-1].lower() if "." in base else ""
        kind = _EXT_KIND.get(ext)
        if kind is None:
            skipped.append(base)
            continue
        raw = zf.read(info)
        low = base.lower()
        is_starter = low.startswith(("starter", "template", "boilerplate")) or "starter" in [p.lower() for p in parts[:-1]]
        submissions.append({"student_alias": base.rsplit(".", 1)[0], "kind": kind,
                            "content": raw.decode("utf-8", errors="replace"), "is_starter": is_starter})
    return {"submissions": submissions, "skipped": skipped}
