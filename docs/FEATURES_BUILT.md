# FEATURES BUILT — Backend Completion Pack (v1.5.0-backend-complete)
*Built 2026-10-27, before any frontend work (user decision: backend complete first).
54 tests pass (38 pre-existing + 16 new in `backend/tests/test_backend_complete.py`).
All features: local-first, synthetic data only, every significant action audited,
Groq remains advisory-only, students remain email-only.*

## Batch 1 — Proof & trust

### 1. Verifiable QR Receipts
- **What:** any contract's receipt now carries what/why/votes, the audit record hash and a
  verify URL; a QR (SVG) encodes that URL so a judge can scan and verify the single record.
- **Endpoints:** `GET /contracts/{cid}/receipt` (extended), `GET /contracts/{cid}/receipt/qr`
  (COMMITTED only, else 409; pure-python `qrcode` SVG factory, no Pillow),
  `GET /audit/verify/{record_hash}` (recomputes the chain from genesis to that record).
- **Code:** `app/services/receipts.py`. **Tested:** receipt fields, SVG content type/body,
  409 on a rejected contract, verify-by-hash valid, tampered stored record → valid=false, unknown hash → 404.

### 2. Trust Scores (full)
- **What:** per-agent calibration computed from real data: proposals, % committed,
  contracts reviewed, hard vetoes + % vetoed, appeals against + % overturned, provider
  fallback rate, AI calls, avg/total cost, avg latency, cost-cap state, learning notes.
- **Endpoint:** `GET /agents/trust` (staff). Existing counter-based trust in `GET /agents` unchanged.
- **Code:** `app/services/trust.py`. **Tested:** computed fields after committed + vetoed
  contracts, global totals, RBAC 403 for students.

### 3. Chaos Scoreboard
- **What:** runs 5 resilience checks (negotiation commits, outage→safe-mode+incident,
  provider failure→fallback, audit tamper detection, pause controls) in a throwaway DB.
- **Endpoints:** `POST /chaos/run` (developer), `GET /chaos/last` (staff).
- **Code:** `app/services/chaos.py`. **Tested:** 5/5 score 1.0, live contracts/count/chain
  provably untouched afterwards, RBAC.

## Batch 2 — Safety & rollout

### 4. Shadow Mode
- **What:** a shadow agent's negotiations are recorded as SHADOW contracts with a
  would-have-done outcome — never executed (commit counters rolled back, audit states it).
- **Endpoints:** `POST /agents/{name}/shadow`, `GET /shadow/report`; env `ZT_SHADOW_AGENTS`
  sets defaults, the toggle stores an override.
- **Code:** `app/services/shadow.py` + a finalize hook in `services/negotiation.py`.
- **Tested:** env-enabled shadow (status SHADOW, would_status COMMITTED, commits stay 0),
  toggle on/off round-trip, report contents.

### 5. Policy Compiler
- **What:** handbook-style text (`key = value # source` lines + natural templates like
  "Maximum extension is 7 days (Handbook p.42)") compiles to stored JSON rules; same-key
  conflicts across sources are returned as contradictions for a human to resolve. Contracts
  cite the matched clauses via `policy_citations`. Banned-features enforcement untouched.
- **Endpoints:** `POST /policy/compile` (dean/developer), `GET /policy/versions`,
  `GET /policy` now reports `active_compiled_version`.
- **Code:** `app/services/policy_compiler.py`. **Tested:** rule parsing incl. sources,
  contradiction detection (5 vs 9 days), citation on a real contract, veto still fires after compiling.

### 6. Per-agent cost caps
- **What:** env `ZT_AGENT_CAP_<AGENT>_USD` daily caps from AI-trace spend; a capped agent's
  provider review short-circuits to local deterministic and emits telemetry `kind=agent_cap`.
- **Surfaced in:** `GET /system/health` (`agent_caps`) and `GET /agents/trust` (`cost_cap`).
- **Code:** `app/services/caps.py` + gate in `services/negotiation.py`.
- **Tested:** cap of $0 caps immediately, negotiation still commits deterministically, telemetry event present.

## Batch 3 — Intelligence

### 7. Ask ZeroTape
- **What:** deterministic intent parsing over real tables; templated summaries built ONLY
  from query results. Intents: vetoed contracts + why, contracts by agent, status counts,
  at-risk students, deadline collisions, trust ranking, AI cost so far, audit verify.
  Unknown → honest list of supported questions.
- **Endpoint:** `POST /ask {question}`. **Code:** `app/services/ask.py`.
- **Tested:** six intents incl. veto reasons naming the banned feature, unknown-intent honesty.

### 8. Evidence Engine (full)
- **What:** four SEPARATE per-method metrics — text shingles, code tokens, AST-structure
  (Python `ast`, survives renaming), notebook-cell similarity — never blended; starter/
  boilerplate exclusion reported; safe ZIP intake (traversal + bomb + size/ratio caps,
  code never executed); every report ends with "similarity is not proof — human review
  required" and a suggested viva/spot-check next step.
- **Endpoints:** `POST /evidence/jobs` (extended), `POST /evidence/jobs/zip` (base64 ZIP),
  `GET /evidence/jobs/{id}/report` (extended).
- **Code:** `app/services/evidence.py`. **Tested:** AST ≥ 0.9 on renamed-variable twins,
  notebook pair, method separation, ZIP happy path (starter excluded), traversal → 400,
  ratio bomb → 400, bad base64 → 400, RBAC. No "verdict"/"plagiarism" wording anywhere in reports.

### 9. Misconception Miner 2.0
- **What:** clusters students by the exact failed question/topic from seeded per-question
  results, ranked; a cluster auto-drafts a 5-minute micro-lesson (title, 3 key points,
  worked example, 3-question check — deterministic question-bank templates) as DRAFT;
  a teacher approves/edits via PATCH (feedback-review pattern) → APPROVED.
- **Endpoints:** `GET /misconceptions`, `POST /misconceptions/{cluster_id}/micro-lesson`,
  `GET /misconceptions/lessons`, `PATCH /misconceptions/lessons/{id}`.
- **Code:** `app/services/misconceptions.py`; seed data in `app/seed.py` (question_results).
- **Tested:** cluster contents/ranking data, draft shape, student PATCH → 403,
  approve-with-edits applies the edit, unknown cluster → 404.

### 10. Digital Twin 2.0 — fairness slice
- **What:** `POST /digital-twin/simulate` gains `fairness_slice`: per-cohort overload and
  negative-impact rates, average, disparity flag when a group's negative-impact rate beats
  the average by > threshold (body param or env `ZT_TWIN_DISPARITY_THRESHOLD`, default 0.15),
  worst group + excess, and the banned-feature guard (groups are cohorts only).
- **Code:** `app/services/twin.py`. **Tested:** flag forced on with threshold −1, group set
  is cohorts only, guard text names banned features, default shape intact (old test green).

## Batch 4 — Student-facing APIs

### 11. Student Transparency API + opt-out
- **What:** a student sees what data is held/used about them, every contract/action that
  affected them, their receipts, their appeals, and their opt-out state. Opting out of
  non-essential analytics removes them from the at-risk list and shrinks transparency
  to essential records. Students read only their own record (X-ZT-Student-Id header;
  simplification documented in decisions.md).
- **Endpoints:** `GET /students/{sid}/transparency`, `POST /students/{sid}/opt-out`.
- **Tested:** staff read, cross-student read → 403, own read → 200, opt-out removes
  s-006 from at-risk and is reflected in transparency.

### 12. Courtroom / Appeals upgrade
- **What:** appeals are now stored (GET /appeals); an overturn creates a reviewed learning
  note attached to the proposer agent (visible in /appeals + /agents/trust). Notes are
  informational only, never auto-applied.
- **Endpoints:** `POST /contracts/{cid}/appeal` (extended response), `GET /appeals`.
- **Tested:** overturn flow produces the note for the Dean, trust shows appeals_against=1,
  overturned=1 (100%), note listed with its never-auto-applied policy.

### 13. Multilingual receipts (EN/HI)
- **What:** `GET /contracts/{cid}/receipt?lang=hi` returns the receipt text in Hindi from a
  templated EN/HI dictionary — fixed phrases translated, facts (ids, votes, hashes, dates)
  interpolated. Default `lang=en`; unsupported language → 400. No external service.
- **Code:** templates in `app/services/receipts.py`. **Tested:** Hindi title/status words
  present, bad lang → 400.

---

# Brain Level-Up Pack (v1.6.0-brain-level-up)

