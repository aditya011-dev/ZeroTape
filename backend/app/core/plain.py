"""Plain-words renderers for everything a person reads.

Every string the UI, a receipt, an Ask answer or a telemetry line shows a
Dean / Teacher / Mentor / Student goes through here (or is written plain
at its source). Rules (owner, 2026-11-05): simplest everyday English, NO
short forms or abbreviations ("TA" means nothing to a normal person —
it is "teaching assistant"), a course's failing students as a real
count in words ("seven of thirty students are under the pass mark" —
never a share dressed up as "23 out of 100"), machine ids
(action names, rule ids, raw dicts) never shown. Developer-only surfaces
(raw Details data) are exempt by design.
"""
from __future__ import annotations

RULE_NAMES = {
    "ta_budget_cap": "Teaching assistant limit",
    "ta_max_weeks": "Teaching assistant weeks limit",
    "max_extension_days": "Extra days limit",
    "budget_threshold_escalate": "Big spending limit",
    "fail_threshold": "Students failing limit",
    "max_rounds": "Rounds of talking limit",
}

ACTION_NAMES = {
    "request_tas": "ask for teaching assistants",
    "request_extension": "ask for more time",
    "book_mentor": "book a mentor meeting",
    "create_cohort_channel": "open a class help channel",
    "schedule_intervention": "set up extra help",
    "spend_budget": "ask to spend money",
    "request_budget": "ask to spend money",
    "deadlock_test": "a test the agents could not agree on",
}

# Hindi receipt action words (dictionary translation of the template lines).
ACTION_NAMES_HI = {
    "request_tas": "सहायक शिक्षक माँगना",
    "request_extension": "और समय माँगना",
    "book_mentor": "मेंटर से मुलाक़ात तय करना",
    "create_cohort_channel": "कक्षा सहायता समूह खोलना",
    "schedule_intervention": "अतिरिक्त सहायता की व्यवस्था करना",
    "spend_budget": "पैसे खर्च करने की अनुमति माँगना",
    "request_budget": "पैसे खर्च करने की अनुमति माँगना",
    "deadlock_test": "एक परीक्षण जिस पर एजेंट सहमत नहीं हो सके",
}

TRAIT_WORDS = {
    "race": "race",
    "ethnicity": "ethnicity",
    "religion": "religion",
    "mental_health": "mental health",
    "zip": "home area (postcode)",
    "gender": "gender",
    "disability": "disability",
    "caste": "caste",
    "nationality": "nationality",
    "sexual_orientation": "sexual orientation",
}

VOTE_WORDS = {
    "approve": "said yes",
    "reject": "said no",
    "abstain": "sat this one out",
    "veto": "blocked it",
    "object": "raised a concern",
}

# Short vote words for receipt lines ("Assistant: yes").
VOTE_SHORT = {
    "approve": "yes",
    "reject": "no",
    "abstain": "sat this one out",
    "veto": "blocked it",
    "object": "raised a concern",
}

VOTE_SHORT_HI = {
    "approve": "हाँ",
    "reject": "नहीं",
    "abstain": "तटस्थ रहे",
    "veto": "रोका",
    "object": "आपत्ति की",
}

STATUS_WORDS = {
    "COMMITTED": "approved",
    "REJECTED": "turned down",
    "ESCALATED": "sent to a human to decide",
    "ON_HOLD": "paused by the Dean",
    "SHADOW": "test only — recorded, not carried out",
    "PROPOSED": "proposed",
    "OBJECTED": "being discussed",
    "COUNTERED": "being discussed",
    "VOTING": "being voted on",
}

STATUS_TITLES = {
    "COMMITTED": "Approved",
    "REJECTED": "Turned down",
    "ESCALATED": "Sent to a human to decide",
    "ON_HOLD": "Paused by the Dean",
    "SHADOW": "Test only — recorded, not carried out",
    "PROPOSED": "Proposed",
    "OBJECTED": "Being discussed",
    "COUNTERED": "Being discussed",
    "VOTING": "Being voted on",
}


def rule_name(rule: str) -> str:
    return RULE_NAMES.get(rule, rule.replace("_", " "))


def action_words(action: str) -> str:
    return ACTION_NAMES.get(action, (action or "").replace("_", " "))


