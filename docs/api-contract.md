# API Contract — FROZEN on Day 1, change only by PR + both teammates

Auth (capstone): header `X-ZT-Role: student|teacher|mentor|assistant|dean|developer`
Prod (Part 3): replace with Cognito/JWT role claim. Frontend is NEVER the auth source of truth.

## Endpoints (merged from Doc 1 §10 + Doc 2 §7)
| Method & path | Purpose | Roles |
|---|---|---|
| GET /system/health | Service + controls status | developer |
| GET /agents/{role}/state | Dashboard state + open items | all (own scope) |
| GET /contracts?status= | List contracts. Fixing pass (2026-11-25): non-developer roles receive the user-shaped record — no `ai` block, fairness-stop reasons and rationales in plain words, and a `plain` block {chip, case, title, line1, line2, fixing, rework} carrying the shared status language (Needs you / Waiting / Done / Approved / Said no / Being fixed) plus, for a caught case, the genuinely prepared cleaned proposal when one exists. The developer role receives the raw record | dean, assistant, teacher |
| POST /contracts/{id}/rework | Send the prepared fixed proposal for a fairness-caught case: the server recomputes the cleaned proposal (nothing is trusted from the client), refuses with 409 when none can be prepared, and runs the full negotiation again | the proposer's role, or dean |
| POST /contracts/{id}/decision | approve \| reject \| escalate | dean, teacher, mentor (beta.22: the Assistant makes no final call) |
| POST /cohorts/{id}/launch | Create cohort channel + micro-syllabus | teacher, mentor |
| GET /students/at-risk | At-risk list + explainable load scores | teacher, mentor(assigned only) |
| POST /system/pause, /system/safe-mode | Pause swarm / cached-only mode | developer |
| POST /agents/{name}/toggle | One agent on/off | developer |
| POST /demo/trigger/{scenario} | failing-module \| grade-drop \| outage-test \| deadlock | developer, demo |
| GET /incidents, POST /incidents/{id}/resolve | Incident lifecycle | developer |
| GET /audit/verify | Recompute hash chain, report first broken seq | dean, developer |
| POST /evidence/jobs, GET /evidence/jobs, GET /evidence/jobs/{id}/report, POST /evidence/jobs/{id}/disposition | Integrity evidence (Part 1F slice) — teacher/mentor (equal roles), human disposition required | teacher, mentor (list also dean, developer) |
| POST /teacher-rules/preview | What ZeroTape understood from a teacher's rule, before anything is filed — plain lines (pass mark pinned: "Pass mark for your classes: 75%"), typo near-matches, the classes it would cover (beta.46) | teacher, mentor |
| POST /teacher-rules | Propose a teacher rule: the Dean agent checks it (fairness, validity, no core conflict) → live provisionally for her classes, or not live with the reason; the Dean is notified at that instant | teacher, mentor |
| GET /teacher-rules | Teacher rules: the Dean/Developer see all (the Dean's instant-notice feed reads this); a teacher/mentor sees her own | dean, developer, teacher, mentor |
| POST /teacher-rules/{id}/retire | Retire a teacher rule — enforcement stops from that moment; audit-chained | dean, developer |
| POST /teacher-rules/{id}/promote | Promote a teacher rule toward the core: files its text through the existing core path as the Dean's own suggestion | dean |
| POST /checking/jobs | Assessment checking (beta.44; keyless since beta.48): one assessment + questions (pasted, uploaded as the question paper, or read from the sheets themselves — no answer key) + submissions (text/code/notebook/image/pdf) → per-student reports: read state, judged-against line, marks split (from the paper, or proposed by the evaluation and shown as proposed), per-question findings (unsure ones marked), similarity evidence, AI evaluation (advisory) | teacher, mentor |
| GET /checking/jobs, GET /checking/jobs/{id} | Checking jobs and their reports | teacher, mentor, dean (list also developer) |
| POST /checking/jobs/{id}/confirm | The teacher's own confirmation of a final mark — the only door a final mark enters through; audit-chained. A correction given here (words, a wrong finding, or a changed mark) is stored as a checking lesson and applied to the batch's still-unconfirmed reports (beta.48) | teacher, mentor |
| GET /checking/lessons?teacher= | The teacher's own checking lessons (the correction memory) | teacher, mentor |
| POST /checking/lessons/{id}/retire | Retire one of the teacher's own lessons — it stops applying; audit-chained | teacher, mentor |
| GET /checking/my-results | A student's own CONFIRMED checking results (suggestions are never shown to students) | student |
| POST /feedback, POST /feedback/{id}/review | Reviewed feedback only — no auto-retraining | teacher, mentor, dean |
| WS /ws/telemetry | thought, proposal, objection, vote, commit, fallback, error | developer, dean |

## Backend-completion pack (v1.5.0-backend-complete, 2026-10-27)
| Method & path | Purpose | Roles |
|---|---|---|
| GET /contracts/{id}/receipt?lang=en\|hi | Verifiable receipt: what/why/votes/audit hash/verify URL + templated receipt text (EN/HI). Fixing pass (2026-11-25): the text names the case in plain words (student alias, never an id), the check code is labelled "Check code", the verify line is a plain sentence, and the payload carries `plain_status` in the shared status language | all |
| GET /contracts/{id}/receipt/qr | SVG QR encoding the receipt verify URL (COMMITTED contracts only, else 409) | all |
| GET /audit/verify/{record_hash} | Verify ONE audit record against the chain (scanned-receipt flow) | staff |
| GET /agents/trust | Full trust calibration per agent, computed from contracts/audit/traces (+ cost caps, learning notes) | staff |
| POST /agents/{name}/shadow {on} | Toggle Shadow Mode for one agent (env ZT_SHADOW_AGENTS sets the default) | developer |
| GET /shadow/report | Shadow (would-have-done) contracts vs comparable live outcomes | staff |
| POST /policy/compile {text, compiled_by} | Handbook text → JSON rules + contradiction report; becomes the active cited policy version | dean, developer |
| GET /policy/versions | Compiled policy versions (active marked) | all |
| POST /chaos/run · GET /chaos/last | Resilience checklist in a THROWAWAY DB (negotiation, outage, provider fallback, tamper, pause) + score; last run summary | developer · staff |
| POST /ask {question} | Ask ZeroTape — deterministic intent parsing over real contracts/audit/trust/deadline data; templated summaries only | all |
| POST /centre {text, context[], resume?} | The Centre (beta.23): questions AND orders in plain words — understand → resolve → authorise → (confirm) → execute → narrate; returns conversation turns (answer / done / confirm / clarify / refusal / note); the spoken instruction is chained as a `centre_command` | all |
| POST /centre/confirm {pending} · POST /centre/cancel {pending} | The person's yes / no on a confirm turn — re-authorised and state-re-checked server-side before anything runs | all |
| GET /meets | Meets (beta.30): the caller's own meets only — incoming asks needing their answer (with a clash note where their world collides), their outgoing asks, the booked list, and the callback notices derived from meet state | all (scoped to the caller) |
| POST /meets/{id}/answer {action: accept\|decline\|counter, words?} | One move in a meet's flow, by the side whose move it is — accept books it, decline settles it, counter carries the words back as a new offered time (at most 2 counters in total); every move is hash-chained | the two sides only |
| POST /meets/{id}/nudge | The requester's gentle follow-up while a meet is WAITING (also offered as a Centre proposal): a second ask lands on the target's task list; at most 2 per request | the requester only |
| GET /jobs | The job spine (beta.30, `docs/JOB_SPINE.md`): the caller's job envelopes — kind, plain title, owner, counterpart, status, state history — the list the callback derivation reads through. Meets are job-type #1. Fixing pass (2026-11-25): each job also carries `plain_status` and a `next_line` (who or what is next, including a flagged problem), and the caller's `identity` includes their seat `key` | all (scoped to the caller) |
| POST /jobs/{id}/done | The assignee marks an assignment job done: the linked task walks to Done and the job closes DONE — the assigner's callback (fixing pass, 2026-11-25) | the assignee only |
| GET /jobs/tasks | The caller's own non-spine tasks for the Jobs page (beta.38): held or asked for, each with its group (needs/waiting/done), the holder's name, due and waiting words, an urgent flag computed from the record (due within 48 hours, waiting past 48 hours, or escalated — a stored priority word alone never earns it), and the exact actions open to this viewer | all (scoped to the caller) |
| GET /jobs/oversight | The Dean's oversight (beta.38): every open task and meet job in the department, holder named, waiting time in words, stuck first, and whether a reminder channel still has room | dean, developer |
| POST /jobs/remind {kind, id} | The Dean's one oversight action (beta.38): a meet rides the spine's own nudge inside its bound; a task writes a proof-chain reminder that surfaces in the holder's home; the receipt names the holder | dean, developer |
| POST /tasks/{id}/start · /done · /stuck {reason} · /cancel | The Jobs page buttons (beta.38). Task states are Open → InProgress → Done plus a stuck flag and Cancelled — there is no check state and no "needs a check" anywhere; old state words are understood on input, never emitted. On an assignment task the buttons ride the spine's paths, so the job and its callbacks move with the task | the holder (start/done/stuck); cancel: the asker, or the holder of a task with no asker |
| POST /jobs/{id}/problem | The assignee flags a problem on an assignment job, with a note: it lands in the job history and reaches the assigner's home as a needs-you callback; the job stays open (fixing pass, 2026-11-25) | the assignee only |
| GET /briefing?since= | The brain reference (2026-11-14, `docs/AGENT_REFERENCE.md`): the while-you-were-away briefing — recorded state changes in the caller's own world since their home's last-seen point (the last seven days when no point is sent), composed in numbers, plus at most one recommendation line; an empty event list means silence. Fixing pass (2026-11-25): also carries `picture` {needs_you, waiting, done_today} from the real record, `own_modules` (the caller's own courses; null = the whole department), `daypart`, and `checkins` — routine-aware unprompted turns (heavy day ahead, a wait past the caller's usual answering pattern, an assignment proposal) filtered by the `seen` keys the home sends back | all (scoped to the caller) |
| GET /routine | The caller's routine profile, computed from their own record (action timestamps, usual answering time, their courses' deadline rhythm; a thin record says so and claims no pattern). With `?all=1`, every seat's profile — the Developer view's inspection surface (fixing pass, 2026-11-25) | own profile: all; `?all=1`: developer |
| POST /brain/report-card · GET /brain/report-card/last | Brain Report Card: fixed benchmark pack (5 demo scenarios, 10× consistency repeat, 5 fairness probes, AI-trace stats) run in a THROWAWAY DB; only the summary is stored · last stored run | developer · staff |
| GET /brain/shield/cases · POST /brain/shield/run | Paraphrase Shield battery: 19 disguised-bias cases + 9 benign controls scored through the deterministic scan AND the configured provider's review(); mode reported honestly ("live"/"offline") | staff · developer |
| GET /learning/digest | Learning-loop digest: appeals totals/overturn rate, learning notes by agent, feedback-gate counts by status, misconception lessons pending vs approved (real stored data only) | dean, assistant, developer, teacher, mentor |
| GET /brain-lab/report-card | The RL Brain Lab's stored Report Card: the shipped policy vs the rules baseline on held-out twin episodes, reward components separately (never blended), fairness slices by course and by role, the promotion-gate wording (Brain Lab, 2026-11-25; `docs/BRAIN_LAB.md`) | developer |
| GET /brain-lab/shadow | Shadow mode: the current live situation (aggregate counts only) with the baseline's action vs the policy's would-be action, plus the latest recorded observations from `brain_shadow` | developer |
| POST /brain-lab/shadow/run | Record one shadow observation. Observes and records only — it never acts on any job, contract or task, and never trains (both pinned by test) | developer |
| POST /evidence/jobs/zip {zip_base64, created_by} | Safe ZIP intake (traversal/bomb rejected, code never executed) → evidence job | teacher, mentor |
| GET /misconceptions | Misconception clusters by exact failed question/topic, ranked | staff |
| POST /misconceptions/{cluster_id}/micro-lesson | Auto-draft 5-min micro-lesson (DRAFT) from the question bank | teacher, mentor, dean |
| GET /misconceptions/lessons · PATCH /misconceptions/lessons/{id} | List drafts · teacher/mentor approve/edit/reject (feedback-review pattern) | staff · teacher, mentor |
| POST /digital-twin/simulate (+ disparity_threshold) | Now includes fairness_slice: per-cohort negative-impact rates + disparity flag; cohorts only, never protected attributes | dean, assistant, teacher, mentor, developer |
| GET /students/{sid}/transparency | What data is held/used, actions + receipts affecting the student, appeals, opt-out state | all (student = own record only) |
| POST /students/{sid}/opt-out {on} | Toggle non-essential analytics opt-out; respected by /students/at-risk and transparency | all (student = own record only) |
| GET /appeals | All Courtroom appeals with outcome + learning note (informational only) | staff |