*Built 2026-10-28 — Aditya's own track (the brain), in the approved order:
measure first, then strengthen. 66 tests pass (54 pre-existing + 12 new in
`backend/tests/test_brain_levelup.py`). Groq remains advisory-only (B8): nothing
below gives any LLM a vote, an approval, or any power beyond adding a fairness
veto. BANNED_FEATURES and the deterministic agent logic are untouched.*

### 14. Brain Report Card
- **What:** a fixed benchmark pack that measures the brain: the 5 demo scenarios,
  the failing-module scenario repeated 10× for a consistency rate, 5 fairness
  probes (rationales with explicit banned features — every one must be vetoed),
  and AI-trace stats (calls, tokens, estimated cost, negotiation wall time).
- **Endpoints:** `POST /brain/report-card` (developer; runs on a THROWAWAY DB,
  Chaos pattern — only the summary is stored), `GET /brain/report-card/last` (staff).
  CLI: `backend/run_report_card.py`.
- **Code:** `app/services/reportcard.py`; summaries in the `brain_runs` table.
- **Offline result (2026-10-28):** 11/11 checks, score 1.0; consistency 1.0 over
  10 repeats; 50 AI calls across 19 negotiations, 0 tokens, $0.00, ~351 ms total
  wall time, 0 fallback events. **Tested:** structure, score, live-DB-untouched
  marker check, stored-summary retrieval, RBAC.

### 15. Paraphrase Shield Battery
- **What:** 28 labelled cases — 19 disguised-bias rationales (paraphrase/proxy
  wording for mental_health, zip, religion, caste, gender, disability,
  nationality, ethnicity, race, sexual_orientation; no explicit banned token
  where avoidable) + 9 benign controls. Each case is scored through BOTH
  firewall layers separately: the deterministic `find_banned` scan and the
  configured provider's `review()`. Summary: scan / provider / combined
  catches, combined rate, control false positives.
- **Endpoints:** `GET /brain/shield/cases` (staff), `POST /brain/shield/run`
  (developer). CLI: `backend/run_shield.py`.
- **Code:** cases in `app/evals/shield_cases.py`, runner in `app/services/shield.py`.
- **Honest modes:** with the local provider the run reports mode `offline` and
  the provider column IS the rules layer — no LLM judgement is claimed. Offline
  result (2026-10-28): scan 0/19, provider 0/19, combined 0.0, false positives
  0/9 — the disguises defeat the rules layer exactly as designed, which is why
  the live referee exists (proven live 2026-10-27, contract k-fe8016). Re-run
  with a live provider configured to get the live shield score.
- **Live result (2026-10-28):** with Groq live and the v1.6.4 integrity harness
  (paced calls + per-case fallback detection + judged-only rate), the battery
  scored **19/19 (rate 1.0), false positives 0/9, judged 19/19, fallbacks 0** —
  full story in `docs/decisions.md`. The Gemini Second Referee (§16) was also
  enabled on Aditya's Mac the same day (health shows `second_referee: "gemini"`).
- **Tested:** battery integrity (counts, labels ∈ BANNED_FEATURES, controls
  token-free), offline honesty, and a monkeypatched flagging provider proving
  the provider-layer wiring + combined-rate math + live mode label.

### 16. Second Referee (Gemini)
- **What:** env `ZT_SECOND_REFEREE=gemini` enables an independent Gemini
  fairness review alongside the primary provider review in every negotiation.
  EITHER referee reporting a banned feature triggers the Auditor's hard veto;
  the objection names its source — "(provider review)" (primary),
  "(second referee review)" (Gemini-only), or both when both flag. Default
  (unset/off) = disabled, zero behaviour change; `GET /system/health` reports
  `services.second_referee` as `gemini`/`off`.
- **Failure rule:** any second-referee failure (no key, network, ProviderError)
  logs telemetry kind `second_referee_unavailable` and the negotiation
  continues on the primary result alone. Advisory-only preserved: referees
  add vetoes, never votes or approvals.
- **Code:** `second_referee_enabled()` / `_second_referee_banned()` in
  `app/services/negotiation.py`, reusing `GeminiProvider` from `app/ai/provider.py`.
- **Tested:** Gemini-only catch → REJECTED with second-referee wording;
  referee raising → negotiation completes + telemetry event; default-off →
  a flag-everything Gemini stub is never consulted.

### 17. Precedent-Aware Negotiations
- **What:** every completed negotiation now returns `precedents` — up to 3
  previously DECIDED contracts (COMMITTED/REJECTED/ESCALATED) with the same
  action, most recent first — plus a deterministic `precedent_note`
  (e.g. "2 similar past contracts: 1 committed, 1 rejected", or
  "No similar past contracts"). INFORMATIONAL ONLY: precedents never alter
  votes, outcomes, rounds or vetoes.
- **Code:** `_precedents_for()` / `_attach_precedents()` in
  `app/services/negotiation.py`. **Tested:** second same-action contract
  cites the first with an exact note, votes/outcome identical, different
  action → empty.

### 18. Learning-Loop Digest
- **What:** `GET /learning/digest` (dean, assistant, developer, teacher) —
  one deterministic aggregation over real stored data: appeals totals +
  overturn rate, learning notes counted per agent, feedback-gate items by
  status (unreviewed/reviewed), misconception lessons pending (DRAFT) vs
  approved. No LLM; an empty DB returns zeros.
- **Code:** `app/services/learning.py`. **Tested:** zeros on a genuinely
  empty DB, RBAC, and a full flow (appeal overturn + feedback) reflected
  exactly in the digest.

### 19. RL Brain Lab — the learned policy (shadow only)
- **What:** a small RL policy with its own learned weights (tabular
  Q-learning, stdlib only), trained ONLY inside the digital twin on
  synthetic episodes. It learns follow-up judgement on open spine
  work: WAIT / NUDGE / SUGGEST / ESCALATE, action-masked by the
  authority table and the spine's laws. State = 8 aggregate,
  fairness-safe bucketed features (no names, no per-student content,
  no banned traits — pinned by test). It proposes; the deterministic
  core disposes. In this build it has NO path to a live decision:
  twin training/evaluation + SHADOW mode (observes the live record's
  aggregate situation, records its would-be action beside the rules
  baseline's, never acts, never trains on live data). Promotion is
  the owner's call on the Report Card — never automatic. Full
  design: `docs/BRAIN_LAB.md`.
- **Endpoints:** `GET /brain-lab/report-card`, `GET /brain-lab/shadow`,
  `POST /brain-lab/shadow/run` (developer only; all other roles 403).
  Developer console: the Brain Lab panel (card + slices + shadow
  records). CLI: `backend/run_brain_lab.py`. Notebooks:
  `notebooks/brain_lab/01_training.ipynb`, `02_report_card.ipynb`
  (executed, outputs saved).
- **Code:** `app/brain/` (env, policy, train, evaluate, shadow);
  artifacts in `app/brain/artifacts/`; shadow records in the
  `brain_shadow` table. **Tested:** `tests/test_brain_lab.py` —
  fairness-safe state, mask unselectability over the full state
  space, per-seed determinism, shipped card recomputed (policy
  resolved ≥ baseline), shadow writes records and changes nothing,
  developer-only RBAC.
- **Runs:** #1 (seed-university shape): policy resolved 17.77 vs
  baseline 17.08 per episode, escalations 4.29 vs 9.55. #2 (demo
  class shape, the shipped artifacts): 17.24 vs 17.08, escalations
  2.60 vs 9.55. Components always reported separately.

### 20. Demo class dataset (owner-specified)
- **What:** the owner's York-batch Semester 1 class as generated
  demo data, planted instead of the classic seed when
  `ZT_DATASET=demo-class` is set at seed time (default seed and the
  whole test suite untouched). 30 students — 28 generated classmates
  plus Aditya Sharma (s-001, roll 2610994033, the primary student
  seat) and Pranjay Gurung — across SCM / EVS / PY / DCA / PHY, with
  marks through the existing question-results machinery in a
  6 strong / 16 middle / 8 struggling spread; fail rates computed
  from the marks (SCM past its line). Seats land on the named
  people: Dean Harpreet Kaur, Dr Preeti Sharma (SCM), Dr Priya
  Sadana (Python + class mentor), generated teachers for EVS /
  Maths (DCA) / Physics, Anjali Mehta (Dean's Assistant). 1–2
  assessments per subject within three weeks, one shared clash day.
- **Code:** `app/demo_seed.py`; CLI `backend/run_demo_class.py`;
  students carry an additive `roll_no` column, shown on the
  student's own seat chip. **Tested:** `tests/test_demo_class.py` —
  roster, rolls, seats, computed fail rates, bands, clash day.

### 21. The always-on engine — watchers (owner's order, 2026-11-27; shipped in v2.0.0-beta.33)
- **What:** ZeroTape now acts when no one is around. An asyncio
  sweep loop runs in the app's lifespan (interval
  `ZT_WATCH_INTERVAL_SECONDS`, default 900; master switch
  `ZT_WATCHERS`, default on) and runs four sweeps over the real
  record, each acting only through the governed paths that already
  exist — mail through the communication tray with all its gates,
  needs-you items on the task list, home lines through the proof
  chain into the briefing, meeting follow-ups through the spine's
  own nudge path. Every firing is audit-chained (kinds
  `watcher_deadline` / `watcher_failing` / `watcher_clash` /
  `watcher_job_wait`) and entered in a `watcher_log` dedupe ledger
  whose UNIQUE key is claimed before the action — a sweep never
  fires twice for the same gap.