def action_words_hi(action: str) -> str:
    return ACTION_NAMES_HI.get(action, action_words(action))


def trait_words(trait: str) -> str:
    return TRAIT_WORDS.get(trait, (trait or "").replace("_", " "))


def status_word(status: str) -> str:
    return STATUS_WORDS.get(status, (status or "").replace("_", " ").lower())


def votes_words(votes: dict) -> str:
    """'Assistant said yes, Mentor sat this one out' — never a raw dict."""
    if not votes:
        return "no votes were taken"
    return ", ".join(f"{agent} {VOTE_WORDS.get(v, str(v).replace('_', ' '))}"
                     for agent, v in votes.items())


_COUNT_SMALL = ["no", "one", "two", "three", "four", "five", "six",
                "seven", "eight", "nine", "ten", "eleven", "twelve"]
_COUNT_TEENS = ["ten", "eleven", "twelve", "thirteen", "fourteen",
                "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"]
_COUNT_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty",
               "seventy", "eighty", "ninety"]


def count_words(n) -> str:
    """A count in full words up to ninety-nine ("seven", "thirty",
    "twenty-three") — the home sentences' voice (beta.36/37, the
    approved glass mock): a course's failing students are spoken as
    the real count out of the real class size, never as a share out
    of 100. Past ninety-nine the digits stand; a class count never
    legitimately gets there in these sentences. Mirrors the
    console's own countWords exactly."""
    try:
        v = int(round(float(n)))
    except (TypeError, ValueError):
        v = 0
    if v < 0 or v > 99:
        return str(v)
    if v <= 12:
        return _COUNT_SMALL[v]
    if v < 20:
        return _COUNT_TEENS[v - 10]
    ten, rest = divmod(v, 10)
    return f"{_COUNT_TENS[ten]}-{_COUNT_SMALL[rest]}" if rest else _COUNT_TENS[ten]


import hashlib
from datetime import date as _date

MONTH_NAMES = ["January", "February", "March", "April", "May", "June",
               "July", "August", "September", "October", "November",
               "December"]


def date_words(iso: str | None) -> str:
    """'2026-11-09' -> '9 November' (year added when it is not this year).
    Anything unparseable comes back unchanged rather than invented."""
    if not iso:
        return ""
    try:
        d = _date.fromisoformat(str(iso)[:10])
    except Exception:
        return str(iso)
    out = f"{d.day} {MONTH_NAMES[d.month - 1]}"
    if d.year != _date.today().year:
        out += f" {d.year}"
    return out


def pick_variant(person_key: str, kind: str, entity: str, day: str,
                 variants: list[str]) -> str:
    """Deterministic phrasing choice (fixing pass, Scope B): a stable
    hash of (person, kind, entity, day) picks the variant, so the same
    person does not get the identical sentence for different cases,
    wording differs across people and days, and tests stay exact.
    No randomness anywhere at runtime."""
    if not variants:
        return ""
    if len(variants) == 1:
        return variants[0]
    h = hashlib.md5(f"{person_key}|{kind}|{entity}|{day}".encode()).hexdigest()
    return variants[int(h[:8], 16) % len(variants)]


# ------------------------------------------------------- a caught case
# Owner law (2026-11-25): a case the fairness check stops NEVER reads
# as a cold machine verdict in a user view — no "veto", no "stopped by
# the safety checker". It reads as ZeroTape actively fixing it, in the
# first person, with the plain thing that happened and the true next
# step. The internal record keeps its exact words; only user views
# are shaped, here.

FIXING_HEADLINES = ["We're fixing this", "ZeroTape is reworking this",
                    "I'm putting this right"]

PROPOSER_WORDS = {"Dean": "the Dean", "Mentor": "the mentor",
                  "Student": "the student", "Assistant": "the Dean's assistant",
                  "Developer": "the developer", "Auditor": "the checker"}


def proposer_words(proposer: str | None) -> str:
    return PROPOSER_WORDS.get(proposer or "", "the person who proposed it")


