# The Agent Reference — the behaviour standard for ZeroTape's agents

Where this comes from: the owner collected short videos of other
people's AI assistants (a gym membership cancelled end to end by an
assistant that would not take no for an answer; an agent briefing its
returning owner in numbers after a week of autonomous work; a voice
agent that triages instead of showing dashboards; an agent whose
"is it ready?" check surfaces a defect before it hurts) and ordered
ZeroTape trained on them (2026-11-13 / 2026-11-14). This document is
the distilled standard those references set, and what of it is built.

## The eleven behaviours

1. **Give it once.** One instruction in natural words. No forms, no
   hunting through screens.
2. **Own it end to end.** The agent works across every surface it is
   allowed, adapts when it hits an obstacle, and does not hand the
   problem back half-done.
3. **Work while the owner is away.** Work compounds in the
   background; the owner's absence is not a pause.
4. **Call back with numbers and proof.** The agent reports when the
   job resolves: what happened, measured in numbers, outcome first,
   evidence attached.
5. **Recommend, don't just report.** From what it learned, the agent
   proposes the next move. One clear suggestion beats a status dump.
6. **Show the work, not a description of it.** "Show me" produces
   the actual product — the letter, the site, the record.
7. **Function over dashboards.** A beautiful screen that does no
   work is worthless. The measure of the agent is jobs finished, not
   panels shown.
8. **Triage, not inbox.** "What needs me?" is answered as a
   judgement: the few things that need this person, in plain
   priority words — never a raw list of everything that arrived.
9. **One instruction chains.** The agent connects the obvious next
   steps itself instead of doing one literal step and stopping.
10. **Check before it hurts.** "Is it ready / is everything okay?"
    triggers a REAL check — including surfaces nobody asked about —
    and defects are surfaced early, in plain words.
11. **Talk like a person, work like a machine.** Brief, casual,
    human conversation on the surface; machine-scale work
    underneath.

## What is trained now (built 2026-11-14, on top of beta.30)

- **1 + 2** — the job spine (beta.30): any instruction becomes a job
  with an owner agent, a counterpart, a state, bounded follow-up,
  proof, and a callback. Meets are job-type #1. See JOB_SPINE.md.
- **4, generalised** — the while-you-were-away briefing: a
  deterministic turn in the home story, composed ONLY from recorded
  state changes (job-envelope history, decisions that came to rest,
  deadline changes in the proof chain) since the home's last-seen
  point, numbers first (`GET /briefing`, `services/briefing.py`).
  Silent when nothing changed; it never claims work the record does
  not show.
- **5** — the recommendation line: the briefing, and only the
  briefing, may end with at most one "What I would do next: …" line,
  chosen by a fixed priority from the record (a counter waiting on
  the owner → the job waiting longest on its other side → the course
  furthest past its failing line → a near date clash → the next
  deadline). Advisory words only — it never executes anything.
- **8** — the triage intent: "what needs me / what's waiting / what
  is in my inbox / what have you got for me" is answered
  deterministically, counts first, listing only what needs THIS
  caller (meeting asks, paused cases, suggested rules, unread
  feedback, office tasks, decisions waiting for a final call),
  scoped to their role — a student sees only their own world. It is
  ZeroTape's own needs-you world; it never claims to read the
  person's email inbox.
- **10** — the check intent: "is everything okay / anything wrong /
  check everything" runs a deterministic sweep of the caller's
  visible world (courses against their failing lines, coming
  deadlines for clashes, meeting asks waiting, work due within three
  days), problems first; the all-clear answer says what was checked
  and names the next thing coming.
- **6 + 11, sharpened** — the conversation behaviour rules
  (`services/converse.py`): when reporting work, lead with numbers
  when numbers exist; when asked to show something, show the actual
  thing rather than describing it; keep answers brief and human.
  Every older law stands — the identity law (ZeroTape IS the
  system), promise discipline, record grounding, the deflection nets.

## What stays gated

- **3 in its full form** — a watcher loop that fires on its own
  needs the owner's three scope answers (asked 2026-11-10, still
  his to give) and always-on hosting (v3). Until then there are no
  timers and nothing fires on its own: the briefing is composed
  when a home is opened, and follow-up chasing happens when the
  owner asks, exactly as beta.30 built it.
- **9 across job kinds** grows as kinds land on the spine — mail by
  name is the next kind.
- **Voice** surfaces (the reels work by voice; ZeroTape's calls and
  voice are v4, behind v3 production).

ZeroTape's own laws always win over the reference: it identifies
itself as ZeroTape and never pretends to be a person, decisions stay
by the rules and the authority table, students are never called,
quiet hours / opt-out / caps apply, and every step lands in the
proof chain.
