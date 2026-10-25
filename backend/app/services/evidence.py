"""Evidence Engine slice — similarity is EVIDENCE for human review.
Methods are reported SEPARATELY (text shingles vs code tokens). Starter /
template submissions are excluded. No blended score is ever produced, and
no determination about any student is ever made by this module."""
from __future__ import annotations
import re

DISCLAIMER = ("Similarity is evidence for human review only. It is not a determination "
              "about any student's work, and these separate method scores must never be "
              "combined into a single percentage.")

def _tokens_text(content: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", content.lower())

def _tokens_code(content: str) -> list[str]:
    # strip comments, normalise whitespace; token-level (renames still share structure partially)
    lines = [re.sub(r"#.*|//.*", "", ln) for ln in content.splitlines()]
    return re.findall(r"[A-Za-z_][A-Za-z0-9_]*|\d+|==|!=|<=|>=|\+=|-=|[(){}[\]:;,.+\-*/%=<>]", " ".join(lines))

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

def compare(submissions: list[dict], threshold: float = 0.30) -> list[dict]:
    """submissions: [{student_alias, kind, content, is_starter}] -> pairs above threshold, per kind."""
    active = [s for s in submissions if not s.get("is_starter")]
    excluded = [s.get("student_alias") for s in submissions if s.get("is_starter")]
    pairs = []
    for i in range(len(active)):
        for j in range(i+1, len(active)):
            a, b = active[i], active[j]
            if a.get("kind") != b.get("kind"): continue
            kind = a.get("kind", "text")
            toks = _tokens_text if kind == "text" else _tokens_code
            k = 3 if kind == "text" else 5
            sim = _jaccard(_shingles(toks(a.get("content", "")), k), _shingles(toks(b.get("content", "")), k))
            if sim >= threshold:
                pair = {"a": a.get("student_alias"), "b": b.get("student_alias"), "kind": kind,
                        "matched_excerpt": _excerpt(a.get("content", ""), b.get("content", ""), kind),
                        "review_priority": "high" if sim >= 0.6 else "medium"}
                if kind == "text": pair["text_similarity"] = sim
                else: pair["code_similarity"] = sim
                pairs.append(pair)
    return {"pairs": sorted(pairs, key=lambda p: -(p.get("text_similarity") or p.get("code_similarity") or 0)),
            "excluded_starter": excluded, "threshold": threshold, "disclaimer": DISCLAIMER}
