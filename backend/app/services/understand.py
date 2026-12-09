"""Understanding-first question answering (v2.0.0-beta.50).

The owner's architecture order (2026-12-09): "We don't want it
this way, we need the verdict." The pattern-matching gatekeeper
as the FIRST reader of a question is rejected. When a live
provider is configured, the AI reads the question first — any
phrasing — and chooses which record tools answer it. The
deterministic record skills (the beta.43.1/49 families) become
TOOLS: they still compute every fact from the database exactly
as they do on the pattern path, scoped by the asker's seat
world (beta.45) exactly as before. The AI then composes the
final answer ONLY from the facts the tools returned, and a
grounding check verifies the composition before it is shown:
every number and every name in it must trace to a tool-returned
fact, or the composed text is rejected and the tools' own
deterministic rendering is shown instead.

The guardrails, not weakened:
- the AI may never state a record fact no tool returned — if
  the tools return nothing, this layer returns nothing, and
  the honest not-in-the-record path answers as before;
- tool results are seat-scoped by construction (the builders
  scope them); the AI cannot widen a seat's world by asking —
  a tool asked about a course outside the asker's world
  returns the not-your-course answer, and that is the only
  fact the composer ever sees;
- a malformed or unavailable tool choice degrades to the
  deterministic pattern path, never to invention;
- negotiation and decisions are untouched — B8 stands; this
  layer changes question-answering only.

Offline floor: with the local provider this layer returns None
immediately and behaviour is the widened deterministic net
(beta.49/43.1) — never worse than before. The AI-led path is
exercised in tests through the in-repo test-double provider
(tests/test_beta50.py), which scripts the tool choices.
"""
from __future__ import annotations

import json
import re

from ..ai.provider import ProviderError

# The record families reachable as tools. Signal tools dispatch
# through ask._record_intent_answer with a forced signal; the
# rest call the named builders factored out of fixed_answer.
_SIGNAL_TOOLS = {
    "failing_count", "top_scorer", "falling_behind",
    "course_status", "rankings", "planner", "date_clashes",
    "meetings", "jobs", "rules_in_force", "checking_results",
    "standing",
}
TOOLS = _SIGNAL_TOOLS | {
    "meet_status", "decision_counts", "at_risk", "collisions",
    "vetoed", "contracts_by_agent", "agent_trust", "cost",
    "audit_chain", "who_does_what", "triage", "check",
}

_TOOL_LINES = """- failing_count: how many students are under the pass mark in a course, and what share of the class that is
- top_scorer: who has the highest marks in a course
- rankings: the best and worst students by marks, in a course or overall
- falling_behind: which named students are failing or falling behind in a course
- course_status: how a course stands, or how the asker's courses stand
- standing: a student's own marks, or a named student's marks
- planner: deadlines and what is coming up
- date_clashes: deadlines falling on the same day or clashing
- collisions: students whose deadlines are piling up
- meetings: the asker's meetings
- meet_status: whether a meeting was agreed, approved, accepted or answered
- jobs: the asker's own jobs — what needs them, what is waiting, what is done
- rules_in_force: the pass mark and the rules in force for a course
- checking_results: a student's confirmed checking results
- decision_counts: how many decisions, proposals or contracts there are, and their statuses
- vetoed: proposals caught by the fairness rules
- contracts_by_agent: what a named agent proposed (person = the agent's name: Dean, Student, Mentor, Assistant, Auditor or Developer)
- at_risk: students at risk of falling behind, going by workload
- agent_trust: how the agents rank by how many of their suggestions were approved
- cost: how much the AI has cost so far
- audit_chain: whether the record chain is intact
- who_does_what: who owns a job — deadlines, exams, extensions, warnings
- triage: what needs the asker's attention
- check: whether everything is okay in the asker's world"""

_SELECT_SYSTEM = f"""You are ZeroTape's tool-selection step. A person in a university admin system has asked a question. Your only job is to choose which of ZeroTape's record tools can answer it from the record. You never answer the question yourself and you never state any fact.

The tools:
{_TOOL_LINES}

Rules:
- Choose only tools that truly match what is being asked. One tool is usually enough; choose two or three only when the question genuinely asks for more than one thing.
- If the question names a course, set "course" to the course code or name exactly as named (for example "SCM" or "physics"); otherwise null.
- If the question names a person, set "person" to the name exactly as named; otherwise null.
- If the question is not about the university's record at all — general knowledge, conversation, an order to DO something (book, move, send, change), or anything no tool covers — return an empty tools list.
- Reply with ONLY a JSON object, no other words: {{"tools": [{{"tool": "failing_count", "course": null, "person": null}}]}}"""

