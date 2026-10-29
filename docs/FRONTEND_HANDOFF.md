# FRONTEND HANDOFF BRIEF — for Pranjay Gurung (shared 2026-10-29)

Status: LIVE — approved by Aditya and shared with Pranjay on 2026-10-29.
This is the repo copy (`docs/FRONTEND_HANDOFF.md`); it supersedes the
2026-10-27 draft brief.

## What changed since the 2026-10-27 draft — the old gate is now cleared

The 2026-10-27 draft said "do not start until Aditya signs off V1.1".
That gate is now passed, item by item:

- [x] Tests: 67 passed on Aditya's Mac (v1.6.5), up from the 38 / 54 / 66
      figures in older notes. The brain level-up (v1.6.0–v1.6.5) is built,
      verified and pushed.
- [x] Tag `v1.0.0-ai-core` pushed to GitHub (2026-10-27).
- [x] Paraphrase proof: the disguised-bias battery scored 19/19 live on
      Groq with 0 false positives (2026-10-28), after a pacing fix for
      Groq free-tier limits. The earlier 78.9% / 11 / 19 / 9 / 19 figures
      were measurement artefacts and are retired.
- [x] Groq advisory-only: CLOSED permanently (2026-10-27, B8). Groq and
      Gemini are referees only — either can add an Auditor fairness veto,
      neither votes. Frontend must never present an AI run as changing an
      outcome unless the Auditor veto reason says so.
- [x] Backend complete: v1.5.0-backend-complete, then the v1.6 brain
      level-up. New since the old brief: `POST /brain/report-card`,
      `GET /brain/report-card/last`, `GET /learning/digest`, precedent
      notes on negotiations, and `second_referee` in system health.
