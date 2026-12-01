# ZeroTape console — React files

JS-only React files for the ZeroTape console prototype (live version
v66 in the parent chat's numbering — the artifact system's v68), all
six seats, uniform stationary menu, light importance-coloured count
cells, tight proportional spacing. No TypeScript, no new packages.

## Files

| File | What it is |
| --- | --- |
| `Console.jsx` | The shell — sidebar, top bar, tab switching, phone bottom bar. Drop-in replacement for the login's `components/Console.jsx`. Props: `{ role, onSignOut }`. |
| `Console.css` | The prototype's stylesheet, ported verbatim. Also carries the login screens' styles (same file in the prototype); importing it next to `ConsoleLogin.css` is harmless. |
| `data.js` | All demo data + the single backend map (`ENDPOINTS`). Every view maps to a real `docs/api-contract.md` endpoint in code only — never invented. |
| `store.js` | `useConsoleStore()` — one `useReducer` between the UI and the backend. Every action resolves against synthetic demo data in-memory for now; swapping demo for real fetch later means changing only this file's action handlers to call `src/api.js`. |
| `components/shared.jsx` | Small shared pieces: intro line, cards, tags, rows, notices, count cells, lifecycle glossary, field wrapper. |
| `components/SharedSections.jsx` | Home, Jobs, Meetings, Mail, Record check, and the Case 1,205 stepper — shared by seats, role-scoped. |
| `components/DeanSections.jsx` | Dean: Decisions, Department setup, Policy & rules. Also exports `CourseList` / `AddCourseForm`, reused by the Assistant. |
| `components/TeacherSections.jsx` | Mentor / Teacher, one console for both seats: At-risk, Check work, Short lessons, Start a class, Requests, Suggest a rule, Courses. |
| `components/StudentSections.jsx` | Student: Deadlines, Decisions about you, What we hold, Appeal. No upload panel — work checks are teacher-upload only. |
| `components/AssistantSections.jsx` | Dean's Assistant: Daily digest, Propose a decision, Courses. |
| `components/DeveloperSections.jsx` | Developer: System health, System controls, Checks, Brain report, Incidents, Live view. |
| `components/AuditorSections.jsx` | Red-Team Auditor veto view: Decisions to check, Fairness scan, Trust scores. |
| `components/AuditorLink.jsx` | The "Open the Auditor veto view" link for the sign-in seat step. The Auditor has no sign-in seat. |

## Copy it — exact steps (on your PC)

**First, pull main.** The repo frontend is at beta.39 on `main`
(HEAD `c54211b8`). From inside `ZeroTape/`:

```bash
git checkout main && git pull
```

**Copy the folder** (from the unzipped `console-react/`):

```bash
# from the repo root
cp -r console-react frontend/src/console
```

Target: **`ZeroTape/frontend/src/console/`**. That path does **not**
conflict with anything: the earlier console-login delivery lives at
`frontend/src/console-login/` (different folder), and the beta.39 app
lives in `frontend/src/` (`App.jsx`, `api.js`, …). This folder is
additive — it does not overwrite any beta.39 file. Do not copy it
anywhere else, and do not merge the old October TS draft on
`feature/frontend` — it is superseded in structure, not just behind.

## Wire it in (app route only)

The console lives behind the app route (`/app/`), exactly like the
console-login files. Two small edits in the login files:

1. **Use this console instead of the old one.** In
   `frontend/src/console-login/ConsoleLogin.jsx`, change the Console
   import from the login's own component to this folder:

   ```js
   // before
   import Console from './components/Console'
   // after
   import Console from '../console/Console.jsx'
   ```

   The login's old `components/Console.jsx` (6 tabs: Home, Decisions,
   Courses, Jobs, Centre, Audit Log) is superseded by this one — you
   can delete it, or leave it unused. This `Console.jsx` renders no
   page header and no cursor of its own; the login's header, logo,
   `SquareCursor` and `ThemeToggle` stay as they are. Its CSS import
   (`./Console.css`) resolves inside `src/console/`, so nothing else
   needs moving.

2. **Add the Auditor link to the sign-in seat step.** In
   `frontend/src/console-login/components/Login.jsx`, under the
   "Not sure?" help line in the seat picker, add:

   ```jsx
   import AuditorLink from '../../console/components/AuditorLink.jsx'
   // …
   <AuditorLink onEnter={onEnter} />
   ```

   That is the only way into the Auditor view — it is not a seat
   radio, and it never appears inside the console. `onEnter('Auditor')`
   opens the console with role `'Auditor'`.

