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
- **148 pytest tests, all passing · 67 API routes** (`docs/api-contract.md`).
- **Frontend: v2.0.0-beta.21** — the official frontend lives in `frontend/`:
  an NYC-grade public front door (Ink & Signal identity, the exact final
  ring mark with its orbiting triangle, live brain data) plus a separate
  scroll-driven Experience — a real scanned brain (Science Museum Group,
  CC0) rendered as glowing scanlines that unravels into six ropes of long,
  loose individual strands with light pulses travelling along them, agent
  cores woven from fibre that flare and burn red-orange on their beats, a
  word-by-word story, a rope-strand Z finale and a plain-words guide, all
  tracked by a film-style HUD — and a Developers section whose portraits
  are made of particles that clear around the visitor's cursor — in front
  of the console, wired to the real backend, built against
  `docs/api-contract.md`.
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
| `v2.0.0-frontend` | **v2.0.0-beta.15** — front door (Developers section, B&W cut-out particle portraits, red accents) + Experience (NYC-replica strands, rope-built Z, exact logo) + the CONSOLE rebuilt in Ink & Signal with a semantic colour system (lime = good, amber = attention, rose = needs-you, blue = info), plain-words digest reports, Courses management, and Mentor = Teacher parity enforced in the backend (95 tests) — all in `frontend/`, wired to this API |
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
