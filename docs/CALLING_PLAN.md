# ZeroTape — Part 4: Live Calling Plan (v4.0.0-calling)

**Status:** DESIGN ONLY — not built. Ships as Part 4, after the frontend (v2.0.0)
and production deployment (v3.0.0). Owner of the requirement: Aditya
(confirmed 2026-10-27, incl. the Escalation Ladder extension below).
Source constraints: Master Spec Part 4 + non-negotiables (students never called — email + text only, per the owner's 2026-11-05 update,
consent / verified numbers / quiet hours / cost caps / opt-out / kill switch).

---

## 1. What this is

ZeroTape gains a voice. Two directions:

**(a) Bot → staff (outbound).** When something needs a specific human —
above all an ESCALATED contract (committee deadlocked, human decision
required) — ZeroTape contacts the assigned role-holder and keeps following
up until they respond (see the Escalation Ladder, §3).

**(b) Staff → bot (inbound).** A teacher / Dean / Dean's Assistant can call
the ZeroTape number. The bot answers, recognises the caller by their
verified number, briefs them on what is waiting ("You have 2 decisions
pending…"), answers questions about those items from real system data, and
takes their decision by voice. Every decision taken on a call is written
into the hash-chained audit and produces a receipt, exactly like a click in
the dashboard would.

## 2. Voice pipeline

```
Phone network (telephony provider, e.g. Twilio)
        ↕  live audio
Speech-to-text (streaming)  →  Groq LLM (conversation, bounded tools)
        ↕                            ↕
Text-to-speech (streaming)    ZeroTape backend APIs (contracts, audit,
                              receipts, ask) — the SAME doors the
                              frontend uses
```

- Groq's inference speed is the reason fluent turn-taking is feasible.
- The bot's conversational scope is BOUNDED: it can only discuss ZeroTape
  items (pending decisions, contract details, audit/receipt lookups) via
  explicit backend calls. It cannot invent facts; every claim it makes
  comes from an API response (same rule as Ask ZeroTape).
- Inbound caller identity = verified staff number → staff record → role.
  Unknown numbers get a polite refusal and the attempt is logged.

## 3. The Escalation Ladder (Aditya's requirement, 2026-10-27)

When a task/decision is ASSIGNED to a role-holder (Dean, Dean's Assistant,
Teacher), ZeroTape follows up across channels until the person responds.
Exact retry counts and gaps are POLICY values (Policy Compiler territory —
tunable, shadow-testable before going live). Illustrative defaults:

| Urgency | Ladder |
|---|---|
| Normal | Email → wait 4 working hours → reminder email |
| Urgent | Email + SMS → wait 1 hour → Call → gap → Call again (max 2–3 calls) |
| Critical | Email + SMS + Call immediately → repeat calls (max 3, spaced) → escalate to next authority + log "unreachable" |

**The ladder STOPS the moment any of these happens:** the person responds
or decides (any channel) · the person opts out · quiet hours begin (calls
pause; email may queue) · the global kill switch is on · the item is
resolved/reassigned by someone else.

**UPFRONT DISCLOSURE (the "no surprises" rule):** the ladder is part of the
consent text. Before ZeroTape ever contacts a staff member, they are told
plainly: *"ZeroTape will email you about assigned items; if an item is
urgent it will also text and call you up to N times until you respond. You
can opt out at any time."* Nobody is chased by a system they didn't agree
to hear from.

**STUDENTS ARE NEVER CALLED — but texts are now open to them (Aditya,
2026-11-05, superseding the email-only part of his 2026-10-28 rule).**
The full staff ladder (mail → text → call → call again) exists only for
staff role-holders who consented. A student's ladder stops at text:
email first, then a text — never a call, and no WhatsApp unless the owner
opens it separately.

**Calls run staff-only in both directions (unchanged):** a student can
never receive a call from ZeroTape, and a student can never call ZeroTape
either — the inbound line serves verified staff numbers only, and any
other number gets the polite refusal above. The channels that can reach a
student are email and text. Calls are reserved for designated staff
roles: the Dean, the Dean's Assistant, and Teachers/Mentors.

## 4. Safety gates (all mandatory before any live call)

1. **Consent registry** — no contact without recorded staff consent.
2. **Verified numbers only** — a number enters the system only after an
   ownership check (e.g. OTP).
3. **Quiet hours** — configurable window (default night hours); calls and
   SMS pause, emails queue.
4. **Cost caps** — per-day and per-incident caps on telephony spend;
   the caps service pattern from v1.5.0 (per-agent caps) extends to calls.
5. **Opt-out** — honoured immediately, on any channel, forever until the
   person re-consents.
6. **Kill switch** — one control stops ALL outbound contact instantly.
7. **Attempt caps** — hard maximum attempts per item per channel,
   regardless of urgency configuration.
8. **Audit everything** — every attempt, answer, decision and recording
   reference is hash-chained; decisions produce receipts.
9. **Human takeover** — a called person can always ask for a human /
   open the dashboard instead; the bot never argues.

## 5. Why Part 4 / v4.0.0 (and not earlier)

Calling is a real-world action with real cost and real people on the other
end. It depends on Part 3 (a public server the phone network can reach,
real auth so caller identity is trustworthy, production database). Building
it earlier would mean building it twice.

## 6. Open questions for build time (Part 4 kickoff)

- Telephony provider choice + Indian number provisioning / regulations.
- STT/TTS providers and Hindi/English voice quality for inbound calls.
- Call recording: storage, retention, and consent wording.
- Exact default ladder numbers per urgency (policy decision, Aditya).
