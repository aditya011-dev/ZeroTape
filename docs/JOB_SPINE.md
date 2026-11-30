# The Job Spine — how a personal agent owns work

ZeroTape's personal agents do not have features. They have **jobs**.

Any instruction a person gives — book a meeting, send a mail to a
person by name, make a staff call, chase a reply that never came,
get a decision out of someone, collect a document, prepare a brief —
becomes a **job**: a small durable object with an owner, a
counterpart, a state, and a history. The person gives the job once,
in the conversation. Their own ZeroTape owns it from that moment
until it is done or honestly blocked, and then reports back. The
owner — the human — never has to ask twice, and never has to wonder
what happened: the callback is part of the job, not a favour.

This document is the contract every job kind is built against. The
meet (beta.30) is job-type #1 — the first proof the spine works end
to end. Nothing about the spine is meet-shaped.

## The lifecycle

1. **Given once.** The person says the job in plain words, in the
   conversation — the only front door. The agent resolves who it
   concerns, checks authority (a job is executed through the same
   governed paths as every other act, or not at all), states the
   plan plainly, and takes a yes for anything consequential.
2. **Owned.** A job object is created: owner agent, counterpart
   person/agent, the ask in the owner's words, a state. From here
   the job — not the human — remembers.
3. **Worked across surfaces.** The job may travel wherever the
   channel rules allow: the counterpart's home conversation, their
   mailbox, a text, a staff call. Channels are hands, not surfaces:
   the person never manages them, and the job's state is one state
   however it was last touched. ZeroTape always identifies itself
   as ZeroTape; deciding stays by the rules and the authority
   table; students are never called; quiet hours, opt-out and caps
   bind every hand.
4. **Followed up / escalated.** While a job waits on a person, the
   owner agent chases — gently, bounded, and only in the open. The
   chase happens when the owner asks (or when a watcher line is
   crossed, once watchers are switched on): there is no hidden
   background nagging, and a job that reaches its follow-up bound
   says so plainly instead of pretending to keep trying. An
   unanswered job escalates to the next named authority where the
   rules provide one.
5. **Callback with proof.** When the job resolves — done, refused,
   or honestly blocked — the owner's home hears it, once per state
   change: what happened, in plain words, with the receipt. Every
   state change is written to the hash-chained proof chain as it
   happens, so the callback can always be checked, not just
   believed.

## The envelope

Every job, of every kind, carries the same envelope (`agent_jobs`):

