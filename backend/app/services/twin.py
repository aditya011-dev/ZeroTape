"""Digital Twin 2.0 — SIMPLIFIED SIMULATION (labelled as such everywhere).
Seeded Monte Carlo over a synthetic cohort built from the module fail rate and
seeded students' load distribution. A deadline shift moves load down/up and we
count how many cross overload / fail-risk thresholds, sliced by cohort.

2.0 adds a FAIRNESS SLICE: per-group (cohort) negative-impact rates with a
disparity flag when one group's rate exceeds the average by more than a
configurable threshold (env ZT_TWIN_DISPARITY_THRESHOLD, default 0.15).
Groups may ONLY be non-protected attributes (cohort/section/module) — the
Fairness Firewall's banned features can never be simulation groups."""
from __future__ import annotations
import os, random
from .. import db
from ..core.policy import BANNED_FEATURES
from ..core.plain import trait_words

def _disparity_threshold(explicit: float | None) -> float:
    if explicit is not None:
        return explicit
    try:
        return float(os.environ.get("ZT_TWIN_DISPARITY_THRESHOLD", "0.15"))
    except ValueError:
        return 0.15

def _fairness_slice(after: dict, threshold: float) -> dict:
    groups = {}
    rates = []
    for cohort, c in sorted(after["by_cohort"].items()):
        n = max(1, c["n"])
        neg = round(c["fail_risk"] / n, 3)
        groups[cohort] = {"n": c["n"], "overload_count": c["overload"], "fail_risk_count": c["fail_risk"],
                          "overload_rate": round(c["overload"] / n, 3), "negative_impact_rate": neg}
        rates.append(neg)
    avg = round(sum(rates) / len(rates), 3) if rates else 0.0
    worst = max(groups.items(), key=lambda kv: kv[1]["negative_impact_rate"], default=(None, {"negative_impact_rate": 0.0}))
    flag = bool(worst[0]) and (worst[1]["negative_impact_rate"] - avg) > threshold
    return {"grouping": "cohort", "groups": groups, "average_negative_impact_rate": avg,
            "disparity_threshold": threshold, "disparity_flag": flag,
            "worst_group": worst[0], "worst_group_rate": worst[1]["negative_impact_rate"],
            "excess_over_average": round(worst[1]["negative_impact_rate"] - avg, 3),
            "banned_feature_guard": ("Groups are class groups (cohorts) only — never anything personal. Banned things "
                                     f"({', '.join(trait_words(b) for b in BANNED_FEATURES)}) can never be used to group students in a test."),
            "note": "This rate is the share of the group at risk of failing in the test AFTER the change. "
                    "A flag means one group is hit much harder than the others, and the change needs a fairness check before anyone uses it."}

def simulate(deadline_shift_days: int, module_id: str, n: int = 300, disparity_threshold: float | None = None) -> dict:
    with db.conn() as c:
        mod = c.execute("SELECT * FROM modules WHERE id=?", (module_id,)).fetchone()
        students = c.execute("SELECT cohort, grade_drop_pct FROM students").fetchall()
    if not mod: raise ValueError(f"unknown module {module_id}")
    cohorts = sorted({s["cohort"] for s in students}) or ["synthetic"]
    rng = random.Random(42)  # seeded: reproducible
    def run(shift: int):
        counts = {co: {"n": 0, "overload": 0, "fail_risk": 0} for co in cohorts}
        tot_o = tot_f = 0
        for i in range(n):
            co = cohorts[i % len(cohorts)]
            load = max(0.0, min(100.0, rng.gauss(55, 18) - shift * 4))
            fail_p = mod["fail_rate"] + max(0.0, (load - 60)) * 0.004 - shift * 0.01
            counts[co]["n"] += 1
            if load >= 70: counts[co]["overload"] += 1; tot_o += 1
            if rng.random() < max(0.0, min(1.0, fail_p)): counts[co]["fail_risk"] += 1; tot_f += 1
        return {"overload_count": tot_o, "fail_risk_count": tot_f, "by_cohort": counts}
    # same seed base per run so before/after are comparable except for shift effect on load
    before = run(0)
    rng = random.Random(42); after = run(deadline_shift_days)
    return {"module": module_id, "deadline_shift_days": deadline_shift_days, "cohort_size": n,
            "before": before, "after": after,
            "delta": {"overload": after["overload_count"] - before["overload_count"],
                      "fail_risk": after["fail_risk_count"] - before["fail_risk_count"]},
            "fairness_slice": _fairness_slice(after, _disparity_threshold(disparity_threshold)),
            "label": "simplified simulation", "note": "Made-up test students, run many times to see the pattern. For discussion only — not a prediction about real students."}
