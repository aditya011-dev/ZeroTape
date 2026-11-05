"""Workload score — a simple, explainable score for how heavy a student's
next days look. Transparent weighted sum; the plain-words formula is shown
in the UI so anyone can see exactly how the number was worked out."""
def cognitive_load(deadlines_7d: int, assessment_weight_pct: float, grade_drop_pct: float) -> dict:
    # weights are policy, not magic: deadlines 40%, weight 35%, grade trend 25%
    score = round(min(100, deadlines_7d * 10 * 0.4 + assessment_weight_pct * 0.35 + max(0, grade_drop_pct) * 0.25 * 2), 1)
    band = "critical" if score >= 70 else "high" if score >= 50 else "moderate" if score >= 30 else "low"
    dl = f"{deadlines_7d} deadline{'s' if deadlines_7d != 1 else ''} in the next 7 days"
    wt = f"work worth {assessment_weight_pct:g}% of the grade due in that time"
    if grade_drop_pct > 0:
        gr = f"grades down {grade_drop_pct:g}%"
    elif grade_drop_pct < 0:
        gr = f"grades up {abs(grade_drop_pct):g}%"
    else:
        gr = "grades steady"
    return {"score": score, "band": band,
            "explain": f"{dl} · {wt} · {gr}",
            "formula": "Deadlines count most, then how much the work is worth, then the grade trend — added together and capped at 100"}
