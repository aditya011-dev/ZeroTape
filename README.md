<p align="center">
  <img src="frontend/src/console-login/zerotape-logo.png" alt="ZeroTape" width="110" />
</p>

<h1 align="center">ZeroTape</h1>

<p align="center"><strong>An Autonomous University OS.</strong></p>

<p align="center"><em>Universities don't fail students with bad intent. They fail them with latency.</em></p>

---

ZeroTape is a working operating system for a university department. Six
role-specific AI agents — Dean, Student, Mentor, Dean's Assistant, Red-Team
Auditor and Developer — watch the department's real record, detect
administrative problems early, **negotiate a fix under a formal contract
protocol, act only on consensus, and seal every step into a tamper-evident
proof chain**.

An extension request, a teaching-assistant allocation, a class quietly
falling behind, a clash of deadlines — the things that normally take days of
email chains and office visits are detected, decided and documented in
minutes, with a receipt anyone authorised can verify later.

Every person in the department gets **their own ZeroTape**: a personal agent
that knows their role, their courses and their work, speaks in plain
language, takes a job once and owns it end to end — chasing, following up
and reporting back with proof.

## The problem

University administration is not slow because people don't care. It is slow
because information lives in inboxes, decisions need five people's
availability, and nobody can see the whole picture at once. A student waits
four days to learn whether an extension is approved. A teacher finds out a
third of the class is failing after the exam, not before. A Dean approves
decisions she cannot later reconstruct or defend.

ZeroTape removes the waiting, not the humans. People keep authority;
ZeroTape removes the latency around them.

## How ZeroTape is different

**It negotiates; it doesn't just predict.** Most "AI for education" tools
flag a risk and stop. ZeroTape's agents propose a concrete action, object,
counter-propose and vote under a contract protocol — then execute only what
reached consensus, and escalate deadlocks to a named human.

**The AI talks. The rules decide.** Language in ZeroTape is fluent and
human-like, powered by live language models. But authority checks, votes,
marks arithmetic and execution are deterministic code. A language model can
advise, word a letter, or raise a fairness veto — it can never approve,
vote, or invent a fact. Every number a user hears is computed from the
record, and a grounding check rejects any composed sentence whose numbers
or names don't trace back to that record.

**Everything is provable.** Every decision, rule, correction and letter is
sealed into a SHA-256 hash chain. Change one record and verification breaks
at exactly that entry. A decision made in October can be reconstructed and
defended in March.

**Fairness is enforced in code, not promised in a policy.** A Fairness
Firewall makes it structurally impossible for a decision to use race,
ethnicity, religion, mental health, postcode, gender, disability, caste,
nationality or sexual orientation — including disguised or paraphrased
references, which live referee models are there to catch. The Red-Team
Auditor holds a hard veto no majority can override.

**It checks work without an answer key — and learns from corrections.** A
teacher uploads student work — typed, code, notebooks, PDFs, or photographs
of handwritten pages. ZeroTape reads it, judges it against the question and
its own knowledge, cross-checks the class for similarity evidence, and
suggests marks with findings. The teacher confirms; only then is a mark
final. When she corrects ZeroTape, the correction is remembered and applied
to the rest of the batch and every future batch, cited in the report.

**Rules teachers write are rules the machine enforces.** A teacher can say
"every student must score 75% to pass" in plain words. A Dean agent checks
it for validity, fairness and conflict with university policy, it goes live
for her classes immediately, and the human Dean is told at that instant,
with the power to retire or promote it. Core university rules stay
untouched; teacher rules bind only where she teaches.

**Each seat sees its own world.** A teacher sees her subjects, a mentor her
class, a student their own courses, the Dean the whole department. The
scoping is enforced by the backend, not hidden by the interface — data
outside your world never reaches your screen or your answers.

**It has its own trained brain — kept on a leash.** ZeroTape includes a
reinforcement-learning policy trained in a digital twin of a department,
learning when to nudge, wait, suggest or escalate. It runs in shadow mode,
recording what it would do without acting, and is promoted only when a
human approves its report card against the rules baseline. It proposes;
rules, authority and fairness dispose.

## How it works

```
        watch the record ──► detect a problem ──► propose a contract
              ▲                                            │
              │                                            ▼
        report back with proof ◄── execute ◄── agents object / counter / vote
                                                   │
                                          deadlock ▼
                                          escalate to a named human
```

Every action runs as a contract:

`PROPOSED → OBJECTED → COUNTERED → VOTING → COMMITTED / REJECTED / ESCALATED`

Maximum three rounds, simple-majority quorum, Auditor hard veto on fairness
grounds. Alongside the negotiation core, an always-on watcher engine sweeps
the record every fifteen minutes — deadlines closing in on struggling
students, courses crossing the failing line, deadline clashes, jobs waiting
too long — and acts through the same governed paths, with mail gates,
quiet hours and opt-out respected.

## The six agents

| Agent | Its job |
|---|---|
| **Dean** | Holds department authority; approves rules, receives escalations, sees everything at a glance |
| **Student** | Represents the student's standing and interests in every negotiation |
| **Mentor** | Owns a class's wellbeing; first responder for clashes and falling-behind students |
| **Dean's Assistant** | Runs the Dean's office work — scheduling, letters, follow-ups |
| **Red-Team Auditor** | Attacks every proposal for unfairness or weak evidence; holds the hard veto |
| **Developer** | System controller; full machinery view, setup and oversight |