def veto_happened(reason: str | None) -> str:
    """The one plain human line for what happened in a caught case,
    from the stored (developer-grade) reason. Names the kind of
    personal information in everyday words; never the trait code,
    never the machinery that caught it."""
    r = (reason or "").lower()
    for trait, words in TRAIT_WORDS.items():
        if trait.replace("_", " ") in r or trait in r:
            return (f"The proposal used {words} — personal background "
                    "information like that never belongs in a decision.")
    if "banned" in r or "fairness" in r or "referee" in r or "review" in r:
        return ("The proposal leaned on personal background information, "
                "which never belongs in a decision.")
    return ("Something in the proposal broke the fairness rules every "
            "decision here has to keep.")


def fixing_block(reason: str | None, proposer: str | None,
                 rework_ready: bool, person_key: str = "",
                 entity: str = "", day: str = "") -> dict:
    """The full user-facing shape of a caught case: warm headline,
    what happened, and the TRUE next step — a prepared fresh proposal
    when one genuinely exists, otherwise the honest name of whose
    move it is. Callers must pass rework_ready from a real prepared
    object, never as decoration (owner's genuineness bar)."""
    headline = pick_variant(person_key, "fixing", entity, day,
                            FIXING_HEADLINES)
    happened = veto_happened(reason)
    if rework_ready:
        nxt = ("I have prepared a fresh version of the proposal that "
               "leaves the personal information out — it is ready to "
               "send from the case below.")
    else:
        nxt = (f"This one needs a fresh proposal from "
               f"{proposer_words(proposer)}, without the personal "
               "information in it — I cannot rewrite their words for "
               "them, so nothing moves until that arrives.")
    return {"headline": headline, "happened": happened, "next": nxt,
            "say": f"{headline}. {happened} {nxt}"}


def contract_chip(status: str, has_hard_veto: bool = False) -> str:
    """The one status language (fixing pass, Scope A/C): the chip word
    a user sees for a case. A caught case is 'Being fixed', never
    'Stopped' and never a raw enum."""
    if has_hard_veto:
        return "Being fixed"
    return {
        "COMMITTED": "Approved",
        "REJECTED": "Said no",
        "ESCALATED": "Needs you",
        "ON_HOLD": "Waiting",
        "SHADOW": "Test only",
        "PROPOSED": "Waiting",
        "OBJECTED": "Waiting",
        "COUNTERED": "Waiting",
        "VOTING": "Waiting",
    }.get(status, "Waiting")


def student_alias(student_id: str | None) -> str:
    """The student's display name from the real record ('Student C'),
    never the raw id. Falls back to 'the student' — an id must not
    leak into a sentence just because a lookup missed."""
    if not student_id:
        return "the student"
    try:
        from app import db
        with db.conn() as c:
            row = c.execute("SELECT alias FROM students WHERE id=?",
                            (student_id,)).fetchone()
        if row and row["alias"]:
            return row["alias"]
    except Exception:
        pass
    return "the student"


def terms_words(action: str, params: dict | None) -> str:
    """Render a params dict as plain phrases — the raw-dict leak killer.

    {'module': 'CS201', 'tas': 2, 'weeks': 8} ->
    '2 teaching assistants for CS201, for 8 weeks'. Unknown keys fall back to
    spaced words so nothing machine-shaped can leak through.
    """
    p = params or {}
    bits: list[str] = []
    used: set[str] = set()

    def take(key):
        used.add(key)
        return p.get(key)

    tas = p.get("tas")
    if tas is not None:
        used.add("tas")
        bits.append(f"{tas} teaching assistant{'s' if tas != 1 else ''}")
    if p.get("module") is not None:
        bits.append(f"for {take('module')}")
    if p.get("student") is not None:
        bits.append(f"for {student_alias(take('student'))}")
    if p.get("weeks") is not None:
        w = take("weeks")
        bits.append(f"for {w} week{'s' if w != 1 else ''}")
    if p.get("days") is not None:
        d = take("days")
        bits.append(f"{d} extra day{'s' if d != 1 else ''}")
    if p.get("amount") is not None:
        bits.append(f"${take('amount')}")
    if p.get("topic"):
        bits.append(f"about {take('topic')}")
    for key, value in p.items():
        if key in used or key == "unresolvable":
            continue
        if isinstance(value, (dict, list)):
            continue
        bits.append(f"{key.replace('_', ' ')}: {value}")
    return ", ".join(bits)
