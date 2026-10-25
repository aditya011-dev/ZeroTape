# Decisions Log — one entry per choice that affects the other person
| Date | Decision | Agreed by | Why / alternative rejected |
|---|---|---|---|
| 2026-10-25 | Build local-first (SQLite + deterministic AI), Bedrock/DynamoDB behind adapters later | _fill today_ | Start today with no AWS cost/block; Doc 2 order beats Doc 1's day-1 cloud; demo must work offline |
| 2026-10-25 | Students email-only; calling is Part 4, staff-only, gated | _fill today_ | Master Spec non-negotiable |
| 2026-10-25 (night) | v1.0.2 fixes done early: traces carry contract_id + prompt/completion tokens + estimated cost; per-contract `ai` readout on GET /contracts/{cid}; fairness scan separator-insensitive ('mental health' spaced variant vetoed deterministically) | Aditya + Muse | Fixes the blockers found in code review the same night instead of waiting for Mon–Tue; the Groq paraphrase proof test was redesigned to a true paraphrase because the spaced variant is now caught offline |
| 2026-10-25 (night) | Groq stays advisory-only in V1 (extra Auditor fairness veto only); LLM voting NOT wired | Aditya + Muse | Determinism = demo reliability; wiring the LLM into votes can't be tested until the key exists — decide after Monday's live run |
|  |  |  |  |
