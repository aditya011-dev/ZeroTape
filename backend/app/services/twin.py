"""Digital Twin lite — SIMPLIFIED SIMULATION (labelled as such everywhere).
Seeded Monte Carlo over a synthetic cohort built from the module fail rate and
seeded students' load distribution. A deadline shift moves load down/up and we
count how many cross overload / fail-risk thresholds, sliced by cohort."""
from __future__ import annotations
import random
from .. import db

def simulate(deadline_shift_days: int, module_id: str, n: int = 300) -> dict:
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
            "label": "simplified simulation", "note": "Synthetic Monte Carlo model for discussion only; not a prediction about real students."}
