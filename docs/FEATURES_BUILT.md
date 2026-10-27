# FEATURES BUILT — Backend Completion Pack (v1.5.0-backend-complete)
*Built 2026-10-27, before any frontend work (user decision: backend complete first).
54 tests pass (38 pre-existing + 16 new in `backend/tests/test_backend_complete.py`).
All features: local-first, synthetic data only, every significant action audited,
Groq remains advisory-only, students remain email-only.*

## Batch 1 — Proof & trust

### 1. Verifiable QR Receipts
- **What:** any contract's receipt now carries what/why/votes, the audit record hash and a
  verify URL; a QR (SVG) encodes that URL so a judge can scan and verify the single record.
- **Endpoints:** `GET /contracts/{cid}/receipt` (extended), `GET /contracts/{cid}/receipt/qr`
  (COMMITTED only, else 409; pure-python `qrcode` SVG factory, no Pillow),
  `GET /audit/verify/{record_hash}` (recomputes the chain from genesis to that record).
- **Code:** `app/services/receipts.py`. **Tested:** receipt fields, SVG content type/body,
  409 on a rejected contract, verify-by-hash valid, tampered stored record → valid=false, unknown hash → 404.

### 2. Trust Scores (full)
- **What:** per-agent calibration computed from real data: proposals, % committed,
  contracts reviewed, hard vetoes + % vetoed, appeals against + % overturned, provider
  fallback rate, AI calls, avg/total cost, avg latency, cost-cap state, learning notes.
- **Endpoint:** `GET /agents/trust` (staff). Existing counter-based trust in `GET /agents` unchanged.
- **Code:** `app/services/trust.py`. **Tested:** computed fields after committed + vetoed
  contracts, global totals, RBAC 403 for students.

### 3. Chaos Scoreboard
- **What:** runs 5 resilience checks (negotiation commits, outage→safe-mode+incident,
  provider failure→fallback, audit tamper detection, pause controls) in a throwaway DB.
- **Endpoints:** `POST /chaos/run` (developer), `GET /chaos/last` (staff).
- **Code:** `app/services/chaos.py`. **Tested:** 5/5 score 1.0, live contracts/count/chain
  provably untouched afterwards, RBAC.

## Batch 2 — Safety & rollout

### 4. Shadow Mode
- **What:** a shadow agent's negotiations are recorded as SHADOW contracts with a
  would-have-done outcome — never executed (commit counters rolled back, audit states it).
- **Endpoints:** `POST /agents/{name}/shadow`, `GET /shadow/report`; env `ZT_SHADOW_AGENTS`
  sets defaults, the toggle stores an override.
- **Code:** `app/services/shadow.py` + a finalize hook in `services/negotiation.py`.
- **Tested:** env-enabled shadow (status SHADOW, would_status COMMITTED, commits stay 0),
  toggle on/off round-trip, report contents.

### 5. Policy Compiler
- **What:** handbook-style text (`key = value # source` lines + natural templates like
  "Maximum extension is 7 days (Handbook p.42)") compiles to stored JSON rules; same-key
  conflicts across sources are returned as contradictions for a human to resolve. Contracts
  cite the matched clauses via `policy_citations`. Banned-features enforcement untouched.
- **Endpoints:** `POST /policy/compile` (dean/developer), `GET /policy/versions`,
  `GET /policy` now reports `active_compiled_version`.
- **Code:** `app/services/policy_compiler.py`. **Tested:** rule parsing incl. sources,
  contradiction detection (5 vs 9 days), citation on a real contract, veto still fires after compiling.

### 6. Per-agent cost caps
- **What:** env `ZT_AGENT_CAP_<AGENT>_USD` daily caps from AI-trace spend; a capped agent's
  provider review short-circuits to local deterministic and emits telemetry `kind=agent_cap`.
- **Surfaced in:** `GET /system/health` (`agent_caps`) and `GET /agents/trust` (`cost_cap`).
- **Code:** `app/services/caps.py` + gate in `services/negotiation.py`.
- **Tested:** cap of $0 caps immediately, negotiation still commits deterministically, telemetry event present.

## Batch 3 — Intelligence