Mentor and Teacher hold equal authority everywhere in the system. The
Dean's Assistant sits outside the academic chain and handles office work
only. Teachers alone handle exams and deadlines.

## What each person gets

- **Students** — one plain status line, what's coming, their own standing
  and confirmed results, and an agent that answers from the real record.
  Students are reached by email and text, never by call.
- **Teachers** — their classes first, a check-work queue that marks without
  an answer key, below-the-line students named early, and rules they write
  in plain words enforced literally in their classes.
- **Mentors** — their class's whole picture, mentees who need a look,
  deadline clashes flagged before they land.
- **The Dean** — the department at a glance, instant notice of every teacher
  rule, read-only oversight of stuck work with one action: remind. The Dean
  never has to check finished work; approval gates sit at the front, where
  work is assigned.
- **Everyone** — a conversation that understands any phrasing, answers
  fluently from the record, takes jobs and owns them end to end, and says
  plainly when something is not in the record instead of guessing.

The console is deliberately calm: minimalist glass, one lime accent, plain
English with no abbreviations, counts in words ("seven of thirty students
are under the pass mark"), and at most a handful of things that need you.
All machinery — hashes, provider details, job internals — lives in the
Developer view only.

## What ZeroTape deliberately never does

- **No automatic final grades.** Marks are suggested; a teacher's
  confirmation makes them final.
- **No plagiarism verdicts.** The evidence engine reports separate
  per-method similarity evidence and may suggest a viva. Similarity is not
  plagiarism; a human decides.
- **No AI-writing detectors as evidence.**
- **No training on student or staff content**, and no silent
  self-modification. Model weights change only in deliberate, recorded
  training runs.
- **Students are never called.** Staff channels are email, text and call;
  student channels are email and text.
- **No decision without a receipt.** If it isn't in the proof chain, it
  didn't happen.

## Tech stack

| Layer | Technology |
|---|---|
| Backend | Python, FastAPI, SQLite |
| Frontend | React, Vite, Tailwind CSS |
| Language models (advisory) | Groq (`gpt-oss-120b`) primary, Gemini for long-document and second-referee work, deterministic local provider as offline fallback |
| Decision core | Deterministic rules engine, contract negotiation protocol, policy compiler |
| Proof chain | SHA-256 hash-chained audit log with plain-language receipts |
| Learning brain | Tabular Q-learning policy trained in a digital twin (shadow mode) |
| Evidence engine | Text, code, AST and notebook similarity (shingle-based, starter code excluded) |
| Mail | Real Gmail over SMTP/IMAP, threaded, gated, proof-chained |
| Sign-in | Google OAuth 2.0, role claims verified against the roster, single-use role keys |
| Integrations | D2L / Brightspace connector (per-person OAuth, read-first) |

The deterministic core runs fully offline. Live language models improve
wording, reading and judgement calls; if a provider fails or is absent,
ZeroTape falls back to its own rules and says so — it never halts and never
fabricates.

## Architecture at a glance

```
┌─────────────────────────────────────────────────────────────┐
│  Console (React) — website · login · per-seat glass console │
├─────────────────────────────────────────────────────────────┤
│  Centre — understands any phrasing, calls record tools,     │
│           composes fluent answers, grounding-checked        │
├─────────────────────────────────────────────────────────────┤
│  Agents + contract negotiation · Fairness Firewall          │
│  Job-ownership spine · Watcher engine · Checking + lessons  │
│  Teacher rules · Evidence engine · RL brain (shadow)        │
├─────────────────────────────────────────────────────────────┤
│  FastAPI backend · SQLite record · SHA-256 proof chain      │
│  Gmail mail engine · Google sign-in · D2L connector         │
└─────────────────────────────────────────────────────────────┘
```

## Team

**Aditya Sharma** — backend, APIs and the AI core: the agent swarm,
negotiation protocol, fairness firewall, proof chain, checking engine,
reinforcement-learning brain and the understanding-first Centre.

**Pranjay Gurung** — frontend, graphics and 3-D modelling, and Python:
the landing experience, login and seat picker, and the visual identity
across the product.

ZeroTape is built at Chitkara University as a capstone project.

## Running it locally

Backend (from the repository root):

```bash
cd backend
python3 -m uvicorn app.main:app --port 8000
```

Demo class data (30 students, five subjects, every seat explorable):

```bash
cd backend
python3 run_demo_class.py
ZT_DB_PATH=./demo-class.db python3 -m uvicorn app.main:app --port 8000
```

Frontend:

```bash
cd frontend
npm install
npm run dev
```

Website at `localhost:5173`, the app at `localhost:5173/app`. Live language
models and mail activate from keys in `backend/.env`; without them the
deterministic core runs on its own.

## Status

Current version **v2.0.0-beta.51** — checking without an answer key with
correction memory (any file type read safely: scanned PDFs refused
honestly, page photos read by the vision provider, real failure reasons
in plain words), a full cross-verified record-answering surface, and the
understanding-first Centre. **643 automated tests** pass across both trees;
**170 API endpoints**. Detailed build history lives in
`docs/FEATURES_BUILT.md` and `docs/decisions.md`.