Contract objects now also carry `policy_citations` (matched rule key/value/source from the
active compiled policy, falling back to built-in policy v1) and, for shadow proposers,
`status: "SHADOW"` with `would_status` + `executed: false`.

## Courses & Subjects management (2026-11-04)
The course catalogue lives in the `modules` table; the module `id` IS the course code.
| Method & path | Purpose | Roles |
|---|---|---|
| GET /modules | Full catalogue, ordered by fail rate (highest first) | all |
| POST /modules | Add a course/subject to the catalogue | dean, teacher, mentor, developer |
| PATCH /modules/{code} | Edit a course's catalogue details | dean, teacher, mentor, developer |

Students can read the catalogue but can never create or edit courses (403, audited like
every RBAC denial). There is deliberately **no DELETE**: module codes are referenced by
student enrolments and deadlines, and the codebase has no soft-archive pattern — a course
is corrected with PATCH, never removed.

POST /modules body:
```json
{"code":"26CSE0104","name":"Source Code Management","cohort":"BSc-2027","threshold":0.20,
 "credits":4.0,"semester":"3","teacher":"teacher-1","mentor":"mentor-1",
 "description":"Git, branching and release workflows."}
```
Only `code` and `name` are required; `threshold` defaults to 0.20 (the seeded catalogue's
alert threshold). Codes are normalised to upper case on write (`26cse0104` is stored as
`26CSE0104`, matching the seeded codes). `fail_rate` and `students` are system-measured
and are never accepted from staff — a new course starts at `fail_rate: 0.0, students: 0`.
The response is the module object exactly as GET /modules returns it:
`{id, name, fail_rate, threshold, students, cohort, alert, credits, semester, teacher,
mentor, description}` (catalogue fields are `null` until set).

