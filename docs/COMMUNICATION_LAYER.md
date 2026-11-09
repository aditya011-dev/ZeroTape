# The Communication Layer — ZeroTape talks like a person (owner vision, 2026-11-05)

Aditya's direction, in his words: ZeroTape should communicate all the time — by mail, and for
staff also text and call — seamlessly. Every message different, for every person. For a teacher,
the Dean, the Dean's Assistant, a student — anyone — it should communicate like a real human:
understand their context and their point of view, then reply, or even start the conversation
itself.

This is not a notification system. Notifications are one-way, templated and identical. This
layer is a member of staff who happens to be software: it knows everyone, remembers what was
said, starts conversations when it sees something, and answers when people write back.

> **STATUS — mail runs on real Gmail (v2.0.0-beta.27, 2026-11-08).**
> beta.26 built the engine below on an in-app mailbox; the owner rejected that
> surface the same night ("nah bro not this mail, we need it to integrate with
> gmail and send mails there we dont want this, its useless in here"), so
> beta.27 keeps the engine and replaces the transport. **Gmail is THE
> transport:** SMTP over TLS out, an IMAP poller in (plus a manual "check the
> inbox now"), replies matched to their threads by Message-ID/References and
> by the `[ZT:<thread id>]` subject reference, recorded exactly once, and
> answered through the same governed reply machinery. The account and its App
> Password are configured ONLY through the backend's environment —
> `ZT_MAIL_ADDRESS`, `ZT_MAIL_APP_PASSWORD`, optional `ZT_MAIL_SENDER_NAME`
> (default "ZeroTape"), `ZT_MAIL_POLL_SECONDS` (default 180) — never in code,
> never in the repo, never in app settings. People and students carry an
> email address on their record (Department Setup writes them; the seed
> writes none): no address → held with "No email address for this person
> yet."; Gmail unconfigured → everything holds with "Gmail is not connected
> yet". A "send all test mail to" setting redirects all outgoing mail to one
> inbox (intended recipient named at the top) for testing. The in-app mailbox
> is removed; the console keeps oversight only — "Mail — what ZeroTape has
> sent" (the tray, the switches, a read-only thread mirror for the Dean, the
> Dean's Assistant and the Controller). Code: `backend/app/services/mail.py`.
> **What remains for real sending: the owner puts a Gmail account + App
> Password in the backend's `.env`** — everything up to that switch is built
> and tested (against a fake-SMTP capture and canned email fixtures; no real
> mail is sent from the build machine). Hosting and real logins remain the
> rest of v3 (see Phasing).

## Principles (locked)

1. **Personal, never templated.** The facts are fixed (real records); the words are written
   fresh for each person, each time. Two students with the "same" problem get different mails,
   because their subjects, deadlines, history and what was already tried are different.
2. **Context first.** Before writing, the brain builds a context pack for that person: who they
   are, their role's point of view (a Dean sees the whole university; a teacher sees their
   class; a student sees their own work), what is pending with them, past decisions, past
   conversations, promises made on either side.
3. **It initiates and it replies.** Starting a conversation when it sees something (a slide, a
   clash, a decision waiting too long) is half the job; reading a reply, understanding it, and
   answering in context is the other half.
4. **Talking is human-like; deciding stays by the rules.** The language layer may understand a
   reply like "I need two more days, the lab test clashed" — but any action (an extension, a
   booking, a spend) still goes through the normal agent negotiation + policy rules. Words are
   advisory; decisions are deterministic. (Same law as B8 for the negotiation core.)
5. **It never pretends to be a person.** First contact in any thread says plainly that this is
   ZeroTape, the university's system. Human-like in manner, honest in identity.
6. **Never spam, never pressure.** Per-person frequency caps, quiet hours, instant opt-out,
   and the escalation ladder's stops (answer / opt-out / kill switch) apply to every channel.
7. **Channels follow the owner's rule (updated 2026-11-05).** Email for everyone. Texts for
   everyone too — students included (two-way, like mail). Calls for staff roles only (Dean,
   Dean's Assistant, Teachers/Mentors), in both directions: ZeroTape never calls a student,
   and the inbound line serves verified staff numbers only.
8. **Everything is proven.** Every message sent and received is written into the hash-chained
   record, tied to the decision or thread it belongs to. Any person can be shown exactly what
   ZeroTape said to them and why.

## How it works (shape)

- **Context pack** — assembled per person from real data (roles, modules, load, decisions,
  appeals, tasks, thread history).
- **Writer** — an LLM (Groq/Gemini, advisory layer) composes the message from the pack in
  plain words, English or Hindi, in the register the console now uses. No banned trait may
  shape who gets contacted or how (Fairness Firewall applies to contact decisions too).
- **Outbox** — every message waits in an outbox first (caps, quiet hours, kill switch checked
  at the tray), then sends: Gmail for mail (v3); the telephony provider for texts/calls (v4).
- **Inbox listener** — replies land back on the same thread. The understanding step reads the
  reply against the full thread + context pack, then: answer directly (information), start the
  proper internal flow (a request → negotiation), or hand the thread to a human with a short
  summary. It never promises marks, never threatens, never settles discipline.
- **Per-person memory** — each person has a living thread file: what was discussed, what they
  asked, what they were told, what is still open. The next message always knows the last one.

## Phasing

- **v3 (production):** the mail layer end-to-end — outbox, Gmail sending, two-way threads,
  per-person context packs and memory, caps/quiet hours/opt-out, audit receipts for mail.
  Plus hosting + real logins (the rest of v3). **The engine (beta.26) and the Gmail
  transport (beta.27) are built; real sending switches on when the owner puts the
  account + App Password in the backend's `.env`, and hosting + logins are the
  remaining v3 steps.**
- **v4 (calling):** texts and voice join the same layer (docs/CALLING_PLAN.md): the ladder
  (mail → text → call → call again), verified staff numbers, voice approve/reject/escalate —
  same memory, same rules, just more channels for staff.

## Open decisions (owner, when v3/v4 start)

- Sender identity: a fresh ZeroTape Gmail, or the university's own domain?
- Monthly budget cap for calls/texts.

Decided: students get texts as well as email (2026-11-05); calls stay staff-only.
