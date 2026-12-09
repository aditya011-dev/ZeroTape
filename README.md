# ZeroTape — Autonomous University OS

University admin decisions — extensions, TA allocations, at-risk interventions —
take **days** of email chains. ZeroTape is a swarm of six role-specific AI agents
(Dean, Student, Mentor, Dean's Assistant, Red-Team Auditor, Developer) that detect
problems early, **negotiate a fix under a formal contract protocol, act only on
consensus, and write every step to a tamper-evident audit log** — so the same
decision takes minutes, and can be proved later.

> *They predict. ZeroTape negotiates, acts, and proves it.*

## How it works

- **Contract protocol:** every action runs as a contract —
  `PROPOSED → OBJECTED → COUNTERED → VOTING → COMMITTED / REJECTED / ESCALATED`
  (max 3 rounds, simple-majority quorum; deadlocks escalate to a named human).
- **Red-Team Auditor:** reviews every contract and holds a **hard veto** — no
  majority can override it.
- **Fairness Firewall:** decisions may never use race, ethnicity, religion,
  mental_health, zip, gender, disability, caste, nationality or
  sexual_orientation. A deterministic scan enforces this in code, and the live
  LLM referees catch disguised/paraphrased uses (see the Shield score below).
- **Hash-chained audit:** every step is sealed into a SHA-256 hash chain with a
  plain-language receipt per contract (QR-verifiable). Tampering with any
  record breaks verification at that exact entry.
- **Deterministic core:** agent reasoning, votes and outcomes are rules in code —
  reproducible and explainable. Live LLMs are **advisory only** (see Providers).

## Current status

- **Backend COMPLETE — v1.5.0-backend-complete** (2026-10-27): all planned
  backend features built (receipts + QR verify, trust scores, chaos scoreboard,
  shadow mode, policy compiler, cost caps, Ask ZeroTape, evidence engine,
  misconception miner, digital-twin fairness slice, transparency API, appeals,
  EN/HI receipts). Detail: `docs/FEATURES_BUILT.md`.
- **Brain Level-Up — v1.6.x** (2026-10-28; latest patch v1.6.5): Brain Report
  Card benchmark, Paraphrase Shield battery, optional Gemini Second Referee,
  precedent-aware negotiations, learning digest.
- **Paraphrase Shield verified LIVE 19/19 (100%), 0 false positives** —
  Groq judging 19 disguised-bias rationales, 2026-10-28 (see `docs/decisions.md`).
- **624 pytest tests, all passing · 170 API endpoints (path and method pairs, counted from the running app)** (`docs/api-contract.md`).
- **Frontend: v2.0.0-beta.50** — the official frontend lives in `frontend/`:
  a public front door built to our own top standard (Ink & Signal identity, the exact final
  ring mark, slowly rotating, live brain data) plus a separate
  scroll-driven Experience — a real scanned brain (Science Museum Group,
  CC0) rendered as glowing scanlines that unravels into six ropes of long,
  loose individual strands with light pulses travelling along them, agent
  cores woven from fibre that flare and burn red-orange on their beats, a
  word-by-word story, a rope-strand Z finale and a plain-words guide, all
  tracked by a film-style HUD — and a Developers section whose portraits
  are made of particles that clear around the visitor's cursor — wired
  to the real backend, built against `docs/api-contract.md`.
- **Two front doors (beta.39, 2026-11-30):** the website above and
  the ZeroTape **app** are separate pages now, built from the one
  `frontend/` tree. The website is the public face; every Enter
  button on it is a real link that opens the app — the sign-in and
  the console, with no website around them — in a **new tab** at
  the app's own address. Run both locally the one simple way:
  `npm run dev` in `frontend/` serves the website at
  **localhost:5173** and the app at **localhost:5173/app** on the
  same server; `npm run build` emits both (`dist/index.html` and
  `dist/app/index.html`). The deploy story for the two doors is in
  `docs/DEPLOY.md`.
- **One door, two builders (beta.40, 2026-12-02):** the app's
  sign-in is Pranjay's login (`frontend/src/console-login/` — his
  screens, Google/email flow and seat picker, kept exactly as he
  built them), and behind it stands the **glass console** — the
  console of record the owner approved in beta.36, kept exactly as
  it was. The owner's decision, recorded the day Pranjay's own
  console landed: the login page is his and stays; "the console
  remains as we have already, not this." His prototype console
  (`frontend/src/console/`) stays in the tree, unmounted at the
  door. The picked seat is stored before the handover, so the
  glass console opens on the seat the person picked.
- **The original ring is back on the landing (beta.41, 2026-12-03):**
  the redesigned landing had shipped with a plain circle outline
  as its brand mark — not our logo. The top bar now carries the
  original mark again: the 3C Slide Broken Ring, the official
  segment geometry, ink segments with the signature-green accent
  by day and paper segments with the lime accent by night. Nothing
  else on the landing moved.
- **The Experience has its door back (beta.42, 2026-12-03):** the
  Experience page was never deleted — `App.jsx` still routed to
  it — but the redesigned landing shipped without a single entry
  point that opened it, so it was missing in practice. The landing
  now carries two doors in its own design language: an
  "Experience ↗" entry in the top-bar nav, and a gold closing band
  after the FAQ ("Don't read about it. Scroll through it.") with
  the button that opens it. The Experience itself is unchanged.
