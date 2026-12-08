"""Policy Compiler (Tier B #11, rules system v2.0.0-beta.19).

Turns handbook-style rule text into JSON rules, stored as the ACTIVE
compiled policy version, and detects contradictions (same key, different
values, citing their sources). Two input styles:

  1. Explicit lines:     max_extension_days = 7   # Handbook p.42
  2. Natural templates:  "Maximum extension is 7 days (Handbook p.42)"

Compiled rules do NOT replace the Fairness Firewall: the banned-features
list in core/policy.py is untouched and always on. Compiled rules are what
contracts CITE (see citations_for) AND the live limits the deterministic
agents negotiate against: storing a version syncs its values into the
live POLICY dict (sync_live_policy). A rule whose sources CONTRADICT each
other is cited but never enforced — a human must resolve the fight first.
The rules system (services/rules.py) reuses this same machinery for
teacher suggestions the Dean approves: approval applies the values as a
new version, so there is exactly one policy state, never a fork.
"""
from __future__ import annotations
import re, uuid
from .. import db
from ..core.policy import POLICY, BUILTIN_POLICY, restore_builtin_policy

_TEMPLATES = [
    (r"maximum extension is (\d+) days?", "max_extension_days", int),
    (r"extensions? (?:are )?cap(?:ped)? at (\d+) days?", "max_extension_days", int),
    (r"don'?t give more than (\d+) extra days?", "max_extension_days", int),
    (r"do not give more than (\d+) extra days?", "max_extension_days", int),
    (r"no more than (\d+) extra days?", "max_extension_days", int),
    (r"no more than (\d+) days? extra", "max_extension_days", int),
    (r"at most (\d+) extra days?", "max_extension_days", int),
    (r"at most (\d+) days? extra", "max_extension_days", int),
    (r"maximum (?:of )?(\d+) teaching assistants? per term", "ta_budget_cap", int),
    (r"ta budget cap is (\d+)", "ta_budget_cap", int),
    (r"at most (\d+) teaching assistants?", "ta_budget_cap", int),
    (r"no more than (\d+) teaching assistants?", "ta_budget_cap", int),
    (r"only (\d+) teaching assistants? per term", "ta_budget_cap", int),
    (r"at most (\d+) teaching assistants?", "ta_budget_cap", int),
    (r"no more than (\d+) teaching assistants?", "ta_budget_cap", int),
    (r"tas? may be assigned for at most (\d+) weeks?", "ta_max_weeks", int),
    (r"maximum ta assignment is (\d+) weeks?", "ta_max_weeks", int),
    (r"teaching assistants? (?:can )?stay (?:for )?at most (\d+) weeks?", "ta_max_weeks", int),
    (r"teaching assistants? for at most (\d+) weeks?", "ta_max_weeks", int),
    (r"no more than (\d+) weeks? for teaching assistants?", "ta_max_weeks", int),
    (r"fail(?:ure)? rate (?:threshold|limit) is (\d+(?:\.\d+)?)\s*%", "fail_threshold", lambda v: float(v) / 100.0),
    (r"flag modules? (?:above|over) (\d+(?:\.\d+)?)\s*% fail", "fail_threshold", lambda v: float(v) / 100.0),
    (r"more than (\d+) out of 100 (?:students )?failing", "fail_threshold", lambda v: float(v) / 100.0),
    (r"(\d+) out of 100 (?:students )?failing", "fail_threshold", lambda v: float(v) / 100.0),
    (r"more than (\d+)% (?:of students )?failing", "fail_threshold", lambda v: float(v) / 100.0),
    # The product speaks of failing counts as "N out of 100" everywhere, so a
    # teacher's "more than 25 students are failing" is read the same way —
    # and the reading is always shown back to the suggester and the Dean
    # before it can go live, so a misread is caught by a person, not hidden.
    (r"more than (\d+) students are failing", "fail_threshold", lambda v: float(v) / 100.0),
    (r"negotiations? run at most (\d+) rounds?", "max_rounds", int),
    (r"maximum (\d+) negotiation rounds?", "max_rounds", int),
    (r"at most (\d+) rounds? of talk", "max_rounds", int),
    (r"no more than (\d+) rounds?", "max_rounds", int),
    (r"spending above (\d+(?:\.\d+)?) escalates", "budget_threshold_escalate", float),
    (r"spending over \$?(\d+(?:\.\d+)?) goes to a person", "budget_threshold_escalate", float),
    (r"spending (?:of )?over \$?(\d+(?:\.\d+)?) needs (?:a person|approval)", "budget_threshold_escalate", float),
    # Assessment-checking rules (beta.44): the small set the checking
    # flow can truly act on. These keys are NOT built-in POLICY keys,
    # so they never sync into the negotiation limits — they live in
    # the compiled rule set, where services/checking.py reads them,
    # applies the parts code can apply, passes the rest to the AI
    # evaluation, and cites them in every report they shaped.
    (r"(\d+) marks? per question", "checking_marks_per_question", int),
    (r"each question is worth (\d+) marks?", "checking_marks_per_question", int),
    (r"every question (?:is worth|carries) (\d+) marks?", "checking_marks_per_question", int),
    (r"deduct (\d+(?:\.\d+)?)\s*%\s*(?:per day|for each day)(?:\s*(?:it is\s*)?late)?", "checking_late_deduction_pct_per_day", float),
    (r"(\d+(?:\.\d+)?)\s*%\s*(?:off|deducted)\s*(?:per day|for each day)(?:\s*late)?", "checking_late_deduction_pct_per_day", float),
    (r"deduct (\d+) marks? (?:if|when|for) (?:the )?(?:working|steps|method) (?:is )?(?:not shown|missing|not there)", "checking_missing_working_deduction", int),
    (r"(\d+) marks? (?:off|deducted) (?:if|when|for) no working(?: is)? shown", "checking_missing_working_deduction", int),
    (r"word limit (?:is|of) (\d+)", "checking_word_limit", int),
    (r"(?:at most|no more than|maximum of) (\d+) words", "checking_word_limit", int),
    (r"answers? (?:should be )?(?:within|under) (\d+) words", "checking_word_limit", int),
    # The pass mark (owner's pinned example, 2026-12-08): "every
    # student must score 75% to pass". A first-class compiled kind —
    # in the teacher-rule tier (beta.46) it is scoped to the
    # proposing teacher's own classes; the checking flow reads it
    # from the compiled set and marks every report against it.
    (r"every student must score (\d+(?:\.\d+)?)\s*%\s*to pass", "pass_mark_pct", float),
    (r"students? must score (?:at least )?(\d+(?:\.\d+)?)\s*%\s*to pass", "pass_mark_pct", float),
    (r"pass mark (?:is|of) (\d+(?:\.\d+)?)\s*%", "pass_mark_pct", float),
    (r"(\d+(?:\.\d+)?)\s*%\s*(?:is needed|needed) to pass", "pass_mark_pct", float),
]

