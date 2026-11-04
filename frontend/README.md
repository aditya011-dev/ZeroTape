# ZeroTape Console — v2.0.0-beta.1 — Beta Phase 1

A standalone React + Vite + Tailwind frontend for the ZeroTape backend
(Autonomous University OS). This is Aditya + Muse's parallel build: it lives
in its own folder, is **not** part of the GitHub repo, and does not touch
Pranjay's frontend work there.

**Hard rule: no mock data.** Every panel calls the real backend. If the
backend is down or a role is not allowed to see something, the panel says so
(offline / empty / 403-denied state) instead of inventing numbers.

## How to run

1. Start the backend on port 8000 (from `~/workspace/zerotape/backend`):

   ```bash
   source .venv/bin/activate
   ZT_AI_PROVIDER=local python -m uvicorn app.main:app --port 8000
   ```

   (`ZT_AI_PROVIDER=local` keeps it fully offline/deterministic; your real
   `.env` with Groq/Gemini keys also works — referees stay advisory-only.)

2. Start this frontend:

   ```bash
   cd ~/workspace/zerotape-frontend
   npm install   # first time only
   npm run dev   # → http://localhost:5173
   ```

   Backend URL can be overridden with `VITE_API_BASE` (see `.env.example`).

## Role switcher

The header/sidebar switcher stores the role in `localStorage` (`zt-role`)
and sends it as the `X-ZT-Role` header on every request. **The frontend is
never the auth source of truth** — the backend enforces RBAC, so switching
to a weaker role genuinely produces 403-denied panels (try opening the
System Controller as `student`). Roles: student, teacher, mentor, assistant,
dean, developer.

## Student identity (how the Student view knows who "me" is)

The backend's own convention (see `GET /students/{sid}/transparency`): a
student caller identifies with the optional `X-ZT-Student-Id` header, and
may only read the record whose id matches it; with no header, the demo
identity is the first seeded student. The Student view's "I am…" selector
lists the real seeded students from `GET /students` (ids `s-001`…`s-008`,
aliases "Student A"…"Student H") and stores the pick in `localStorage`
(`zt-student-id`); `api.js` then sends the header on every request. Picking
a different student genuinely re-scopes the view — cross-student reads are
refused by the backend (403, verified).

## Milestone 2 scope (built) — all six dashboards live at basic-draft level

Milestone 1 delivered the shell + Controller + Dean + Assistant +
Telemetry. Milestone 2 replaces the two honest placeholders:

- **Student Survival Guide** — identity selector (above); my status from
  `GET /students/{sid}/transparency` (explainable load score + band, the
  formula, data held / used / never-used, opt-out toggle via
  `POST /students/{sid}/opt-out`); my deadlines; collision warnings from
  `GET /collision-radar` filtered to me; **Ask ZeroTape** (`POST /ask`,
  summary + intent + data-source citation + structured results); my
  receipts with the shared receipt modal incl. its new **EN / हिंदी
  toggle** (`GET /contracts/{cid}/receipt?lang=en|hi`); appeal form
  (`POST /contracts/{cid}/appeal` with `{by, reason}` → Courtroom outcome);
  and the **upload place**: multi-file picker (`.py` / `.ipynb` / `.txt` /
  `.md`, kind detected by extension, per-file starter-code flag) → files
  are read as text in the browser and submitted as
  `POST /evidence/jobs {submissions, created_by}` → the created job and
  its per-method similarity evidence render inline, and jobs from this
  session can re-fetch `GET /evidence/jobs/{id}/report`.
  **Backend reality:** evidence intake (`POST /evidence/jobs`) is
  teacher-role only in the frozen backend, so submitting while the role
  switcher is on `student` returns a real 403 and the panel explains why;
  switch to `teacher` to complete a real submission. There is no
  multipart `/evidence/submissions` endpoint in the backend — the JSON
  jobs endpoint (and the base64 ZIP intake for teacher-collected bundles)
  are what exist, and the UI follows the backend.
