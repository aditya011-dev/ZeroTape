"""Explainable cognitive load score (Doc 1 §6) — transparent weighted sum, show formula in UI."""
def cognitive_load(deadlines_7d: int, assessment_weight_pct: float, grade_drop_pct: float) -> dict:
    # weights are policy, not magic: deadlines 40%, weight 35%, grade trend 25%
    score = round(min(100, deadlines_7d * 10 * 0.4 + assessment_weight_pct * 0.35 + max(0, grade_drop_pct) * 0.25 * 2), 1)
    band = "critical" if score >= 70 else "high" if score >= 50 else "moderate" if score >= 30 else "low"
    return {"score": score, "band": band,
            "explain": f"deadlines(7d)={deadlines_7d}, weight={assessment_weight_pct}%, grade_drop={grade_drop_pct}%",
            "formula": "0.4*deadlines + 0.35*assessment_weight + 0.5*grade_drop, capped 100"}
