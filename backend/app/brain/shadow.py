"""Shadow mode for the Brain Lab policy.

The policy observes REAL current situations — aggregate counts read
from the live record: open jobs on the spine and how long the oldest
has waited, deadlines landing within 48 hours, courses past their
failing line, asks waiting on a person. Situations, never typed
questions; aggregates, never a person's record.

For each situation it records the action it WOULD take next to the
rules baseline's action (agree / differ). That record is ALL shadow
does:
  - it never executes anything — no job, meet, task or contract is
    created, moved or answered;
  - it never trains — the policy artifact is read, never written;
  - it writes only to its own store (the brain_shadow table).

The deterministic rules keep deciding live work. Shadow is evidence
for the owner's promotion decision, nothing more.
"""
from __future__ import annotations
import json, uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from .. import db
from . import env as brain_env
from . import evaluate as brain_evaluate

_LOCAL_TZ = timezone(timedelta(hours=5, minutes=30))


def _parse_ts(value) -> datetime | None:
    if not value:
        return None
    try:
        out = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except Exception:
        return None
    return out if out.tzinfo else out.replace(tzinfo=timezone.utc)


def current_situation() -> dict:
    """The live record as one aggregate situation — the same counts
    the state features are built from, in plain internal words."""
    db.init_db()
    now = datetime.now(timezone.utc)
    today = date.today()
    horizon = (today + timedelta(days=2)).isoformat()
    with db.conn() as c:
        jobs = c.execute("SELECT status, created_at FROM agent_jobs "
                         "WHERE status IN ('WAITING','COUNTERED')").fetchall()
        dl = c.execute("SELECT COUNT(*) n FROM (SELECT DISTINCT module, "
                       "title, due_date FROM deadlines WHERE due_date>=? "
                       "AND due_date<=?)", (today.isoformat(), horizon)
                       ).fetchone()["n"]
        hot = c.execute("SELECT COUNT(*) n FROM modules WHERE "
                        "fail_rate > threshold").fetchone()["n"]
        counters = sum(1 for j in jobs if j["status"] == "COUNTERED")
        asks = c.execute("SELECT COUNT(*) n FROM meet_requests WHERE "
                         "status='WAITING'").fetchone()["n"]
        nudges = c.execute("SELECT MAX(nudges_used) m FROM meet_requests "
                           "WHERE status='WAITING'").fetchone()["m"] or 0
    longest_steps = None
    if jobs:
        oldest = min((_parse_ts(j["created_at"]) for j in jobs
                      if _parse_ts(j["created_at"])), default=None)
        if oldest:
            hours = (now - oldest).total_seconds() / 3600.0
            longest_steps = int(hours // brain_env.STEP_HOURS)
    needs = counters + asks
    hour_local = now.astimezone(_LOCAL_TZ).hour
    time_bucket = 0 if hour_local < 12 else 1 if hour_local < 17 else 2
    # Twin v2 features, read from the live teacher-rule tier the
    # same aggregate way: the highest pass mark any live teacher
    # rule sets right now, and whether any teacher rule is live.
    # Course-level facts — never a person's record.
    pass_mark_max = brain_env.BUILTIN_PASS_MARK
    rule_live = 0
    try:
        from ..services import teacher_rules as _tr
        live = _tr.list_rules()
        live = [r for r in live if r["status"] == "live"]
        rule_live = 1 if live else 0
        marks = [float(r["mapped"]["pass_mark_pct"])
                 for r in live if "pass_mark_pct" in (r["mapped"] or {})]
        if marks:
            pass_mark_max = max(marks)
    except Exception:
        pass
    counts = {"open_jobs": len(jobs), "longest_wait_steps": longest_steps,
              "deadlines_48h": dl, "courses_past_line": hot,
              "needs_you": needs, "time_bucket": time_bucket,
              "focal_nudges": int(nudges),
              "teacher_pass_mark_max": pass_mark_max,
              "teacher_rule_live": rule_live}
    wait_words = ("nothing is waiting" if longest_steps is None else
                  f"the oldest has waited about {longest_steps * brain_env.STEP_HOURS} hours")
    words = (f"{counts['open_jobs']} open job(s) on the spine · {wait_words} · "
             f"{dl} deadline(s) land within 48 hours · "
             f"{hot} course(s) past the failing line · "
             f"{needs} ask(s) waiting on a person")
    return {**counts, "words": words}


def preview() -> dict:
    """The current situation with both would-be actions — computed,
    not stored. What the Developer view shows as 'right now'."""
    situation = current_situation()
    features = brain_env.features_from_counts(
        situation["open_jobs"], situation["longest_wait_steps"],
        situation["deadlines_48h"], situation["courses_past_line"],
        situation["needs_you"], situation["time_bucket"],
        situation["focal_nudges"],
        # focal_escalated: no open job on the live spine carries an
        # escalation flag today, so 0 is the honest value.
        0,
        # Twin v2: the live teacher-rule tier's highest pass mark
        # and whether any teacher rule is live (aggregate, above).
        # focal_kind: the live spine's oldest job is a follow-up
        # shape today — checking jobs are worked from the Check
        # work page, not the spine — so 0 is the honest value.
        focal_pass_mark=situation.get("teacher_pass_mark_max",
                                      brain_env.BUILTIN_PASS_MARK),
        focal_rule_live=situation.get("teacher_rule_live", 0),
        focal_kind=0)
    allowed = brain_env.allowed_actions(features)
    baseline = brain_env.rules_action(features)
    try:
        policy = brain_evaluate.load_policy()
        policy_action = policy.greedy(features, allowed)
        from . import train as brain_train
        artifact = json.loads(Path(brain_train.POLICY_PATH).read_text())
        policy_version = artifact.get("policy_version")
    except Exception:
        policy_action = None
        policy_version = None
    return {"situation": situation, "features": list(features),
            "allowed_actions": allowed, "baseline_action": baseline,
            "policy_action": policy_action,
            "agree": (policy_action == baseline) if policy_action else None,
            "policy_version": policy_version}


def run_shadow() -> dict:
    """Record one shadow observation. Writes ONLY to brain_shadow —
    the live record is read, never moved."""
    db.init_db()
    seen = preview()
    rid = f"brain-{uuid.uuid4().hex[:10]}"
    ts = db.now()
    with db.conn() as c:
        c.execute("INSERT INTO brain_shadow(id, ts, situation, features, "
                  "baseline_action, policy_action, agree, policy_version) "
                  "VALUES(?,?,?,?,?,?,?,?)",
                  (rid, ts, db.jdump(seen["situation"]),
                   db.jdump(seen["features"]), seen["baseline_action"],
                   seen["policy_action"],
                   1 if seen["agree"] else 0, seen["policy_version"]))
    return {"id": rid, "ts": ts, **seen}


def latest(limit: int = 20) -> list[dict]:
    db.init_db()
    with db.conn() as c:
        rows = c.execute("SELECT * FROM brain_shadow ORDER BY ts DESC "
                         "LIMIT ?", (limit,)).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        d["situation"] = db.jload(d["situation"], {})
        d["features"] = db.jload(d["features"], [])
        d["agree"] = bool(d["agree"])
        out.append(d)
    return out