# ---------------------------------------------------------------- near-match suggestions (beta.44)
# The typo safeguard the owner asked for: a rule sentence that matches
# NO template but is CLOSE to one (a misspelled keyword is the classic
# case — "extention") must not fall silent and must never be quietly
# enforced as something else. Instead the suggester is shown a
# "Did you mean: …?" reading — with THEIR number, never a corrected
# one — and only their own re-filing under the clear wording makes
# anything of it. A wrong number is never "fixed" by the system: a
# line that parses keeps its number exactly as written.

def _levenshtein(a: str, b: str) -> int:
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]

# key, the clear wording (with the suggester's own number in {n}), the
# words that carry the meaning, and the value conversion the matching
# template family uses.
_PHRASES = [
    ("max_extension_days", "Maximum extension is {n} days",
     {"maximum", "extension", "is", "days"}, int),
    ("ta_budget_cap", "At most {n} teaching assistants per term",
     {"teaching", "assistants", "term"}, int),
    ("ta_max_weeks", "Teaching assistants for at most {n} weeks",
     {"teaching", "assistants", "weeks"}, int),
    ("fail_threshold", "More than {n} out of 100 students failing",
     {"students", "failing"}, lambda v: float(v) / 100.0),
    ("max_rounds", "Negotiations run at most {n} rounds",
     {"negotiations", "rounds"}, int),
    ("budget_threshold_escalate", "Spending above {n} escalates",
     {"spending", "escalates"}, float),
    ("checking_marks_per_question", "{n} marks per question",
     {"marks", "per", "question"}, int),
    ("checking_late_deduction_pct_per_day", "Deduct {n}% per day late",
     {"deduct", "per", "day", "late"}, float),
    ("checking_missing_working_deduction", "Deduct {n} marks if the working is not shown",
     {"deduct", "marks", "working", "shown"}, int),
    ("checking_word_limit", "Answers at most {n} words",
     {"answers", "at", "most", "words"}, int),
    ("pass_mark_pct", "Every student must score {n}% to pass",
     {"student", "score", "pass"}, float),
]

