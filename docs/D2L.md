# D2L (Brightspace) — the connection

*Built 2026-11-27; shipped in v2.0.0-beta.37 the same day, with
the Connect D2L panel wired into the console (see the mount
section below).
Code: `backend/app/services/d2l.py` (the Valence client and the
token store), `backend/app/services/d2l_sync.py` (what a sync
brings across, plus the CSV marks importer),
`backend/app/services/d2l_fake.py` (the in-repo test double),
endpoints under `/d2l/` in `backend/app/main.py`, the panel at
`frontend/src/views/D2LConnect.jsx`, tests in
`backend/tests/test_d2l.py`.*

## What this is, in plain words

ZeroTape can connect to the university's D2L (Brightspace) and
bring across the things it today has to be told by hand: a
person's courses, the assignment deadlines on them, the
submissions handed in, and the marks recorded there. Checking
work still means what it has always meant in ZeroTape — the
evidence engine compares readable submissions and reports
separate similarity evidence for a human to judge. Nothing is
graded by a machine, and nothing is ever sent back to D2L
(read-first — see the boundary below).

## The one fact everything hangs on: access is per person

Chitkara's D2L is organised into partnership **spaces** — the
York 2+2 students share one space, ASU has its own, Trent has its
own. A natural question is whether the D2L administrator's
approval would hand ZeroTape every class in every space at once.
**It would not, and the build is designed so it cannot:**

- The administrator's approval does exactly one thing: it
  **registers ZeroTape as an app on the D2L tenant**, so the
  institution's users are allowed to connect it.
- After that, access flows **person by person**. Each person
  signs in with their own D2L account and authorises ZeroTape
  themselves. What their sync can see is bounded by what their
  own D2L account can already see — a student token physically
  cannot read another student's marks, because D2L itself refuses
  the routes; a teacher's sync reaches their own courses, no
  others.
- So one space's ZeroTape is **assembled from that space's
  people's connections**: the York space's ZeroTape knows the
  York classes because York teachers and York students connected
  their accounts. The ASU and Trent spaces stay invisible to it —
  nobody in them has connected anything, and nobody outside them
  can reach in. That is the same shape as ZeroTape's own setup
  law: **one space ≈ one Dean's department**, set up and seen by
  its own Dean, hard-isolated from the others.

**Out of scope, deliberately:** there is no service-account or
master-access model — no single key that reads the whole tenant.
It is against ZeroTape's isolation law, and it is not a realistic
grant for a student project. It will not be designed or requested.

## The institution gate — the one thing only the university can do

ZeroTape cannot connect itself. Only the university's D2L
administrator can register an OAuth 2.0 app on the tenant:

1. In D2L: **Admin Tools → Manage Extensibility → OAuth 2.0 →
   Register an app**.
2. Workflow: **Authorization Code Grant**. Enable **"Prompt for
   user consent"** and **refresh tokens**.
3. Redirect URI: the address of the ZeroTape copy, with this exact
   ending — `https://<the ZeroTape address>/d2l/callback`
   (for the first local runs, the loopback address of the copy
   works the same way, in the shape D2L allows for local testing).
4. Scopes: the read scopes in the table below (the exact string
   the code asks for is quoted under Configuration).
5. The registration returns a **Client ID** and a **Client
   Secret**. Those two values, plus the institution's D2L address,
   go into the ZeroTape copy's settings (below) — they are the
   whole gate. No student data changes hands at this step; the
   registration only makes it *possible* for each user to connect
   their own account.

A draft letter asking for exactly this, in these terms, is kept
at `~/workspace/your_files/d2l-access-request.md` (the owner's
copy, outside the repo). The administrator may scope the app to
particular spaces if they wish — the per-person model works the
same either way.

## Verified API facts

Checked **2026-11-27** against D2L's official Developer Platform
documentation (`docs.valence.desire2learn.com` — the OAuth 2.0
page, the Authentication Scopes Table as crawled that day, and
the dropbox resource documentation), with corroboration from
published Brightspace connector write-ups.

**One correction to the natural assumption:** the OAuth endpoints
do **not** live on the institution's host. Sign-in and token
exchange run on D2L's central auth service; the institution host
serves only the API routes.

| Step | Where |
|---|---|
| Sign-in page (authorization) | `https://auth.brightspace.com/oauth2/auth` |
| Code → tokens, and refresh | `https://auth.brightspace.com/core/connect/token` |
| API routes | `https://<institution host>/d2l/api/...` |

