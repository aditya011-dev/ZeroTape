"""Plain-words renderers for everything a person reads.

Every string the UI, a receipt, an Ask answer or a telemetry line shows a
Dean / Teacher / Mentor / Student goes through here (or is written plain
at its source). Rules (owner, 2026-11-05): simplest everyday English, NO
short forms or abbreviations ("TA" means nothing to a normal person —
it is "teaching assistant"), percentages as "34 out of 100", machine ids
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
        bits.append(f"for student {take('student')}")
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
