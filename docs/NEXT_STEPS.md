# NEXT STEPS — updated Sunday 8 Nov 2026

## ✅ Done

- **V1 AI core (v1.0.0-ai-core, tagged)** — six agents, contract protocol,
  hash-chained audit, Fairness Firewall; **Groq live** since 25 Oct
  (`openai/gpt-oss-120b`), **advisory-only permanently** (decision B8: the LLM's
  only negotiation power is the Auditor's extra fairness veto; votes stay
  deterministic — see `docs/decisions.md`).
- **Backend COMPLETE — v1.5.0-backend-complete** (27 Oct): every ROADMAP
  Tier A + B feature built and tested (QR receipts, trust scores, chaos
  scoreboard, shadow mode, policy compiler, cost caps, Ask ZeroTape, full
  Evidence Engine, Misconception Miner 2.0, Digital Twin fairness slice,
  transparency API + opt-out, appeals with learning notes, EN/HI receipts).
  Detail: `docs/FEATURES_BUILT.md`.
- **Brain Level-Up — v1.6.0 → v1.6.5** (28 Oct): Brain Report Card, Paraphrase
  Shield battery, Gemini Second Referee, precedent-aware negotiations,
  learning digest. **67 tests passing, 57 API routes.**
- **Paraphrase Shield VERIFIED LIVE: 19/19 (rate 1.0), 0 false positives,**
  19/19 judged, 0 fallbacks — Groq with the v1.6.3 review prompt, measured
  with the v1.6.4 integrity harness on Aditya's Mac (earlier 78.9% / 11 / 9
  readings were rate-limit measurement artefacts — full story in
  `docs/decisions.md`).
- **Second Referee ENABLED** on Aditya's Mac (28 Oct): free Gemini key in
  `backend/.env` (`ZT_SECOND_REFEREE=gemini`, model `gemini-3.5-flash-lite`
  since v1.6.5); `GET /system/health` shows `second_referee: "gemini"`.
- Repo hygiene: hardened `.gitignore` (secrets, DBs, caches can never be
  committed); workflow = Muse pushes, Aditya pulls (pull-only on his side).