### 7. Ask ZeroTape
- **What:** deterministic intent parsing over real tables; templated summaries built ONLY
  from query results. Intents: vetoed contracts + why, contracts by agent, status counts,
  at-risk students, deadline collisions, trust ranking, AI cost so far, audit verify.
  Unknown → honest list of supported questions.
- **Endpoint:** `POST /ask {question}`. **Code:** `app/services/ask.py`.
- **Tested:** six intents incl. veto reasons naming the banned feature, unknown-intent honesty.

### 8. Evidence Engine (full)
- **What:** four SEPARATE per-method metrics — text shingles, code tokens, AST-structure
  (Python `ast`, survives renaming), notebook-cell similarity — never blended; starter/
  boilerplate exclusion reported; safe ZIP intake (traversal + bomb + size/ratio caps,
  code never executed); every report ends with "similarity is not proof — human review
  required" and a suggested viva/spot-check next step.
- **Endpoints:** `POST /evidence/jobs` (extended), `POST /evidence/jobs/zip` (base64 ZIP),
  `GET /evidence/jobs/{id}/report` (extended).
- **Code:** `app/services/evidence.py`. **Tested:** AST ≥ 0.9 on renamed-variable twins,
  notebook pair, method separation, ZIP happy path (starter excluded), traversal → 400,
  ratio bomb → 400, bad base64 → 400, RBAC. No "verdict"/"plagiarism" wording anywhere in reports.

### 9. Misconception Miner 2.0
- **What:** clusters students by the exact failed question/topic from seeded per-question
  results, ranked; a cluster auto-drafts a 5-minute micro-lesson (title, 3 key points,
  worked example, 3-question check — deterministic question-bank templates) as DRAFT;
  a teacher approves/edits via PATCH (feedback-review pattern) → APPROVED.
- **Endpoints:** `GET /misconceptions`, `POST /misconceptions/{cluster_id}/micro-lesson`,
  `GET /misconceptions/lessons`, `PATCH /misconceptions/lessons/{id}`.
- **Code:** `app/services/misconceptions.py`; seed data in `app/seed.py` (question_results).
- **Tested:** cluster contents/ranking data, draft shape, student PATCH → 403,
  approve-with-edits applies the edit, unknown cluster → 404.

### 10. Digital Twin 2.0 — fairness slice
- **What:** `POST /digital-twin/simulate` gains `fairness_slice`: per-cohort overload and
  negative-impact rates, average, disparity flag when a group's negative-impact rate beats
  the average by > threshold (body param or env `ZT_TWIN_DISPARITY_THRESHOLD`, default 0.15),
  worst group + excess, and the banned-feature guard (groups are cohorts only).
- **Code:** `app/services/twin.py`. **Tested:** flag forced on with threshold −1, group set
  is cohorts only, guard text names banned features, default shape intact (old test green).

## Batch 4 — Student-facing APIs

### 11. Student Transparency API + opt-out
- **What:** a student sees what data is held/used about them, every contract/action that
  affected them, their receipts, their appeals, and their opt-out state. Opting out of
  non-essential analytics removes them from the at-risk list and shrinks transparency
  to essential records. Students read only their own record (X-ZT-Student-Id header;
  simplification documented in decisions.md).
- **Endpoints:** `GET /students/{sid}/transparency`, `POST /students/{sid}/opt-out`.
- **Tested:** staff read, cross-student read → 403, own read → 200, opt-out removes
  s-006 from at-risk and is reflected in transparency.

### 12. Courtroom / Appeals upgrade
- **What:** appeals are now stored (GET /appeals); an overturn creates a reviewed learning
  note attached to the proposer agent (visible in /appeals + /agents/trust). Notes are
  informational only, never auto-applied.
- **Endpoints:** `POST /contracts/{cid}/appeal` (extended response), `GET /appeals`.
- **Tested:** overturn flow produces the note for the Dean, trust shows appeals_against=1,
  overturned=1 (100%), note listed with its never-auto-applied policy.

### 13. Multilingual receipts (EN/HI)
- **What:** `GET /contracts/{cid}/receipt?lang=hi` returns the receipt text in Hindi from a
  templated EN/HI dictionary — fixed phrases translated, facts (ids, votes, hashes, dates)
  interpolated. Default `lang=en`; unsupported language → 400. No external service.
- **Code:** templates in `app/services/receipts.py`. **Tested:** Hindi title/status words
  present, bad lang → 400.
