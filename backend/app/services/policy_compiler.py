"""Policy Compiler (Tier B #11).

Turns handbook-style rule text into JSON rules, stored as the ACTIVE
compiled policy version, and detects contradictions (same key, different
values, citing their sources). Two input styles:

  1. Explicit lines:     max_extension_days = 7   # Handbook p.42
  2. Natural templates:  "Maximum extension is 7 days (Handbook p.42)"

Compiled rules do NOT replace the Fairness Firewall: the banned-features
list in core/policy.py is untouched and always on. Compiled rules are what
contracts CITE (see citations_for) and what humans review; the built-in
POLICY remains the enforcement floor for the deterministic agents.
"""
from __future__ import annotations
import re, uuid
from .. import db
from ..core.policy import POLICY

_TEMPLATES = [
    (r"maximum extension is (\d+) days?", "max_extension_days", int),
    (r"extensions? (?:are )?capped at (\d+) days?", "max_extension_days", int),
    (r"maximum (?:of )?(\d+) teaching assistants? per term", "ta_budget_cap", int),
    (r"ta budget cap is (\d+)", "ta_budget_cap", int),
    (r"tas? may be assigned for at most (\d+) weeks?", "ta_max_weeks", int),
    (r"maximum ta assignment is (\d+) weeks?", "ta_max_weeks", int),
    (r"fail(?:ure)? rate (?:threshold|limit) is (\d+(?:\.\d+)?)\s*%", "fail_threshold", lambda v: float(v) / 100.0),
    (r"flag modules? (?:above|over) (\d+(?:\.\d+)?)\s*% fail", "fail_threshold", lambda v: float(v) / 100.0),
    (r"negotiations? run at most (\d+) rounds?", "max_rounds", int),
    (r"maximum (\d+) negotiation rounds?", "max_rounds", int),
    (r"spending above (\d+(?:\.\d+)?) escalates", "budget_threshold_escalate", float),
]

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

def compile_policy(text: str, compiled_by: str = "dean") -> dict:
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
    version = f"compiled-{uuid.uuid4().hex[:6]}"
    with db.conn() as c:
        c.execute("UPDATE policy_versions SET active=0")
        c.execute("INSERT INTO policy_versions VALUES(?,?,?,?,?,1)",
                  (version, db.jdump(rules), text, db.jdump(contradictions), db.now()))
    db.audit_append({"kind": "policy_compiled", "version": version, "by": compiled_by,
                     "rules": list(rules.keys()), "contradictions": len(contradictions)})
    return {"version": version, "active": True, "rules": rules, "contradictions": contradictions,
            "fairness_firewall": "unchanged — banned features in core/policy.py always apply",
            "note": "Compiled rules are stored and cited by contracts; deterministic enforcement still uses the built-in POLICY floor."}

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