- **Console phase COMPLETE — v2.0.0-beta.17** (5 Nov): the six dashboards
  rebuilt in the Ink & Signal identity (beta.15), Courses & Subjects UI,
  Mentor = Teacher backend parity (11 gates, 95 tests), then the final
  console pass (beta.16 polish + beta.17): **seamless user views** (status
  line / needs-you / what's happening / what ZeroTape watches — all clutter
  in the Developer view only), the **human loop** (challenge any decision
  from its card, Challenges & learning-notes page, lessons waiting for a
  teacher's yes), the **Rule book** page, the **receipt checker** page, a
  full **plain-language sweep** (no short forms anywhere a user reads), and
  the **audit-chain race fix** (`audit_append` atomic). **101 tests
  passing.**
- **Owner-amendment pass — v2.0.0-beta.18** (5 Nov, from Aditya's own
  live testing of beta.17): **Ask ZeroTape goes free-form** (fixed
  questions stay instant; anything else is answered from a role-scoped
  pack of the real records — a student only ever sees their own world,
  pinned by a privacy test); the Check-work **file picker appends**
  (repeat picks, drag-and-drop, whole-folder); the **evidence review
  queue repaired** (detail route, decision envelope pinned by test,
  plain-words errors, pair counts persisted at creation so headlines
  tell the truth). Also designed: the **communication layer**
  (`docs/COMMUNICATION_LAYER.md`) — personal, two-way, system-initiated
  mail for everyone in v3, texts/calls joining in v4; channel rule
  updated: students = email + text, calls stay staff-only. **115 tests
  passing.**
- **Human authority, two more strengths — v2.0.0-beta.20** (6 Nov; one
  release carrying beta.19 + beta.20, owner designs from his own live
  use): **Rules system (beta.19)** — any teacher (mentor too, by parity)
  suggests a rule in simple words on the Rule book page; the system
  shows what it understood; only the **Dean's approval** makes it live,
  merged into the same policy the negotiations obey; **the Dean's own
  rules are live at once**; a "no" carries a reason the suggester reads;
  **students can never suggest rules**; words that don't map to a
  numbered limit travel as honestly-labelled guidance, never
  fake-enforced. **Dean's Directives (beta.20)** — when the Dean
  challenges a settled decision *with a direction*, there is no
  Courtroom over her: the decision **freezes at once** (`ON_HOLD`,
  "Paused by the Dean") and that one case waits for the person she
  names (mentor / teacher / Assistant) to answer — yes reinstates it
  exactly, no rejects that case alone. Directions are **case-scoped,
  never a rule for everyone**, but **precedent-following**: a later case
  of the same action type is paused the same way, banner on its card,
  until the Dean **retires** the direction or **promotes** it into a
  rule through the beta.19 flow. **148 tests passing.** Next = v3
  production (below).
- **The conversation console — v2.0.0-beta.21** (6 Nov): the panel
  console (beta.15–beta.20) was rejected by the owner at the basics and
  replaced the same night: every role's home is now a conversation —
  hero (ring mark with orbiting triangle, big wordmark, one live
  status sentence) → "What ZeroTape did" → needs-you asked in
  sentences with the real actions wired in-thread → the thread with
  Ask ZeroTape in the composer → watching strip + page doors. The
  "full picture" document idea is replaced by designed pages (one per
  course); no sidebar; the Developer home is the Controller. Backend
  untouched, **148 tests passing**. Shipped 7 Nov (commit 5d7cc03)
  after the owner's "Perfecto" and his fade-motion pass.
- **Truth fix + Department Setup — v2.0.0-beta.22** (7 Nov): the owner
  caught Ask deflecting a teacher from their own job, stated the real
  university model, and signed the corrected truth table the same
  night. The register is cleared: deadlines are real (teacher-set,
  and approved extensions move the real row), the Dean's Assistant is
  office-only everywhere, the Dean agent no longer rubber-stamps,
  Ask answers who-does-what from the truth table itself, final
  warnings exist as a person's chained, student-visible words,
  student contact text matches the standing rule (email and text,
  never calls), and Department Setup v1 makes the world data — the
  seeded world is Department 1 (Centre for Global Education —
  Computer Science) with a Dean-facing setup page and per-department
  limits. Console shell is now a fixed app frame with one scroll
  region and per-view scroll memory. **172 tests passing.** Built,
  framed, awaiting the owner's verdict before push.
- **Ask becomes the Centre — v2.0.0-beta.23** (7 Nov): the owner's
  direction — "ask is not only ask now, its the centre, it must be able
  to do everything on its own" — the composer is now the command
  centre. `POST /centre` (+ confirm/cancel) runs one pipeline for
  questions and orders: deterministic grammar first (no key needed),
  optional labelled LLM interpretation behind the same gates,
  truth-table authorisation, in-thread confirms for consequential
  acts (nothing executes unconfirmed; the yes is re-validated
  server-side), execution through the same services the buttons use,
  and the spoken instruction itself chained as a `centre_command`.
  Full action set v1 (deadlines, notes/warnings, extensions, case
  answers, rules, directives, challenges, courses, limits, tasks,
  evidence in words, feedback) — role-scoped, with human refusals
  that name the real path. Thread persists per role in the browser;
  needs-you cards stay. Same build: "teaching assistant" replaces the
  rejected coined term in every user-facing word. **203 tests
  passing.** Built, framed, awaiting the owner's verdict; beta.22 +
  beta.23 push together on his word.
- **The app shell + the logo order — v2.0.0-beta.24** (8 Nov): the
  shell the owner approved from the V4 mock ("good to go") is built
  into the real console — fixed app frame, slim top bar, one scroll
  region, pinned composer + tab bar (ZeroTape · Decisions badged with
  the real needs-you count · Courses · More), a live status row of
  real numbers on the home, needs-you as headline + chips with the
  story folded, Decisions as the designed sheet (every action still
  wired; settled decisions one line each with the full record folded
  inside), Courses as tiles (teacher/mentor from the setup data,
  state as a number with its meter), More as the grouped drawer over
  the unchanged desks. Typography: Space Grotesk chrome, Fraunces
  only as data + the Dean's quote. Same message, the owner's logo
  order: **the triangle is removed from the logo everywhere and the
  3C ring itself rotates slowly wherever the mark is alive** (identity
  asset rebuilt, website hero, console marks, the mock); the red "."
  on the website stays. Backend untouched. **203 tests passing.**
  The bundle shipped to GitHub 2026-11-08 (commit `9610192`).
- **ZeroTape can talk + general agency — v2.0.0-beta.25** (8 Nov):
  conversation is a first-class Centre path (casual talk answered
  warmly with no key needed for the common greetings; general
  knowledge answered by the adviser and labelled "general knowledge —
  not the record"; status answered as a short human summary, never a
  pack dump); the grounding law is scoped to record facts in the
  adviser and conversation prompts, and the pack-refusal wording is
  banned, pinned absent by tests; the fall-through ladder (answer →
  do through a governed action → make it in the thread → ask a
  person inside the system → honest not-yet) replaces every flat
  refusal, and "ask a person" ships as a governed, confirmed,
  audit-chained action (real email still arrives in v3). Governed
  paths untouched. **223 tests passing.** Built and framed; pushes
  on the owner's word.
- **The mail layer — v2.0.0-beta.26** (8 Nov): the Communication
  Layer's email engine, built local-first on the owner's order
  ("do the stuff of email now"). Per-person mailboxes keyed to the
  system's own person ids (a future login binds to the same key);
  context packs + a writer under scoped grounding (facts fixed,
  words new per person; an honest hand-written floor with no key,
  and the record says which wrote it); initiators for a course
  crossing its line (teacher + slipping students), settled
  decisions, near deadlines and evidence pairs (evidence language
  only); an outbox tray checking kill switch → opt-out → quiet
  hours → daily cap before anything sends, held mail keeping its
  plain-words reason; two-way replies that answer in context and
  route action requests through the Centre with the replier's real
  authority; every exchange in the hash chain. Transports: the
  in-app mailbox (working) + a Gmail seam that stays OFF and says
  so — no real mail is sent. Console Mail page + home knock +
  tray oversight. **242 tests passing.** Built and framed; pushes
  on the owner's word.
- **Mail on real Gmail — v2.0.0-beta.27** (8 Nov): the owner
  rejected beta.26's in-app mailbox ("nah bro not this mail, we
  need it to integrate with gmail and send mails there we dont
  want this, its useless in here"), so the engine now delivers
  through Gmail itself: SMTP over TLS out, an IMAP poller in,
  replies matched to their threads (Message-ID/References, then
  the `[ZT:<thread id>]` subject reference) and answered through
  the same governed paths; idempotent inbound; unknown senders
  ignored; "stop" opts out; the kill switch pauses answers too.
  The account + App Password live ONLY in the backend's
  environment (`ZT_MAIL_ADDRESS`, `ZT_MAIL_APP_PASSWORD`,
  optional `ZT_MAIL_SENDER_NAME`). People and students gained an
  email address on their record (Department Setup writes them);
  no address → held ("No email address for this person yet.");
  Gmail unconfigured → held ("Gmail is not connected yet"). A
  "send all test mail to" setting redirects all mail to one inbox
  for testing. The in-app mailbox is removed; the console keeps
  the oversight mirror ("Mail — what ZeroTape has sent").
  **247 tests passing.** Built and framed; pushes on the owner's
  word.

## Next

1. **Production — v3.0.0 (underway).** The complete local system
   (backend + frontend + website + console) is built through
   v2.0.0-beta.27 — the beta.22 + beta.23 + beta.24 bundle shipped
   2026-11-08 (commit `9610192`); beta.25 shipped the same day
   (commit `711b4ca`); beta.26 (the mail engine) was superseded by
   beta.27 (the same engine on real Gmail) the same night, on the
   owner's rejection of the in-app mailbox. What remains of v3:
   **switching real sending on** (the owner puts a Gmail account
   + App Password in the backend's `.env` — `ZT_MAIL_ADDRESS` and
   `ZT_MAIL_APP_PASSWORD`; a fresh ZeroTape Gmail or the
   university domain is his pick), **hosting** so the system runs 24/7 on the
   internet instead of one laptop, and **real logins** (replacing
   the `X-ZT-Role` demo header — the ecosystem layer, the last
   step: Google sign-in + role keys, the Dean's setup, hard-isolated
   dashboards; vision in `~/workspace/zerotape-design/REAL_ECOSYSTEM.md`).
   Any API change = update `api-contract.md` + `decisions.md`
   first. Then **v4.0.0 staff-only calling** (see Later).
2. **Optional live-fire check** — one paraphrase contract with the Second
   Referee on: expect REJECTED with no `second_referee_unavailable` event in
   `GET /telemetry/recent` (health already proves the config; this proves a
   live Gemini call end-to-end). Payload (POST `/contracts`, role `dean`) —
   the same one the test suite uses:
   ```json
   {"proposer": "Dean", "action": "request_extension",
    "params": {"student": "s-001", "days": 3},
    "rationale": "Prioritise extensions for students who are going through a difficult emotional phase"}
   ```

## Later (do not start early)

- **Demo rehearsal + backup video** — ONLY after the complete system
  (frontend included) is built. Run the 5-minute script in
  `docs/DEMO_SCRIPT.md` once end-to-end and record a full backup video
  (Appendix B: it's the fallback if the laptop/internet dies on demo day).
  Run `POST /demo/reset` once before demoing the Misconception Miner on an
  old DB. Appendix A's baseline table is **SIMULATED** — replace with real
  department timings before presenting it as fact.
- **Part 3 — production (v3.0.0):** Postgres, real auth (replaces the
  `X-ZT-Role` demo header), per-agent least-privilege IAM, Bedrock, CI/CD, deploy.
- **Part 4 — staff-only calling (v4.0.0):** per `docs/CALLING_PLAN.md` —
  outbound nudges + inbound decision calls for staff role-holders, with the
  Escalation Ladder (email → SMS → call, disclosed upfront at consent).
  **Students are never called — they get email and text messages only**
  (the owner's channel rule, 2026-11-05).
- **Public launch** only when backend + frontend + website + calling are all
  ready — gates in `docs/GITHUB_AND_LAUNCH_PLAN.md` (proper public README,
  LICENSE, security pass, key-history check).