- [x] Direction set 2026-10-28: demo rehearsal / backup video PARKED until
      the complete system (frontend included) is built. Current focus =
      complete, production/product-ready ZeroTape.ai: frontend v2.0.0
      (Pranjay's track) → production v3.0.0 → calling v4.0.0. The old
      "demo script push" question is therefore moot for now.

## Who does what (unchanged)

- Pranjay: frontend, graphics and 3-D modelling — Vite + Tailwind shell,
  role switcher, all six views below.
- Aditya (with Muse): keep the API stable. Any API change first updates
  `docs/api-contract.md` + `docs/decisions.md` — frontend never invents
  an endpoint.
- Workflow stays: Muse pushes, Aditya pulls. Pranjay's frontend work joins
  the same private `aditya011-dev/ZeroTape` repo only when Aditya says so.
- Keys: Groq / Gemini keys live only in each person's local `.env` and
  never in git or chat. If Pranjay runs without keys, the deterministic
  core still works fully offline — only the disguised-bias refereeing
  degrades, exactly as designed.

## The setup (unchanged from the 2026-10-27 draft)

- Frontend: React + Vite + JS, Tailwind, dev server on :5173.
- Backend: http://localhost:8000, API base from `VITE_API_BASE`
  (default http://localhost:8000).
- Role switcher (student / teacher / mentor / assistant / dean /
  developer), stored in localStorage, sent as header `X-ZT-Role`.
- Frontend is NEVER the auth source of truth — roles are enforced
  by the backend.
- No mock-only screens: EVERY panel calls the real backend. If the
  backend is down, show a clear error / empty state — never fake data.

## NEW — Aditya's vision, confirmed in his own words 2026-10-28

Build the frontend for this first: a system easy to use from phones,
for students, teachers, Dean's assistants and the Dean.

- Phone-friendly role dashboards are the point of v2 — check every view
  on a phone-sized screen, not just desktop.
- Students get a place to upload their work (NEW explicit v2 item for
  the Student view, alongside deadlines, collision warnings, receipts
  and appeals). Uploads feed the Evidence Engine (see non-negotiables).
- Agents watch continuously and do the lethargic admin themselves.
  The reference flow to design for: a student sliding for about a week
  → the teacher sees it on their dashboard and gets it by mail;
  a serious case is a staff call later (v4 only, never to a student).
- Repeated department issues (Aditya's example: lights reported again
  and again) → routed to Dean + Dean's Assistant as incidents/tasks
  with escalation — the machinery is already built; the dashboard
  must surface it, not invent a new workflow.

## Build order (unchanged)

1. System Controller
2. Dean (Dean Command Center)
3. Student (Student Survival Guide) — now including the upload place
4. Teacher / Mentor
5. Dean Assistant (decision queue)
6. Developer Telemetry

## The six views, in simple words (2026-10-27 brief, kept)

1. **System Controller** — health, pause, safe-mode, per-agent toggles,
   outage test, incidents + resolve, audit verify + tamper test, agent
   trust scores. First build target: `GET /system/health`,
   `POST /system/pause`, `POST /system/safe-mode`,
   `POST /agents/{name}/toggle`, `GET /audit/verify`,
   `POST /audit/tamper-test`, `GET /incidents`.
2. **Dean Command Center** — module health, fail rates, open contracts,
   budget, escalations, digital-twin simulator
   (`POST /digital-twin/simulate`).
3. **Student Survival Guide** — own load, deadlines, collision warning
   (`GET /collision-radar`), actions taken for them, receipts
   (`GET /contracts/{cid}/receipt`), appeal a contract, transparency:
   data used. PLUS: upload place for their work.
4. **Teacher / Mentor** — at-risk list with load-score explanation
   (`GET /students/at-risk`), misconception cohorts + Launch channel
   (`POST /cohorts/{cid}/launch`), evidence jobs: create + report +
   disposition (`POST /evidence/jobs`, `GET /evidence/jobs/{jid}/report`,
   `POST /evidence/jobs/{jid}/disposition`).
5. **Dean Assistant** — decision queue: approve / reject / escalate
   (`POST /contracts/{cid}/decision`), policy check + Auditor result
   per item.
6. **Developer Telemetry** — live thought stream via `WS /ws/telemetry`
   (fallback: poll `GET /telemetry/recent`), connection status.
   New readouts to surface when ready: Brain Report Card
   (`GET /brain/report-card/last`) and Learning digest
   (`GET /learning/digest`).

## Shared pieces every view needs (unchanged)

- Contract card with timeline: proposed → objected → countered →
  votes → COMMITTED / REJECTED / ESCALATED (max 3 rounds, then a
  named human decides).
- Receipt view in plain language: what happened, why, votes, audit hash.
- Loading, empty, error and denied states on every panel.
- Demo bar (Controller + Dean): buttons for the 5 scenarios + Reset
  demo (`POST /demo/trigger/{scenario}`, `POST /demo/reset`), result
  shown inline. (Demo use is parked; the bar itself stays useful.)
- Dark console theme with Yellow / Cyan / Teal tokens from Doc 1.
- `npm run build` must pass.

## Non-negotiables — do not build around these

- Students email-only, IN BOTH DIRECTIONS (sharpened 2026-10-28):
  ZeroTape never calls or texts a student, and a student can never
  call ZeroTape — the phone line answers verified staff numbers only.
  No call, SMS or WhatsApp features for students at all.
- Staff calls/SMS (Dean, Dean's Assistant, Teachers/Mentors) only with
  recorded consent, quiet hours, opt-out and kill switch — v4, not v2.
- No auto grades, no auto misconduct verdicts. Similarity is NOT
  plagiarism — evidence UI must show the split by method (e.g. code
  structure vs text, after removing starter code) and suggest a viva;
  a human teacher decides. NEVER show a single "percentage of copying"
  verdict.
- Synthetic data only. No real student data, no secrets committed.
- Groq/Gemini advisory-only (see gate above): veto only, never a vote.

## Suggested first week for Pranjay (only after Aditya's yes)

- Day 1: Vite + Tailwind shell, role switcher, backend health check
  wired to the real `GET /system/health` — no mock dashboard.
  Check the shell on a phone-sized screen from day 1.
- Day 2: System Controller panel fully wired (list in view 1 above).
- Then follow the build order above, one view at a time, each against
  the real API. Student upload place lands with the Student view.

## Aditya's decision — recorded 2026-10-29

- [x] Approved by Aditya
- [x] Pushed to repo docs as `docs/FRONTEND_HANDOFF.md`
- [x] Shared with Pranjay (with a full-context prompt for his own Muse)

This is now the live frontend brief. Aditya + Muse keep the API stable;
any API change updates `docs/api-contract.md` + `docs/decisions.md` first.