PATCH /modules/{code} body: any subset of `{name, cohort, threshold, credits, semester,
teacher, mentor, description}`. Fields sent as `null` are ignored (PATCH cannot clear a
field), and an empty body is a no-op returning the current module. **The code itself is
immutable** — it is the key student enrolments and deadlines reference; a body whose
`code` differs from the path gets a 422 (create a new course instead).

Errors (same `{"detail": ...}` shape as the rest of the API): duplicate code → **409**;
unknown code on PATCH → **404** `module not found`; student/unknown role → **403**;
missing or blank `code`/`name`, `threshold` outside 0–1, or negative `credits` → **422**.
Every create/update writes an audit record (`module_created` / `module_updated`, with the
caller's role), so catalogue changes are provable in the hash chain like everything else.
The module object also carries `department_id` since beta.22.

## Truth fix + Department Setup (v2.0.0-beta.22, 2026-11-07)
The Role Truth Table (owner-signed 2026-11-07) is enforced by these endpoints and
changes: **POST /contracts/{id}/decision** roles are now dean/teacher/mentor (the
Dean's Assistant makes no final call on academic decisions); **POST /contracts**'
default `affected_agents` is now `["Mentor","Student","Auditor"]`; a Dean's
direction (`POST /contracts/{id}/appeal` with `direction`) accepts
`needs_approval_from` of **mentor|teacher only**; **POST /rules/propose** accepts
`{scope: "department"|"own", module}` — a teacher's own-subject extra-days limit
inside the department ceiling returns status `active-by-teacher` and is live at
once. Contract reads additionally carry `teacher_seat` (the subject's teacher)
and, for ESCALATED contracts, `waiting_on` (the named owner). The transparency
response additionally carries `notes_on_record`.

| Method & path | Purpose | Roles |
|---|---|---|
| GET /deadlines?module=&student_id= | Deadline rows (the teacher's own surface) | all |
| POST /deadlines {student_id, module, title, due_date, weight_pct} | Set a deadline | teacher, mentor |
| PATCH /deadlines/{id} {due_date} | Move a deadline (response carries `old_due_date`) | teacher, mentor |
| POST /students/{id}/notes {kind: note\|warning\|final warning, text, module?, by?} | Record a teacher's words on a student's record — never a score input | teacher, mentor |
| GET /students/{id}/notes | The notes on one student's record | staff; student = own record only |
| GET /departments | Department list with counts | dean, developer |
| GET /departments/{id} | One department in full: classes, people, subjects, ceilings | staff |
| POST /departments {name} | Set up a new department (starts with the standard ceilings) | dean |
| PATCH /departments/{id} {name} | Rename a department | dean |
| POST /departments/{id}/classes {name, pathway?, mentor_id?} | Add a class | dean |
| PATCH /departments/{id}/classes/{cid} {name?, pathway?, mentor_id?} | Edit a class / set its mentor | dean |
| POST /departments/{id}/people {name, role, email?} | Add a person (teacher\|mentor\|dean\|assistant), optionally with their email address | dean |
| PATCH /departments/{id}/people/{pid} {email} | Write down (or clear) a person's email address | dean |
| PATCH /departments/{id}/subjects/{code} {teacher_id?, mentor_id?} | Set who teaches a subject | dean, teacher, mentor |
| PUT /departments/{id}/policy {ceilings: {max_extension_days?, ta_budget_cap?, ta_max_weeks?}} | Set the department's limits | dean |

Every write above is audit-chained. An approved (COMMITTED) extension contract
moves the student's earliest upcoming deadline in that subject by the approved
days — exactly once per contract (`extension_applied` audit record is the guard).

## Mail — the Communication Layer (engine v2.0.0-beta.26; Gmail transport v2.0.0-beta.27, 2026-11-08)
Threads are keyed to person keys (`student:<id>`, `person:<people id>`).
ZeroTape's messages are composed per person from a context pack (facts fixed,
words new); each message records its `writer` (`ai` | `floor` | `centre`) and
its `transport` (`gmail`). **Delivery is real Gmail** (beta.27; the beta.26
in-app mailbox was removed on the owner's word): sending is SMTP over TLS
from the ZeroTape Gmail account, configured ONLY through the backend's
environment — `ZT_MAIL_ADDRESS`, `ZT_MAIL_APP_PASSWORD` (an App Password),
optional `ZT_MAIL_SENDER_NAME` (default `ZeroTape`) and
`ZT_MAIL_POLL_SECONDS` (default 180). No credential is stored in the
database, the app settings, or the code; settings report only whether the
password is set. Every outgoing subject carries the thread reference
`[ZT:<thread id>]` and every message its own Message-ID, so a plain Gmail
reply comes home to the right thread. A background IMAP poller (plus the
manual check below) fetches new mail, matches it to its thread
(In-Reply-To/References first, then the subject reference, then the
person's latest open thread), records it once (idempotent by Gmail id and
Message-ID), and answers it through the same reply machinery: in-context
answers, action requests through the Centre with the replier's own
authority, yes/no settling a waiting confirmation, and a "stop" reply
opting the person out. An unknown sender is recorded as ignored and never
answered. Every send passes the outbox tray — kill switch → opt-out →
quiet hours → daily cap (initiated mail only; replies are never capped) —
and a held message keeps its plain-words reason. The kill switch also
pauses inbound answers (replies are still recorded). Two further holds:
Gmail not configured → "Gmail is not connected yet"; the person has no
address written down → "No email address for this person yet." The
`test_redirect` setting ("send all test mail to", one address) redirects
every outgoing message to that inbox with the intended recipient named at
the top of the message; the outbox records where each message was
actually sent (`sent_to`). Sends, holds and received mail are audit kinds
`mail_sent` / `mail_held` / `mail_received`; settings changes are
`mail_settings`. The thread reads below are the OVERSIGHT MIRROR (what
ZeroTape sent, to whom, what came back, what is held and why) — not an
inbox; people's mail lives in their own email.

| Method & path | Purpose | Roles |
|---|---|---|
| GET /mail/threads | Oversight mirror: every thread, newest activity first | dean, assistant, developer |
| GET /mail/threads/{id} | One thread in full, each outgoing message with its delivery state (sent — and to which address — or held, and why) | dean, assistant, developer |
| POST /mail/check | Run the initiators once (course line, settled decisions, near deadlines, evidence pairs) | dean, assistant, developer |
| POST /mail/inbox/check | Check the Gmail inbox now: fetch new replies, record them, answer what is waiting | dean, assistant, developer |
| GET /mail/outbox | The tray: every message, sent or held, with its reason and the address it was sent to + the settings | dean, assistant, developer |
| GET /mail/settings · PUT /mail/settings | Kill switch, daily cap, quiet hours, "send all test mail to" redirect. (The Gmail account itself is environment-only and cannot be set here.) | dean, assistant, developer |
| POST /mail/opt-out {on, person_key?} · GET /mail/opt-out | Stop (or restart) ZeroTape writing to you — your own key only | all |

Removed in beta.27 (the in-app mailbox): `POST /mail/threads/{id}/reply`,
`GET /mail/unread` — replies arrive by email and are answered by email.

People and students carry an `email` address (Department Setup writes it;
the seed writes none):

| Method & path | Purpose | Roles |
|---|---|---|
| PATCH /departments/{id}/people/{pid} {email} | Write down (or clear, with null/empty) a person's email address; held mail for them is tried again | dean |
| PATCH /students/{id}/email {email} | Write down (or clear) a student's email address; held mail for them is tried again | dean, assistant, developer |

## The always-on engine (2026-11-27; shipped in v2.0.0-beta.33)

The watchers act on their own through the governed paths; these are
only their controls and their record. The numbers are seeded from
the owner's watcher law (failing_count 5, deadline_hours 48,
job_wait_hours 24) and live in `watcher_settings`.

| Method & path | Purpose | Roles |
|---|---|---|
| GET /watchers/settings | The numbers the watchers fire on, plus whether the master switch (ZT_WATCHERS) is on | dean, developer |
| PATCH /watchers/settings {failing_count?, deadline_hours?, job_wait_hours?} | Change the watcher numbers; out-of-range values are refused with a 422 and nothing changes; every change is written into the proof chain | dean, developer |
| POST /watchers/run | Run one sweep pass now and return what fired ({enabled, fired, counts}); when ZT_WATCHERS is off, nothing fires and the answer says so | developer |
| GET /watchers/log | What the watchers have fired on, newest first, in plain words (the developer's view also carries each row's dedupe key) | dean, developer |

## Sign-in, keys and claims (v2.0.0-beta.34, 2026-11-27)

Sign-in is switched by `ZT_AUTH` (off by default — every row above
then behaves exactly as before). With it on, a signed cookie session
is the only identity: the server replaces any client-sent role
headers with the session's own, and every read is scoped to the
signed-in person's department and part. Keys are stored hashed
only; the plain key is shown once when made, or carried inside the
one letter that delivers it.

| Method & path | Purpose | Roles |
|---|---|---|
| GET /health | The host's check: the service is up, its version, and the database answers. No sign-in, no record data | public |
| GET /auth/status | What the console's front door needs: sign-in on or off, the provider, whether Google is connected, and who is signed in | public |
| GET /auth/google/login | Begin sign-in: sends the person to Google (or to the test double's consent page when ZT_AUTH_PROVIDER=test) | public |
| GET /auth/test/consent | The test double's consent page — stands in for Google's in tests and practice runs; never registered when the provider is google | public |
| GET /auth/google/callback | Google's return address: exchanges the code for the profile, opens the session, sends the person to the console | public |
| GET /auth/me | The signed-in person's own identity: parts, department, the door hold if one applies, consent state, their claims | signed-in |
| POST /auth/seat {role} | A person with two parts (teacher + mentor) chooses which one they are wearing; the seat must be one of their own parts | signed-in |
| POST /auth/logout | End the session | signed-in |
| POST /auth/redeem {key} | Enter a key: it dies as it is spent, and the person record is created or upgraded with the key's part in its department; a student key scoped to a class lands the student in that class only | signed-in, no part yet |
| GET /auth/directory | Department and class names for the claim screen — names only, no record | signed-in |
| POST /auth/claims {claimed_role, class_id? or department_id?} | Ask for a part: an exact name match on the roster or staff list confirms it on the spot and the key is mailed; anything else becomes an approval job for the class mentor (students), the Dean (staff), or the Developer (a first Dean) | signed-in, no part yet |
| GET /auth/claims/mine | The signed-in person's own claims and where each stands | signed-in |
| GET /auth/claims/waiting | The claims waiting on this person's word | mentor, dean, developer |
| POST /auth/claims/{id}/approve | Say yes: the key is made and mailed to the claimant's sign-in Gmail | the claim's approver |
| POST /auth/claims/{id}/decline {note} | Say no, with a plain note the claimant reads; no key is made and the job closes | the claim's approver |
| GET /auth/consent | Whether the one consent question has been asked, and the answer on record | signed-in |
| POST /auth/consent {channels} | Answer the consent question once — mail, text, and (staff only) calls; a student answer naming calls is refused; the first answer stands and feeds the mail tray's gates | signed-in |
| POST /keys {roles, department_id?, class_id?, person_id?, department_name?, expires_days?} | Make a key (hashed at rest, shown once). The Dean makes keys for her own department, never a Dean key; only the Developer makes Dean keys | dean, developer |
| GET /keys | The keys the caller may see, with their standing — never a hash, never a plain key | dean (own department), developer (all) |
| POST /keys/{id}/pause | Pause a key: an unspent one cannot be entered; a spent one's person is held at the door with a plain message | dean, developer |
| POST /keys/{id}/resume | Lift a pause; the key returns to the standing it had | dean, developer |
| POST /keys/{id}/retire | Retire a key for good | dean, developer |
| POST /keys/upgrade {person_id, add_role} | Give a person another part (mentor → teacher + mentor) on the record they already have | dean (own department), developer |
| GET /developer/setup | The bootstrap panel's facts: sign-in state, counts, whether Google is connected — never a secret value | developer |
| GET /d2l/status | Where this person's D2L connection stands: whether D2L is set up at all, who they are connected as, when they last synced and what it brought. Honest "not connected yet" when the institution's settings are absent | the person themselves |
| GET /d2l/connect | Begin connecting: sends the person to D2L's own sign-in page | the person themselves |
| GET /d2l/connect-url | The same address as data, for the console panel to send the person itself | the person themselves |
| GET /d2l/callback | D2L's return address: exchanges the code, stores the person's tokens (never logged), sends them back to the console | public (state-checked) |
| POST /d2l/sync | Bring across the connected person's courses, deadlines, submissions and marks — only what D2L lets that person see; answers with the plain-words report and writes a proof-chain entry | the connected person |
| POST /d2l/disconnect | Drop the stored connection; nothing already brought across is deleted | the connected person |
| POST /d2l/import-marks (raw CSV body) | The bridge while registration is pending: D2L's own gradebook export, read into the same marks record a sync fills | the person themselves |

## Contract object
```json
{"contract_id":"k-1042","proposer":"Dean","action":"request_tas",
 "params":{"module":"CS201","tas":1,"weeks":6},"rationale":"Fail rate above policy limit",
 "affected_agents":["Assistant","Mentor","Auditor"],"status":"COMMITTED","round":2,
 "objections":[{"by":"Auditor","reason":"Budget cap","severity":"medium"}],
 "votes":{"Assistant":"approve","Mentor":"approve","Auditor":"abstain"},
 "prev_hash":"9f2c...","hash":"a41b...","receipt":"plain-language why"}
```
States: PROPOSED → OBJECTED → COUNTERED → VOTING → COMMITTED / REJECTED / ESCALATED. Max 3 rounds, then ESCALATED to a named human.

## Task object (Master Spec workflow, for non-contract work)
New → Triaged → Planned → Awaiting approval → In progress → Blocked / Escalated → Resolved pending verification → Resolved / Cancelled.
Never label drafted as sent, or resolved-pending as verified.
