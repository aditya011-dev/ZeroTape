# ZeroTape — Build Roadmap, Research & New Features
*Prepared 25 Oct 2026 from: Complete Report (Doc 1) + Master Spec (Doc 2) + market research. Status: Day-1 spine is built and tested in this pack.*
*Status update 2026-10-28: Part 1 is complete and every Tier A + Tier B feature in §5 shipped in **v1.5.0-backend-complete**, followed by the **v1.6.x Brain Level-Up** (report card, shield battery, second referee, precedents, learning digest) — see `docs/FEATURES_BUILT.md`. Part 2 (frontend) is Pranjay's parallel track against `docs/api-contract.md`. Parts 3–4 are unchanged.*

## 1. What ZeroTape actually is (in one line for judges)
Not a chatbot. A swarm of role-specific agents (Dean, Student, Mentor, Assistant, Auditor, Developer)
that **negotiate formal contracts, vote, execute only on consensus, and hash-chain every decision** —
so a request that took days of email takes minutes, and can be proved later.

## 2. The critical conflict in your two PDFs — resolved
Doc 1: DynamoDB + live Bedrock, dashboards first, 4 weeks.
Doc 2 (newer, safer): **Local core → Frontend → Production → Calling**, SQLite→Postgres, local deterministic AI by default, students email-only.
**Follow Doc 2's order, Doc 1's story.** Reason: your own risk table says Bedrock throttling/latency can kill the demo.
Local-first means you demo offline, spend ₹0 on cloud while building, and swap providers behind an interface later.

## 3. What competitors do — and your moat (research)
EAB Navigate360, Salesforce Agentforce for Education, Anthology/Blackboard, Canvas AI, Mainstay, Talisma all do:
early alerts, CRM/LMS integration, advising outreach, analytics.
**None of them centre on:** (a) agent-vs-agent contract negotiation with quorum + veto, (b) hash-chained tamper-evident audit,
(c) a red-team agent that can block its own system, (d) plain-language receipts a student can verify.
That is your pitch: *"They predict. ZeroTape negotiates, acts, and proves it."*
Borrow from Georgia State's gold-standard early-alert model: risk scores use only academic/financial-aid data the university already collects — **never race, ethnicity, mental health, zip code or campus behaviour — and are never punitive**. Put that sentence in your viva; examiners ask this.

## 4. Build order — do not reorder

### PART 1 — Local end-to-end core (Weeks 1–2) ✅ DONE (v1.5.0 + v1.6.x)
- 1A ✅ Repo, decision log, env/config (in this pack)
- 1B Schema + SQLite migrations, role auth (`X-ZT-Role` locally), audit chain — *Day-1 version done in-memory, move to SQLite this week*
- 1C Contract state machine ✅ (tested) + task workflow runner, idempotency, retries, escalation
- 1D AI gateway: `LocalDeterministicProvider` first; Bedrock Converse behind same interface, Pydantic-validated tool output, 1 retry → rule fallback, token/cost cap per agent
- 1E Feedback store + review queue (no auto-retraining, ever — Doc 2 §6)
- 1F Evidence Engine slice: safe ZIP intake (block traversal/bombs, never execute code), text + code token-shingle similarity, starter-code exclusion — synthetic fixtures only
- 1G End-to-end demo scenario: failing-module → committed contract ✅ (verified locally in this pack)
- 1H Freeze API contract (`docs/api-contract.md`) — only then frontend

### PART 2 — Complete frontend (Weeks 2–3)
6 dashboards in priority order for demo: **System Controller → Dean → Student → Teacher → Dean Assistant → Developer Telemetry**.
Every screen needs: loading, empty, error, denied, pending-approval, verified-success states. Live telemetry via `/ws/telemetry`. Swarm graph view here (see §5).

### PART 3 — Production-ready (Week 4, only if Part 1–2 gates pass)
Postgres/DynamoDB adapter, real auth (Cognito), Secrets Manager, CI/CD, budget alerts, backup/restore + rollback drill, per-agent least-privilege IAM.
⚠️ 2026 lesson: never give one agent a broad Bedrock role — a single prompt must not be able to invoke other agents, read other users' memory, or pull secrets. Scope each agent's role to only its own tools. Add Bedrock Guardrails.

### PART 4 — Real-time staff calling (Post-capstone / stretch ONLY)
Staff-only, verified numbers, consent, quiet hours, cost caps, opt-out, kill switch, callbacks reconciled.
**Students: never called, no SMS/WhatsApp.** Design the contract now, enable nothing.

## 5. NEW features to add — ranked by judge-impact ÷ effort