def _token_weight(word: str, targets: set[str]) -> float:
    """How well one written word matches a phrase's key words: exact
    counts 1; a small typo in a longer word counts most of one."""
    best = 0.0
    for t in targets:
        if word == t:
            return 1.0
        d = _levenshtein(word, t)
        if d == 1 and len(t) >= 5:
            best = max(best, 0.85)
        elif d == 2 and len(t) >= 8:
            best = max(best, 0.7)
    return best

def near_matches(text: str) -> list[dict]:
    """For each line of `text` that no template understood, the closest
    known rule phrasing when the line is genuinely close to one —
    [{line, key, value, did_you_mean}]. Advisory only: nothing here is
    parsed, stored or enforced; it exists so the suggester can confirm
    or reject the reading with their own tap."""
    out = []
    for raw_line in (text or "").splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if parse_rules(line):
            continue  # understood as written — never second-guessed
        num = re.search(r"\d+(?:\.\d+)?", line)
        if not num:
            continue  # every known rule carries a number
        tokens = [t for t in re.findall(r"[a-z]+", line.lower())]
        if not tokens:
            continue
        best = None
        for key, example, words, conv in _PHRASES:
            weights = [_token_weight(t, words) for t in tokens]
            matched = sum(1 for w in weights if w >= 0.7)
            coverage = sum(_token_weight(w, set(tokens)) for w in words) / len(words)
            if matched >= 2 and coverage >= 0.6:
                if best is None or coverage > best[0]:
                    best = (coverage, key, example, conv)
        if best:
            _cov, key, example, conv = best
            written = num.group(0)
            try:
                value = conv(written)
            except (TypeError, ValueError):
                continue
            out.append({"line": line, "key": key, "value": value,
                        "did_you_mean": example.format(n=written),
                        "note": "ZeroTape did not understand this line as written. "
                                "If the clear wording is what you meant, file it "
                                "under that wording — nothing is in force from "
                                "this line until you do."})
    return out

def parse_rules(text: str) -> dict:
    """-> {key: [{value, source, line}]} preserving every source for contradiction checks."""
    found: dict[str, list[dict]] = {}
    for raw_line in (text or "").splitlines():
        line = raw_line.strip()
        if not line:
            continue
        m = re.match(r"^([a-z][a-z0-9_]*)\s*=\s*([^\s#]+)\s*(?:#\s*(.*))?$", line)
        if m:
            key, val, src = m.group(1), m.group(2), (m.group(3) or "unspecified").strip()
            try: value = int(val)
            except ValueError:
                try: value = float(val)
                except ValueError: value = val
            found.setdefault(key, []).append({"value": value, "source": src, "line": line})
            continue
        low = line.lower()
        for pattern, key, conv in _TEMPLATES:
            m = re.search(pattern, low)
            if m:
                src_m = re.search(r"\(([^)]*)\)\s*$", line)
                src = src_m.group(1).strip() if src_m else "unspecified"
                found.setdefault(key, []).append({"value": conv(m.group(1)), "source": src, "line": line})
                break
    return found

def understand(text: str) -> dict:
    """Parse rule text WITHOUT storing anything -> {"rules": {key: {value,
    source}}, "contradictions": [...]}. First-seen value wins a key (the same
    choice compile has always made); conflicting values are reported as
    contradictions, never silently resolved."""
    found = parse_rules(text)
    rules, contradictions = {}, []
    for key, entries in found.items():
        distinct = {str(e["value"]): e for e in entries}
        if len(distinct) > 1:
            contradictions.append({"key": key,
                                   "values": [{"value": e["value"], "source": e["source"]} for e in entries],
                                   "note": "Same rule, different values from different sources — a human must resolve this before it can be enforced."})
        chosen = entries[0]
        rules[key] = {"value": chosen["value"], "source": chosen["source"]}
    return {"rules": rules, "contradictions": contradictions}

def _enforceable(rules: dict, contradictions: list) -> dict:
    """{key: value} a version may impose on the live POLICY dict: keys the
    built-in policy actually has, and never a contradicted key."""
    fought = {c["key"] for c in contradictions}
    return {k: e["value"] for k, e in rules.items()
            if k in BUILTIN_POLICY and k != "policy_version" and k not in fought}

