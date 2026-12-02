# ZeroTape console — React files (all-live)

JS-only React files for the ZeroTape console, all six seats, uniform
stationary menu, light importance-coloured count cells, tight
proportional spacing. No TypeScript, no new packages.

**2026-12-02 — every seat is now wired to the real backend.** This
folder continues `console-react-decisions-live` (Dean Decisions went
live there) and wires the rest the same way: one mapping file per
area, calls through the `src/api.js` already on main (`VITE_API_BASE`,
default `http://localhost:8000`, `X-ZT-Role` header), plain words in
the UI, and an honest error + Retry whenever the backend cannot be
reached — never demo rows dressed up as live ones. Every endpoint
below was verified against **both** `docs/api-contract.md` and
`backend/app/main.py` on main (HEAD `8f592530`, contract SHA
`51edbbc3`) on 2026-12-02, by reading the handler + service code, not
by guessing field names. Anything not verified in the contract stays
demo and stays labelled demo-local in code + below.

**2026-12-02 — full-width, not centred:** `Console.css` ends with a
FULL-WIDTH block that overrides the old capped column (1060px /
1020px / 1360px) — no max-width, 20px gutter, sidebar at the left
edge, content stretched to the right edge. Only `Console.css`
changed for that.

## Files

| File | What it is |
| --- | --- |
| `decisions.js` | Dean Decisions live link: maps a backend contract to a list row (only the backend's `plain` block is rendered), loads `GET /contracts`, decides via `POST /contracts/{id}/decision`, test case via `POST /demo/trigger/failing-module`. |
| `briefing.js` | Home briefing: `GET /briefing?since=&seen=` — lines, one recommendation, picture counts, check-ins. |
| `meets.js` | Meetings: `GET /meets`, answer via `POST /meets/{id}/answer`, nudge via `POST /meets/{id}/nudge`. No create form — there is no `POST /meets`; meetings are created through the Centre confirm flow. |
| `jobs.js` | Jobs spine: `GET /jobs`, `GET /jobs/tasks`, Dean oversight `GET /jobs/oversight`, `POST /jobs/remind`, task buttons `POST /tasks/{id}/start\|done\|stuck\|cancel`, spine done/problem `POST /jobs/{id}/done\|problem`. |
| `mail.js` | Mail (Dean / Assistant / Developer only, read-only oversight mirror): `GET /mail/threads`, `GET /mail/threads/{id}`, `POST /mail/check`, `POST /mail/inbox/check`, `GET /mail/outbox`. No reply box — replies go by email. |
| `centre.js` | Ask / the Centre: `POST /centre` (questions + orders, confirm flow, `history` sent back for follow-ups), `POST /centre/confirm` + `/centre/cancel`, read-only `POST /ask`. |
| `modules.js` | Courses & subjects: `GET /modules`, `POST /modules` (Dean / Teacher / Mentor / Developer; Assistant and Student get 403). |
| `departments.js` | Department setup: `GET /departments`, `GET /departments/{id}`, `POST /departments`, `POST …/classes`, `POST …/people`, `PUT …/policy` (ceilings), plus `GET /deadlines`. |
| `rules.js` | Rules & policy: `POST /rules/propose` (teacher / mentor / Dean), `GET /policy/versions`, `POST /policy/compile` (Dean / Developer). |
| `learning.js` | Teacher / Mentor: `GET /students/at-risk`, `POST /students/{id}/notes` (check-in), evidence `GET /evidence/jobs` + report + `POST …/disposition` + teacher upload `POST /evidence/jobs`, misconceptions `GET /misconceptions` + `POST …/micro-lesson` + `GET /misconceptions/lessons` + `PATCH …`, teacher requests `GET /contracts` + `POST /contracts/{id}/decision`. |
| `student.js` | Student seat: `GET /briefing` (identity key `student:<id>`), `GET /deadlines?student_id=`, `GET /students/{id}/transparency`, `GET /contracts` (filtered client-side to the student's own id), `POST /contracts/{id}/appeal`. |
| `propose.js` | Assistant proposals: `POST /contracts` (proposer `Assistant`; only `request_extension` and `request_tas`, whose params the console can fill honestly) + `GET /contracts` filtered to the Assistant's own. |
| `developer.js` | Developer: `GET /system/health`, `POST /system/pause`, `/system/safe-mode`, `POST /agents/{name}/toggle`, `/agents/{name}/shadow`, `GET /shadow/report`, `POST /chaos/run` + `GET /chaos/last`, `GET /brain/shield/cases` + `POST /brain/shield/run`, `POST /brain/report-card` + `GET /brain/report-card/last`, `GET /brain-lab/report-card` + `/brain-lab/shadow` + `POST /brain-lab/shadow/run`, `GET /incidents` + `POST /incidents/{id}/resolve`, watchers `GET/PATCH /watchers/settings` + `GET /watchers/log` + `POST /watchers/run`, live view `WS /ws/telemetry`. |
| `auditor.js` | Auditor (read-only checks, run with the developer header — the Auditor has no seat): `GET /agents/trust`, `GET /brain/shield/cases` + `POST /brain/shield/run`. |
| `Console.jsx` | The shell — sidebar, top bar, tab switching, phone bottom bar. Drop-in replacement for the login's `components/Console.jsx`. Props: `{ role, onSignOut }`. On sign-in it stores the seat for `src/api.js` and loads the live areas for that seat; taps go to the backend while their area is live, otherwise to the demo reducer. |
| `Console.css` | The prototype's stylesheet, ported verbatim. Also carries the login screens' styles (same file in the prototype); importing it next to `ConsoleLogin.css` is harmless. |
| `data.js` | All demo data + the single backend map (`ENDPOINTS`) + the live state slices. Every view maps to a real `docs/api-contract.md` endpoint in code only — never invented. |
| `store.js` | `useConsoleStore()` — one `useReducer` between the UI and the backend, with loading / loaded / error cases per live area. |
| `components/shared.jsx` | Small shared pieces: intro line, cards, tags, rows, notices, count cells, lifecycle glossary, field wrapper. |
| `components/SharedSections.jsx` | Home, Jobs, Meetings, Mail, Record check, and the Case 1,205 stepper — shared by seats, role-scoped. Record check is live (`GET /audit/verify`) for Dean, Developer and the Auditor view. |
| `components/DeanSections.jsx` | Dean: Decisions, Department setup, Policy & rules. Also exports `CourseList` / `AddCourseForm`, reused by the Assistant. |
| `components/TeacherSections.jsx` | Mentor / Teacher, one console for both seats: At-risk, Check work, Short lessons, Start a class, Requests, Suggest a rule, Courses. |
| `components/StudentSections.jsx` | Student: Deadlines, Decisions about you, What we hold, Appeal. No upload panel — work checks are teacher-upload only. |
| `components/AssistantSections.jsx` | Dean's Assistant: Daily digest, Propose a decision, Courses. |
| `components/DeveloperSections.jsx` | Developer: System health, System controls, Checks, Brain report, Incidents, Live view. |
| `components/AuditorSections.jsx` | Red-Team Auditor veto view: Decisions to check, Fairness scan, Trust scores. |
| `components/AuditorLink.jsx` | The "Open the Auditor veto view" link for the sign-in seat step. The Auditor has no sign-in seat. |

## Copy it — exact steps (on your PC)

**First, pull main.** The repo frontend is at beta.39 on `main`.
From inside `ZeroTape/`:

```bash
git checkout main && git pull
```

**Copy the folder** (from the unzipped `console-react-all-live/`):

```bash
# from the repo root
cp -r console-react-all-live frontend/src/console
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
console-login files. Two small edits in the login files (already done
for the decisions-live delivery — skip if they are in place):

1. **Use this console instead of the old one.** In
   `frontend/src/console-login/ConsoleLogin.jsx`, change the Console
   import from the login's own component to this folder:

   ```js
   // before
   import Console from './components/Console'
   // after
   import Console from '../console/Console.jsx'
   ```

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

4. **Run it:** backend first, then `npm run dev`, open
   `http://localhost:5173/app/`. No new packages, no build-config
   change.

## What is live, per seat

All endpoints below were verified against `docs/api-contract.md` +
`backend/app/main.py` on main (HEAD `8f592530`) on 2026-12-02. Roles
are the contract's roles; where the code is wider or narrower, the
note says so.

**Every seat — Home, Meetings, Jobs, Mail (where allowed), Record:**
- Home briefing — `GET /briefing` (all roles, caller-scoped). Empty
  briefing = silence, not an error.
- Ask on the home page — `POST /centre` (all roles): questions and
  orders, with the confirm flow (`POST /centre/confirm` / `cancel`)
  and `history` sent back so a bare "yes" binds to the open proposal.
  The Auditor keeps demo answers (no seat, no Centre call).
- Meetings — `GET /meets`, `POST /meets/{id}/answer`
  (`accept|decline|counter`, counter words must parse to a time —
  the view only offers chips the backend can parse), `POST
  /meets/{id}/nudge` (requester only, while waiting, max 2). No
  create form: there is no `POST /meets`.
- Jobs — `GET /jobs` (spine jobs, viewer-relative `plain_status` +
  `next_line`), `GET /jobs/tasks` (own non-spine tasks, the exact
  `actions` array is the button set), Dean oversight `GET
  /jobs/oversight` + `POST /jobs/remind` (meet id, not job id),
  `POST /jobs/{id}/done` + `/problem` (job id, assignee only),
  `POST /tasks/{id}/start|done|stuck|cancel`.
- Mail — read-only oversight mirror for **Dean / Assistant /
  Developer only**: `GET /mail/threads`, `GET /mail/threads/{id}`,
  `POST /mail/check`, `POST /mail/inbox/check`, `GET /mail/outbox`.
  Teacher / Mentor / Student mail stays demo (the contract gives
  them 403). No reply box anywhere live — replies go by email.
- Record check — `GET /audit/verify` live for Dean, Developer and
  the Auditor view (the Auditor's check runs with the developer
  header). The entry list + receipt stay demo: `GET /audit` is not
  in the contract.

**Dean:** Decisions (`GET /contracts` + `POST
/contracts/{id}/decision`, test case via `POST
/demo/trigger/failing-module` — a fresh backend seeds **no**
contracts, so an empty list is normal until one is created);
Department setup (`GET /departments`, `GET /departments/{id}`,
`POST /departments`, `POST …/classes`, `POST …/people`, `PUT
…/policy` for the ceilings — every write returns the full
department, never the created child); Deadlines (`GET /deadlines`);
Courses (`GET /modules`, `POST /modules`); Policy versions (`GET
/policy/versions`) + handbook compile (`POST /policy/compile` —
the compiled version goes live at once; contradictions are cited,
not enforced).

**Teacher / Mentor (one console):** At-risk (`GET
/students/at-risk` — the contract's "(assigned only)" is **not**
enforced in code; any staff role sees every at-risk student) +
check-in (`POST /students/{id}/notes`); Check work (`GET
/evidence/jobs`, `GET /evidence/jobs/{id}/report` — scores split by
method, never one blended score, never a verdict — `POST
…/disposition` with only "viva suggested" or "no action", and
teacher upload `POST /evidence/jobs`); Short lessons (`GET
/misconceptions` clusters, `POST …/micro-lesson` to draft, `GET
/misconceptions/lessons`, `PATCH …` approve / turn down — the
reviewer's name is the seat name, there is no lookup); Requests
(`GET /contracts` open only + `POST /contracts/{id}/decision` —
same endpoint as the Dean); Suggest a rule (`POST /rules/propose` —
the answer says whether it is live now or waiting for the Dean);
Courses (`GET /modules`, `POST /modules`).

**Student:** Deadlines (`GET /deadlines?student_id=`), Decisions
about you (`GET /contracts`, filtered client-side to the student's
own id — the list is **not** scoped server-side), What we hold
(`GET /students/{id}/transparency`), Appeal (`POST
/contracts/{id}/appeal` — only decided cases can be appealed; the
answer is the courtroom review). The student's own id comes from
`GET /briefing`'s identity key (`student:<id>`) and is stored with
`setStudentId` so `src/api.js` sends `X-ZT-Student-Id`; the appeals
list comes from the transparency record because `GET /appeals` is
staff-only. The transparency `contact_rule` ("email and text
message") is **never rendered** — it contradicts the email-only rule.

**Assistant:** Daily digest (the live briefing lines + picture
counts; "Send to the Dean" has no endpoint and stays demo);
Propose a decision (`POST /contracts`, proposer `Assistant` — only
`request_extension` {student, module, days} and `request_tas`
{module, tas, weeks} are offered, because only those params can be
filled honestly: the student comes from `GET /students/at-risk`,
the module from `GET /modules`. The list is `GET /contracts`
filtered to the Assistant's own); Courses (`GET /modules` — the add
form is hidden for the Assistant, who gets 403 on `POST /modules`).

**Developer:** System health (`GET /system/health` — contract says
developer, code allows all); System controls (`POST
/agents/{name}/toggle`, `POST /system/pause`, `POST
/system/safe-mode`, `POST /agents/{name}/shadow` — shadow is
**per-agent**, there is no global shadow endpoint, so the old global
switch is one toggle per agent; `GET /shadow/report` for the
test-only record); Watchers (`GET/PATCH /watchers/settings`, `GET
/watchers/log`, `POST /watchers/run` — the master switch is env-only
and cannot be changed from here); Checks (`POST /chaos/run` +
`GET /chaos/last` — the battery runs in a throwaway DB; `GET
/brain/shield/cases` + `POST /brain/shield/run` — 28 cases, 19 traps
+ 9 fair, can take ~80s with a live provider); Brain report (`POST
/brain/report-card` + `GET /brain/report-card/last`, `GET
/brain-lab/report-card` — stored file, no endpoint trains — `GET
/brain-lab/shadow` + `POST /brain-lab/shadow/run`, which observes
only and never acts); Incidents (`GET /incidents` + `POST
/incidents/{id}/resolve` — resolving silently turns safe-mode off,
so health reloads after a resolve); Live view (`WS /ws/telemetry` —
the socket sends the last 20 events on connect, then new rows; a
dropped socket shows an honest error + Retry).

**Auditor (veto view, no sign-in seat):** Trust scores (`GET
/agents/trust` — `trust_score` is 0–1 or null until the agent has
decided outcomes) and Fairness scan (`GET /brain/shield/cases` +
`POST /brain/shield/run` — the real scan is the 28-case battery).
Both run with the developer header because the Auditor has no
`X-ZT-Role` value; they are read-only checks. Record check (`GET
/audit/verify`) likewise runs with the developer header.

## What stays demo, and why

- **Pause a decision with a direction** — `ON_HOLD` lives in
  `docs/decisions.md` only, still not in `docs/api-contract.md`.
  The Dean's pause form works in-memory only.
- **Policy approve** — `GET /rules/proposals` and `POST
  /rules/proposals/{pid}/decide` exist in code but have **no
  contract row**, so the approve-a-rule list stays demo. (The
  teacher's *send* is live — `POST /rules/propose` is in the
  contract's beta.22 notes.)
- **Auditor veto / "Looks fair"** — there is **no endpoint**: the
  hard veto is automatic inside negotiation (the Auditor agent
  reviews every new contract before any vote; a banned feature
  stops it before voting). "Decisions to check" stays demo too: as
  a developer-shaped caller, `GET /contracts` returns raw records
  with no `plain` block, and rendering raw status enums would break
  the plain-words rule. The prototype's "128 decisions" fairness
  scan has no backend endpoint behind it — the live scan is the
  28-case shield battery.
- **Start a class** — `GET /cohorts` has no contract row (only the
  launch, `POST /cohorts/{id}/launch`, is contracted), so the class
  list has no honest read to fill it from. The form stays demo.
- **"Send the digest to the Dean"** — no endpoint. The digest
  itself is live (briefing); only the send button is demo.
- **Auth / accounts** — the seat picker is demo only. Real accounts
  are parked until Aditya contracts auth; the frontend is never the
  source of truth for auth or roles. With `ZT_AUTH` off (the backend
  default) the `X-ZT-Role` header is the identity; with `ZT_AUTH=on`
  the backend only trusts the Google session cookie — sign in
  through the real Google flow first.
- **The Decisions walkthrough card** (Case 1,205 stepper) — a guided
  tour, not a backend read, by design.
- **Record entry list + receipt** — `GET /audit` is not in the
  contract (only `/audit/verify` + `/audit/verify/{hash}`); the
  display still uses the toy `demoHash` chain. `demoHash` in
  `data.js` is a TOY hash, not real SHA-256.
- **State resets on sign-in** — demo state lives only while the
  console is mounted; a fresh sign-in starts from the same demo data.
- **Not wired (contracted, but no console view yet):** `POST
  /digital-twin/simulate` (needs a real module id), `GET /appeals`
  (staff-only record list), `GET /contracts/{id}/receipt`,
  `GET /routine`, `GET /dashboard/{role}` (not contracted at all —
  do not build on it), `GET /agents` (bare list — not contracted;
  the agent on/off state comes from `GET /system/health` instead),
  `GET /telemetry/recent` (not contracted — only the WS is).

## Contract-vs-code discrepancies found while verifying

- `GET /contracts` is tabled for dean / assistant / teacher, but
  the handler allows **all** roles including student — and the list
  is **not scoped**: a student or teacher gets every contract, so
  the Student seat filters client-side on `params.student`.
- `GET /students/at-risk` says "mentor (assigned only)" — no
  assignment check exists in code.
- `GET /audit/verify` is tabled dean / developer, but the code
  allows all staff (teacher / mentor / assistant too).
- `GET /system/health` and `GET /incidents` are tabled developer,
  but the code allows all roles for the GET.
- `POST /contracts` and `POST /rules/propose` appear only in the
  contract's prose notes, with no table row — they are wired here
  and flagged so Aditya can table them.
- `POST /contracts/{id}/appeal` likewise appears only in the
  truth-fix notes.
- `GET /rules/proposals`, `POST /rules/proposals/{id}/decide`, `GET
  /rules/active`, `GET /policy`, `GET /students`, `GET /cohorts`,
  `GET /collision-radar`, `GET /feedback`, `GET /agents`, `GET
  /telemetry/recent`, `GET /dashboard/{role}` exist in code but have
  **no contract row** — nothing here builds on them.
- Receipt `verify_url` is hardcoded to `http://localhost:8000` in
  the backend — do not present it as a production link.

## Test it (two terminals, from `ZeroTape/`)

```bash
# terminal 1 — backend
cd backend && uvicorn app.main:app --port 8000
# terminal 2 — frontend
cd frontend && npm run dev
```

Open `http://localhost:5173/app/` and sign in per seat:

- **Dean:** Decisions — if the list is empty, tap "Make a test
  case appear", then Approve / Reject / Send up; the row must stay
  decided after a refresh. Department setup — open a department,
  add a class and a person, save the limits. Policy — compile one
  handbook line and watch the version appear.
- **Teacher / Mentor:** At-risk — check in with one student; Check
  work — open a check, read the split scores, suggest an oral check;
  Short lessons — draft a lesson for a cluster, then approve it;
  Requests — decide one; Suggest a rule — send one and read whether
  it is live now or waiting for the Dean.
- **Student:** Deadlines, Decisions about you, What we hold, then
  Appeal on a decided case — the answer must be the courtroom
  outcome (upheld / overturned), not a guess.
- **Assistant:** Digest — read the live lines; Propose — send an
  extra-days proposal (pick a student + course) and a teaching
  assistants proposal; both must appear in "Your proposals".
- **Developer:** Health — the numbers must be the backend's, not
  the old 324/6/2; turn one agent off and back on; run the chaos
  battery and the fairness battery; run the brain report card;
  mark an incident handled; open Live view and do something in
  another tab — it must appear.
- **Auditor:** open the veto view from the sign-in link; Trust
  scores and Fairness scan must show the backend's numbers (a blank
  score is honest — it means no decided outcomes yet). The veto
  buttons stay demo by design (see above).
- **Backend down:** every live view must show a plain error and a
  "Try again" button — never demo rows pretending to be live.

## Differences from the prototype

- **Counts are live** where the area is live (at-risk, check work,
  lessons, requests, deadlines, decisions about you, incidents) —
  the prototype hardcoded them and never updated them.
- **State resets on sign-out.** The prototype keeps demo state in
  module-level variables across sign-in/sign-out in one page visit;
  here a fresh sign-in starts from the same demo data.
- **No artificial delays.** "Check for new mail" and the fairness
  scan answer when the backend answers (the prototype resolved them
  in a microtask — same visible result).
- **The Propose form changed** (Assistant): the free-text form is
  now a kind picker (extra days / teaching assistants) with a
  student + course picker, because `POST /contracts` needs real
  params — a free-text title cannot map to a contract.
- **The Developer "Shadow mode" switch is per-agent now** — there
  is no global shadow endpoint; each agent row has its own shadow
  toggle.
- **The Auditor fairness scan is the 28-case shield battery now**,
  not "128 decisions" — there is no endpoint behind the 128 number.
- Source: the live prototype file (artifact system v68), read from
  disk rather than via `artifact.inspect`; the parent chat calls it
  v66 — same build.

## Checks run by Muse

- `node --check` on every `.js` file in the folder — passed.
- Every `.jsx` file parsed with esbuild — passed.
- Full esbuild bundle of `Console.jsx` with the **real**
  `frontend/src/api.js` fetched from main (SHA `a21f2ca2`) — passed;
  all imports resolve, including `../api.js` and the `../../api`
  import in `components/SharedSections.jsx` (fixed during this
  delivery: it pointed at a `console/api` that does not exist).
- Runtime mapping test: 82 checks against backend-shaped sample
  payloads (stubbed `api.js`, real reducer + real loaders) — every
  new mapping verified: modules, departments + ceilings + deadlines,
  policy versions + compile, at-risk + check-in note, evidence jobs
  + report + disposition + upload, misconception clusters + draft +
  approve, teacher requests + decision, student identity from the
  briefing key + deadlines + transparency + client-side contract
  filter + appeal, Assistant propose (both actions), health +
  agent/shadow/pause/safe-mode toggles, shadow report, chaos,
  shield, brain report card + Brain Lab + shadow observation,
  incidents + resolve, watchers settings/log/run, Auditor trust +
  shield, WebSocket live view, and the live menu counts. **82
  passed, 0 failed.** Two failures found during the run were fixed
  in the delivery (not in the test): the student loader sent the id
  under the wrong key, and `Console.jsx` used two seat helpers it
  did not import.
- **No Vite build and no served-page / live-browser check was run —
  there is no backend running on this machine.** Run `npm run dev`
  with the backend up and open `/app/` on your PC to see it for
  real, in both themes, before calling it done.