3. **Theme:** keep the pre-paint theme script in
   `frontend/app/index.html` from the console-login delivery
   (`zerotape-theme` localStorage key, Night default). No new script
   is needed.

4. **Run it:** `npm run dev`, open `http://localhost:5173/app/`.
   No new packages, no build-config change.

## What works

Everything works in-memory with demo data — no dead buttons:
Decisions stepper + Approve / Reject / Send up; Jobs Remind; add a
course; Policy approve + Pause a decision; Record check + receipt;
Meetings Yes / No / Another time + Nudge; Mail read / reply / sent;
At-risk "I checked in"; Check work — "Suggest a short oral check" or
"Looks fine — clear it" only, never a verdict, teacher-upload only;
Short lessons approve / send; Start a class; Requests; Suggest a rule;
Student Appeal; Assistant digest / propose (the Dean always makes the
final call); Developer controls / checks / incidents / live view;
Auditor Veto / Looks fair + fairness scan.

Role isolation: a signed-in seat sees only its own console. There is
no seat switcher inside the console; changing seat means signing out.
Mentor = Teacher — one console for both seats. A fresh sign-in always
starts from the same demo data.

## Demo-only / not yet contracted — read before wiring to the backend

These work in the files but have **no contracted endpoint yet**, and
are marked `demo-local` in code. Do not wire them to `src/api.js`
until Aditya contracts them in `docs/api-contract.md` (+
`docs/decisions.md` where noted):

- **Meetings** — `decideMeeting`, `nudge` (no meets endpoints in the
  contract as read on 2026-12-01; beta.30–31 may have added them —
  unverified).
- **Pause a decision** with a direction — the Dean's "Paused"
  status (`ON_HOLD`) lives in `docs/decisions.md` only, still **not**
  in `docs/api-contract.md` as of the 2026-11-13 check. Do not render
  it as contracted.
- **Policy approve** — no endpoint in the contracted Dean set.
- **All Developer system actions** — health, agent on/off, safe mode,
  pause-all, shadow mode, chaos checks, fairness checks, brain report,
  incidents.
- **All Auditor actions** — veto, fairness scan, trust scores. The
  Auditor has no `X-ZT-Role` seat at all, so its console is a system
  veto view, not a login.
- **Auth / accounts** — the seat picker is demo only. Real accounts
  are parked until Aditya contracts auth; the frontend is never the
  source of truth for auth or roles.
- **`demoHash` in `data.js` is a TOY hash, not real SHA-256.** The
  record display is a demo chain only; the real audit verify endpoint
  is `GET /audit/verify`.
- **Mail** is mapped to the contracted mail endpoints in code only
  (`GET /mail/threads`, `/outbox`, `/settings`, `POST /mail/check` +
  `/mail/inbox/check`); the demo inbox is still synthetic data.
- **State resets on sign-in** — demo state lives only while the
  console is mounted; a fresh sign-in starts from the same demo data.
- **Beta.30–39 contract changes are unverified** — whether the newer
  beta changed `docs/api-contract.md` / `docs/decisions.md` (meets,
  Jobs, briefing, Brain Lab, real auth) was not checked for this
  delivery. Re-read the contract before wiring anything new.

## Differences from the prototype

- **Decisions count is live.** The prototype hardcodes it to 3 at
  sign-in and never updates it; here it counts undecided contracts,
  so it drops as decisions are made.
- **State resets on sign-out.** The prototype keeps demo state in
  module-level variables across sign-in/sign-out in one page visit;
  here a fresh sign-in starts from the same demo data.
- **No artificial delays.** "Check for new mail" and the fairness
  scan answer immediately (the prototype resolved them in a
  microtask — same visible result).
- **"same as Teacher"** remains in the Developer agent-list data,
  verbatim from the prototype (data, not the signed-in line).
- Source: the live prototype file (artifact system v68), read from
  disk rather than via `artifact.inspect`; the parent chat calls it
  v66 — same build.

## Checks run by Muse

- `node --check` on `data.js` and `store.js` — passed.
- Every `.jsx` file parsed with esbuild — passed.
- Full esbuild bundle of `Console.jsx` (with `react` external, since
  this folder has no `node_modules`) — passed; all imports resolve.
- **No Vite build and no served-page / live-browser check was run.**
  Run `npm run dev` and open `/app/` on your PC to see it for real,
  in both themes, before calling it done.