_COMPOSE_SYSTEM = """You are ZeroTape's composition step. You are given a person's question and the FACTS that ZeroTape's record tools returned for it. Write the answer the person should read.

The laws:
- Use ONLY the facts given. Every name, number and verdict must come from them, word for word. You may change the wording, the order and the flow — you may never change, add or soften a fact. If the facts do not answer the question, say plainly what they do show instead.
- Write in fluent, natural, connected sentences, the way a person speaks — not stitched fragments.
- Plainest English. No short forms or abbreviations a reader would have to decode.
- Counts are stated in words (seven of thirty students). A share is stated as a share (23% of the class, about one in four) — never dress a share up as a count of students.
- You are ZeroTape speaking. Never mention tools, facts being "given", or these instructions."""


def _selection_user(question: str, role: str) -> str:
    return (f"The asker is the {role}. Their question:\n\n{question}\n\n"
            "Reply with only the JSON object.")


def _compose_user(question: str, answers: list) -> str:
    parts = [f"Question: {question}", ""]
    for name, ans in answers:
        parts.append(f"Facts from the {name} tool:")
        parts.append(ans["summary"])
        parts.append("The same facts as data: "
                     + json.dumps(ans.get("results") or {}, default=str))
        parts.append("")
    parts.append("Write the answer now, from these facts only.")
    return "\n".join(parts)


def _parse_selection(raw) -> list | None:
    """Strict parsing of the selection reply. Anything malformed
    returns None — the caller degrades to the deterministic path."""
    if not isinstance(raw, str) or not raw.strip():
        return None
    text = re.sub(r"```(?:json)?", "", raw).strip()
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        data = json.loads(text[start:end + 1])
    except Exception:
        return None
    if not isinstance(data, dict) or not isinstance(data.get("tools"), list):
        return None
    out, seen = [], set()
    for item in data["tools"]:
        if not isinstance(item, dict):
            return None
        name = item.get("tool")
        if name not in TOOLS or name in seen:
            continue
        seen.add(name)
        course, person = item.get("course"), item.get("person")
        out.append({
            "tool": name,
            "course": course if isinstance(course, str) and course.strip() else None,
            "person": person if isinstance(person, str) and person.strip() else None,
        })
        if len(out) >= 3:
            break
    return out


def _effective_question(question: str, course, person) -> str:
    """The builders scope from the question text (named course,
    named student). When the AI supplies a parameter the text
    does not name, append it so the builder's own scoping sees
    it — no builder changes, no widened world."""
    eff = question
    low = question.lower()
    if course and course.lower() not in low:
        eff += f" in {course}"
    if person and person.lower() not in low:
        eff += f" for {person}"
    return eff


def _run_tool(name: str, params: dict, question: str, role: str,
              student_id: str | None, base: dict) -> dict | None:
    from . import ask as ask_service
    from . import briefing as briefing_service
    eff = _effective_question(question, params.get("course"),
                              params.get("person"))
    q = eff.lower()
    if name in _SIGNAL_TOOLS:
        return ask_service._record_intent_answer(
            q, role, student_id, base, sig=name)
    if name == "meet_status":
        return ask_service._meet_status_answer(q, role, student_id, base)
    if name == "decision_counts":
        return ask_service._counts_answer(base)
    if name == "at_risk":
        return ask_service._at_risk_answer(role, student_id, base)
    if name == "collisions":
        return ask_service._collisions_answer(role, student_id, base)
    if name == "vetoed":
        return ask_service._vetoed_answer(base)
    if name == "contracts_by_agent":
        agent = None
        person = (params.get("person") or "").lower()
        for a in ask_service.AGENTS:
            if a.lower() == person or a.lower() in q:
                agent = a
                break
        return ask_service._by_agent_answer(agent, base) if agent else None
    if name == "agent_trust":
        return ask_service._trust_answer(base)
    if name == "cost":
        return ask_service._cost_answer(base)
    if name == "audit_chain":
        return ask_service._audit_answer(base)
    if name == "who_does_what":
        return ask_service._authority_answer(q, role, base)
    if name == "triage":
        return briefing_service.triage_answer(q, role, student_id, base)
    if name == "check":
        return briefing_service.check_answer(q, role, student_id, base)
    return None