| Field | Meaning |
| --- | --- |
| `id` | The job's own id (`job-…`) |
| `kind` | The job type: `meet` today; `mail`, `call`, `chase`, `decision` next |
| `title` | The job in plain words, as the owner would say it |
| `owner_*` | The person whose agent owns the job (identity key, role, person id, name) |
| `counterpart_*` | The person/agent the job is worked against (same four fields) |
| `status` | The kind's current state, mirrored onto the envelope |
| `link_id` | The kind-specific record the envelope wraps (for a meet, the meet request's id) |
| `history` | Every state change: when, what, by whom, in whose words |
| `created_at` / `updated_at` | The job's own clock |

The kind-specific record (a meet's day bucket and counter-offers, a
mail's thread, a call's ladder) lives behind `link_id`. The
envelope is what lists, callbacks and follow-up bookkeeping read —
kinds plug in by writing the envelope and keeping it in step.

## What is generic today, and what is meet-specific

Generic, shared, already working (proved by the meet):

- The envelope and its mirroring (`services/meets.py` `_sync_job`
  today; it moves to a jobs service when kind #2 lands).
- Identity scoping: a job is visible to its owner and its
  counterpart, and to nobody else (`GET /jobs`).
- Callback derivation from the envelope's history — one notice per
  state change, shown once, never spam.
- Bounded follow-up with the refusal said plainly (a meet allows
  two nudges; each kind sets its own bound).
- Proof: every transition hash-chained beside the kind's own audit
  events.
- The Centre's governed pattern: resolve → authorise → confirm →
  execute → narrate with receipt. A new kind is a new governed
  action on the same ladder, never a side door.

Meet-specific (stays with the meet kind):

- The day bucket (a day plus a part of the day) parsed from the
  owner's words, and the counter-offer round (at most two).
- The clash note — the counterpart's own world read for advice
  (a booked meet in the bucket, work due that day in their
  courses).
- The accept / decline / counter state machine itself.

## The next kinds, on the same spine

- **Mail by name** (`kind: mail`). "Tell the Dean's Assistant the
  planner is ready." Owner: the speaker. Counterpart: the named
  person (the similar-name clarify is part of resolution). Worked
  through real Gmail; states travel sent → answered → done, and an
  unanswered mail becomes a follow-up the owner can loose with one
  yes — the chase is a job behaviour, not a new screen.
- **Staff calls** (`kind: call`, v4). The escalation ladder of
  `docs/CALLING_PLAN.md` is this spine's follow-up policy at full
  strength: email → text → call → call again, stopping on answer,
  opt-out, quiet hours or the kill switch, escalating to the next
  authority. The ladder is configured per job at creation and is
  disclosed to the counterpart up front.
- **Reply-chasing** (`kind: chase`). A job whose counterpart is
  another job's counterpart: "the mentor still has not answered."
  It reads the wrapped job's state and works its follow-ups — no
  separate tracking anywhere.
- **Decision-chasing** (`kind: decision`). "Get the Dean's call on
  the paused case." Counterpart: the named approver; the callback
  carries the decision and its receipt the moment it lands.

## The interface law

**Capability grows → interface shrinks.**

The home conversation stays the only front door: a job is given
there, its asks arrive there, its callback lands there. The one
other surface is the **Jobs list** (on the Tasks page): one line
per job — a plain title, who it is with, a status in plain words —
grouped under exactly three headings: **Needs you**, **Waiting**,
**Done**. Those three groups are the whole organisation of work in
ZeroTape, for every kind, forever.

Channels never appear as interface: there is no mail panel, no
call panel, no meets page. A new job kind that needs a new user
page is a design failure — it must arrive as conversation turns
and one more row in the same three groups, or it does not ship.
Job machinery — envelopes, histories, traces, payloads — belongs
to the Developer view only.

## The brain reference (2026-11-14)

The spine's jobs are worked by agents held to the behaviour
standard in `docs/AGENT_REFERENCE.md` — the owner's reels
reference, distilled. The parts of that standard that read the
spine live here in one place: the home **briefing** reports the
spine's recorded state changes in numbers (job-envelope history
is its first source) and may end with one grounded recommendation
line; **triage** ("what needs me") and **check** ("is everything
okay") are deterministic Centre answers over the same record
(`services/briefing.py`). New job kinds inherit all three for
free the moment their transitions land in the envelope — one more
reason the envelope, not the kind, is the product.

## The jobs mechanism (beta.38, 2026-11-30)

The owner's law, from live-testing the Dean seat: the Dean
never checks work. What that means on the spine and its tasks:

- **Approval lives at the front.** A job is authorised when it
  is assigned (the assignment loop's permission step). Nothing
  at the end of a task asks anyone to verify it: task states
  are Open → InProgress → Done, plus a stuck flag and
  Cancelled, and the assignee's "done" is the end of the job —
  the callback reports it, the proof chain holds it.
- **Jobs is per-seat.** A person's Jobs page is their own
  slice of the spine plus the tasks they hold or asked for,
  in Needs you / Waiting / Done. There is no shared board.
- **The Dean's oversight is read-only but for one lever.**
  "Across your department" lists every open job with its
  holder's name and wait; the one action, Remind, travels a
  real channel — the spine nudge for a meet (inside its
  bound), a proof-chain home line for a task — or the button
  does not appear for that job.
- **Stuck is one flag, one reason.** "I am stuck" replaces the
  old blocked/escalated pair: one short reason line, flagged
  to whoever asked for the work, cleared by starting again.