- **Teacher / Mentor** — at-risk students (`GET /students/at-risk`, with
  the method, formula and opt-out note the backend returns); misconception
  cohorts (`GET /misconceptions`) with one-click micro-lesson drafting
  (`POST /misconceptions/{cluster_id}/micro-lesson`); lesson drafts with
  teacher approve / edit-then-approve / reject
  (`PATCH /misconceptions/lessons/{id}` with
  `{reviewer, disposition, edits?}` — approval is teacher-only, mentors
  get an honest 403); evidence review queue (`GET /evidence/jobs`,
  awaiting-review = status `open` with no disposition) → job detail
  (`GET /evidence/jobs/{id}/report`) with per-method metrics,
  starter-code coverage and the viva suggestion → human disposition
  (`POST /evidence/jobs/{id}/disposition` with
  `{reviewer, disposition, note}`); feedback form (`POST /feedback`).
- Shared additions: `api.js` gained `api.patch` and the
  `X-ZT-Student-Id` header support; `src/components/EvidenceReport.jsx`
  renders evidence for both views under the wording rule below.

**Verified (2026-11-04):** `npm run build` passes; a 20-check live smoke
against the local backend (ZT_AI_PROVIDER=local) passed end-to-end —
transparency own/cross-student, collision for s-001, /ask, evidence job →
report → disposition, student-role evidence 403, at-risk, misconception
draft → PATCH approve, failing-module → appeal (upheld), Hindi receipt,
feedback, opt-out — then `POST /demo/reset` restored the clean seed.

## Phase B (next, after Aditya's go)

Phase A (this build) = complete basic draft of ALL features, tested
against the brain. Phase B elevates the design to the notyourcollege.com
level: a public front door / experience landing in that editorial
language, powered by live backend data, and the same design system
applied clarity-first across the six dashboards. No visual redesign is
part of Milestone 2.

## Milestone 1 scope (built)

- **App shell** — ZeroTape wordmark, live backend status dot (polls
  `GET /system/health` every 15 s; green = live, amber = paused/safe mode,
  red = unreachable), role switcher, six-view navigation, phone-first layout
  (bottom nav on mobile, sidebar ≥1024 px, works at 380 px).
- **System Controller** — services + controls from `GET /system/health`;
  `POST /system/pause`, `POST /system/safe-mode`, `POST /agents/{name}/toggle`;
  demo scenario strip (`POST /demo/trigger/{scenario}` for failing-module,
  grade-drop, deadline-collision, outage-test, deadlock + `POST /demo/reset`);
  incidents (`GET /incidents`, `POST /incidents/{id}/resolve`);
  audit (`GET /audit/verify`, `POST /audit/tamper-test`);
  agent trust table (`GET /agents/trust`).
- **Dean Command Center** — counts strip, contracts list with status filters
  including Escalations (`GET /contracts?status=`), shared ContractCard with
  real statuses only (PROPOSED / OBJECTED / COUNTERED / VOTING / COMMITTED /
  REJECTED / ESCALATED), hard-veto highlighting, receipt modal
  (`GET /contracts/{cid}/receipt`), digital-twin simulator
  (`POST /digital-twin/simulate`).
- **Dean's Assistant — Decision Queue** — escalated contracts awaiting a
  human; Auditor/policy summary per item; approve / reject / escalate via
  `POST /contracts/{cid}/decision` with `{ decision, by }`.
- **Telemetry** — real event list polled from `GET /telemetry/recent`
  every 5 s.
- **Student / Teacher** — placeholders in M1; fully wired in Milestone 2
  (see above).

## Still on the list (post-Phase-A candidates)

- Telemetry: live WebSocket stream (`/ws/telemetry`) with reconnect.
- Brain Report Card + Learning Digest readouts on the Controller/Dean views.

## Guardrails kept

- Students are email-only **in both directions** — no call/SMS/WhatsApp UI
  for students exists or will be added (staff calling is a v4 backend phase).
- Similarity is never shown as a single "percentage of copying" verdict —
  the Evidence Engine reports per-method evidence and a human decides.
- Synthetic demo data only; no secrets in this folder.