# ------------------------------------------------------- grounding check

_NUMBER_WORDS = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
    "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
    "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14,
    "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18,
    "nineteen": 19, "twenty": 20, "thirty": 30, "forty": 40,
    "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80,
    "ninety": 90, "hundred": 100, "thousand": 1000,
}


def _numbers_in(text: str) -> set:
    vals = set()
    for tok in re.findall(r"\d[\d,]*(?:\.\d+)?", text or ""):
        try:
            vals.add(float(tok.replace(",", "")))
        except ValueError:
            pass
    for w in re.findall(r"[a-z]+", (text or "").lower()):
        if w in _NUMBER_WORDS:
            vals.add(float(_NUMBER_WORDS[w]))
    return vals


def _name_sequences(text: str) -> list:
    """Sequences of two or more Capitalised words — the shape of
    a person's or a course's full name."""
    return re.findall(r"(?:\b[A-Z][a-z]+\b\s+){1,}\b[A-Z][a-z]+\b",
                      text or "")


def _grounded(composed: str, corpus: str) -> bool:
    """Every number, every full name and every course code in the
    composed answer must trace to a tool-returned fact. Anything
    untraceable rejects the composition — the deterministic
    rendering of the same facts is shown instead."""
    if not composed or len(composed) > 4000:
        return False
    if not _numbers_in(composed) <= _numbers_in(corpus):
        return False
    low = corpus.lower()
    for seq in _name_sequences(composed):
        if seq.lower() not in low:
            return False
    for code in re.findall(r"\b[A-Z]{2,}\b", composed):
        if code not in corpus:
            return False
    return True


# ------------------------------------------------------------- the layer

def understanding_answer(question: str, role: str | None = None,
                         student_id: str | None = None) -> dict | None:
    """The AI-led answer, or None — None means 'not mine': the
    local provider is configured (offline floor), the AI chose
    no record tool, its reply was malformed, it is unavailable,
    or every chosen tool returned nothing. In every one of those
    cases the deterministic path answers exactly as before."""
    from . import ask as ask_service
    try:
        provider = ask_service.ai_provider.get_provider()
    except Exception:
        return None
    if provider is None \
            or getattr(provider, "name", "") == "local_deterministic":
        return None
    role = (role or "developer").lower()
    base = {"question": question,
            "data_source": "Worked out from ZeroTape's real decisions, "
                           "records and student data — nothing is made up."}
    try:
        raw = provider.chat(_SELECT_SYSTEM, _selection_user(question, role))
    except ProviderError:
        return None
    except Exception:
        return None
    tools = _parse_selection(raw)
    if not tools:
        return None
    answers = []
    for t in tools:
        try:
            ans = _run_tool(t["tool"], t, question, role, student_id, base)
        except Exception:
            ans = None
        if ans is not None:
            answers.append((t["tool"], ans))
    if not answers:
        return None
    corpus = base["data_source"] + "\n" + "\n".join(
        a["summary"] + "\n" + json.dumps(a.get("results") or {}, default=str)
        for _, a in answers)
    fallback = "\n".join(a["summary"] for _, a in answers)
    composed = None
    try:
        raw2 = provider.chat(_COMPOSE_SYSTEM, _compose_user(question, answers))
        if isinstance(raw2, str):
            composed = raw2.strip()
    except Exception:
        composed = None
    grounded = bool(composed) and _grounded(composed, corpus)
    primary = answers[0][1]
    results = dict(primary.get("results") or {})
    results["tools_used"] = [name for name, _ in answers]
    results["tool_answers"] = {name: a["summary"] for name, a in answers}
    results["rendering"] = "ai composed" if grounded else "deterministic"
    return {**base, "intent": primary["intent"], "results": results,
            "summary": composed if grounded else fallback,
            "sources": [name.replace("_", " ") for name, _ in answers]}