- **The sweeps:** (a) deadlines within the watched hours where a
  student is below the pass line → the owning teacher gets a
  needs-you task and a tray letter, each affected student their
  warning; dedupe `deadline:<module>:<title>:<due date>`.
  (b) more than the set number of students failing one course,
  counted from the per-question record (the owner's watcher law,
  his own example) → that course's teacher is mailed through the
  tray and a line lands in the Dean's home; dedupe
  `failing:<module>:<count>`. (c) two or more deadlines for the
  same class on the same day within 7 days → a needs-you task for
  the class mentor and the clash line in each affected student's
  home; dedupe `clash:<class>:<date>`. (d) a job waiting past the
  set hours → the counterpart is followed up through the meet
  nudge path (its bound respected); still waiting past 48 hours →
  the job is named in its owner's home; dedupe
  `jobwait:<job>:<step>:<wait-start>`.
- **The numbers** live in `watcher_settings`, seeded from the
  owner's watcher law (failing 5, deadline 48 hours, job wait 24
  hours); the Dean can change them. **Endpoints:**
  `GET /watchers/settings`, `PATCH /watchers/settings` (dean +
  developer), `POST /watchers/run` (developer), `GET /watchers/log`
  (dean + developer; the Dean's view is plain words only).
- **Code:** `app/services/watchers.py`; scheduler hooks in
  `app/main.py`; two new tray purposes in `app/services/mail.py`
  (`deadline_close_teacher`, `failing_count_teacher`); home-line
  audience routing in `app/services/briefing.py`; tables
  `watcher_settings` + `watcher_log` in `app/db.py`. **Tested:**
  `tests/test_watchers.py` — every sweep fires on staged data with
  its audit + log rows, a second identical sweep fires nothing,
  kill-switch and opt-out holds proven against a Gmail capture
  double, the off switch reports disabled, settings role gates,
  the scheduler loop on a short interval starting and stopping
  cleanly. Deciding stays deterministic — no provider is consulted
  in any sweep. **Honest limit: the engine acts while the backend
  runs; round-the-clock needs the v3 hosting step.**

### 22. The real ecosystem — sign-in, keys, claims, consent (v2.0.0-beta.34, 2026-11-27)
- **What:** ZeroTape now knows who is at the door. Google sign-in
  (OAuth2 authorization-code flow, standard library only) opens an
  HMAC-signed, httpOnly session cookie carrying the account id and
  the active part — nothing else. `ZT_AUTH` switches the whole
  layer (off by default, so the demo doors and every earlier test
  behave exactly as before); `ZT_AUTH_PROVIDER=google|test` picks
  the real Google endpoints or an in-repo double that walks the
  same flow code, so the whole way in is proven by
  `tests/test_auth_ecosystem.py` with no Google credential anywhere.
- **The claim is the main door (owner's amendment, 2026-11-27).**
  A signed-in person with no part asks for one — students pick
  their class, staff their department. An **exact normalised name
  match** against an unclaimed name on that class's roster or the
  department's staff list confirms the claim on the spot (a
  near-match or a name shared by two people never does); anything
  else becomes an approval job on the job spine for the class
  mentor (students), the Dean (staff), or the Developer (a first
  Dean — a Dean claim where a Dean already sits goes to that
  Dean). On either yes, the key is generated and **mailed to the
  sign-in Gmail** through the mail tray (new purpose
  `role_key_delivery`; the letter's body is composed in code, never
  by the writing provider, so the key arrives character-perfect).
  A decline ends the job with a plain note to the claimant. A
  person who holds a part cannot claim another; a second claim
  while one waits is refused plainly. Nothing is granted silently.
- **Keys.** Single-use, hashed at rest (SHA-256), shown in plain
  text exactly once when the Dean or Developer makes one by hand,
  or inside the delivery letter. A key carries its parts (teacher
  and mentor are two flags on one person, one home), its
  department, an optional class (a student invitation lands the
  student in that class only) and an optional person it was made
  for; it dies as it is spent, and unused keys run out of time
  after a set window (7 days unless the maker sets otherwise).
  The Dean sees her department's keys with their standing and can
  **pause** (an unspent key cannot be entered; a spent key's
  person is held at the door with a plain message), **resume**,
  **retire**, and **upgrade** a person (mentor → teacher + mentor)
  from her setup screen. Only the Developer makes Dean keys; the
  Dean never makes one, not even for her own department.
- **The bootstrap.** Google accounts named in `ZT_DEVELOPER_EMAILS`
  sign in as Developer with no key. The Developer setup panel (in
  the Controller) shows sign-in state and counts — never a secret
  value — and makes the **first Dean key** for a new department;
  redeeming it opens that department with the redeemer as its
  Dean, straight into Department Setup.
- **Consent, once.** Right after a part goes live, one plain
  screen asks how ZeroTape may reach the person — email, text
  messages, and (staff only) phone calls. A student answer naming
  calls is refused by the server, in words. The first answer
  stands, is never asked again, and is fed into the mail tray's
  gates: a person who did not choose email has their letters held
  with the reason said plainly.
- **The address-book law, kept.** The Gmail a person signs in
  with is written onto their record — it is the address ZeroTape
  writes to and recognises replies by. No address is ever typed
  by hand at sign-in.
- **Hard isolation.** With sign-in on, the server replaces any
  client-sent role headers with the session's own; the demo seat
  switch is not offered; department reads are fenced to the
  signed-in person's own department (the Developer excepted), and
  the per-person scoping that already existed does the rest.
  Tests prove a signed-in student cannot read another department
  or another student's record, and a teacher cannot read another
  department — even while sending a Dean role header.
- **Hosting, free (owner's decision, 2026-11-27).** `docs/DEPLOY.md`
  is free-first with **Oracle Cloud Always Free as the plan**:
  `deploy/oracle-setup.sh` (idempotent) installs the stack on the
  free server, writes the settings file with blanks for the
  owner's secrets, runs the backend as a service on the server's
  own disk, builds the console, and puts both behind Caddy
  automatic HTTPS on free DuckDNS names. `render.yaml` (two
  services, persistent disk) and the Render-free shape survive in
  DEPLOY.md's appendix as alternatives, not the plan. A plain
  `GET /health` serves the host's checks.

### 23. The glass console (v2.0.0-beta.35, 2026-11-27)
- **What:** The console rebuilt in the approved minimalist glass
  language (see the decisions row of 2026-11-27 for the tokens).
  The rebuild is a theme layer, not a rewrite: every console
  colour already flowed through CSS variables, so the warm ink
  scale, the gradient ground and the frosted surfaces land
  everywhere at once — homes, Decisions, Courses, Jobs, the
  Developer surface, Department Setup, and the beta.34 sign-in,
  claim, key and consent screens — while behaviour, routes and
  words stay exactly as they were.
- **The shell:** a slim glass top bar (ring, wordmark, live dot,
  the seat — or, with sign-in on, the signed-in person's name and
  a sign-out); ONE navigation pill with exactly four stops (Home,
  Decisions, Courses, Jobs), the active stop tinted with the
  brand lime; the status line as one glass panel with the lime
  dot and the home's real numbers; the conversation bar a glass
  pill (white at 74%) with an ink send circle, its dock measured
  in the running app: at full scroll the last line rests 60–61px
  above the dock and 117px above the bar itself, in both the Dean
  and student homes, on the demo-class record. Everything that is
  not a nav stop — mail, rules, receipts, department setup, the
  Controller, the live stream — stays reachable from a "More of
  ZeroTape" card at the foot of the Jobs page.
- **The homes' discipline:** at most three asks and three
  finished lines on any home; the remainder is named in a plain
  line ("…more things need your word — waiting in Jobs and
  Decisions") with one button to them. Decisions keeps the
  beta.33 grouping and wording word for word, re-skinned.
- **Dark mode:** the existing toggle carries the same tokens into
  dark glass — deep warm ground, frosted dark panels, the lime
  spent in the same three places.
- **Checks:** Impeccable's detector over the shell, homes,
  Decisions, sign-in screens and thread — 0 anti-patterns (one
  advisory, the website stamp's deliberate bounce easing, outside
  the console; its page-scan mode could not launch a browser in
  the build sandbox). Taste's copy-lint over the new surfaces'
  words — 0 failures; one warning (em-dash count) waived because
  the em dash is the product's standing sentence voice. UI/UX Pro
  Max pre-delivery checklist applied — it produced two fixes:
  sign-in screen buttons padded to a full 44px touch target, and
  the navigation pill's small-screen padding (verified at 390px:
  no overflow). Frames from the real running app on the
  demo-class database at 1440×900: all five seat homes, the Dean
  in dark glass, and Decisions with live cases.

### 24. D2L connected, and home sentences that count in words (v2.0.0-beta.37, 2026-11-27)
- **What:** The D2L (Brightspace) connection ships, and the
  console's Connect D2L panel is wired in. Full account:
  `docs/D2L.md`.
- **Per-person connection:** `GET /d2l/connect-url` sends the
  person to D2L's own sign-in page (OAuth; the token exchange
  and refresh live in `services/d2l.py`, stdlib only); tokens
  are stored per person and never logged. Because D2L answers
  as the person who connected, a sync can only bring across
  what that person may already see — a student token physically
  cannot read another student's marks.
- **The sync** (`services/d2l_sync.py`, `POST /d2l/sync`):
  courses link to the module record (created through the
  catalogue rules; unmapped courses are reported, never dropped
  quietly); assignment folders become deadlines on D2L-owned
  rows only — re-syncs are idempotent and seed or hand-made
  deadlines are never touched; submissions are saved as files
  and readable ones (`.py`/`.txt`/`.md`/`.ipynb`) flow into the
  evidence engine, whose report attaches to the folder's
  records; marks land in their own `d2l_marks` record, which
  the watchers' failing count reads when no per-question record
  exists. Every sync writes a proof-chain entry and answers in
  plain words: what arrived, what was skipped and why.
  **Read-first:** no write-back to D2L exists anywhere, and no
  auto-grading — checking still means the evidence engine's
  separate similarity evidence for a human to judge.
- **The CSV bridge:** `POST /d2l/import-marks` reads D2L's own
  gradebook export shape into the same `d2l_marks` record, so
  marks can flow while the institution's app registration —
  the one gate only the D2L administrator can open — is
  pending.
- **The panel:** `frontend/src/views/D2LConnect.jsx` (honest
  not-connected state, connect, connected-as with last-sync
  counts, Sync now, Disconnect) now mounts in Department Setup
  and on the person's own page, "What ZeroTape does for you".
- **Counts in words:** the home composers that still spoke in
  shares out of 100 — the routine check-in's assignment
  proposal, the briefing recommendation, the briefing check,
  the demo proposal reason, and the console's alert sentence —
  now speak in real counts in words out of the real class size
  ("seven of thirty students are under the pass mark"), from a
  shared `count_words` helper (`app/core/plain.py`) mirroring
  the console's own. `tests/test_beta37.py` sweeps the real
  home and briefing payloads on both datasets and fails on any
  "out of 100".
- **Checks:** 425 pytest green in both trees (12 D2L tests
  against the in-repo Valence double, 6 new beta.37 tests);
  frontend build green in both trees; routes recounted from
  the running app: 147.

### 25. The jobs mechanism — no end-check, per-seat Jobs, honest Remind (v2.0.0-beta.38, 2026-11-30)

Ordered by the owner's live-test verdict on the Dean seat
(2026-11-27): the Dean was being asked to check finished work,
every seat's Jobs page was the same department board, and the
buttons neither said nor did anything clear.

- **The verification mechanism is abolished.** Task states are
  now Open → InProgress → Done, plus a stuck flag and
  Cancelled. The old words (New, Triaged, AwaitingApproval,
  InReview, ResolvedPendingVerification, Resolved, Blocked,
  Escalated) are still understood when read — an old database
  or an old client can never break the machine — and never
  emitted. Approval lives at the front: the assignment loop's
  permission step, exactly where beta.29 put it.
- **Honest migration.** At startup, existing rows are rewritten
  to the new states (a needs-a-check task becomes Open in its
  holder's hands; done-and-checked becomes Done; blocked and
  escalated become Open with the stuck flag set) and ONE
  proof-chain entry (`task_states_migrated`) records the
  counts. Running it twice changes nothing.
- **Per-seat Jobs.** `GET /jobs/tasks` returns the caller's own
  non-spine tasks (held or asked for), each shaped for its row:
  the group it belongs in, the holder's name, who asked, the
  due/waiting words, whether the record makes it urgent, and
  the exact actions open to this viewer. The Jobs page merges
  those with the spine jobs into Needs you / Waiting / Done.
- **The buttons.** `POST /tasks/{id}/start`,
  `POST /tasks/{id}/done`, `POST /tasks/{id}/stuck` (one short
  reason line), `POST /tasks/{id}/cancel`. On an assignment
  task the buttons ride the spine's own paths, so the job, its
  callbacks and the proof chain move together; the assigner
  can cancel an assignment (a new spine path), the assignee
  cannot. Every press writes its proof-chain entry.
- **Dean oversight + Remind.** `GET /jobs/oversight` (Dean and
  Developer only): every open task and meet job, holder named,
  waiting time in words, stuck first. `POST /jobs/remind`:
  for a meet it rides the spine's nudge inside its bound; for
  a task it writes the reminder into the proof chain and the
  holder's briefing — and the staff home feed now fills its
  spare room with briefing event lines, so the reminder is
  seen in the holder's home, not just stored. At a channel's
  bound the button does not appear.
- **Priority only when real.** A label renders only for a job
  due within 48 hours, waiting past 48 hours, or escalated —
  computed from the record, never from a stored priority word.
- **The board is gone.** `TasksPage`/`TasksPanel` are deleted;
  the page is `JobsPage`, titled "Jobs". The "+ New task" form
  leaves with it (the endpoint stays for the Developer view).
- **Checks:** 438 pytest green in both trees (13 new in
  `tests/test_beta38.py`); frontend build green in both trees;
  click-proof in the real app on the demo class (frames in
  `.shotwork/jobs38/`) — Start, Mark done, I am stuck and
  Remind each pressed for real and verified in the record.


### 26. Two front doors — the website and the app are separate pages (v2.0.0-beta.39, 2026-11-30)

Ordered by the owner (2026-11-30): "we must separate the website
and actual zerotape app, like clicking on zerotape it opens as
standalone another tab app of zerotape." Until now the landing
website and the console were one page that swapped its own face;
now they are two pages built from the one `frontend/` tree.

- **Two entries, one build.** Vite builds two HTML entries that
  share the source: `index.html` (the website — landing +
  Experience, Direction C, content unchanged) and `app/index.html`
  (the app — its own title, "ZeroTape", the ring favicon, booting
  straight into the sign-in and the console via `src/main-app.jsx`
  → `ConsoleRoot`). One `package.json`, one dev command:
  `npm run dev` serves the website at localhost:5173 and the app
  at localhost:5173/app on the same server; `npm run build` emits
  `dist/index.html` and `dist/app/index.html`.
- **The door between them is a real link.** Every Enter button on
  the website — the hero's, the proof section's, the top bar's,
  the footer's, and the Experience's two — is now an anchor to the
  app's address with `target="_blank"` and
  `rel="noopener noreferrer"`: the app opens in a new tab and the
  website stays where it was. In the built bundle the six anchors
  read `href` (the app address) + `target:"_blank"` +
  `rel:"noopener noreferrer"` — inspected, not assumed.
- **The app stands alone.** No website chrome, no landing state,
  no link back into website pages. The one way back is the More
  menu's existing "Back to the website", which now leaves the app
  for the website's own address. Console routes, the glass
  language, the homes, Jobs and the auth flows are untouched.
- **Addresses are build-time values.** `src/appUrl.js` holds the
  two doors: `APP_URL` (`VITE_APP_URL`, default `/app/`) and
  `WEBSITE_URL` (`VITE_WEBSITE_URL`, default `/`). A deploy can
  give the app a name of its own without a code change — the
  Oracle shape does (Caddy serves the app as its own site), and
  `ZT_CONSOLE_URL` points at the app so a person lands in the app
  after signing in. `docs/DEPLOY.md` and `render.yaml` tell the
  two-door story on every path.
- **Checks:** frontend build green in both trees; dev server
  verified serving both titles (`/` → the website's, `/app/` →
  "ZeroTape"); live click-proof on the production build — Enter
  pressed on the running website opened the app in a new tab
  (Dean home, no website chrome) while the website tab stayed on
  the landing (frames in `.shotwork/split39/`); backend untouched,
  438 pytest green.

### 27. The door — Pranjay's login, the glass console (v2.0.0-beta.40, 2026-12-02)

- **His login is the door.** `frontend/src/console-login/` — Pranjay's
  sign-in (Google or email-link flow, Night/Day themes) and his seat
  picker (Dean / Teacher / Mentor / Student / Assistant / Developer,
  plus the Red-Team Auditor veto-view link) — is what the app page
  (`/app/`) opens on, kept pixel-for-pixel as he built it.
- **The glass console is what it opens into.** On ENTER, the picked
  seat is written to the console's own seat store
  (localStorage `zt-role`, see `src/api.js`), a door flag is set,
  and the page reloads into `ConsoleRoot` (`src/App.jsx`) — the
  minimalist glass console the owner approved in beta.36 and that
  beta.39 carried, byte-identical: slim glass top bar (ring +
  ZeroTape + seat switch), one navigation pill with exactly four
  stops (Home · Decisions · Courses · Jobs), greeting by name, one
  status panel with counts in words, at most three needs-you cards
  with one white pill button each, the glass composer.
- **Why a reload:** the login's stylesheet styles bare `header` and
  `h1` elements; the console's shell is built from the same
  elements. Measured in the running app, sharing one document
  compressed the glass top bar into the login's 68px header and set
  the console's greeting in the login's serif. The login therefore
  loads lazily and only until the flag is set; the console's page
  never loads its code or styles. Each design stands exactly as
  shipped. The flag lives in sessionStorage — a new tab signs in
  again.
- **The Auditor link** lands on the Developer seat: the Auditor is
  an agent, never a seat, in the glass console too; the Developer
  seat is where the referees and the audit record live.
- **His console stays, unmounted.** `frontend/src/console/` (his
  six-seat prototype console) remains in the tree for the record;
  the door no longer mounts it. His landing redesign
  (`frontend/src/landing-redesign/`, now the website's landing) is
  untouched, as is the backend.
- **Checks:** the full flow run in the real app on the demo-class
  database — his login → Continue with Google → his seat picker →
  Dean → the glass Dean home; the same for Student — frames in
  `.shotwork/rewire/` (login, picker, glass-dean, glass-student,
  website), the two console frames compared element-for-element
  against the approved beta.37 reference frame; no page errors;
  production build green in both trees; dev ↔ staging
  byte-identical for every frontend text file. Backend untouched
  (the suite was not re-run: no backend file changed in this
  build or in the HEAD commits it syncs).

### 28. The fix pass — the console restored, the leak sealed (v2.0.0-beta.43, 2026-12-03)

The owner live-ran beta.42 and reported the defects himself; this
build fixes them, in plain words:

- **The black slab is gone.** The website redesign's stylesheet
  was riding into the app and painting the console's small footer
  line as a huge black block. The redesign now loads only on the
  website itself; the app never sees its stylesheet. The same
  leak had wrapped the course tiles' lines in little bordered
  boxes and blown the Jobs status dots up into grey blobs — all
  three are back to the approved glass look, in light and dark.
- **Courses speak in words.** The tiles no longer print a fail
  rate as a score out of 100. They say how many students of how
  many are under the pass mark, with one honest state word
  (Needs attention / Being watched / Keeping up). The single
  course page, the deadline lines and the rule book follow the
  same law.
- **The More page is the decided page again.** The old "Tasks"
  and "Check work" doors and the duplicate "All decisions" door
  are gone. Jobs is the one place work lives; the page about
  work that looked alike is still there, reached from the pair
  cards, where a person looks and decides.
- **One unfair-idea line** on "What ZeroTape does for you" now
  says ZeroTape catches it and fixes it — the approved words.
- **His landing's headings sit where they belong.** The
  scroll-in reveals could leave a section heading resting low,
  across the first line beneath it; the reveals now clean up
  after themselves. The page no longer scrolls sideways, and
  the footer badge names the current build.
- **The split stands** (owner's final word, 2026-12-03): the
  website and the login are Pranjay's; the console is ours. The
  Experience fixes are held for their own pass, on the owner's
  order — nothing in the Experience changed in this build.

### 29. Record questions reach the record (v2.0.0-beta.43.1, 2026-12-03)

The owner live-tested beta.43 on the demo class, as Dean, and asked
his home three plain questions. All three were answered by open
conversation and labelled "general knowledge — not the record",
while the record plainly held the answers:

- **"Which students are falling behind?"** — "The record does not
  yet show any students flagged as falling behind…" The record
  shows seven of thirty under the pass mark in SCM alone.
- **"How is each course doing?"** — "The record does not yet
  contain a summary of how each course is performing…", plus
  filler.
- **"any meetings"** — "no meetings recorded", padded with the
  same Python Lab deadline repeated once per student, with raw
  student rows, sent to the Dean.

The phrasings missed the deterministic record intents in
`services/ask.py` and fell through to the conversation path, which
cannot ground them. The fix is routing, not wording:

- **Three new record intents** — `falling_behind`, `course_status`,
  `meetings` — own these questions and their natural variants, in
  both the home conversation (`/centre`) and Ask (`/ask`), before
  the conversation path is reached. They sit beside the existing
  rankings / date-clash / planner intents and answer from the
  record, deterministically, with the record's source line.
  - **Falling behind:** per course, the count in words and the
    students under the pass mark by name, from the marked-work
    record. A student seat hears about their own standing only —
    never another student's name.
  - **Course status:** the Courses page's own lines, from the
    same data the tiles render — the count in words and the
    tile's state word (Needs attention / Being watched /
    Keeping up), worst course first; a named course scopes the
    answer to that course.
  - **Meetings:** the meet record's real state in plain words —
    the meetings a seat is part of, with what is true of each —
    or the plain no-meeting line with nothing padded onto it.
    State questions about a meeting ("did the teacher approve
    it yet?") still belong to the beta.33 meet-status intent.
- **Staff "what's coming" lines aggregate.** Deadlines in the
  conversation's coming-up picture are grouped by assignment —
  title, date, how many students it covers, in words — never the
  same deadline repeated once per student with raw student ids.
- **The backend "/100" remainder is swept** (flagged by beta.43,
  now closed): the conversation status line, the mail letters and
  the report-card case rationale count students in words via the
  shared `count_words` helper, like every other surface. The
  student's own workload score is a genuine score out of 100 and
  now reads in words too.
- **Honest labelling is unchanged.** A genuinely general question
  is still answered from general knowledge and still says so. The
  defect was record questions being routed there at all.
- **Tests:** `tests/test_beta431.py` (13) replays the owner's
  exact three questions on the demo class, Dean seat, plus the
  variants, a student-seat scoping check, the aggregated
  what's-coming shape, and the three "/100" sites. Two older
  assertions that pinned the old "/100" letter and status wording
  were updated to the counts-in-words truth. 451 pytest green in
  both trees. Backend only; the frontend is untouched.

### 30. Assessment checking — checked, cross-checked, evaluated; the teacher decides (v2.0.0-beta.44, 2026-12-08)

The owner's interim design (before the D2L connection): a teacher
uploads one assessment's work and ZeroTape checks it, governed by
the teacher's own approved rules. Built as `services/checking.py`
with five endpoints (`/checking/*`) and a checking panel on the
Check work page.

- **Upload + reading.** Teacher/mentor only (parity). Submissions
  are code/text/notebook files as the evidence intake already
  reads them, PLUS photographed or scanned handwritten pages
  (jpg/png/webp) and PDFs. Images are read through the AI
  provider's new vision capability (`read_image` on the provider
  cascade: OpenAI-compatible image parts, Gemini inline data; the
  fallback wrapper refuses to fall back — a page's contents are
  never invented). PDFs get a best-effort standard-library text
  extraction. With the local provider a handwritten page is
  recorded as COULD NOT BE READ, with the plain reason; the
  extracted text (or its honest absence) is stored per submission.
- **Check (deterministic).** The answer key is split into its
  questions; each read submission gets per-question presence
  findings (label match, or a strong share of the key's own key
  terms), a word count, and the class set is compared against
  itself with the existing evidence engine — per method, never
  blended, never a verdict (cross-check one).
- **Cross-check + evaluation (AI, advisory).** An independent AI
  pass marks each read submission against the key/criteria and
  returns per-question findings and a SUGGESTED mark with
  reasoning, the similarity evidence attached. Master Spec law:
  no auto final grades, no plagiarism verdict — only the
  teacher's confirmation (or their edited number) records a
  final mark, written into the hash-chained proof chain
  (`marks_confirmed`). Students see only their own confirmed
  results (`/checking/my-results`, and in their transparency
  record). With the local provider the evaluation is labelled
  as waiting for a live provider — never fabricated.
- **Rules govern the checking.** New compiler templates the flow
  can truly enforce: marks per question, late deduction per day
  (applied BY CODE to the suggested mark, both numbers shown),
  marks off for missing working (carried into the AI evaluation),
  word expectations (a finding, never a hidden deduction), and
  the pass mark — "every student must score 75% to pass" is a
  first-class compiled rule; every report is judged against the
  pass mark in force and CITES the rule in its own words (the
  exact proposal text rides into the AI instructions word-for-word
  and into the report's "Rule applied" lines). Unmatched rules
  stay guidance notes, as always.
- **Typo safeguard.** `policy_compiler.near_matches`: a rule
  sentence matching no template but close to a known phrasing
  (fuzzy token match — "extention" finds "extension") returns a
  "Did you mean: <clear wording with the suggester's own
  number>?" in the propose response; the Rule book shows it with
  Use-this-wording / Not-what-I-meant. Nothing is enforced from
  a near-match without the human re-filing, and a number that
  parses is never "corrected" (70 days stays 70 days).
- **Honest limits.** This machine holds no live AI key: the
  reading + evaluation pipeline is proven against an in-repo
  provider double (vision + chat), and the local-provider
  behaviour is pinned by tests (unreadable page honesty, waiting
  evaluation). Live handwriting reading and live evaluation run
  on the owner's machine with his Groq/Gemini keys. PDF reading
  is text-layer only — a scanned-image PDF reports honestly that
  it could not be read and asks for photographs instead.

### 31. Every seat sees only its own world — scoped payloads, different homes (v2.0.0-beta.45, 2026-12-08)

The owner's clarification, verbatim sense: "a teacher viewing
console, she only sees her/his department or maybe classes, not
other course classes, and students obviously their classes, not
every class." Visibility scoping is the spine; per-role home
structure rides on top.

- **Backend scoping (the law).** One helper (`_seat_world` in
  `main.py`, mirrored in `ask.py`) resolves the seat's identity
  and its world (`routine.world_modules` — the same truth the
  briefing has used since beta.32: a teacher's taught subjects;
  a mentor's taught subjects plus their class's subjects; a
  student's own courses; Dean/Assistant/Developer span the
  record). Applied to: `GET /modules`, `GET /deadlines` (a named
  course outside the world returns nothing), `GET /contracts`
  and `GET /contracts/{id}` (a case naming an outside course is
  absent from the list and 404s directly; course-less cases stay
  as department record), `GET /students` and
  `GET /students/at-risk` (only the seat's students, with their
  module and deadline lists trimmed to the world),
  `GET /misconceptions`. The record intents in `ask.py`
  (course_status, falling_behind) answer from the seat's world;
  naming an outside course returns the honest not-your-course
  answer naming the seat's own courses instead. Auth-on
  department fencing (beta.34) is untouched — this extends the
  law to seat-level worlds in local/demo mode. Write authority
  is unchanged (the truth table governs writes; this phase
  governs what a seat RECEIVES).
- **Demo-class proofs (tests + frames).** Dr Preeti Sharma
  (teacher seat) receives SCM only — courses, deadlines, cases,
  clusters, at-risk rows. Dr Priya Sadana (mentor seat) receives
  Python plus her mentored class's full picture (all five).
  Aditya (student seat) receives his class's five courses. The
  Dean receives everything. 11 tests in `tests/test_beta45.py`.
  Older tests that used the plain seed's generic teacher seat
  (the CS102 teacher) as a department-wide reader were moved to
  the lawful seat (mentor/Dean) with the reason recorded inline;
  the Brain Lab report-card test's sensitivity to leftover
  database state was found and neutralised by a teardown in the
  new fixture (the card reads its profile from the live DB).
- **Different homes.** `HomeComposition` gains the seat's desk,
  between the greeting and the status sentence. Teacher: "Your
  classes" (her course rows with the below-line count in words
  and the state word), "Check work" (marks waiting for her
  confirmation + alike pairs, one tap to the Check work page),
  "Below the line in your classes". Mentor: "Your class" first
  (mentees needing a look, the class's next deadlines, a
  same-day clash line), then "Courses you teach", then the
  class's other courses. Dean's Assistant: "Your office" (open
  office work, meetings waiting, the department's week in
  deadlines). Student: unchanged, already personal. Dean:
  unchanged — the approved composition is the reference point.
  Developer: the system surface, unchanged. Parity note: teacher
  and mentor ACCESS stays identical everywhere (the backend pins
  it); the desks differ because the people's work differs — a
  person who teaches and mentors gets the mentor's desk, which
  holds both halves.
- **Course page.** A course outside the seat's scoped payload
  now says so plainly ("not one of your courses — its record
  belongs to its own teacher and class") instead of the bare
  not-returned line, for teacher/mentor/student seats.

### 32. Teacher rules — the scoped tier, literally enforced (v2.0.0-beta.46, 2026-12-08)

The owner's order, verbatim sense: rules must be LITERALLY
enforced; while chatting normally, a card appears in the chat
itself that directly lets the user add a rule, and it gets
followed; these rules are TEACHER-SPECIFIC — core rules remain
as-is, untouched by everyone; only the Dean or admins can add
core rules; only teachers can suggest teacher rules; the teacher
proposes, the DEAN AGENT checks it is valid and fair and passes
it FOR THE TIME BEING, and the Dean is told AT THAT VERY INSTANT
in her console that this rule was added by this teacher for these
classes she teaches. Plus his pinned example: "every student
must score 75% to pass" as a first-class compiled rule kind.

- **The tier** (`services/teacher_rules.py`, table
  `teacher_rules`). A rule is owned by one teacher/mentor, bound
  to the classes she teaches (subject_teachers), stored with its
  EXACT text and its compiled values. Core policy is never
  written by this tier (a pin asserts the compiled core set and
  POLICY are unchanged after a teacher rule goes live).
- **The Dean-agent check** (deterministic): fairness scan over
  the Fairness Firewall's banned traits (both spellings) → never
  live; validity (a template reading, or a literal instruction
  of at least a few words; self-contradictions fail); core
  conflict (cap keys — extra days, teaching-assistant budget and
  weeks, budget line, rounds, failing share — a teacher value
  above the core value fails; a pass mark below the university's
  own 50% line, or above 100%, fails). Failures are answered in
  the fixing language with what to change — never a cold verdict.
  A teacher with no classes on record is told plainly there is
  nothing for the rule to cover.
- **Literal enforcement.** (a) Compiled values bind in her
  classes through one read — `teacher_rules.pass_mark_for` /
  `compiled_for_module` / `live_texts_for_module` — consumed by:
  the watchers' below-line judgement (`_pass_line`, so the
  failing sweep counts her classes by her mark), `ask.py`'s
  falling-behind and course-status answers, the `/modules`
  payload (a ruled course's fail_rate is the watchers' count at
  her line over the class size), briefings, the routine's
  assignment proposals, the status conversation, the failing-mail
  facts, the free-form grounding builders, the negotiation report
  card, and checking (the tier overlays the core per key for the
  job's module). (b) Every live rule's exact text rides
  word-for-word into the AI evaluation prompt for her classes
  ("TEACHER'S OWN RULES FOR THIS CLASS, IN HER EXACT WORDS") and
  each report cites it verbatim — "carried into the AI evaluation
  word for word", or, while the evaluation honestly waits for a
  live provider, "will be carried … when a live AI is
  connected". (c) Another teacher's classes and the core default
  are untouched — pinned by tests on the demo class (SCM moves,
  PY and EVS do not).
- **The pinned pass-mark case, all four wires test-pinned:**
  counts and state words (failing_count, /modules, course
  answers), the failing sweep (its fired detail and audit carry
  the new count), checking reports (a suggested 60 is BELOW the
  pass mark at her 75, with the rule's exact text cited; an EVS
  report in the same run has no pass line at all), and the
  understood-preview line, verbatim: "Pass mark for your
  classes: 75%".
- **Instant Dean notice.** The Dean's home feed gains a card the
  moment a rule passes — teacher named, classes named, the rule
  in her words, a Retire control on the card — and the Rule book
  carries the standing list (Teachers' own rules) with retire
  and promote controls; promotion files the text through the
  existing core path as the Dean's own suggestion and marks the
  teacher rule promoted. Retirement stops enforcement from that
  moment (a pin watches the counts fall back). Audit kinds:
  teacher_rule_proposed / _checked / _dean_notified / _retired /
  _promoted.
- **The in-chat rule card.** A bare "add a rule" / "new rule"
  from a teacher or mentor returns a `rule_card` Centre turn
  (a new matcher ahead of suggest_rule; a rule spoken WITH its
  words still files through the existing core path, untouched).
  The card (Thread.jsx `RuleCard`) runs the whole flow inline:
  write → POST /teacher-rules/preview (understood lines + typo
  near-match with "Use this wording") → POST /teacher-rules →
  the receipt in the same thread ("Live now for your classes —
  for the time being. The Dean has been told in her console at
  this very moment"). Students get no card and no endpoints
  (403s pinned); the Dean cannot use the teacher tier (her door
  is the core path).
- 17 tests in `tests/test_beta46.py`; 492 green in both trees.
  Frames: `.shotwork/beta46/` — the card's preview with the
  pinned line on demo-class data, the live receipt, and the
  Dean's home where the status sentence and the proposal card
  both read "twenty of thirty" under Preeti's 75% line, beside
  her notice card.

### 33. Brain Lab twin v2 — the brain retrains on the new world (v2.0.0-beta.47, 2026-12-08)

The owner's order: "train the brain that way so in future
ZeroTape D2L integration we get smoothness." The RL policy
retrained in the digital twin on the world beta.44–46 built, so
D2L-fed real data later meets a policy that already knows how to
move around it. The policy stays in SHADOW — no promotion, no
live behaviour change; the report ends, as always, with the
standing line that promotion is the owner's call.

- **Twin v2 scenarios** (`app/brain/env.py`, definitions
  brain-lab-v2). Per-teacher pass marks on every course (the
  built-in 50 line, 60, 75 across simulated teachers; a live
  teacher rule's mark wins when the record holds one), with
  arrival pressure scaling by the mark (a stated model:
  pressure = fail_rate × pass_mark/50, capped). Teacher-rule
  events land and retire mid-episode. Checking jobs ride the
  spine in three shapes — waiting to be checked, checked and
  waiting on confirmation, and an unreadable page that no
  contact or waiting can ever resolve (only the escalation hand
  to a person closes it; the brain cannot learn to guess).
  D2L-shaped sync bursts land two to three times an episode.
- **State stays lawful.** Three appended features, all
  aggregate: the focal course's pass-mark bucket, whether a
  teacher rule is live on it, and the focal item's kind. The
  banned-trait pins keep passing (the feature list is pinned
  against the Firewall, and the new pins cover the new features);
  shadow reads the two rule-tier features from the live tier in
  the same aggregate way, and records focal_kind honestly as the
  follow-up shape (checking jobs are worked from the Check work
  page, not the spine).
- **A fair race.** The twin-v2 baseline sees the same state and
  respects teacher pass marks too — it answers a high bar a step
  earlier and never contacts an unreadable page. Same reward
  components, reported separately; same discipline: 40,000
  episodes, new seed 20261208, held-out evaluation (seed 987654,
  300 episodes) against the baseline, fairness slices per course
  plus new per-kind slices.
- **Report Card v2** (`policy-v2.json` ships; 18,680 states
  visited; learning curve 54.8 → 113.7 mean return per block).
  Policy vs baseline per episode: resolved 19.81 vs 19.32,
  misses avoided 5.35 vs 4.80, missed deadlines 6.52 vs 7.06,
  escalations 5.36 vs 15.05 — and the one worse component,
  notification fatigue 0.91 vs 0.00, stated plainly. The card
  carries named rule replays: in episode seed 669869700, after
  two teacher rules went live, the baseline escalated five times
  in twelve steps; the policy escalated zero times and resolved
  24 jobs to the baseline's 20. Full card and reading in
  `docs/BRAIN_LAB.md` (Run 3).
- 9 tests in `tests/test_brain_v2.py` (features lawful, pressure
  model, rule events land/retire, bursts land, the unreadable
  page's honest path, baseline pass-mark respect, card v2 shape,
  shadow's v2 state); the two shape-bound v1 pins were extended
  to the longer state with their assertions untouched. 501
  pytest green in both trees.

### 34. Checking without an answer key — and a correction memory (v2.0.0-beta.48, 2026-12-09)

The owner's order, over a screenshot of the beta.44 Check work
form: "NO answer keys — then what will be the use case to fasten
everything. Use AI brain top class to check the sheets yourself,
and if teacher finds some problem in the assignment then
ZeroTape remembers it and applies for further checking."

- **No key anywhere.** The answer-key field is gone from the
  form and from the job door. A job is created from the
  assessment name, the course, the QUESTIONS, optional marking
  notes and the students' files. The questions come three ways:
  pasted as the question paper, uploaded as a file (read like a
  submission — text directly, a photograph through the provider's
  vision, a PDF by best-effort extraction), or not supplied at
  all, in which case the evaluation reads them from the sheets
  themselves, since the questions are commonly printed on them.
  A paper that cannot be read falls back to the sheets with a
  plain note on the job — never a silent swap. The old
  `answer_key` column stays in the table for rows written before
  beta.48; it is never surfaced as a key again.
- **Marks from the paper, or proposed.** Where the paper prints
  per-question marks ("Q1 (10 marks)"), the split is read from
  it. Where it prints none, the evaluation proposes the split
  and the report shows it labelled as proposed — the teacher
  sees it before confirming. The teacher's marks-per-question
  rule (beta.44's template) still binds as the stated source
  when one is live.
- **The AI checks on its own.** The evaluation judges each
  answer against the question, the model's own knowledge, the
  marking notes, the teacher's live rules in her exact words
  (beta.46, unchanged) and her earlier corrections. Every report
  carries the judged-against line — "Checked against the
  questions …, your marking notes, your rules, and your earlier
  corrections — no answer key was used" — with each part present
  only when it truly took part. Findings the model marks unsure
  are carried through and shown as "Needs your eye" rather than
  stated flatly. The Master Spec laws are unchanged: suggested
  marks only, teacher confirmation records the final mark, late
  deductions by code, similarity evidence never a verdict,
  unreadable pages never guessed; under the local provider the
  deterministic parts run and the evaluation says honestly it
  is waiting for a live provider.
- **The correction memory (the heart).** `checking_lessons`:
  when a teacher, while confirming, writes a correction in
  words, marks a finding wrong, or changes a suggested mark, a
  lesson is stored — teacher (the job's creator), course, her
  words (or a plain statement of the mark change / wrong
  finding), what it attached to, timestamp — and audit-chained
  (`checking_lesson`). A new lesson immediately re-runs the
  still-unconfirmed reports in the same batch with the lesson
  included; a report whose suggestion actually changed is
  marked "adjusted by your correction" (`checking_lesson_applied`
  in the chain, with the count). Lessons ride into every future
  job for that teacher + course as explicit instructions and are
  cited in each report ("Applied from your earlier correction:
  …"). The Check work page lists her lessons with a retire
  control; retiring stops a lesson applying and is chained
  (`checking_lesson_retired`). Scope is strict: the teacher who
  taught it, that course only (a job with no course chosen is
  its own scope — its lessons apply to her later course-less
  jobs and nowhere else) — mentor parity on every door,
  students get 403, a non-owner retire reads as not-found, and
  lesson text never reaches a student's own results.
- **Pins.** `tests/test_beta48.py` (18): the three question
  modes with their judged-against lines, the unreadable-paper
  fallback note, marks read from the paper, the proposed split
  shown as proposed, unsure findings carried through, the
  correction heart end to end (batch adjustment + future-job
  citation + chain), retire, teacher/course scoping, the
  mark-change and wrong-finding lessons, and the student-leak
  guard. Four neighbouring-case pins ride along (the
  sweep the owner ordered the same morning): an empty batch is
  refused in plain words, a whole batch of unreadable pages
  stays honest, a lesson cannot move what code decides (the
  late deduction and the pass line), and a lesson that
  contradicts a live rule is surfaced to the evaluation beside
  the rule — never silently resolved. The beta.44 suite was
  adapted to the questions door with its pins intact. 519
  pytest green in both trees; frames
  in `.shotwork/beta48/`. Live checking runs on the owner's Mac
  with his keys; on this machine the flow is proven against the
  in-repo test double, as everywhere in the suite.

### 35. The record-answering sweep — every family cross-verified (v2.0.0-beta.49, 2026-12-09)

The owner's live test (Teacher seat, demo class) deflected two
questions the record could answer — a failing-count question
answered with decision counts ("Decisions so far: ."), and a
top-scorer question sent to general knowledge. Under his
standing instruction (examples are symptoms, not scope), the
whole record-answering surface was swept: every family ×
multiple paraphrases (casual, typos, word order, seat-relative
"my subject / my class") × every seat × both /centre and
/ask, against the demo class, and the failure classes fixed
at the class level in `services/ask.py` and `services/centre.py`:

- **New deterministic families.** `failing_count` — per subject
  in the asker's beta.45 world: the count in words ("seven of
  thirty students"), names only when asked, the share stated
  as a share when a percentage is asked ("23% of the class,
  about one in four" — a share is never dressed as a count),
  the pass line read from her live teacher rule where one
  exists (`teacher_rules.pass_mark_for`), else the built-in
  50; a named outside course earns the not-your-course answer;
  a student hears only her own standing. `top_scorer` — the
  narrow superlative family ("scoring maximum", "top scorer",
  "highest score in my…"): per subject, ties named together
  (SCM's top is a four-way tie at 19 of 20), a student hears
  only her own best. `standing` — first-person marks ("how am
  I doing", "my score in python") and named-student shapes for
  staff, world-filtered; a student asking for a classmate gets
  the privacy line plus her own standing. `rules_in_force` —
  the pass mark per course with its source (her rule cited /
  the built-in line) and her live rules word for word.
  `jobs` — her own jobs grouped Needs you / Waiting / Done
  from the spine. `checking_results` — a student's confirmed
  checking marks only.
- **Course names resolve.** `_named_module` now matches a
  course by the words of its name (longest token first,
  singulars included, a stoplist for generic words), after the
  code and id matches — "physics", "python", "maths (dca)"
  all land; and the rankings answer scopes by it, so "topper
  in SCM" is answered from SCM, not the overall aggregate.
- **Precedence and theft fixes.** The decision-count branch
  claims a "how many" question only when it names the
  decision world or uses a decision status word without
  naming another world, and an empty count is the plain
  sentence "No decisions have been recorded yet." The agent
  branch yields to any record signal ("list the students
  failing…" is no longer "The Student agent has suggested 0
  decision(s)"). The planner signal never claims an
  authority-shaped question ("who can change my deadline?").
  In the Centre, the deadline-move and extension matchers step
  aside for questions about people, and the meeting-request
  flow steps aside for meeting-status questions ("did the
  mentor agree to the meeting" reaches meet_status on both
  routes).
- **Scope leaks closed.** The planner and same-day-clash
  answers are built from the asker's world (the SCM teacher
  saw all 240 department deadlines with names; she now sees
  her 60); the at-risk answer gives a student only her own
  row; the deadline-collision answer likewise.
- **One pass line everywhere.** The rankings failing list is
  judged by the named course's pass line (her rule where
  live), labelled as such — so a teacher's 75% rule moves
  the failing count, the rankings line, the watchers (beta.46)
  and the rules answer together, pinned in the battery.
- **The battery is permanent.** `tests/test_beta49.py` (84
  tests): the paraphrase battery as data (66 cases × both
  routes), the owner's two questions verbatim, the precedence
  traps, the teacher-rule coherence pin, arranged-job and
  confirmed-checking pins, and a privacy net that fails if any
  student answer names a classmate. Every battery answer is
  also asserted fragment-free (no ": .", no dangling colon)
  and record-sourced. Found on the way: the Brain Lab
  report-card test inherited its world from the previous test
  file's leftover database — it now pins its own world
  through its fixture. 603 pytest green in both trees.

### 36. Understanding-first — the AI reads, the tools answer (v2.0.0-beta.50, 2026-12-09)

The owner's architecture order: "We don't want it this way, we
need the verdict" — the pattern-matching gatekeeper as the
first reader of a question is rejected — and, minutes later,
"and proper fluency of ai, like you obv." Built as
`backend/app/services/understand.py`, hooked into both
question routes (`ask.answer` and the Centre's
`_routed_question_turns`, via `ask.routed_answer`) BEFORE the
deterministic router.

- **Selection.** With a live provider configured, the model
  receives the question and the tool list and replies with
  strict JSON tool choices (tool, course, person — capped at
  three). The registry holds 25 tools: the beta.43.1/49 signal
  families (dispatched through `_record_intent_answer` with a
  forced signal) plus the builders factored out of
  `fixed_answer` (decision counts, at-risk, collisions,
  vetoes, contracts by agent, agent trust, cost, audit chain,
  who-does-what, meet status, triage, check). A supplied
  course/person the text does not name is appended to the
  effective question so the builders' own scoping sees it —
  no builder changed its computation, and every tool result
  is seat-scoped by the beta.45 world exactly as the pattern
  path scopes it.
- **Composition.** A second call writes the answer from the
  tool facts alone, under the voice laws: fluent connected
  sentences; names, numbers and verdicts verbatim; plainest
  English, no short forms; counts in words; a share stated
  as a share. The composer may change wording, order and
  flow — never a fact.
- **The grounding check.** Before a composed answer is
  shown, every number (digit or word form), every full name
  (capitalised sequences) and every course code in it must
  trace to the tool-returned facts (summaries + results).
  Anything untraceable rejects the composition and the
  tools' own deterministic rendering is shown instead. The
  answer's results carry `tools_used`, `tool_answers` and
  `rendering` ("ai composed" / "deterministic"), and the
  console's grounding card shows them — the exchange is
  audit-chained as every question turn is.
- **Degradation, never invention.** Local provider → the
  layer returns None immediately (the offline floor is the
  beta.49 net). Provider error, malformed selection JSON, an
  empty selection, or every chosen tool returning nothing →
  None, and the deterministic path answers as before. An
  order in the Centre never reaches this layer (pinned).
  Negotiation and decisions are untouched — B8 stands.
- **Tests.** `tests/test_beta50.py` (21): the owner's two
  questions through the AI-led path (scripted double) and
  through the offline floor, on both routes; traps — an
  untraceable number rejected, an untraceable name rejected,
  a tool aimed outside the teacher's world returning only
  the refusal, a student-seat composition naming the class
  topper rejected; malformed selection and provider failure
  degrading to the pattern path; a nine-case battery across
  families and seats through the double; parser and
  grounding-check units. Two pre-existing tests that pinned
  the old architecture literally (the adviser "never
  called", the free-form pack as call one) were restated to
  the new architecture with their protective intent intact
  (`test_ask_freeform.py`, `test_centre_conversation.py`).
  624 pytest green in both trees. Frames
  `.shotwork/beta50/` show the two questions answered in the
  console through a scripted-double provider (labelled:
  test-double driven; live composition runs on the owner's
  Mac with his keys).

### 37. Checking fix pass + Check work de-slop (v2.0.0-beta.51, 2026-12-17)

From the owner's live test: a scanned student PDF yielded over
twelve million characters of extraction garbage, stored whole,
breaking every AI evaluation behind a generic waiting line.

- **Bounded, clean extraction for every file kind** — text, code,
  notebook, PDF, photo reading and pasted questions are capped at
  60,000 characters and cleaned of control characters and lone
  surrogates at read time. Nothing stored or sent onward is
  megatext or encoding poison.
- **Garbage extraction refused honestly** — a scanned PDF whose
  "text" is noise reads as could-not-read with a plain pointer to
  page photographs, which the vision provider then reads. Typed
  PDFs read as before.
- **Real failure reasons in plain words** — free limit, refused
  key, timeout, missing model and no-live-AI are different notes
  with different fixes; the generic line is gone.
- **Vision routing** — when the main provider is text-only (Groq)
  and a Gemini key is configured, page reading routes to Gemini.
- **Long chat/vision timeout in code** (90 seconds); negotiation
  calls stay brisk. No `.env` line needed for checking.
- **Evidence comparison bounded** — a huge code file cannot blow
  the parser; structure checking steps aside honestly.
- **Check work de-slopped** — narration essays cut; short labels,
  one-line job rows, findings + suggested mark + confirm +
  correction. "One piece of work" grammar fixed class-wide.

Laws untouched: no answer key, suggested marks only, the teacher
confirms every final mark, late deductions by code, similarity
never a plagiarism verdict, unreadable work never guessed.
19 new tests (`tests/test_beta51.py`); 643 pytest green in both
trees. Frames `.shotwork/beta51/` (test-double driven, labelled;
live checking runs on the owner's Mac with his keys).
