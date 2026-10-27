# ZeroTape.ai — 5-Minute Demo Script (V1)
*Drafted 27 Oct 2026. Everything runs against the local server (`uvicorn app.main:app --port 8000`,
control panel at http://localhost:8000/docs). Backup plan at the bottom — read it before demo day.*

**One-line pitch (say it first, say it last):**
*"Other systems predict problems. ZeroTape negotiates, acts, and proves it."*

---

## Minute 0:00–0:40 — The problem + the idea
SAY: "University admin decisions — extensions, at-risk students, deadline clashes — take
**days** of email chains. ZeroTape is a team of six AI agents, one per campus role, that
detect a problem, **negotiate** a fix under a formal contract protocol, act only on
consensus, and write every step into a **tamper-proof record book**. Humans keep the
final word on anything contested."
SHOW: /docs page (the control panel) — "this is the real system, running locally, free."

## Minute 0:40–1:50 — Scenario 1: a failing module (the happy path, Groq LIVE)
DO: POST /demo/trigger/failing-module (X-ZT-Role: developer) → copy the contract_id →
GET /contracts/{cid}.
SAY (while it runs): "A module's results crashed. The Dean agent proposes an intervention,
the other agents review it, object if needed, and vote."
SHOW in the contract: status **COMMITTED**, the rounds/votes — then the **`ai` block**:
"And this is a *real* AI reviewing it live — Groq's gpt-oss-120b, 627 tokens, 2.5 seconds,
cost: **$0.000248**. Every AI call is measured: tokens, time, cost."
*(Measured on our own run, 25 Oct — contract k-demo-4ade3. Use the fresh demo run's numbers live.)*

## Minute 1:50–2:40 — Scenario 2: the Fairness Firewall (the safety story)
DO: POST /contracts with a rationale that uses a banned basis (e.g. prioritising by
"mental health" — or the paraphrase payload from NEXT_STEPS).
SAY: "Now watch what happens when a proposal tries to use a student's **mental health**
to decide who gets help. Our Fairness Firewall hard-blocks decisions based on mental
health, caste, religion, gender, disability — in code, not on a poster."
SHOW: status **REJECTED**, the Auditor's hard veto in the record.

## Minute 2:40–3:40 — Scenario 3: deadlock → the human decides
DO: POST /demo/trigger/deadlock → GET the contract.
SAY: "Sometimes the agents genuinely can't agree — three rounds, no majority. ZeroTape
doesn't force it and doesn't guess. It **escalates to a human**, with the full negotiation
history attached."
DO: POST /contracts/{cid}/decision (approve/reject as the human).
SAY: "AI proposes. Humans dispose — on anything contested or high-impact. Always."

## Minute 3:40–4:30 — The proof layer: audit chain + tamper test
DO: GET /audit/verify → then run the tamper test (POST /audit/tamper-test, or the CLI demo).
SAY: "Every step you've seen is in a hash-chained audit log — each record sealed with the
previous record's fingerprint. If anyone edits history…"
SHOW: verify breaks / tamper detected at the exact record.
SAY: "…it gets caught, at the exact entry. That's the receipt a university can actually trust."

## Minute 4:30–5:00 — Close
SAY: "ZeroTape: six agents, one contract protocol, zero decisions without a receipt.
It runs locally today, on free infrastructure, with a live LLM fairness check —
frontend, production deployment and staff calling are the next parts of the same build."
SHOW (if asked / time permits): /telemetry/recent, the trust scores, the collision radar.

---

## Appendix A — Baseline numbers (⚠️ SIMULATED — replace before presenting as fact)
| Decision | Manual process (typical) | ZeroTape (measured in demo runs) |
|---|---|---|
| Extension request decision | 2–5 working days of email chain | Negotiation completes in under a minute |
| At-risk student detection | End-of-term reports (weeks late) | At trigger time, from live module data |
| Deadline collision discovery | Student notices, complains manually | Radar scans the full 21-day window automatically |
| Proof of who decided what | Email archaeology | One hash-chained record, verifiable in seconds |
*The Manual column is an honest estimate for pitch purposes — collect the department's real
timings and swap them in before the final presentation.*

## Appendix B — If something dies on demo day
- **No internet / Groq down:** the system auto-falls back to the local deterministic
  provider (watch for the fallback event in /telemetry/recent) — the demo continues,
  outcomes identical by design. Say so; it's a feature we built on purpose.
- **Server trouble:** `python3 run_demo.py` runs all 5 scenarios with no server at all.
- **Total laptop trouble:** play the backup rehearsal video (record it during V1.1).
