# FULL LOCAL BUILD — Frozen Scope (2026-10-25, user decision: whole system runs locally first)

## Goal
One repo, runs 100% locally, no AWS, no cloud keys, no real data.
`backend` on :8000, `frontend` on :5173, SQLite file DB, deterministic local AI provider.
Bedrock/DynamoDB/Postgres/calling = adapters/stubs ONLY, disabled by default.

## Backend — must implement (FastAPI, stdlib sqlite3, Pydantic v2)
Persistence: SQLite (`ZT_DB_PATH`, default `backend/zerotape.db`), auto-create tables + seed synthetic data on startup if empty. Restart must preserve contracts/audit/tasks.
Auth: `X-ZT-Role` header (student|teacher|mentor|assistant|dean|developer); enforce per-endpoint; 403 on violation + audit security event.
CORS: allow http://localhost:5173 and :3000.

Modules/endpoints (all must work, not stub-return-501):
- Health/controls: GET /system/health; POST /system/pause {on}; POST /system/safe-mode {on}; POST /agents/{name}/toggle {on}; GET /agents (list + on/off + trust score: proposals, commits, vetoes, overturns, fallbacks); GET /agents/{role}/state
- Contracts: GET /contracts?status=; GET /contracts/{id}; POST /contracts (create proposal, runs negotiation with agents); POST /contracts/{id}/decision {decision,by}; POST /contracts/{id}/appeal {by,reason} -> courtroom review outcome; GET /contracts/{id}/receipt (plain language + hash + verify info)
- Negotiation engine: existing state machine in app/core/contracts.py (keep/fix, don't regress its tests). Agents: Dean, Student, Mentor, Assistant, Auditor (red-team, hard veto on policy/fairness violation), Developer. Agent logic deterministic rules + LocalDeterministicProvider class behind `AIProvider` interface (app/ai/provider.py) with a Bedrock stub class that raises/disabled unless env set.
- Policy + Fairness Firewall: GET /policy (rules: max_extension_days=7, ta_budget_cap=1 per term, fail_threshold=0.20, max_rounds=3); banned features list enforced — any contract/task reasoning using banned features (race, ethnicity, religion, mental_health, zip, gender, disability) must be vetoed.
- Students/modules: GET /students; GET /students/at-risk (explainable load score, formula shown); GET /modules (fail rates); GET /collision-radar (deadline clusters next 21 days per cohort/student, predicted overload)
- Tasks (Master Spec workflow): GET/POST /tasks; POST /tasks/{id}/transition {to,by} with validated states New>Triaged>Planned>AwaitingApproval>InProgress>Blocked/Escalated>ResolvedPendingVerification>Resolved/Cancelled; idempotency key support on POST.
- Cohorts: GET /cohorts (misconception clusters by failed question); POST /cohorts/{id}/launch (creates channel + micro-syllabus draft, teacher only)
- Evidence Engine slice: POST /evidence/jobs (JSON: list of submissions {student_alias, kind: text|code, content, is_starter}) -> computes SEPARATE text token-shingle similarity and code similarity, excludes starter, returns pairs + matched excerpts, NEVER a single blended % and NEVER a plagiarism verdict (report says 'similarity is evidence for human review'); GET /evidence/jobs; GET /evidence/jobs/{id}/report; POST /evidence/jobs/{id}/disposition {reviewer,disposition,note}
- Feedback: POST /feedback; GET /feedback; POST /feedback/{id}/review {reviewer,disposition} — unreviewed feedback must never affect agents (state that in code/response)
- Incidents: GET /incidents; POST /incidents/{id}/resolve
- Audit: GET /audit (list); GET /audit/verify; POST /audit/tamper-test (developer only, works on a COPY or restores — must not permanently corrupt real chain; implement by tampering in-memory copy and verifying it fails, report that)
- Demo: POST /demo/reset (reseed clean); POST /demo/trigger/{scenario} for failing-module, grade-drop, deadline-collision, outage-test (sets safe_mode + incident + cache fallback message), deadlock (3 rounds -> ESCALATED)
- Digital twin lite: POST /digital-twin/simulate {deadline_shift_days, module} -> Monte Carlo (seeded, stdlib random) before/after counts crossing overload/fail thresholds + fairness slice by cohort, labelled 'simplified simulation'
- Telemetry: in-process event bus; WS /ws/telemetry streaming live events + GET /telemetry/recent. Every contract step emits events.
- Dashboards aggregate: GET /dashboard/{role} returning that role's panels in one call (dean, assistant, teacher, mentor, student, developer, controller)

Tests: keep existing 5, add tests for: RBAC denial, contract lifecycle via API, persistence across app restart (tmp db), task transitions (valid+invalid), evidence (similar pair flagged, starter excluded, no verdict wording), fairness veto, feedback review gate, audit verify, demo scenarios all 5, digital twin shape. All tests must pass: `.venv/bin/python -m pytest -q`.

Seed data: at least 3 modules (CS201 fail spike), 8 students (aliases, no real names), deadlines across next 21 days incl. a collision, misconception cohort (same failed question), sample submissions for evidence, policy.

## Frontend — must implement (React + Vite + JS, Tailwind)
In `frontend/` (replace README placeholder with full app; keep that info in main README).
- Vite React JS app, Tailwind via @tailwindcss/vite (Tailwind v4) or PostCSS — either, but `npm run build` must succeed and dev server on :5173 must proxy/work with backend at http://localhost:8000 (API base from VITE_API_BASE, default http://localhost:8000).
- No mock-only screens: EVERY panel calls the real backend. If backend is down, show a clear error/empty state (not fake data).
- Role switcher (student/teacher/mentor/assistant/dean/developer) stored in localStorage, sent as X-ZT-Role on every call.
- Views (tabs/pages, one SPA): 1) Dean Command Center (module health, fail rates, open contracts, budget, escalations, digital-twin simulator), 2) Dean Assistant (decision queue approve/reject/escalate, policy check + auditor result per item), 3) Teacher/Mentor (at-risk list with load-score explanation, misconception cohorts + Launch channel, evidence jobs: create + report + disposition), 4) Student Survival Guide (own load, deadlines, collision warning, actions taken for them, receipts, appeal a contract, transparency: data used), 5) System Controller (health, pause, safe-mode, per-agent toggles, outage test, incidents + resolve, audit verify + tamper test, agent trust scores), 6) Developer Telemetry (live WS thought stream, connection status, recent events fallback polling).
- Shared: contract card with timeline (proposed/objected/countered/votes/status), receipt view, loading/empty/error/denied states, dark console theme with Yellow/Cyan/Teal tokens from Doc 1.
- Demo bar: buttons for the 5 scenarios + Reset demo, visible in Controller (and Dean), showing result inline.
- `npm run build` must pass. Note node version available on this VM: v24.

## Top-level
- `start.sh` (and commands in README) that: creates backend venv, installs deps, starts backend :8000 and frontend :5173. Plus `start.bat` if easy.
- Update main README.md with exact local run steps, architecture, endpoint list, test commands, what is simulated/disabled (Bedrock, calling, WhatsApp/SMS to students — prohibited).
- Do NOT commit .venv, node_modules, *.db, __pycache__ — add .gitignore.

## Non-negotiables
Students email-only (no call/SMS/WhatsApp features at all). No auto grades/misconduct verdicts. Similarity != plagiarism wording in evidence UI + API. Synthetic data only. No secrets committed.
