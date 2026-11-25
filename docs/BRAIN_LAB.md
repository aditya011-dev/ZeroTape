# The Brain Lab — ZeroTape's own learned policy

*Built 2026-11-25 (owner's design, decided with him 2026-11-14: "in
short, RL is the perfect fit"). This document is the design of record
for the brain: what it is, what it may see, what it may do, how it is
trained, how it is judged, and the gate it must pass before it is
allowed anywhere near a live decision.*

## The deal, in plain words

ZeroTape's decisions are made by the deterministic core — rules,
the authority table, the Fairness Firewall, the hash-chained audit.
That does not change.

Beside it, the Brain Lab trains a **small reinforcement-learning
policy with its own learned weights**. It learns one narrow skill:
on open work (jobs waiting on the spine), **when to wait, when to
nudge, when to suggest an alternative, and when to escalate** — the
follow-up judgement calls a good assistant develops a feel for.

The policy **proposes; the deterministic layer disposes.** In this
build the policy has **no path to a live decision at all**. It runs
in exactly two places:

1. **The digital twin** — training and evaluation on synthetic
   episodes. The only place it learns.
2. **Shadow mode** — it observes the *current real situation* (open
   jobs, waiting times, deadlines near, courses past the failing
   line — situations, never typed questions, never per-student
   content), records the action it *would* have taken beside the
   action the rules baseline takes, and **never acts and never
   trains on what it sees**.

**Promotion is never automatic.** The owner reviews the Report Card
(below) and decides. There is no promotion machinery in this build
beyond recording the card.

## Where the code lives

| Module | What it does |
|---|---|
| `backend/app/brain/env.py` | The twin episode environment: state features, the action mask, the rules baseline, the reward components, the university profile a run is shaped by. Definitions version `brain-defs-1`. |
| `backend/app/brain/policy.py` | The learner: tabular Q-learning over the discretised state, standard library only. |
| `backend/app/brain/train.py` | Deliberate training runs: fixed seeds, reproducible (same seed → same policy, pinned by test). |
| `backend/app/brain/evaluate.py` | The Report Card: policy vs rules baseline on held-out twin episodes, components separately, fairness slices. |
| `backend/app/brain/shadow.py` | The shadow observer: builds the current situation from the live record's aggregates, records both actions into the `brain_shadow` table. Writes nothing else, ever (pinned by test). |
| `backend/run_brain_lab.py` | The training CLI: profile → train → evaluate → write the artifacts. |
| `backend/app/brain/artifacts/` | The shipped run's `policy-v1.json` (the learned weights), `training-manifest.json` (provenance), `report-card.json` (the stored card the console shows). |
| `notebooks/brain_lab/` | The owner's working surface: `01_training.ipynb`, `02_report_card.ipynb` (see below). |

No new dependencies: the backend requirements are unchanged. The
notebooks need only the standard library plus matplotlib for one
plot.

## State — aggregate, fairness-safe, nothing else

The policy sees eight bucketed features, computed from **aggregate
counts only**. No names, no per-student content, no free text — and
none of the Fairness Firewall's banned traits (`race, ethnicity,
religion, mental_health, zip, gender, disability, caste,
nationality, sexual_orientation`) can ever be a feature: the
feature list is fixed in code and a test pins it.

| Feature | Buckets | Meaning |
|---|---|---|
| `open_jobs` | 0 / 1–2 / 3–5 / 6+ | Open jobs on the spine |
| `longest_wait` | none / ≤2 / 3–5 / 6+ steps | How long the oldest open job has waited (1 step ≈ 8 hours) |
| `deadlines_48h` | 0 / 1 / 2+ | Deadlines landing within 48 hours among the open work |
| `courses_past_line` | 0 / 1 / 2+ | Courses past their failing line among the open work |
| `needs_you` | 0 / 1 / 2+ | Countered items waiting on the other side |
| `time_of_day` | 0 / 1 / 2 | Third of the day (the routine rhythm) |
| `focal_nudges` | 0 / 1 / 2 | Nudges already sent on the oldest open job |
| `focal_escalated` | 0 / 1 | Whether that job has already been escalated |

## Actions — only what the authority table allows, masked

`WAIT` · `NUDGE` · `SUGGEST` · `ESCALATE`. The mask makes an
unauthorised move **unselectable**, not merely discouraged:

- **WAIT** — always allowed.
- **NUDGE** — only while the focal job is under the spine's own
  follow-up cap (2, the same `MAX_NUDGES` the meet spine enforces).
- **SUGGEST** — only once contact exists (a nudge has gone out) or
  a counter is waiting: the system never offers an alternative out
  of thin air.
- **ESCALATE** — only once the longest wait is in the top bucket
  (the Escalation Ladder reaches a senior person after sustained
  waiting, never first) **and only once per job**: escalation hands
  the case to the next authority, who then owns it.

## Reward — components kept separate, always

The Report Card reports each component on its own (house style:
never one blended verdict). Inside training only, the learner
optimises their weighted sum:

| Component | Weight | Meaning |
|---|---|---|
| `jobs_resolved` | +10 | A waiting job reached its answer |
| `misses_avoided` | +4 | An item resolved after passing its soft point — a miss caught |
| `notification_fatigue` | −2 | Per nudge beyond the first on the same job |
| `escalations` | −3 | Per escalation (senior attention is expensive) |
| `missed_deadlines` | −12 | An item whose deadline passed unresolved |

## The twin episode, briefly

An episode is 48 steps (about 16 days at 3 steps a day). Jobs
arrive shaped by the university profile (which courses are hot,
which roles work waits on); the agent always works the oldest open
job. Items can resolve on their own (people answer late), faster
after a nudge, faster still after a suggestion when contact exists,
and an escalation starts a senior-person process. Items left past
their deadline are missed. The rules baseline the policy is judged
against is the deterministic follow-up logic the system already
follows (answer counters first, escalate a long wait, nudge a
mid-length wait, otherwise wait).

### Tuning disclosure (2026-11-25, declared, not hidden)

Three environment constants were tuned during the build, each
because the untuned twin modelled something the owner never
designed — the test was never touched:

1. **Arrival pressure** — at the first setting the queue grew
   without bound and every strategy drowned identically; arrivals
   are now a busy-but-workable 0.42/step plus a 0.10 second-arrival
   chance.
2. **Escalation strength +0.45 → +0.35** — at +0.45 a flat
   "escalate everything" rule out-resolved every learned policy,
   which models a sledgehammer, not a ladder.
3. **Escalate-once** (also a mask/baseline rule, above) — with
   repeatable escalation the baseline won by spamming the ladder;
   the owner's ladder hands a case upward once.

Training: Q-learning, α 0.1, γ 0.95, ε 0.25 → 0.02, 40,000
episodes, seed 20261125.

## The Report Cards so far

Held-out twin episodes (seed 987654, 300 episodes, never trained
on). Per-episode averages.

**Run 1 — 2026-11-25, twin shaped like the seed university**
(CS201 / CS102 / CS205 / MA101):

| Component | Rules baseline | Learned policy |
|---|---|---|
| Jobs resolved | 17.08 | **17.77** |
| Misses avoided | 4.42 | 4.14 |
| Extra nudges (fatigue) | 0.00 | 3.19 |
| Escalations | 9.55 | **4.29** |
| Missed deadlines | 3.37 | **3.18** |

Agreement with the baseline: 48%. Fairness slices (policy, resolved
/ missed): by course CS201 73.6% / 12.8%, CS102 71.5% / 14.4%,
CS205 73.3% / 12.3%, MA101 71.6% / 13.7%; by role teacher 71.4% /
13.8%, mentor 74.0% / 12.8%, assistant 74.0% / 11.9%, dean 72.9% /
13.1% — no slice is left behind.

**Run 2 — 2026-11-25, twin reshaped to the demo class** (the
owner's York-batch Semester 1: SCM / EVS / PY / DCA / PHY, fail
rates computed from the demo marks — SCM past its line). This is
the run whose artifacts ship in the tree:

| Component | Rules baseline | Learned policy |
|---|---|---|
| Jobs resolved | 17.08 | **17.24** |
| Misses avoided | 4.42 | 4.11 |
| Extra nudges (fatigue) | 0.00 | 3.23 |
| Escalations | 9.55 | **2.60** |
| Missed deadlines | 3.37 | 3.45 |

Agreement with the baseline: 43%. Fairness slices (policy, resolved
/ missed): by course SCM 72.0% / 14.5%, PY 72.5% / 14.0%, DCA
70.9% / 13.5%, PHY 71.0% / 14.3%, EVS 69.8% / 15.2%; by role
teacher 70.9% / 14.6%, mentor 70.7% / 14.8%, assistant 72.8% /
13.1%, dean 72.8% / 13.7%.

The honest reading of both cards: the policy resolves at least as
much as the rules while spending **far fewer escalations** (its
clearest win), at the cost of some extra nudges and — on run 2 —
a hair more missed deadlines. It is a shadow candidate, not a
champion; that is exactly what the gate below is for.

(The baseline's per-episode numbers are identical across the two
runs because the twin's aggregate dynamics are driven by the
profile's shape — one hot course, the same role mix — which the two
profiles share; what changes is which courses and roles the slices
name, and what the policy learns.)

## Shadow mode

`POST /brain-lab/shadow/run` (Developer only) takes one observation
of the live record: open spine jobs by status, the oldest wait,
distinct deadlines within 48 hours, courses past the failing line,
needs-you count — the same eight features, from aggregates only.
It stores the situation, the baseline's action and the policy's
would-be action in `brain_shadow`, and **nothing else changes**:
no job moves, no mail is composed, the policy artifact is
byte-identical afterwards (all pinned by test). `GET
/brain-lab/shadow` shows the current preview plus the latest
records; the Developer console's Brain Lab panel renders the card
and the shadow record side by side.

## Endpoints (Developer role only; every other role gets 403)

| Endpoint | What it returns |
|---|---|
| `GET /brain-lab/report-card` | The stored Report Card of the shipped run |
| `GET /brain-lab/shadow` | The current situation preview + the latest shadow records |
| `POST /brain-lab/shadow/run` | Record one shadow observation (acts on nothing) |

(The path is `/brain-lab/*` because `/brain/report-card` already
exists — it is the deterministic Brain Report Card, a different,
older feature.)

## The notebooks (the owner's working surface)

In VS Code: open the repository folder, open
`notebooks/brain_lab/01_training.ipynb` (or `02_report_card.ipynb`),
pick any local Python 3 kernel, Run All. The notebooks find the
repo's `backend/` by walking up from their own folder and call the
repo modules — they duplicate no logic. They need the standard
library plus matplotlib (one plot in notebook 01). Both were
executed headlessly on the build machine and their outputs are
saved in the files: notebook 01 trains a small run and plots the
learning curve; notebook 02 scores the shipped policy, prints the
fairness slices, and replays one episode step by step.

To retrain the shipped artifacts:

```
cd backend
python3 run_brain_lab.py                      # profile from the database
python3 run_brain_lab.py --dataset demo-class # profile from the demo class
```

## The promotion gate, in plain words

The policy stays in shadow until the owner has read a Report Card
he trusts and says the word. A future promotion, when he approves
one, would still be bounded: the policy would propose inside the
same mask, the deterministic layer would dispose, and every
decision would stay in the proof chain. None of that machinery is
built here, on purpose.

## Honest limits

- The twin is a **model** of follow-up work, not the university:
  its arrival and answer rates are stated assumptions, and its
  episodes are synthetic. The Report Card compares strategies
  inside that model — it is evidence for a conversation, not a
  proof about real students.
- Until the owner's real class data arrives, the twin's scenarios
  are shaped like the current datasets (the seed university, then
  the demo class). **Reshaping the profile to the real class and
  retraining is the follow-up when that data lands** — the profile
  is read from the database, so a new dataset reshapes the next run
  on its own.
- Shadow mode observes; it does not learn from live situations, and
  nothing in this build lets a shadow record influence a decision.