- **Direction C is the theme (beta.28, 2026-11-10):** the whole
  frontend is redressed in Direction C — "The
  Public Record", the direction the owner picked from three rendered
  candidates the same night. Paper-white ground, ink text, signature
  green and notice yellow, hard borders with offset shadows, no
  rounded corners, Outfit headings and Work Sans body, filled state
  chips with words, black-band headline reversals and a red AGREED
  stamp for decided moments. The website keeps every section and every
  word; its hero now carries the newest real case as a public notice.
  The console keeps its approved shell, layout, behaviour and data
  exactly, re-skinned in the same language. The Experience only
  changes colour: its world is now whitish gold, the brain scan and
  the fibres are gold, and the burn stays red-orange. The owner
  approved the frames on 2026-11-10 ("Push it — C becomes the
  theme"); Ink & Signal is retired as the live theme. The same
  release fixes the student-channel wording everywhere it appears
  (the landing footer, the "what ZeroTape can do" panel, and the
  receipt footers in English and Hindi): students hear from
  ZeroTape by email and text message — never a call. Detail:
  `docs/decisions.md`.
- **The console is an iOS console now (beta.29, 2026-11-12):** the
  owner approved rendered iOS mocks the same evening ("This is the
  feel — build the console like this") after the beta.28 console
  still read as too complex to a fresh tester. The console — and only
  the console; the website and the Experience keep Direction C
  exactly — is rebuilt in a professional iOS language: the system
  font stack with Inter, the grouped background #F2F2F7, white cards
  with 12–14px radii, hairline separators and soft shadows, the
  signature green as the tint, iOS system colours for states, a
  translucent blurred top bar and tab bar, an iMessage-style
  composer (pill field, circular green send), and the greeting as
  each home's large title. Inside that language sits the
  de-complexity structure: needs-you actions live only in the home
  conversation (Decisions is the read-only record again), the role
  desks dissolve into one Tasks page, the watching and can-do
  panels move to a single "What ZeroTape does for you" page, Rules
  is read-and-suggest (approvals read-only there; the handbook
  writer moves to the Developer view, beside the what-if test and
  the brain's report card), Challenges becomes "Questioned
  decisions" (one combined list), Mail opens on its Waiting and
  Sent lists with every setting folded into one Mail settings block
  at the bottom, Department setup is the Dean's row alone, the role
  switcher lives in the top bar only, and the student's home folds
  to three sections (Your deadlines · Decisions about you · What
  ZeroTape holds about you). The backend is untouched; every
  endpoint, role scoping rule and Mentor = Teacher parity is exactly
  as in beta.28. The mail features planned for this slot
  (send-by-name from the Centre, rankings from the record) move to
  beta.30. A polish round the same evening (the owner's refinement
  orders on the built beta.29) adds a full dark mode (a moon/sun
  button in the top bar; the console follows the system until first
  touched), Liquid Glass on the floating chrome (the top bar, the
  composer, the tab bar as a floating pill, the status widget),
  lifted tile shadows, a word diet across every console view, and
  richer iOS motion — still beta.29, pre-push. Detail:
  `docs/decisions.md`.
- **beta.29.1 (2026-11-12) — the hotfix from the owner's live test
  of beta.29.** Three defects, all fixed. (1) The Centre deflected
  record questions ("any serious dates clashing" was answered as if
  ZeroTape were a chat without the records): rankings, date clashes
  and the coming planner are now deterministic record intents,
  computed from the real marks and deadlines with or without an AI
  key, and every voice carries the identity law — ZeroTape never
  speaks of itself as a chat that lacks its own record; a provider
  answer in that shape is replaced at the surface. (2) Raw provider
  failures (HTTP codes, error bodies, organisation ids) flooded the
  home story: user roles now receive a shaped story — at most one
  plain line per day ("The outside AI service was busy earlier —
  the built-in rules carried on as usual"), no repeats; the
  Developer surface keeps the raw events untouched. (3) The
  floating dock overlapped thread content: the scroll region now
  reserves the dock's measured height (chips wrapping grows it),
  and the dock gains the owner's scroll-state backdrop — plain
  glass at the bottom, a translucent frosted blur behind the whole
  dock zone while scrolled up. 266 pytest green in both trees;
  frontend build green in both trees. NOT pushed — the push word
  is the owner's, separately.
- **beta.29.2 (2026-11-13) — the Centre gets a memory.** The owner
  live-tested beta.29.1 and the conversation had none: a meeting
  request ("with dsa mentor today afternoon virtual meet") got a
  fake promise from open conversation ("I'll check the DSA mentor's
  schedule…"), his "yes !" bound to nothing ("Got it."), "booked or
  no ?" went to general knowledge, and "the dsa meet i asked for"
  found no record of itself. The thread display always persisted;
  the handling was stateless. Now the frontend sends the person's
  own recent turns (never the seeded home story) with each message:
  the provider conversation receives them as real history, and a
  deterministic layer reads the thread FIRST — a bare yes runs the
  real confirm path on the open proposal (a yes with nothing open
  gets the honest "nothing waiting on your yes"), and a status
  follow-up is answered from the thread plus the record, in plain
  words, never from general knowledge. Meeting and schedule
  requests become real in the first reply: the honest limit said
  plainly (ZeroTape books no calendars and checks no schedules —
  those pieces are not built) plus a ready governed proposal — an
  in-system ask to the person (the "DSA mentor" resolves to the
  mentor of CS201, Data Structures), confirmed by the yes, landing
  on their task list in the proof chain. Promise discipline joins
  the identity law: the conversation prompt may never commit to a
  future act no governed path performs, and a runtime net replaces
  a provider answer that does ("I'll check…", "I'll let you
  know…") on capability-shaped requests. 288 pytest green in both
  trees (15 new, replaying the owner's exact four turns offline and
  against a promising provider double); frontend build green in
  both trees. NOT pushed alone — on the owner's word it ships
  together with beta.30, below.
- **beta.50 (2026-12-09) — understanding-first: the AI reads
  the question, the record tools answer it.** The owner's
  architecture order: "We don't want it this way, we need the
  verdict" — the pattern-matching gatekeeper as the FIRST
  reader of a question is rejected, and his follow-up: "and
  proper fluency of ai, like you obv." Built as
  `services/understand.py`. When a live provider is configured,
  the AI interprets the ask (any phrasing) and selects which
  record tools answer it — the beta.43.1/49 deterministic
  families (failing count, top scorer, falling behind, course
  status, standing, rankings, deadlines, clashes, meetings and
  their status, decision counts, vetoes, workload, rules in
  force, jobs, checking results, agents, cost, the audit chain,
  who does what, triage, check) become tools the AI calls with
  parameters (course, person). The tools compute every fact
  from the database exactly as before and are seat-scoped by
  the beta.45 world exactly as before — the AI cannot widen a
  seat's world by asking; a tool asked about a course outside
  the asker's world returns the not-your-course answer, and
  that is the only fact the composer ever sees. The AI then
  composes the final answer ONLY from tool-returned facts —
  fluent, natural, connected sentences; names, numbers and
  verdicts verbatim; fluency lives in the connective language
  only — under the product voice laws (plainest English, no
  short forms, counts in words, shares stated as shares). A
  GROUNDING CHECK verifies the composition before it is shown:
  every number, every full name and every course code in it
  must trace to a tool-returned fact; anything untraceable is
  rejected and the tools' own deterministic rendering is shown
  instead (the answer's grounding card names the tools used
  and which rendering was shown). Hard guardrails: the AI may
  never state a record fact no tool returned — if the tools
  return nothing, the honest not-in-the-record path answers as
  before; a malformed or unavailable tool choice degrades to
  the deterministic pattern path, never to invention;
  negotiation and decisions are UNTOUCHED — B8 stands, this
  changes question-answering only, and an order in the Centre
  still goes through the governed order flows, never through
  this layer. Offline floor: with the local provider the layer
  steps aside entirely and behaviour is the widened
  deterministic net (beta.49) — never worse than before. The
  AI-led path is proven on this machine through the in-repo
  test-double provider (scripted tool choices and
  compositions, including the trap compositions the grounding
  check must catch): 21 tests in `tests/test_beta50.py`, the
  owner's two questions answered through both paths on both
  routes; frames in `.shotwork/beta50/` are test-double
  driven and labelled as such. Two older tests that pinned
  the superseded architecture literally ("the adviser was
  never called") were restated to the new one with their
  protective intent intact, and the decisions log records it.
  624 pytest green in both trees.
- **beta.49 (2026-12-09) — the record-answering sweep: every
  question family cross-verified, the failure classes fixed.**
  The owner's live test put two questions to the Teacher seat on
  the demo class and both were deflected although the record
  holds the data: "how many are failing in my subject , whats
  the percentage and actual number" was answered with decision
  counts ("Decisions so far: ."), and "who is scoring maximum
  right now" fell into general knowledge. His standing
  instruction the same morning: the examples are symptoms, not
  the scope — cross-verify every aspect. So this version is a
  sweep of the whole record-answering surface: every family
  (failing counts, top scorer, falling behind, course status,
  per-student standing, meetings and their status, deadlines and
  clashes, decision counts, workload, rules in force, jobs,
  checking results, agents, cost, the audit chain) tried with
  multiple human paraphrases — casual wording, typos, word-order
  changes, "my subject / my class" phrasings — for every seat,
  on both /centre and /ask, and the failures fixed at the class
  level. New deterministic owners: the FAILING-COUNT family
  (per subject in the asker's world; the count in words — "seven
  of thirty students"; the share stated as a share when asked —
  "23% of the class, about one in four", never a rate dressed as
  a count; the pass line is her live teacher rule where one
  exists), the TOP-SCORER family (per subject, ties named
  together; a student hears only her own best), STUDENT STANDING
  (own marks per course; a classmate's marks are refused with
  the privacy line; staff see a named student's marks inside
  their own world only), RULES IN FORCE (the pass mark per
  course with its source, her live rules word for word), JOBS
  (her own jobs as Needs you / Waiting / Done) and CHECKING
  RESULTS (a student's confirmed marks only). Class fixes
  behind them: course NAMES resolve ("physics", "python",
  "maths") and a rankings question about a named course is
  answered from that course, not the overall aggregate; the
  decision-count branch owns only decision-world questions and
  an empty count is a plain sentence; the planner and clash
  answers are scoped to the asker's world (a teacher no longer
  reads the whole department's deadlines); the at-risk and
  collision answers give a student only her own row; authority
  questions ("who can change a deadline") and meeting-status
  questions ("did the mentor agree…") are no longer stolen by
  the Centre's order matchers; a teacher's 75% rule moves the
  failing count, the rankings line and the rules answer
  together. The sweep is permanent: 84 tests in
  `tests/test_beta49.py`, including the owner's two questions
  verbatim on both routes and a net that fails if a student
  answer ever names a classmate. Found on the way: the Brain
  Lab report-card test read its world from whatever database
  the previous test file left behind — it now pins its own
  world through its fixture. 603 pytest green in both trees.
- **beta.48 (2026-12-09) — checking without an answer key, and a
  correction memory.** The owner's order, over a screenshot of the
  beta.44 form: "NO answer keys — then what will be the use case
  to fasten everything. Use AI brain top class to check the sheets
  yourself, and if teacher finds some problem in the assignment
  then ZeroTape remembers it and applies for further checking."
  The key is gone end to end: a job is created from the assessment
  name, the course, the QUESTIONS (pasted, uploaded as the
  question paper, or — when not supplied — read from the sheets
  themselves, since the questions are commonly printed on them),
  optional marking notes, and the students' files. Marks per
  question are read from the paper where printed; where none are
  printed, the evaluation proposes a split and the report shows
  it as proposed before the teacher confirms. The AI judges each
  answer against the question, its own knowledge, the marking
  notes, the teacher's live rules in her exact words, and her
  earlier corrections; every report states what it judged against,
  ending "no answer key was used", and findings the AI is unsure
  of are marked as needing the teacher's eye rather than stated
  flatly. The heart of the build is the CORRECTION MEMORY: when a
  teacher, while confirming, changes a suggested mark, marks a
  finding as wrong, or writes a correction in words ("a labelled
  diagram earns the mark"), it is stored as a checking lesson —
  teacher, course, her words, what it attached to — and
  audit-chained. Lessons re-run the still-unconfirmed reports in
  the same batch (a report changed by one is marked "adjusted by
  your correction"), ride into every future job for that teacher
  and course as explicit instructions and are cited in the
  report, and are listed on the Check work page with a retire
  control (retired stops them applying, chained). A lesson belongs
  to the teacher who taught it — mentor parity, never another
  teacher, never another course; a job with no course chosen is
  its own scope, remembered for her later course-less jobs. Master Spec laws unchanged:
  suggested marks only, teacher confirmation records the final
  mark, late deductions by code, no plagiarism verdict, unreadable
  pages never guessed; the local provider runs the deterministic
  parts and the AI evaluation waits honestly. 519 pytest green in
  both trees (18 new in `tests/test_beta48.py`); frames in
  `.shotwork/beta48/`.
- **beta.47 (2026-12-08) — Brain Lab twin v2: the brain retrains
  on the new world.** The owner's reason: train the brain this way
  so a future D2L integration gets smoothness. The twin now
  practises with per-teacher pass marks (the built-in line, 60,
  75 — a higher bar raises a course's follow-up pressure),
  teacher-rule events landing and retiring mid-episode,
  assessment-checking jobs on the spine (waiting to be checked,
  waiting on the teacher's confirmation, and an unreadable page
  that no nudge can ever resolve — only the hand to a person
  closes it), and D2L-shaped sync bursts landing a few times an
  episode. Three new lawful features (the focal course's
  pass-mark bucket, whether a teacher rule is live on it, the
  focal item's kind); the baseline plays by the same world, so
  the race stays about timing and restraint. Run 3 (seed
  20261208, 40,000 episodes, 18,680 states): policy resolves
  19.81 against the baseline's 19.32, avoids more misses (5.35
  vs 4.80), misses fewer deadlines (6.52 vs 7.06) and escalates a
  third as often (5.36 vs 15.05) — at the cost of 0.91 extra
  nudges an episode, the one worse component, stated plainly on
  the card. The card names replayed episodes where a teacher
  rule changed the policy's choices (in one, the baseline
  escalated five times after a rule landed; the policy zero,
  and resolved more). **The policy stays in SHADOW — no
  promotion, no live behaviour change; promotion remains the
  owner's call.** 501 pytest green in both trees (9 new in
  `tests/test_brain_v2.py`); `docs/BRAIN_LAB.md` carries the
  full card.
- **beta.46 (2026-12-08) — Teacher rules: a scoped tier, literally
  enforced.** Two tiers, kept apart: CORE rules (changeable only
  by the Dean or the Developer, exactly as before) and TEACHER
  rules — owned by one teacher, bound to the classes she teaches,
  stored with their exact words. A teacher or mentor proposes
  (students never) → the DEAN AGENT checks deterministically —
  fairness scan (a rule naming a banned trait never goes live),
  validity, and no conflict with core (a teacher rule may tighten
  a core cap for her classes, never widen it) → on a pass the rule
  is live PROVISIONALLY at once, and the Dean is told at that very
  instant: a card in her home feed naming the teacher, the rule's
  words and the classes, with a retire control; the Rule book
  carries the standing list with retire and promote (promotion
  walks the existing core path as the Dean's own). Retirement
  stops enforcement from that moment; every step is in the proof
  chain. Enforcement is literal: compiled values bind in her
  classes (the pass-mark template is first-class — "every student
  must score 75% to pass" moves the below-line counts, the course
  state words, the failing watcher sweep and the checking
  reports' pass/fail for HER classes only, judged against her
  75%, with the rule cited word-for-word), and every live rule's
  exact text rides into the AI checking instructions for her
  classes and is cited verbatim in the reports. The front door is
  an in-chat RULE CARD: a teacher saying "add a rule" in the
  conversation gets the card inline — write → see what ZeroTape
  understood ("Pass mark for your classes: 75%", with the typo
  near-match beside it) → confirm → the check runs and the
  receipt lands in the same thread. 492 pytest green in both
  trees (17 new in `tests/test_beta46.py`); the card flow, the
  Dean's notice and the moved counts framed on demo-class data
  (`.shotwork/beta46/`).
- **beta.45 (2026-12-08) — Every seat sees only its own world.**
  The owner's clarification: a teacher viewing the console sees
  her own classes, not other teachers' courses; a student sees
  their own class's courses. The scoping is shaped on the BACKEND,
  per seat — another class's data is never in the seat's payload
  at all: `/modules`, `/deadlines`, `/contracts` (list and single),
  `/students`, `/students/at-risk`, `/misconceptions` are all
  filtered to the seat's world (the same `world_modules` truth the
  briefing already used), and the record answers in `ask.py`
  (course status, falling behind) answer from the seat's world —
  a teacher naming another teacher's course gets the honest
  not-your-course answer, never the data. On top of the scoping,
  each home is now shaped around its seat's real day: the teacher
  leads with her classes, her check-work queue and her students
  below the line; the mentor leads with her class (mentees at
  risk, class deadlines and clashes), then the courses she
  teaches; the Dean's Assistant leads with her office (work,
  meetings, the week's deadlines); the student's home stays
  personal; the Dean's approved composition is unchanged — it is
  the reference the others are differentiated away from. On the
  demo class: Dr Preeti Sharma's console holds SCM only, Dr Priya
  Sadana's holds Python plus her class's whole picture, Aditya's
  holds his class's five courses. 475 pytest green in both trees
  (11 new in `tests/test_beta45.py`); all six seat homes and the
  scoped Courses views framed on demo-class data
  (`.shotwork/beta45/`).
- **beta.44 (2026-12-08) — Assessment checking.** A teacher
  uploads one assessment — the answer key, the marking notes, and
  the class's work as written files, photographed handwritten
  pages (images) or PDFs — and ZeroTape checks it in three passes:
  READ (text directly; images through the AI provider's vision;
  PDFs by a best-effort standard-library text pull — a page that
  cannot be read is recorded as could-not-be-read with the reason,
  its contents never invented), CHECK (deterministic: the class
  set compared against itself with the evidence engine, per-question
  presence findings against the key, word counts), and EVALUATE
  (an independent AI pass per student: per-question findings, a
  SUGGESTED mark with reasoning, the similarity evidence attached).
  The report is advisory — no auto final grades, no copying
  verdict; only the teacher's own confirmation records a final
  mark, in the proof chain, and students see only their own
  confirmed marks. The teacher's approved rules govern the
  checking: new compiler templates (marks per question, late
  deduction per day — applied by code, in the open — marks off for
  missing working, word expectations) and the pass mark ("every
  student must score 75% to pass" is a first-class compiled rule;
  every report is judged against it and cites it in its own
  words). A typo safeguard rides along: a rule sentence that
  matches no template but sits close to one ("extention") comes
  back as a "Did you mean: …?" reading with the suggester's own
  number — nothing enforced from it, and a wrong number is never
  "corrected". With the local provider the deterministic passes
  run and the AI evaluation is labelled as waiting — never
  fabricated. 464 pytest green in both trees (13 new in
  `tests/test_beta44.py`, including the pipeline proven against an
  in-repo provider double; live handwriting reading and live
  evaluation run on the owner's machine with his keys).
- **beta.43.1 (2026-12-03) — Record questions reach the record.**
  The owner asked his Dean home three plain questions on the demo
  class — "Which students are falling behind?", "How is each
  course doing?", "any meetings" — and all three were answered by
  open conversation, labelled "general knowledge — not the
  record", while the record plainly held the answers (the Courses
  page showed SCM seven of thirty under the pass mark). The
  phrasings simply missed the deterministic record intents and
  fell through to the conversation path, which cannot ground
  them; the meetings answer was even padded with the same
  deadline repeated once per student, raw rows and all. Three
  new record intents now own these questions (and their natural
  variants) before the conversation path is ever reached:
  falling behind (per course, the count in words and the students
  by name — a student seat hears about their own standing only),
  course status (the Courses page's own lines: the count in
  words and the tile's state word, worst course first) and
  meetings (the meet record's real state, or the plain
  no-meeting line with nothing padded onto it). Staff
  "what's coming" lines now aggregate deadlines by assignment —
  title, date, how many students — never raw per-student rows.
  The same pass swept the backend "/100" remainder beta.43 had
  flagged: the conversation status line, the mail letters and
  the report-card rationale now count students in words too.
  Honest "general knowledge" labelling for genuinely general
  questions is unchanged — the fix is the routing, not the
  label. Backend only; the frontend is untouched. 451 pytest
  green in both trees (13 new, replaying the owner's exact three
  questions on the demo class).
- **beta.43 (2026-12-03) — The fix pass: the glass console
  restored, the "/100" scores purged, one stylesheet leak sealed.**
  The owner live-ran beta.42 and reported real defects; this build
  fixes them and nothing else. (1) **One leak, three symptoms:**
  the landing redesign's stylesheet was imported into the app
  bundle, and its bare element rules (`footer` background and
  padding) and its `.block` class — the chain-card class of its
  Proof section, colliding with Tailwind's `block` utility —
  rendered the console footer as a huge black slab, wrapped every
  course-tile line and job-row marker in a bordered box, and
  inflated the Jobs status dots into grey blobs. The redesign is
  now a lazy chunk: its CSS loads only on the website, never in
  the app (the production build emits it as its own asset), and
  the chain class is renamed `.chain-block` at its source so the
  collision cannot recur in any document. (2) **Counts in words,
  everywhere:** the Courses tiles printed the fail rate as a big
  number over "/ 100" (the beta.37 defect, never swept from the
  tiles) and captioned every tile "Below the line" — even the
  ones keeping up. The tiles now say it in words from the real
  record ("Seven of thirty students are under the pass mark"),
  with one honest state word; the single-course page's hero stat
  and bar captions, the deadline weight line and the rule book's
  failing-line sentence ("more than one in five students") follow
  the same law. (3) **The More page's legacy rows are retired:**
  "Tasks" (the standalone board the jobs mechanism replaced),
  "Check work" (the evidence page framed as a checking queue —
  the page itself stays, reached from the pair cards at home and
  in the conversation, and the conversation's own link to it is
  renamed "Look at the pair") and "All decisions" (a second door
  to a navigation-pill stop). Jobs is the one work surface again.
  (4) One machinery line in "What ZeroTape does for you" now
  speaks the approved way: "It catches an unfair idea and fixes
  it before anything goes ahead." (5) **His landing's own audit
  findings, fixed the same day:** its section-heading reveals
  could come to rest 44px low, striking through the line under
  each heading — the motion setup now lives in one GSAP context
  the cleanup reverts, and every one-shot reveal hands its
  properties back when it lands; the page could also scroll
  sideways (tilted marquee bands, scene-wipe overlays parked
  off-canvas) — the page column now clips horizontal bleed; the
  footer badge read beta.39 and now reads beta.43. **The split, owner's final word
  (2026-12-03): the website and the login are Pranjay's; the
  console is ours** — the glass console restored to the approved
  beta.36/38 standard is the final console work; the
  Pranjay-concept console rebuild is cancelled, and our original
  landing stays in the tree unmounted. The Experience pass is
  held by the owner's order for a follow-up — `src/experience/`
  is byte-untouched in this build. Verified in the running app on
  the demo class and a fresh default seed: every seat, every page
  from More, light and dark, before/after frames in
  `.shotwork/fix43/`; no page errors; production build green in
  both trees. Backend untouched.
- **beta.42 (2026-12-03) — The Experience door is restored on
  the redesigned landing.** The owner reported the Experience
  page missing from the website. It was never deleted:
  `frontend/src/experience/Experience.jsx` still exists and
  `App.jsx` still routes to it — but the landing redesign
  accepted no `onExperience` and carried no entry point, so the
  page was unreachable, missing in practice exactly as reported.
  The redesign's `Landing` now takes `onExperience` and offers
  two doors, both in the redesign's own language (its tokens,
  its `landing.css`, right in Night and Day): a top-bar nav
  entry "Experience ↗" styled like his other nav items with an
  amber accent (no scrollspy marker — it is a door, not a
  section), and a closing band after the FAQ
  (`landing-redesign/components/ExperienceBand.jsx`) — a
  gold-washed, ruled band carrying the old band's invitation,
  "Don't read about it. Scroll through it.", and one gold
  button — standing where the old landing's Experience band
  stood, the last word before the finale. The hero keeps its
  two existing buttons; a third would crowd it. Seating a
  seventh entry in the centred nav took a small tightening of
  the nav's own spacing (link padding 12px → 9px, gaps to
  match) — measured in the running app, the un-tightened bar
  overlapped the brand tag by some 17px at wide widths; it now
  clears it on both sides. The Experience
  page itself, the restored ring, the login, the console and
  the backend are untouched. Verified in the running app: the
  landing in Night shows both entries, the band's button opens
  the Experience's opening view, and its back path returns to
  the landing — no page errors (frames in `.shotwork/exp42/`);
  production build green in both trees.
- **beta.41 (2026-12-03) — The landing's logo is our original
  ring again.** The landing redesign's top bar drew its brand
  mark as a plain thin circle with one small green arc — a
  generic mark, not ZeroTape's. On the owner's word ("logo change
  to our original, it's wrong here") the mark is now the 3C Slide
  Broken Ring: the four official segment paths (viewBox 240,
  outer radius 101, inner 63, the accent segment sitting proud at
  the upper right), verbatim from the identity asset — the same
  geometry `landing/RingMark.jsx` draws. The main segments ride
  the top bar's own ink colour, so they are ink on the Day theme
  and paper on Night; the accent segment is the signature green
  by day and the identity lime by night (the `logo.svg`
  colourway), set by two rules in `landing.css`. Layout, sizing,
  the wordmark, the hero badge and everything else on the landing
  are untouched, as are the login, the console and the backend.
  Verified in the running app: top-bar close-ups in both themes
  show the segmented ring legible and correct, and one full
  click-through — landing (Night) → ENTER THE CONSOLE → the
  sign-in → seat picker → Dean → the glass console home — ran
  with no page errors (frames in `.shotwork/logo41/`); production
  build green in both trees.
- **beta.40 (2026-12-02) — The door keeps Pranjay's login and
  lands in the glass console.** Pranjay's six commits (a landing
  redesign, his six-seat console and its sign-in, merged and wired
  to the live backend) put his console behind the app door. The
  owner reviewed it and decided: the login page is good and stays;
  the console remains the approved glass console, not his. So the
  door now runs his login — screens, Google/email flow, seat
  picker, untouched — and ENTER hands over to `ConsoleRoot`, the
  glass console exactly as beta.39 left it, opening on the seat
  picked at his login (written to the console's own seat store
  first). The handover reloads the page on purpose: his login's
  stylesheet styles bare header/h1 elements and the console's
  shell is built from the same elements, so the two can never
  share one document without deforming each other; each stands
  alone, as shipped. His console code stays in the tree,
  unmounted at the door; his landing redesign is untouched.
  Verified in the running app: his login → his seat picker →
  the glass Dean and Student homes, element-for-element the
  approved composition (frames in `.shotwork/rewire/`); the
  website still renders his redesigned landing; production
  build green in both trees; backend untouched.
- **beta.39 (2026-11-30) — Two front doors: the website and the
  app are separate pages.** On the owner's word ("we must separate
  the website and actual zerotape app — clicking on zerotape opens
  as standalone, another tab app of zerotape"), the one-page build
  became a two-entry build over the same source: the website
  (landing + Experience, Direction C, content unchanged) and the
  app (its own page, its own title, the ring favicon, booting
  straight into the sign-in and the glass console). Every Enter
  button on the website — hero, proof, top bar, footer, and the
  Experience's two — is now a real link to the app's address with
  `target="_blank"` and `rel="noopener noreferrer"`, so the app
  opens in a new tab and the website stays where it was. Inside
  the app nothing points back into website pages; the one way
  back is the More menu's "Back to the website", which leaves for
  the website's own address. One `package.json`, one dev command:
  `npm run dev` serves both doors (website at localhost:5173, app
  at localhost:5173/app); the production build emits both pages.
  The two addresses are build-time values (`VITE_APP_URL` /
  `VITE_WEBSITE_URL`, defaults `/app/` and `/`) so a deploy can
  give the app a name of its own — the Oracle shape does, and
  `ZT_CONSOLE_URL` now points at the app, so a person lands in
  the app after signing in. Verified in the real build: clicking
  Enter on the running website opened the app in a new tab while
  the website tab stayed put (frames in `.shotwork/split39/`);
  backend untouched, 438 pytest green.
- **beta.38 (2026-11-30) — The jobs mechanism: nobody checks
  work, jobs are per-seat, and every button proves itself.** The
  owner's live-test verdict on the old page: "why a dean checks
  work? why are cross platform console jobs and all is literally
  same? also these buttons in jobs are unclear what they do and
  literally do nothing." Three changes. **The check is gone:**
  tasks no longer end in "done — needs a check" / "done and
  checked"; a task is open, in progress, or done, with a stuck
  flag and a cancelled state, and approval lives where it always
  belonged — at the front, when work is assigned. Existing
  databases migrate honestly (waiting-for-approval and
  needs-a-check become open in the holder's hands, done-and-
  checked becomes done) with one proof-chain entry naming the
  counts. **Jobs is per-seat:** the page shows the seat's own
  jobs — spine jobs plus the tasks they hold or asked for — in
  Needs you / Waiting / Done; the shared department board is
  replaced, and the Dean alone gets one oversight section,
  "Across your department": every open job with its holder's
  NAME, how long it has waited, stuck ones first, and exactly
  one action, Remind — which writes to the proof chain and
  lands in the holder's home (a meeting ask rides the spine's
  own follow-up; a task rides the briefing line, which the home
  feed now always makes room for). **Buttons that say and
  prove:** Start / Mark done / I am stuck (one button with one
  short reason line, replacing "Mark blocked" and "Send up for
  help"), Cancel only on jobs you asked for, a quiet line on
  every row saying what a press will do and who hears about it,
  and the row moves groups when it lands. "Plan it", the dead
  buttons and the "+ New task" form are gone — work is created
  by asking ZeroTape. A priority label now appears only when
  the record makes a job urgent (due within 48 hours, waiting
  past 48 hours, or escalated). The page is titled "Jobs", as
  the navigation always said.
- **Checks:** 438 pytest green in both trees (13 new in
  `tests/test_beta38.py`, including the regression sweep that
  no task payload or Jobs string carries a check state);
  frontend build green in both trees; and click-proof in the
  real running app on the demo class — a teacher pressed
  Start, Mark done and I am stuck with a reason, the Dean
  pressed Remind, and each press was verified in the frames
  and in the record (frames in `.shotwork/jobs38/`).
- **beta.37 (2026-11-27) — D2L folds in, and the card headline
  learns to count.** The D2L (Brightspace) connection built
  earlier in the day ships: each person connects their OWN D2L
  account (sign-in happens on D2L's own page; ZeroTape never
  sees the password), and a sync brings across their courses,
  the assignment folders' deadlines, the submissions (readable
  ones flow into the evidence engine) and the marks (which the
  watchers read) — only ever what D2L already lets that person
  see, so the York space's ZeroTape is assembled from York
  people's connections and the other partnership spaces stay
  invisible. Read-first: nothing is graded by a machine and
  nothing is sent back to D2L. A CSV bridge reads D2L's own
  gradebook export into the same marks record while the
  institution's app registration is pending — the one gate no
  code can open; the full account is in `docs/D2L.md`. The
  Connect D2L panel now stands in Department Setup and on the
  person's own page ("What ZeroTape does for you"). And the
  headline fix: the Dean's needs-you card said "23 out of 100
  students are failing it" — a percentage dressed as a count —
  while the status panel above it already spoke in real counts.
  Every home composer now speaks the panel's voice (the
  check-in proposal, the briefing recommendation and check, the
  demo proposal reason, the console's alert sentence): "SCM
  (Source Code Management) is past its failing line — seven of
  thirty students are under the pass mark", pinned by a
  regression sweep that fails if any home or briefing sentence
  says "out of 100". 425 pytest green in both trees (6 new),
  frontend build green in both trees, routes recounted from
  the running app.
- **beta.36 (2026-11-27) — The homes, rebuilt to the approved
  mock's composition.** beta.35 matched the approved glass
  mock's colours; the owner's live-test catch was that the
  homes did not match its COMPOSITION. They do now, element for
  element: the top bar is the ring and "ZeroTape", the seat
  switch, and one quiet dark-mode icon — nothing else; the
  greeting carries the person's first name with one quiet day
  line under it; the three-number status strip is gone, replaced
  by ONE status sentence in a glass panel with the lime dot,
  built from real counts in words (students under the pass mark
  out of the class size — never a score); Needs you is a plain
  heading over large calm cards — a bold headline, one quiet
  line stating ZeroTape's move, ONE white pill button at the
  bottom right — at most three, the rest named in one quiet
  line with a way through; What's happening carries up to three
  one-line entries; the chat thread no longer lives on the home
  — the conversation is its own view inside the same shell,
  reached from the composer (whose words arrive as the first
  message) or a card, with Home as the way back, and every ask
  stands there in full; the student's "I am" row left the home
  for their Courses page; the navigation pill carries no badge;
  and the whole composition sits in the mock's centred 920px
  column with its vertical rhythm. Nothing the old home surfaced
  is lost — every action still runs, in the cards, the
  conversation, or the Jobs and Decisions pages. 407 pytest
  green, frontend build green in both trees, frames checked
  from the real app on the demo class.
- **beta.35 (2026-11-27) — The glass console.** The console is
  rebuilt in the minimalist glass language the owner approved
  from a mock the same day: a warm off-white gradient ground,
  frosted glass panels with soft warm shadows, ink text, and
  the brand lime spent in exactly three places — the ring's
  accent segment, the active stop of the one navigation pill
  (Home · Decisions · Courses · Jobs), and the status line's
  dot. Homes carry at most three asks and three finished lines,
  with the rest named and one tap away; the conversation bar is
  a glass pill with a measured clear space beneath every page's
  last line; the dark-mode toggle speaks the same glass at
  night; and the sign-in, claim, key and consent screens from
  beta.34 arrive in the same language, so there is one console
  with one look. Nothing about what ZeroTape does changed —
  407 pytest green in both trees, frontend build green in both
  trees, frames checked from the real app on the demo class.
- **beta.34 (2026-11-27) — The real ecosystem: sign-in, keys,
  and the free road live.** ZeroTape now knows who is at the
  door. **Google sign-in** (a signed session; a test double of
  Google's own pages proves the whole flow in the test suite,
  so no Google credential exists anywhere in this build) stands
  in front of the console when switched on — and stays off by
  default, so the demo doors are untouched. The main door is a
  **claim**: a signed-in person names their part and their class
  or department; an exact name match on the roster or staff list
  confirms it on the spot, anything else becomes one question
  for the person who can confirm it (the class mentor, the
  Dean, or the Developer), and the **key is mailed to the
  sign-in Gmail** — the address-book law made real. Keys are
  single-use and hashed at rest; the Dean issues, pauses,
  resumes, retires and upgrades them from her setup screen; the
  Developer makes the first Dean key from the Developer setup
  panel. **Consent is asked once** — email, text messages, and
  calls for staff only; the server itself refuses calls for
  students — and the answer feeds the mail tray's gates. With
  sign-in on, the session is the only identity: worlds are
  hard-isolated, proven by tests. And the road live is **free**:
  `docs/DEPLOY.md` walks the owner through Oracle Cloud Always
  Free (the decided path) with a setup script that does the
  technical work; the Render shapes are an appendix. 407 pytest
  green in both trees, frontend build green in both trees.
- **beta.33 (2026-11-27) — The fix round and the always-on
  engine.** Two builds in one. **The fix round** — the owner's
  three live-test catches from beta.32: the footer line can no
  longer read through the floating tab bar while scrolling
  (near-opaque scroll-up mask, footer spacing re-measured on
  route change, resize and fonts-ready; the footer rests clear
  of the dock and fades while scrolled up); a question about a
  meeting is answered from the meeting record itself — who it
  is waiting on, since when, what happens next — and when no
  meeting exists the answer says so plainly, never decision
  counts; the Decisions tab is rebuilt as live work first
  (Being fixed, Needs you, Being worked on, then Settled),
  each row carrying its own facts and its asked date instead
  of one repeated line. **The always-on engine**
  (`services/watchers.py`) — ZeroTape now acts when no one is
  around: an in-process sweep loop (every 15 minutes by
  default, `ZT_WATCHERS` master switch) runs four watchers —
  deadlines closing in on students below the line, a course
  crossing its failing count, two deadlines clashing for one
  class on one day, and jobs waiting too long on a person —
  each acting only through the governed paths that already
  exist (mail through the tray with its quiet hours, caps and
  opt-outs; needs-you rows on the task list; the meeting
  nudge path), each firing written into the proof chain, and
  a dedupe ledger claimed before the action so the same gap
  never fires twice. The watched numbers live in settings the
  Dean can change. Honest limit: it acts while the backend
  runs; round-the-clock watching arrives with hosting.
  388 pytest green in both trees, frontend build green in
  both trees.
- **beta.32 (2026-11-25) — The fixing pass, the Brain Lab, and
  the demo class.** Three builds in one: **the fixing pass** —
  machinery gibberish swept from every user view behind a
  permanent guard test; a caught case reads "We're fixing this",
  backed by a real rework that re-runs the negotiation; one plain
  status language everywhere (Needs you / Waiting / Done); a
  routine profile computed from the person's own record (a thin
  record claims nothing); and the assignment loop — ZeroTape
  proposes the work, the authority confirms, the job rides the
  spine, the assigner gets the callback. **The RL Brain Lab**
  (`docs/BRAIN_LAB.md`) — a small learned policy with its own
  weights, trained only in the digital twin on synthetic
  episodes, proposing in shadow and never acting: on the shipped
  Report Card it resolves 17.24 jobs per episode against the
  rules baseline's 17.08, with a quarter of the escalations and
  fairness slices even by course and by role; promotion is gated
  on the owner's review, never automatic. **The demo class** —
  the owner's York-batch Semester 1 as generated demo data
  (`ZT_DATASET=demo-class`): 30 students, five subjects, his own
  seat first under his own name and roll number, Dean Harpreet
  Kaur's department, the twin reshaped to the class and
  retrained. 366 pytest green in both trees, frontend build
  green in both trees.
- **beta.31 (2026-11-15) — Brain training: the reels reference,
  trained into the brain.** The owner sent four reference reels of
  agent behaviour and ordered the complete reference extracted and
  the brain further trained on it (`docs/AGENT_REFERENCE.md` —
  four reels, eleven behaviours). The brain gains: **the
  while-you-were-away briefing** — a deterministic turn in the
  home story, composed only from recorded state changes since
  the home's last-seen point, numbers first, silent when nothing
  changed, never claiming work the record does not show
  (`GET /briefing`, `services/briefing.py`); **one recommendation
  line** — the briefing, and only the briefing, may end with at
  most one "What I would do next: …" line, chosen by a fixed
  priority from the record, advisory words only, never executed;
  **the triage intent** — "what needs me / what's waiting / what
  is in my inbox / what have you got for me" answered in the
  shared Ask router, counts first, only what needs this caller,
  role-scoped, and never claiming to read the person's email
  inbox (it is ZeroTape's own needs-you world); **the check
  intent** — "is everything okay / anything wrong / check
  everything" runs a real sweep of the caller's visible world
  (courses against their failing lines, deadline clashes,
  meeting asks waiting, work due within three days), problems
  first, the all-clear naming what was checked and the next
  thing coming; and **the conversation voice rules** — report
  work numbers-first, show the actual thing rather than
  describing it, keep it brief and human (the identity law,
  promise discipline, grounding and deflection nets untouched).
  No timers, no watcher auto-actions, no voice, no new pages or
  tabs. 16 new tests (`tests/test_brain_reference.py`); 324
  pytest green in both trees, frontend build green in both
  trees.
- **beta.30 (2026-11-13) — Meets: your ZeroTape books the meeting.**
  The first proof of the owner's end-to-end ownership standard: a
  person gives a job once and their own ZeroTape owns it — agent to
  agent — until it is done or honestly blocked, then reports back
  with the result. A meeting request in the Centre ("virtual meet
  with the DSA mentor today afternoon", any person — by course, by
  role, or by name) no longer parks an ask on a task list: on the
  yes it becomes a real meet request, a record of its own
  (`meet_requests`), standing WAITING in the OTHER person's own
  home. Their ZeroTape shows it as a needs-you ask — who wants to
  meet, what about, when (the owner's words kept beside a day
  bucket: a day plus a part of the day) — with tap answers: Yes,
  Another time, or No, and a clash note from their own world when
  the slot collides (a meet already booked in that bucket, or work
  due that day in a course they teach or mentor — advice only, the
  answer stays theirs). "Another time" carries their own words
  back as a counter-offer; the asker can book it at the new time or
  close it; at most two offers travel in total, then the flow says
  plainly it needs a fresh ask. The meet is job-type #1 on the
  generic job spine (`docs/JOB_SPINE.md`): every meet is mirrored
  in an `agent_jobs` envelope (owner, counterpart, status,
  history), because any instruction — a mail, a call, chasing a
  reply, getting a decision — is a job on the same spine, not a
  new feature. Typed replies bind too: a bare yes
  or no in the target's thread answers the waiting ask, a short
  time-offer ("evening works") counters it. Booked meets live on
  both people's Jobs list — one list on the Tasks page for every
  job kind, grouped Needs you / Waiting / Done (no new tab, no
  new page: capability grows, interface shrinks) — with the
  receipt in the proof chain; every move
  (created, answered, countered, booked, declined, closed, nudged)
  is written to the hash chain. The callback is the standard made
  visible: when the other side answers, the asker's home hears it
  in a new story turn ("Booked — …", "… offered evening instead —
  your call.", "… said no"), once per state change. Status
  questions ("booked or no?", "the DSA meet I asked for") read meet
  state first and answer the truth; while a meet is still waiting,
  the answer offers a gentle nudge as a confirmable proposal — a
  follow-up lands on the target's task list, at most twice, and the
  chase happens when the owner asks: there is no background loop
  and nobody pretends there is. A meet is a request, never an
  order — the target's answer is final; any person in the record
  can be asked, students included (in-system only); a pair's meets
  are visible to that pair alone. Mentor and Teacher behave
  identically on both sides. The beta.29.2 thread-memory tests
  that pinned the old ask-stand-in were updated to the real flow
  (same spirit: no fake promises, a yes binds to something real);
  17 new lifecycle tests in `tests/test_meets.py`; 308 pytest
  green in both trees, frontend build green in both trees. This
  push carries beta.29.2 and beta.30 together, on the owner's
  sequencing word.
- **Console (beta.21): the conversation console.** The panel dashboards
  are replaced: every role's home is now a conversation with ZeroTape,
  in the same Ink & Signal finish as the front door. A hero opens each
  home — the ring mark with its orbiting triangle, the wordmark large,
  and one live status sentence composed from the real record — then
  "What ZeroTape did" (finished work as sentences, each with its
  receipt), then everything that needs the person, asked in sentences
  with the real action wired in (a Dean's-direction case is answered
  right in the thread; a suggested rule is approved or refused with a
  reason; a drafted lesson is approved before it can reach a student),
  then the ongoing thread with the composer wired to Ask ZeroTape
  (fixed intents plus the role-scoped free-form answers of beta.18).
  There is no sidebar: a slim top bar carries the mark, the live state
  and whose eyes you are looking through, and the deep surfaces —
  Decisions and receipts, Courses and one designed page per course,
  the Rule book, Challenges and directions, Check work, the receipt
  checker, each role's desk, the Controller and the live stream — open
  as pages from the conversation. The Developer keeps the Controller
  as their home; all density still lives there only. The brain is
  unchanged: 148 pytest tests, all passing.
- **Truth fix + Department Setup (beta.22, 2026-11-07).** The owner
  live-tested beta.21, caught Ask ZeroTape sending a teacher to an
  invented screen and to the Dean's Assistant for a deadline — the
  teacher's own job — and set out the real university model; a full
  truth-check followed (`SYSTEM_TRUTH_AND_SETUP.md`: role truth table
  + contradiction register), the owner signed the model, and this
  release clears the register. **Deadlines are real:** a teacher or
  mentor sets and moves deadlines on the course page (audit-chained),
  and an approved extension now moves the student's actual deadline
  row. **The Dean's Assistant is office-only:** out of the academic
  decision queue, the default voter set and the final human call; its
  home is the Dean's office work; a Dean's direction can no longer
  name it as a case's approver; unsettled cases name their real owner
  (the subject's teacher, then the Dean). **The Dean agent no longer
  rubber-stamps** — it votes only on its own department-level signal,
  inside the limits. **Ask tells the truth:** the role truth table is
  grounded fact in both context packs, who-does-what questions are
  answered deterministically from the table, and the redirect wording
  that manufactured the bad answer is deleted. **Final warnings** are
  a teacher's own words on a student's record — audit-chained,
  student-visible, never an auto-punishment. **Department Setup v1:**
  departments, classes, people and per-department limits as real data;
  the seeded world is Department 1, "Centre for Global Education —
  Computer Science", and the Dean sets their department up on a new
  console page; a teacher's own-subject extra-days rule inside the
  department ceiling is live at once. The console shell is now a fixed
  app frame — top bar and composer stay put, one scroll region per
  view, pages open in place, the conversation restores its place.
  172 pytest tests, all passing.
- **Ask becomes the Centre (beta.23, 2026-11-07).** The owner's word:
  "ask is not only ask now, its the centre, it must be able to do
  everything on its own as well be like actual human, about everything
  literally everything." The composer in every role home is now the
  command centre of the whole product (`POST /centre`; `/ask` lives on
  inside it as the question capability). A person talks in plain
  words — questions AND orders — and one pipeline runs for everything:
  understand → resolve → authorise → (confirm) → execute → narrate.
  Understanding is a deterministic grammar first (course codes,
  student ids, dates and numbers slotted with no AI key at all); when
  a provider key exists, an LLM interpretation pass may propose an
  action, but the proposal walks the same slot validation, the same
  truth-table authority checks and the same confirm step — language
  stays advisory, exactly as B8 demands. References resolve from the
  thread's visible items plus the record; more than one candidate
  means a clarify turn with tap options, never a guess. Consequential
  acts (moving a deadline, recording a warning, issuing a directive,
  changing a department limit, deciding a case or a rule) execute
  NOTHING until the person taps "Yes, do it", and the yes is
  re-validated server-side. Execution calls the same services and
  endpoint functions the buttons call, and the spoken instruction
  itself is written into the hash-chained proof log as a
  `centre_command` — the command is part of the proof. The action set:
  deadlines set/moved, notes/warnings/final warnings, extension asks,
  paused-case answers and final calls, rules suggested and decided,
  Dean's directives issued and retired, challenges, courses added and
  renamed, department limits, tasks created and finished, evidence
  state read in words, feedback marked read — each scoped to the
  speaker's role, with out-of-authority orders refused in human words
  that name whose call it is and the real path. The thread persists
  per role in the browser. Same release: the words "teaching
  assistant" replace the rejected coined term everywhere a user
  reads, in both trees. 203 pytest tests, all passing.
- **The app shell + the logo order (beta.24, 2026-11-08).** The bundle
  release: beta.22's truth fix, beta.23's Centre, and now the console
  rebuilt into the app shell the owner approved from the V4 mock
  ("good to go"). The frame never scrolls as a page: a slim top bar
  (the rotating ring, the wordmark, the live state, whose eyes, the
  role switcher), ONE scroll region, and a pinned dock — the Centre
  composer on the home, over a tab bar: **ZeroTape · Decisions ·
  Courses · More**, the Decisions tab badged with the role's real
  needs-you count. The big hero is gone; the home opens with a live
  status row (the worst course's failing count against its limit
  line, how much is waiting on people, how much was finished today —
  every number from the real record), then what ZeroTape did in one
  line each, then the greeting inside the thread, then needs-you as
  one bold headline + tap answers with the story folded behind a tap.
  Decisions is a sheet: needs-a-person cards first (the Dean's words
  as a designed quote moment; paused cases, waiting rules and final
  calls all answered in place), then one-line settled rows with the
  full record folded inside. Courses is tiles — teacher and mentor
  from the department setup, the state as a number with its meter,
  one summary line, the waiting facts as chips — each opening the
  course's own page as a sheet. More is the grouped drawer (the
  record / the work / the department / the system / you) over the
  same role desks. Typography: chrome and titles are Space Grotesk;
  Fraunces survives only as data (status numerals, course codes) and
  the Dean's-quote moment. Motion is the approved minimalist system:
  fades with a breath of rise, count-up numerals, filling meters,
  sheets settling, press feedback — and the ring. **The logo order,
  same day: the orbiting triangle is removed from the logo
  everywhere** (identity asset, website hero, console marks, the
  design mock) **and the 3C ring itself rotates slowly wherever the
  mark is alive**; the red "." after ZeroTape on the website stays —
  red now lives only there. Backend untouched; 203 pytest tests, all
  passing; frontend build green. Shipped to GitHub 2026-11-08 as the
  beta.22 + beta.23 + beta.24 bundle (commit `9610192`).
- **ZeroTape can talk — and can be asked for anything (beta.25,
  2026-11-08).** Live-testing beta.24, the owner set the law: "the
  system must be casual, able to talk normally and all as well, while
  keeping its core as prime goal — this needs to be a full blown ai,"
  and widened it minutes later: the Centre must be able to do
  everything, "literally everything, not only constrained to what I
  say." The bug behind both: the grounding guard built to stop
  invented RECORD facts had been scoped to everything, so the adviser
  pack-refused greetings ("wassup" answered with a formal dump of the
  whole record) and general questions ("The data pack does not
  contain any information about programming languages…"). beta.25
  scopes the law. The Centre now classifies every message — record
  question / governed command / casual-social / general knowledge /
  mixed — and routes each kind to its own path. Casual talk gets a
  warm, brief reply in ZeroTape's voice with at most one light
  pointer line (a deterministic set covers common greetings with no
  AI key at all). General questions are answered by the AI adviser
  from its own knowledge and labelled "general knowledge — not the
  record"; with no key, an honest short line says the AI connection
  is off and what still works — the pack-refusal wording is banned,
  and tests pin its absence. Record questions and commands keep the
  exact governed paths — authority, confirms, grounding, audit —
  untouched, and the adviser's prompts now state the scoped law:
  record facts only from the pack, never invented; general knowledge
  answered freely; never dress one as the other. Status questions
  answer from the record as a short human summary, never a pack
  dump. And a request matching nothing governed is never refused
  flat — the fall-through ladder answers it, does it through a
  governed action if one truly fits, makes it in the thread (drafts,
  plans, summaries — words are always allowed), asks a person inside
  the system (a new governed action: "ask the dean about the coming
  planner" drafts the question, confirms, and lands it as a real
  task on that role's list, audit-chained, with the honest line that
  real email arrives in version 3; asked by the Dean about the Dean,
  the Centre notices, answers from what the record holds about what
  is coming, and offers the ask to the Dean's Assistant), or says
  plainly which piece is not built yet — email, texts and calls,
  PDF reading — and does the closest real thing instead. 223 pytest
  tests, all passing in both trees; frontend build green. NOT
  pushed: frames first, on the owner's word as usual.
- **ZeroTape writes to people — the mail layer (beta.26, 2026-11-08).**
  The owner's order the same evening ("do the stuff of email now")
  builds the Communication Layer's mail engine, local first
  (`backend/app/services/mail.py`, design in
  `docs/COMMUNICATION_LAYER.md`). Mailboxes belong to person keys —
  `student:<id>` and `person:<people id>` — the system's own person
  ids, so a future login binds to the same key and the mailbox does
  not move. Before anything is written, a context pack is assembled
  per person (who they are, their point of view, what is pending
  with them, past decisions about them, this thread's history), and
  the writer composes from it under the scoped-grounding law: facts
  fixed from the record, words new for every person, never one
  template blasted to all; with no AI key, an honest set of
  hand-written variants does the writing and the message record
  says which one wrote it. ZeroTape always says it is ZeroTape.
  **Initiators** start conversations when the system sees something:
  a course crossing its failing line writes personally to its
  teacher and supportively to the students slipping; a settled
  decision writes to the people it touches; a deadline inside three
  days reminds the student; an evidence pair crossing its line
  writes to the teachers — evidence language only, never a verdict.
  Every message waits in an **outbox tray** first: kill switch →
  the person's own opt-out → quiet hours (21:00–08:00 UTC by
  default) → a per-person daily cap (3 initiated messages; replies
  are never capped) — a held message keeps its reason in plain
  words and is retried when the settings change. **Replies are
  two-way:** the person writes back in their mailbox; a yes/no
  settles a waiting Centre confirmation; an action request walks
  the governed Centre path with the replier's real authority (an
  out-of-authority ask is refused in the thread, with the real
  path, and nothing changes); a question is answered from the
  record; a conversational reply is answered in the thread's own
  context. Every send, hold and reply enters the hash chain
  (`mail_sent` / `mail_held` / `mail_received`). Transports: the
  local in-app mailbox, fully working; a Gmail seam — sender
  address + credential reference configurable, sending stays OFF
  and reports honestly — no real mail is sent in this build.
  Console: a Mail page per role (More → Your mail, plus a
  needs-you line on every home when mail waits), student privacy
  pinned at the API (a student cannot open another's thread —
  403), and the tray + switches as real oversight for the Dean,
  the Dean's Assistant and the Controller. 242 pytest tests (19
  new mail pins: initiation on real triggers with per-person
  different texts, each tray check holding with its reason,
  reply round-trips, the governed path and the refusal, privacy,
  the honest Gmail seam, thread memory), all passing in both
  trees; frontend build green. NOT pushed: frames first, on the
  owner's word as usual.
- **Mail runs on real Gmail — the in-app mailbox is gone (beta.27,
  2026-11-08).** The owner rejected beta.26's mailbox the same
  night: "nah bro not this mail, we need it to integrate with
  gmail and send mails there we dont want this, its useless in
  here." The engine stays exactly as built — context packs, the
  fresh writer, the initiators, the tray discipline, the proof
  chain, governed replies — what changes is where mail lives.
  **Gmail is the transport:** sending is real SMTP over TLS to
  Gmail from the ZeroTape account, and replies are read back from
  the same inbox by an IMAP poller (a few minutes by default, plus
  a "check the inbox now" trigger). The account and its App
  Password are configured ONLY through the backend's environment
  (`ZT_MAIL_ADDRESS`, `ZT_MAIL_APP_PASSWORD`, optional
  `ZT_MAIL_SENDER_NAME`) — never in code, never in the repo, never
  in app settings; settings report only whether the password is
  set. Every subject carries its thread reference
  (`[ZT:<thread id>]`) and every message its own Message-ID, so a
  plain Gmail reply lands back on the right thread; inbound mail
  is recorded exactly once (idempotent by Gmail id and
  Message-ID), an unknown sender is chained as ignored and never
  answered, a "stop" reply opts the person out, and the kill
  switch pauses inbound answers too (replies still recorded).
  People and students gain an **email address** on their record
  (Department Setup writes them; the seed writes none) — mail to a
  person with no address waits with the plain reason "No email
  address for this person yet.", and with Gmail unconfigured
  everything waits with "Gmail is not connected yet": nothing
  pretends to be delivered. A **"send all test mail to"** setting
  redirects every outgoing letter to one inbox with the intended
  recipient named at the top, for testing. The in-app mailbox is
  removed (the per-role Mail page, the reply box, the unread
  knock, and beta.26's local transport with them); what remains
  is oversight, labelled as what it is — **"Mail — what ZeroTape
  has sent"**: the tray, the switches, and a read-only thread
  mirror for the Dean, the Dean's Assistant and the Controller.
  247 pytest tests (the mail suite rewritten around a fake-SMTP
  capture and canned raw-email fixtures: the send itself,
  header- and subject-matched replies processed exactly once,
  the governed path by email, the refusal by email, both honest
  holds, the redirect, the kill switch pausing answers), all
  passing in both trees; frontend build green. NOT pushed:
  frames first, on the owner's word as usual.
- **Console (beta.17): seamless by design.** Every real-user view opened with
  one plain status line, then only what needs that person, a plain
  what's-happening feed, and a "what ZeroTape watches for you" strip — all
  density and raw detail lives in the Developer/Controller view only.
  **The human loop is a first-class surface:** any decision can be
  challenged from its card ("Was this decision right?"), a Challenges page
  shows every challenge and the learning notes people can read, and
  teacher-drafted micro-lessons wait at the top of the Teacher/Mentor view
  under "Lessons waiting for your yes". A **Rule book** page compiles the
  university's own rules, and a **Check a receipt** page verifies any
  decision's scan-code receipt in plain words.
- **Plain-language sweep (beta.17):** every user-facing string rewritten in
  the simplest possible English — no short forms or abbreviations (helper
  teachers, never "TAs"), numbers as people speak them ("34 out of 100
  students are failing CS201"), EN + Hindi receipts.
- **Audit-chain race fixed (beta.17):** `audit_append` now assigns chain
  numbers atomically, so simultaneous writes can no longer collide —
  pinned by a concurrency test that appends from many threads at once.
- **Ask ZeroTape answers anything (beta.18):** the fixed questions still
  get instant, exact answers straight from the records; any other question
  is worked out by the AI adviser from a **role-scoped pack of the same
  real records** — staff see the whole picture, a student only ever their
  own world (pinned by a privacy test). The adviser may not invent names
  or numbers, says plainly when the records hold no answer, and never
  acts — Ask is read-only. With the adviser off, free questions get an
  honest "the adviser is off" reply, never a made-up one.
- **Evidence intake + review queue repaired (beta.18):** file picking in
  the teacher's Check-work panel now *adds* — pick in several visits,
  drag a set onto the box, or pick a whole folder; nothing is wiped, each
  row can be removed, and a live counter shows how many files are ready.
  The review queue's detail view, decision-saving and headlines were
  repaired: pair counts are now counted when a job is created and stored
  on the record, so a list headline can never again claim "none crossed
  the line" over a flagged pair, and every error speaks plain words
  instead of raw codes.
- **Rules system (beta.19):** any teacher or mentor can suggest a rule in
  their own simple words on the Rule book page — the system shows back
  what it understood, the Dean approves it (or says no, with a reason the
  suggester can read), and only then does it go live: approved limits
  merge into the same live policy the negotiations obey and contracts
  cite. The Dean's own rules go live at once. Words that cannot become a
  numbered limit travel as honestly-labelled guidance notes — never
  fake-enforced — and students can never suggest rules. Every step
  (suggest / approve / say no) is written into the hash-chained record.
- **Dean's Directives (beta.20):** when the Dean challenges a decision
  WITH a direction, no checker judges her word — the decision is paused
  at once and the person she names (mentor, teacher or her Assistant)
  answers for that one case: yes, and it rests as decided; no, and that
  case is turned down. It is a case order, not a rule. Later cases with
  the same action follow the direction the same way, with the following
  shown on the card and written into the record, until the Dean retires
  the direction or promotes it into a rule for everyone through the
  beta.19 flow. Everyone else's challenges — and the Dean's own
  challenges without a direction — keep the Courtroom flow, untouched.
- **Communication layer designed (beta.18 docs):** how ZeroTape will talk
  to people — personal, two-way, initiated by the system when it sees
  something — is written up in `docs/COMMUNICATION_LAYER.md`; the channel
  rule now reads students = email + text (never calls), staff = email +
  text + call (`docs/CALLING_PLAN.md`).

## Quickstart (macOS)

```bash
git clone https://github.com/aditya011-dev/ZeroTape.git
cd ZeroTape/backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp ../.env.example .env      # then edit .env: ZT_AI_PROVIDER=groq (default) + your ZT_LLM_API_KEY
uvicorn app.main:app --port 8000
# API docs / control panel: http://localhost:8000/docs
```

No key handy? Set `ZT_AI_PROVIDER=local` in `.env` — the system runs fully
offline on the deterministic provider (₹0, identical negotiation outcomes).

CLI demos (from `backend/`, no server needed):

```bash
python3 run_demo.py          # all 5 demo scenarios end-to-end
python3 run_shield.py        # Paraphrase Shield battery (add --local to force offline)
python3 run_report_card.py   # Brain Report Card benchmark
python3 -m pytest -q         # 67 passed
```

Auth locally: header `X-ZT-Role: student|teacher|mentor|assistant|dean|developer`
(no header = developer; local-demo convenience only — real auth is Part 3).

## Providers

- **Groq (`openai/gpt-oss-120b`)** — the live primary. **Advisory only,
  permanently:** its sole negotiation power is adding a Fairness Firewall veto
  via the Auditor; it never votes, approves or counters. Any live-provider
  failure falls back to the local deterministic provider (logged, never crashes).
- **Gemini — optional Second Referee:** set `ZT_GEMINI_API_KEY` +
  `ZT_SECOND_REFEREE=gemini` in `.env` and an independent Gemini review runs
  alongside Groq's; either referee can trigger the veto, neither can vote.
  (Default model `gemini-3.5-flash-lite`, v1.6.5.)
- **Offline fallback:** `LocalDeterministicProvider` — rules only, always available.
- Also supported behind the same interface: DeepSeek, OpenRouter, Ollama;
  Bedrock stays a disabled stub until Part 3 (production).

## Guardrails (non-negotiable)

1. **Synthetic data only** on free tiers — never real student data.
2. **Students are email-only** — no calls, SMS or WhatsApp to students, ever.
   Staff calling is Part 4 (future v4.0.0, design in `docs/CALLING_PLAN.md`).
3. No automatic final grades, misconduct verdicts or discipline — humans only.
4. Similarity ≠ plagiarism: the Evidence Engine reports separate per-method
   metrics for human review, never one blended score, never a verdict.
5. Every committed action has a contract, votes, a receipt and an audit hash.

## Version map

| Version | What |
|---|---|
| `v1.0.0-ai-core` (tag) | ZeroTape.ai V1 — AI core/backend, Groq live |
| `v1.5.0-backend-complete` | Backend feature-complete (Tier A + B) |
| `v1.6.x-brain-level-up` | Brain measurement + strengthening (latest: v1.6.5) |
| `v2.0.0-frontend` | **v2.0.0-beta.15** — front door (Developers section, B&W cut-out particle portraits, red accents) + Experience (fibre-strand world, rope-built Z, exact logo) + the CONSOLE rebuilt in Ink & Signal with a semantic colour system (lime = good, amber = attention, rose = needs-you, blue = info), plain-words digest reports, Courses management, and Mentor = Teacher parity enforced in the backend (95 tests) — all in `frontend/`, wired to this API |
| `v3.0.0-deploy-ready` | *Future* — production: Postgres, real auth, CI/CD |
| `v4.0.0-calling` | *Future* — staff-only calling, all safeguards passed |

Public launch only when all parts are ready — see `docs/GITHUB_AND_LAUNCH_PLAN.md`.

## Docs

- `docs/FEATURES_BUILT.md` — every feature, endpoint and test, by release pack
- `docs/api-contract.md` — the frozen API contract (frontend builds against this)
- `docs/DEMO_SCRIPT.md` — the 5-minute demo script + backup plan
- `docs/NEXT_STEPS.md` — where things stand and what happens next
- `docs/ROADMAP.md` — build order, research and feature tiers
- `docs/decisions.md` — the decision log (one entry per choice)
- `docs/CALLING_PLAN.md` — Part 4 staff-calling design (not built yet)
- `docs/GITHUB_AND_LAUNCH_PLAN.md` — versioning + public-launch gates

## Team

Aditya Sharma — backend, APIs, AI core · Pranjay Gurung — frontend, graphics, 3-D modelling.