def sync_live_policy(rules: dict | None = None, contradictions: list | None = None) -> None:
    """Make the live POLICY dict = the built-in floor overlaid with one
    version's enforceable rules. rules=None re-reads the active stored
    version (used at startup, so approved rules survive a restart)."""
    if rules is None:
        _version, rules = active_rules()
        contradictions = []
        with db.conn() as c:
            r = c.execute("SELECT contradictions FROM policy_versions WHERE active=1").fetchone()
        if r:
            contradictions = db.jload(r["contradictions"], [])
    restore_builtin_policy()
    POLICY.update(_enforceable(rules, contradictions or []))

def _store_version(rules: dict, raw_text: str, contradictions: list, compiled_by: str) -> str:
    version = f"compiled-{uuid.uuid4().hex[:6]}"
    with db.conn() as c:
        c.execute("UPDATE policy_versions SET active=0")
        c.execute("INSERT INTO policy_versions VALUES(?,?,?,?,?,1)",
                  (version, db.jdump(rules), raw_text, db.jdump(contradictions), db.now()))
    db.audit_append({"kind": "policy_compiled", "version": version, "by": compiled_by,
                     "rules": list(rules.keys()), "contradictions": len(contradictions)})
    return version

def compile_policy(text: str, compiled_by: str = "dean") -> dict:
    found = understand(text)
    rules, contradictions = found["rules"], found["contradictions"]
    version = _store_version(rules, text, contradictions, compiled_by)
    sync_live_policy(rules, contradictions)
    return {"version": version, "active": True, "rules": rules, "contradictions": contradictions,
            "fairness_firewall": "unchanged — banned features in core/policy.py always apply",
            "note": "Compiled rules are now the live limits the helpers negotiate against, and the rules contracts cite. A rule whose sources fight is cited but not enforced until a person resolves it."}

def apply_rule_values(values: dict, raw_text: str, applied_by: str,
                      sources: dict | None = None) -> dict:
    """Apply approved rule values (the rules system): overlay them on the
    active compiled rule set — approving one rule never wipes the rules
    already in force — store as a new version, and sync the live policy.
    Returns {"version", "rules"}: the full effective compiled rule set."""
    _version, current = active_rules()
    merged = {k: dict(e) for k, e in current.items()}
    sources = sources or {}
    for key, value in values.items():
        merged[key] = {"value": value, "source": sources.get(key, raw_text)}
    version = _store_version(merged, raw_text, [], applied_by)
    sync_live_policy(merged, [])
    return {"version": version, "rules": merged}

def active_rules() -> tuple[str | None, dict]:
    with db.conn() as c:
        r = c.execute("SELECT * FROM policy_versions WHERE active=1").fetchone()
    if not r:
        return None, {}
    return r["version"], db.jload(r["rules"], {})

def versions() -> list[dict]:
    with db.conn() as c:
        rows = c.execute("SELECT * FROM policy_versions ORDER BY created_at").fetchall()
    return [{"version": r["version"], "rules": db.jload(r["rules"], {}),
             "contradictions": db.jload(r["contradictions"], []), "created_at": r["created_at"],
             "active": bool(r["active"])} for r in rows]

# Which compiled/built-in rule a given contract action+params is governed by.
_ACTION_RULES = {
    "request_extension": ["max_extension_days"],
    "request_tas": ["ta_budget_cap", "ta_max_weeks"],
    "spend_budget": ["budget_threshold_escalate"],
    "request_budget": ["budget_threshold_escalate"],
    "deadlock_test": ["max_rounds"],
}

def citations_for(action: str, params: dict | None = None) -> list[dict]:
    """Clauses a contract was decided under: compiled rules win, built-in POLICY is the fallback citation."""
    version, compiled = active_rules()
    keys = list(_ACTION_RULES.get(action, [])) + ["max_rounds"]
    out, seen = [], set()
    for key in keys:
        if key in seen:
            continue
        seen.add(key)
        if key in compiled:
            out.append({"key": key, "value": compiled[key]["value"], "source": compiled[key]["source"],
                        "policy_version": version})
        elif key in POLICY:
            out.append({"key": key, "value": POLICY[key], "source": "Built-in policy v1 (core/policy.py)",
                        "policy_version": POLICY["policy_version"]})
    return out