### Tier A — Add these, they upgrade the core story
1. **Deadline Collision Radar (NEW)** — University-wide assessment calendar heatmap. Student Agent doesn't just react to overload, it *predicts* a collision 2–3 weeks out and negotiates a move before students are crushed. Cheap: it's the load-score + a calendar view. Huge demo moment.
2. **Trust Score per Agent (NEW)** — Every agent gets a live calibration score: proposals made, % committed, % vetoed, % overturned on appeal, fallback rate, avg cost. Shown in System Controller. Answers "how do you know the AI is any good?" with numbers, not claims.
3. **Verifiable Receipts with QR (upgrade of Doc 1 Phase-2 #4)** — Each committed contract prints a receipt: what happened, why, votes, audit hash + QR that opens `/audit/verify` for that record. A judge can scan it live in the demo. Unforgettable.
4. **Fairness Firewall (NEW, formalises Auditor)** — Hard-coded list of features risk/load scores may NEVER use (protected + mental-health + location proxies), displayed in UI, enforced in code, tested. Auditor vetoes any contract whose reasoning touches them. This is your ethics answer, built-in not bolted-on.
5. **Shadow Mode for every new agent/policy (from Doc 2 §6)** — New agents run 1 week in shadow: they propose, humans see "would have done X", nothing executes. Then canary, then live. Examiners love safe rollout; almost no capstone does this.
6. **Ask ZeroTape — natural-language query over contracts/audit (replaces Voice-for-Dean as the stretch)** — Dean types "show contracts the Auditor vetoed this month and why" → system queries real contract/audit data (not hallucinated). Safer, more useful, and more demo-reliable than speech.

### Tier B — Strong Phase 2 (build in Doc 1's order, with these upgrades)
7. **Digital Twin 2.0** — Doc 1's Shadow Semester + a *fairness slice*: simulate a deadline/policy change per cohort, flag if one group is hit disproportionately, not just the average.
8. **Misconception Miner 2.0** — Mentor clusters by exact failed question (Doc 1) + auto-drafts a 5-minute micro-lesson + 3-question check; teacher edits/approves in one click. Learning, not just grouping.
9. **Evidence Engine done right** — Separate scores per method (text / code tokens / AST structure / notebook cells), never one blended %. Exclude starter/boilerplate, or you'll false-flag everyone. Research is blunt: similarity tools are evaded by rewriting, flag false positives on common/short solutions, and similarity alone doesn't prove plagiarism — human review is essential. Add: suggest a short viva/spot-check instead of an accusation.
10. **Agent Courtroom / Appeals** — Doc 1 Phase-2 #6, keep. Overturns become learning notes for the proposer agent (reviewed, not auto-learned).
11. **Policy Compiler** — Handbook PDF → JSON rules + contradiction detector between departments. Ground every negotiation in a cited policy clause: contracts should quote `policy: extension_max_days=7, source=Handbook p.42`.
12. **Cost & Latency Meter per Contract** — Tokens, ₹/$, time event→commit on every contract card. Proves your "days → minutes" claim and shows cost discipline.
13. **Student Transparency Centre (NEW)** — Student sees: what data the agent used about them, every action taken for them, all receipts, and can appeal or opt out of non-essential analytics. One page, massive trust win.
14. **Multilingual plain-language receipts (NEW)** — Receipts in English + the student's preferred language. In an Indian university context this is a genuine differentiator, and it's just a translation step on a short, templated text.
15. **Chaos Scoreboard** — Outage test, Bedrock throttle, tampered audit, paused swarm — as a scored resilience checklist in the Controller, run live in the demo (Doc 1 §15, 3:45 segment).

### Tier C — Ideas bank (mention in viva as future work, do NOT build now)
Nightly Dream Mode, Burnout Radar (cohort-level only, with noise — never individual mental-health inference), Time-Machine Replay, TA Demand Forecasting (predict next term's TA need from enrolment + fail trends), Meeting-Brief-in-60-Seconds for the Dean's Assistant, LMS adapters (Canvas/Moodle/D2L via CSV import first — never assume an API exists).

### ❌ Do NOT add
AI-writing detectors as evidence (unreliable, Doc 2 forbids as sole basis), student phone/SMS/WhatsApp outreach, auto final grades / misconduct verdicts, training on real student data, keystroke/typing-cadence burnout surveillance (creepy, unconsented, will lose you marks on ethics).

## 6. Demo script — keep Doc 1's 5 minutes, add 2 beats
0:00 Hook: "Universities don't fail students with bad intent. They fail them with latency."
1:00 Failing module (Dean → Auditor objection → counter → commit) → **scan the QR receipt**
2:00 Student story + **Collision Radar predicts next week's overload before it happens**
3:00 Teacher: misconception cohort + micro-lesson in one click
3:45 Chaos: kill the university API → cache fallback → incident → recovery
4:30 Trust close: Verify chain passes, tamper test fails, **show the Trust Scores + Fairness Firewall**
Backup video + offline rehearsal are mandatory, not optional.

## 7. Cut order if time runs out (protect the core)
Cut first: Ask ZeroTape → Multilingual → Digital Twin → Courtroom → Policy Compiler → Time-Machine.
**Never cut:** contract protocol, audit chain, Dean + Student flows, System Controller + kill switch, self-healing/cache, Red-Team Auditor, receipts.

## 8. Success metrics (baseline first, label simulated as simulated)
Time event→commit vs manual baseline (survey your department this week) • % committed without escalation • Auditor veto + fix rate • Appeal overturn rate • Recovery time from outage • Audit verify = 100% • Cost per contract • 5-user usability test per main role.