The grant is the **authorization-code flow** for a confidential
client (client secret, no PKCE in Brightspace's flow). Redirect
URIs must be HTTPS, apart from the local-testing loopback shapes.

Scope format is `<resource-group>:<resource>:<action>`,
space-delimited. `core:*:*` is the documented fallback for actions
that have no specific scope of their own — it is **not** a master
key, and the build requests it alongside the specific scopes,
never instead of them.

| What ZeroTape reads | Route (all GET) | Scope |
|---|---|---|
| Who the token belongs to | `/d2l/api/lp/{version}/users/whoami` | `users:profile:read` (core fallback) |
| The person's own enrolments | `/d2l/api/lp/{version}/enrollments/myenrollments/` | `enrollment:own_enrollment:read` |
| One course offering (code, name) | `/d2l/api/lp/{version}/courses/{orgUnitId}` | `orgunits:course:read` |
| A course's class list | `/d2l/api/le/{version}/{orgUnitId}/classlist/` | `enrollment:orgunit:read` |
| Assignment (dropbox) folders — **due dates live here**, on the folder itself | `/d2l/api/le/{version}/{orgUnitId}/dropbox/folders/` | `dropbox:folders:read` |
| All submissions to a folder (assessor's view) | `/d2l/api/le/{version}/{orgUnitId}/dropbox/folders/{folderId}/submissions/` | `dropbox:folders:read` |
| The person's own submissions | `.../dropbox/folders/{folderId}/submissions/mysubmissions/` | `dropbox:folders:read` |
| One submitted file's bytes | `.../dropbox/folders/{folderId}/submissions/{submissionId}/files/{fileId}` | `dropbox:folders:read` |
| A course's grade items | `/d2l/api/le/{version}/{orgUnitId}/grades/` | `grades:gradeobjects:read` |
| Everyone's values on one grade item | `/d2l/api/le/{version}/{orgUnitId}/grades/{gradeObjectId}/values/` | `grades:gradevalues:read` |
| One person's values in a course | `/d2l/api/le/{version}/{orgUnitId}/grades/values/{userId}/` | `grades:gradevalues:read` |
| The person's own grade values | `/d2l/api/le/{version}/{orgUnitId}/grades/values/myGradeValues/` | `grades:own_grades:read` |
| Calendar events (route verified; **not synced in v1** — deadlines come from the folders) | `/d2l/api/le/{version}/{orgUnitId}/calendar/events/` | `calendar:events:read` |
| Course content outline (verified; not used in v1) | content routes | `content:toc:read` |

Versions: the LE API is at about 1.100 on the current LMS
(20.26.11, November 2026); the routes above are long-stable. The
build pins **LP 1.47** and **LE 1.82** by default — the dropbox
folder routes are current from LE 1.82 — and both pins can be
moved by settings if the institution's host answers differently.

## Configuration

Environment only, read live, nothing in code. The integration is
**off** unless the base address and the client ID are both set;
every `/d2l/` endpoint then answers the same honest state —
"D2L is not connected yet…" — instead of failing.

| Setting | Meaning |
|---|---|
| `ZT_D2L_BASE_URL` | The institution's D2L address, in the shape `https://<the institution's D2L host>` — the real host comes from the university |
| `ZT_D2L_CLIENT_ID` | From the app registration |
| `ZT_D2L_CLIENT_SECRET` | From the app registration — settings only, never in code, never logged |
| `ZT_D2L_REDIRECT_URI` | This copy's own callback: `<the ZeroTape address>/d2l/callback` — must match the registered URI exactly |
| `ZT_D2L_AUTH_BASE` | Optional; defaults to `https://auth.brightspace.com` |
| `ZT_D2L_LP_VERSION` / `ZT_D2L_LE_VERSION` | Optional; default `1.47` / `1.82` |
| `ZT_D2L_FILES_DIR` | Optional; where downloaded submission files live. Default: a `d2l_files` folder beside the database |
| `ZT_D2L_FAKE` | `on` runs the whole flow against the in-repo test double. Never on outside tests |

The exact scope string the code requests (this is the list an
administrator is being asked to allow — all reads, no writes):

```
core:*:* users:profile:read enrollment:own_enrollment:read
enrollment:orgunit:read orgunits:course:read dropbox:folders:read
grades:gradeobjects:read grades:gradevalues:read
grades:own_grades:read calendar:events:read content:toc:read
```

## How a person connects, and what a sync does

**Connect** (`GET /d2l/connect`, `/d2l/connect-url`,
`/d2l/callback`): the person is sent to D2L's own sign-in page —
ZeroTape never sees their D2L password. D2L returns a code; the
code is swapped for an access token and a refresh token, stored
in `d2l_tokens` under that person's own key (the sign-in identity
when sign-in is on; the seat in the local demo). Tokens are never
logged and never shown anywhere. An expired access token is
refreshed on demand from the refresh token. Disconnecting deletes
the row.

**Sync** (`POST /d2l/sync`, status at `GET /d2l/status`) runs on
the person's own token, so it can only ever see their world:

- **Courses** → the `d2l_links` table (D2L course ↔ ZeroTape
  course). A course that does not exist here yet is created
  through the course catalogue's own rules — the D2L course code,
  upper-cased, becomes the ZeroTape course code, exactly as a
  person creating it by hand would get. A course whose code
  cannot serve is **listed in the sync report as not linked, with
  the reason** — never silently dropped.
- **Assignment folders → deadlines.** A folder's due date becomes
  a deadline for each ZeroTape student on that course (for a
  student's own sync, just themselves). D2L-owned deadlines carry
  the link in their id (`d2l-<course>-<folder>-<student>`, with
  the join kept in `d2l_deadline_links`), so a re-sync updates
  D2L's rows in place and **never touches a deadline a person or
  the seed set by hand**. Syncing twice changes nothing the
  second time (pinned by test). Folders with no due date make no
  deadline.
- **Submissions → files + evidence.** Each submitted file is
  downloaded into this copy's own file area and recorded in
  `d2l_submissions` (course, folder, student, file name, received
  time). The student behind a submission is matched from the
  course's class list — by email address first, then by exact
  name; an unmatched submitter is recorded under their D2L name
  and counted in the report. Readable kinds (`.py`, `.txt`,
  `.md`, `.ipynb`) are compared per folder by the **existing
  evidence engine**, and its report is attached to the records
  that were actually compared. Any other kind is recorded as
  received, honestly marked not readable yet — no check is
  claimed on it.
- **Grade values → `d2l_marks`.** Kept apart from the
  per-question record (`question_results`) on purpose: a grade on
  a grade item is one score, not per-question answers, and the two
  are never blended. The watchers' failing count reads `d2l_marks`
  for a student who has no per-question record in that course
  (their average share against the same one-half pass line), so a
  D2L-fed course behaves like any other course in the always-on
  engine. A teacher's sync pulls their courses' marks for matched
  students; a student's sync writes only their own.
- **Every sync** writes one proof-chain entry (kind `d2l_sync`)
  with its counts, and returns a report in plain words: what
  arrived, and what was skipped and why. Errors from D2L surface
  the same way — plain words, never the provider's raw answer.

## The read-first boundary (deliberate)

- **No write-back.** The client has no write actions at all —
  nothing posts grades, feedback, announcements or anything else
  to D2L. D2L stays the university's system of record; ZeroTape
  reads from it.
- **No auto-grading.** "Evaluate" in v1 means exactly what
  ZeroTape already does: the evidence engine's per-method
  similarity evidence for a human to judge (never one blended
  score, never a verdict, per the Master Spec), plus the existing
  record analysis (watchers, briefings) now fed by real marks.
- **Tokens are the boundary.** Because each sync runs on one
  person's own token, D2L's own permissions decide every read.
  There is no path in this build — and none planned — where one
  person's connection reads another person's private record
  beyond what D2L already shows that person.

## The file-import bridge (interim, and already working)

Until the registration lands, D2L's own exports are the bridge —
and one piece of it is built, not just planned:

- **Gradebook CSV → marks (built).** `POST /d2l/import-marks`
  takes the CSV file D2L itself exports from a course gradebook
  (the file's bytes are the request body) and reads it into the
  same `d2l_marks` record a sync fills — same watcher wiring,
  same proof chain (kind `d2l_csv_import`). Grade columns are
  recognised by D2L's own export naming, `<Item> Points Grade
  <MaxPoints: N>`; students are matched by email, then name, then
  roll number; unmatched rows are reported, not dropped quietly.
- **Submission downloads** from D2L arrive as ordinary files and
  can be handed to the existing evidence flow by hand; a folder
  sync replaces this once connected.
- **Course calendar exports** (.ics) can seed deadlines by hand
  in the same spirit. A small .ics deadline importer is the named
  next step if the bridge is needed for long.

## The console panel, and where it mounts

`frontend/src/views/D2LConnect.jsx` is built and compiling: it
shows the honest not-connected state when the settings are
absent; the connect button (with the line that sign-in happens on
D2L's own page and the password is never seen) when they are
present; and, once connected, who the person is connected as,
when they last synced and what it brought, with **Sync now** and
**Disconnect** buttons and the sync report in plain words.

It was built unwired (that build ran alongside a console
rebuild, and shared files were out of bounds); the wiring pass
shipped with beta.37 and mounts it in exactly two places:

1. **Department Setup** — as its own panel, for the Dean and the
   teaching staff setting up their department's courses.
2. **The person's own page** — "What ZeroTape does for you",
   where a person's own panels live, so every person, students
   included, connects and syncs their own account from their own
   space.

## Honest limits

- **The institution gate is real.** Without the administrator's
  registration there is no live connection — only the test double
  and the CSV bridge. Nothing in this build can or should work
  around that.
- **Grade-value field names vary by grade type.** v1 reads numeric
  points where D2L presents them (the numerator against the grade
  item's maximum). Non-numeric grade items (text, pass/fail,
  calculated shapes without a plain numerator) are skipped by the
  marks wiring and counted in the report — read honestly, never
  guessed at.
- **Due dates are read as their UTC calendar date.** D2L stores a
  folder's due date as a UTC date-time; ZeroTape deadlines are
  calendar dates. A due time late in a UTC day can land a day
  earlier than the local evening a student sees in D2L. Reading
  the institution's timezone into the conversion is a named next
  step.
- **Deadlines come from assignment folders in v1.** The calendar
  events route is verified and implemented in the client but not
  yet synced; quizzes and other dated items that live outside
  dropbox folders arrive when calendar sync is switched on.
- **The live flow is proven against the in-repo double**, which
  serves the verified routes and shapes; the first run against
  the real tenant will confirm the version pins and field shapes
  on the institution's own host.
