import { useState } from 'react'
import { api, getRole } from '../api'
import { useApi } from '../hooks'
import { useNav } from './nav'
import { Chip, Chips } from './Thread'
import { AskTurn, DeanQuote, PairViz } from './ShellBits'
import { plainAction } from '../plain'
import { humanize } from '../plain'
import { capWord, jobHeadline, understoodLine } from './sentences'

// Needs-you, as conversation asks (beta.21; shell shape, beta.24):
// each real pending item for the role, asked by ZeroTape as ONE bold
// headline with its tap answers, and the story — the explanation, the
// person's own quoted words, what an answer means — folded behind a
// tap. After the person answers, the ask stays in place and ZeroTape
// acknowledges it in words. Nothing here fakes an action: every
// button posts to the same endpoints the pages use, with the same
// payloads.

export const ROLE_LABELS = {
  student: 'Student',
  teacher: 'Teacher',
  mentor: 'Mentor',
  assistant: "Dean's Assistant",
  dean: 'Dean',
  developer: 'Developer',
}

function Fail({ text }) {
  return <p className="text-[15px] text-zt-rose">{text}</p>
}

// A case the Dean paused, waiting for this role's answer. Yes: the
// decision rests as it was decided. No: that one case is turned down.
export function DirectiveAsk({ directive: d, onAnswered }) {
  const role = getRole()
  const [busy, setBusy] = useState('')
  const [fail, setFail] = useState(null)
  const headline = d.case
    ? `${plainAction({ action: d.case.action, params: d.case.params })} — paused by the Dean.`
    : 'One decision — paused by the Dean.'
  // The case is waiting on the person the Dean named. That person hears
  // "the Dean stopped it"; the Dean herself hears it as her own open
  // direction (she may also answer it — she is the top authority).
  const named = d.needs_approval_from === role
  const who =
    d.needs_approval_from === 'assistant'
      ? "the Dean's Assistant"
      : d.needs_approval_from === 'mentor'
        ? 'the mentor'
        : 'the teacher'

  async function answer(approve) {
    setBusy(approve ? 'approve' : 'reject')
    setFail(null)
    try {
      await api.post(`/directives/${d.id}/answer`, { approve, by: ROLE_LABELS[role] || role })
      onAnswered?.(
        approve
          ? 'Done — recorded. You approved this case, so the decision rests as it was decided.'
          : 'Done — recorded. You said no for this case, so the decision has been turned down.',
      )
    } catch (e) {
      setFail(e.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <AskTurn
      headline={headline}
      story={
        <>
          {named ? (
            <p>
              {d.kind === 'precedent'
                ? 'This case paused on its own, because it is like an earlier case the Dean directed. Her words from that case:'
                : 'The Dean stopped this case, and directed that you look at this one case again. Her words:'}
            </p>
          ) : (
            <p>
              {d.kind === 'precedent'
                ? `This case paused on its own, following your direction on an earlier case like it, and it is waiting on ${who}. Your words from that case:`
                : `This case is paused by your direction, and it is waiting on ${who}. Your words:`}
            </p>
          )}
          <DeanQuote>{d.direction}</DeanQuote>
          <p>
            {named
              ? 'If you say yes, the decision stands. If you say no, this case is turned down.'
              : `The ${who.replace('the ', '')} can answer this — or you can, here. If the answer is yes, the decision stands; if no, this case is turned down.`}
          </p>
          <p className="text-[13.5px] leading-relaxed text-slate-500">
            {named
              ? "Your answer is for this one case only. It changes nothing for anyone else — and it is written into the record, next to the Dean's words."
              : 'Your answer is for this one case only. It changes nothing for anyone else — and it is written into the record, next to your words.'}
          </p>
        </>
      }
    >
      <Chips>
        <Chip tone="go" busy={busy === 'approve'} onClick={() => answer(true)}>
          Approve for this case
        </Chip>
        <Chip tone="no" busy={busy === 'reject'} onClick={() => answer(false)}>
          Say no for this case
        </Chip>
      </Chips>
      {fail && <Fail text={fail} />}
    </AskTurn>
  )
}

// A rule a teacher or mentor suggested, waiting for the Dean. Approve
// makes it live; a no needs a reason the suggester will read — the same
// contract as the Rule book page.
export function RuleAsk({ proposal: p, onAnswered }) {
  const [busy, setBusy] = useState('')
  const [fail, setFail] = useState(null)
  const [saying, setSaying] = useState(false)
  const [reason, setReason] = useState('')
  const understood = understoodLine(p)

  async function decide(approve) {
    if (!approve && !reason.trim()) {
      setFail('A no needs a reason — the suggester will read it.')
      return
    }
    setBusy(approve ? 'approve' : 'reject')
    setFail(null)
    try {
      await api.post(`/rules/proposals/${p.id}/decide`, {
        approve,
        reason: approve ? '' : reason,
      })
      onAnswered?.(
        approve
          ? 'Done — recorded. The rule is live now, and the helpers already follow it.'
          : 'Done — recorded. Your no and your reason have gone to the suggester.',
      )
    } catch (e) {
      setFail(e.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <AskTurn
      headline={`A ${p.proposer_role === 'mentor' ? 'mentor' : 'teacher'} suggested a new rule — it is waiting for your word.`}
      story={
        <>
          <DeanQuote caption="Their words">{p.text}</DeanQuote>
          {understood ? (
            <p>
              I understood it as: <span className="text-slate-100">{understood}</span>. If you
              approve it, that is the rule that goes live.
            </p>
          ) : (
            <p>
              I cannot turn it into a numbered limit — if you approve it, it travels as a
              guidance note a person reads, never as a rule the helpers enforce.
            </p>
          )}
        </>
      }
    >
      <Chips>
        <Chip tone="go" busy={busy === 'approve'} onClick={() => decide(true)}>
          Approve — make it live
        </Chip>
        <Chip tone="no" busy={!!busy} onClick={() => setSaying((v) => !v)}>
          Say no
        </Chip>
      </Chips>
      {saying && (
        <div className="cv-fade-quick space-y-2.5 pt-1">
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            placeholder="Why not? The suggester will read this."
            className="w-full max-w-[520px] rounded-xl border border-line bg-panel px-4 py-3 text-[15px] leading-relaxed text-slate-100 outline-none placeholder:text-slate-500 focus:border-zt-rose/60"
          />
          <Chips>
            <Chip tone="no" busy={busy === 'reject'} onClick={() => decide(false)}>
              Send the no, with this reason
            </Chip>
          </Chips>
        </div>
      )}
      {fail && <Fail text={fail} />}
    </AskTurn>
  )
}

// A meeting ask (beta.30): the other side of somebody's Centre
// order, arrived in this person's own home. ZeroTape books meetings
// agent to agent — the person asked can say yes, offer another time
// in their own words, or say no, and every answer travels back to
// the asker's home by itself. A clash note from their own record
// (a meet already booked in that slot, work due that day in their
// courses) is shown as advice, never as a block: the answer stays
// the person's. The same card serves the asker when a counter-offer
// comes back — then it is their call.
export function MeetAsk({ meet: m, onAnswered }) {
  const [busy, setBusy] = useState('')
  const [fail, setFail] = useState(null)
  const [offering, setOffering] = useState(false)
  const [words, setWords] = useState('')
  const isTarget = m.side === 'target'
  const other = isTarget ? m.requester_name : m.target_name
  const kind = m.virtual ? 'a virtual meeting' : 'a meeting'
  const countered = m.status === 'COUNTERED'
  const headline = countered
    ? `${other} offered ${m.when_label} instead — your call.`
    : `${other} would like ${kind} ${m.when_label}${m.module ? ` — ${m.module}` : ''}.`

  async function answer(action, w = '') {
    setBusy(action)
    setFail(null)
    try {
      const done = await api.post(`/meets/${m.id}/answer`, { action, words: w })
      onAnswered?.(
        action === 'accept'
          ? `Done — recorded. The meeting is booked for ${done.when_label}. ${other} can see it too.`
          : action === 'counter'
            ? `Done — recorded. Your offer of ${done.when_label} has gone back to ${other}. Their answer will come here.`
            : countered
              ? 'Done — recorded. That meeting is closed — nothing is booked.'
              : `Done — recorded. You said no. ${other} will see it in their home.`,
      )
    } catch (e) {
      setFail(e.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <AskTurn
      headline={headline}
      story={
        <>
          {m.clash_note && <p className="font-medium text-zt-rose">{m.clash_note}</p>}
          {countered ? (
            <p>
              {isTarget
                ? `${other} could not take the time you offered, and offered ${m.when_label} instead.`
                : `${other} could not do ${m.asked_label}, and offered ${m.when_label} instead.`}
              {m.counter_words ? ` Their words: “${m.counter_words}”.` : ''} If you say yes, the
              meeting is booked at the new time. If you say no, it closes — nothing is booked.
            </p>
          ) : (
            <p>
              {other} asked for this in their ZeroTape
              {m.module ? ` — it is about ${m.module}${m.course_name ? ` (${m.course_name})` : ''}` : ''}.
              It is a request, not an order: your answer is final. If you say yes, the meeting is
              booked for you both. Another time lets you offer a different time in your own
              words. A no goes back to {other} with nothing booked.
            </p>
          )}
          {m.counters_used > 0 && (
            <p className="text-[13.5px] leading-relaxed text-slate-500">
              Offers back and forth so far: {m.counters_used} of 2. The booked meeting, when it
              lands, is kept in the proof chain with its receipt.
            </p>
          )}
        </>
      }
    >
      {offering ? (
        <div className="cv-fade-quick space-y-2.5 pt-1">
          <input
            value={words}
            onChange={(e) => setWords(e.target.value)}
            placeholder="The other time, in your words — evening works, tomorrow morning…"
            aria-label="The other time, in your words"
            className="w-full max-w-[520px] rounded-xl border border-line bg-panel px-4 py-3 text-[15px] leading-relaxed text-slate-100 outline-none placeholder:text-slate-500 focus:border-zt-teal/60"
          />
          <Chips>
            <Chip tone="go" busy={busy === 'counter'} onClick={() => answer('counter', words)}>
              Send this time instead
            </Chip>
            <Chip busy={!!busy} onClick={() => setOffering(false)}>
              Keep the first time
            </Chip>
          </Chips>
        </div>
      ) : countered ? (
        <Chips>
          <Chip tone="go" busy={busy === 'accept'} onClick={() => answer('accept')}>
            Book it at the new time
          </Chip>
          <Chip tone="no" busy={busy === 'decline'} onClick={() => answer('decline')}>
            Say no
          </Chip>
        </Chips>
      ) : (
        <Chips>
          <Chip tone="go" busy={busy === 'accept'} onClick={() => answer('accept')}>
            Yes — book it
          </Chip>
          <Chip busy={!!busy} onClick={() => setOffering(true)}>
            Another time
          </Chip>
          <Chip tone="no" busy={busy === 'decline'} onClick={() => answer('decline')}>
            Say no
          </Chip>
        </Chips>
      )}
      {fail && <Fail text={fail} />}
    </AskTurn>
  )
}

// Feedback nobody has read yet. Reading it is a real review, recorded.
export function FeedbackAsk({ item: f, onAnswered }) {
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState(null)

  async function markRead() {
    setBusy(true)
    setFail(null)
    try {
      await api.post(`/feedback/${f.id}/review`, {
        reviewer: getRole(),
        disposition: 'read_and_noted',
      })
      onAnswered?.('Done — recorded as read. The note stays in the permanent record.')
    } catch (e) {
      setFail(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AskTurn
      headline={`A note from a ${f.role || 'person'} is waiting to be read.`}
      storyLabel="The note"
      story={
        <>
          <DeanQuote caption="The note">{f.text}</DeanQuote>
          <p className="text-[15px] text-slate-400">
            From {f.submitter} · about {humanize(f.category)}. Unread feedback changes nothing —
            reading it is what counts.
          </p>
        </>
      }
    >
      <Chips>
        <Chip busy={busy} onClick={markRead}>
          Mark as read
        </Chip>
      </Chips>
      {fail && <Fail text={fail} />}
    </AskTurn>
  )
}

// Work that looked alike, waiting for a person's decision — the
// decision itself happens on the Check work page, never here.
// (beta.27 removed the beta.26 mail knock from the homes: people's
// mail arrives in their own email inbox now, so there is nothing
// in-app to knock about. Oversight roles see the tray from More.)

export function EvidenceAsk({ job: j }) {
  const { go } = useNav()
  return (
    <AskTurn
      headline="Two pieces of work look alike."
      storyLabel="Why it matters"
      story={
        <p>
          {jobHeadline(j)} I never decide this myself: a person looks at the pair, side by side,
          and decides.
        </p>
      }
    >
      <PairViz />
      <Chips>
        <Chip onClick={() => go({ name: 'evidence' })}>Look at the pair</Chip>
      </Chips>
    </AskTurn>
  )
}

// Decisions the helpers could not settle wait on a PERSON with a name —
// the teacher of the subject first, then the Dean (truth table,
// beta.22). They never wait at the Dean's Assistant's desk: the
// Assistant runs the Dean's office and decides no academic case. The
// final call itself is given here, in the conversation — the Centre
// has carried escalated-case calls since beta.23; the Decisions page
// keeps the read-only record.
export function EscalationAsk({ count }) {
  const { go } = useNav()
  return (
    <AskTurn
      headline={`${count === 1 ? 'One decision' : `${capWord(count)} decisions`} the helpers could not settle — waiting for a person.`}
      story={
        <p>
          The helpers could not agree, so they stopped. Each one is now waiting with the teacher
          of its subject — and where a teacher cannot settle it, it goes to the Dean. If it is
          waiting for you, give the final call right here: tell me approve, turn it down, or
          send it to the Dean — and I will record it. Every one also names on its record who it
          is waiting for, on the Decisions page.
        </p>
      }
    >
      <Chips>
        <Chip onClick={() => go({ name: 'decisions' })}>Open the decisions</Chip>
      </Chips>
    </AskTurn>
  )
}

// A short lesson ZeroTape drafted, waiting for a teacher's or mentor's
// yes — everything happens inside this ask now (beta.29): the story
// fold carries the whole lesson (the key points, the worked example,
// the check questions), and "Change it first" opens the same editor
// the teaching desk used to hold, posting the same edits payload to
// the same endpoint. The desk is gone; nothing it could do is lost.
export function LessonAsk({ lesson: l, onAnswered }) {
  const [busy, setBusy] = useState('')
  const [fail, setFail] = useState(null)
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(l.title || '')
  const [keyPoints, setKeyPoints] = useState((l.key_points || []).join('\n'))
  const [worked, setWorked] = useState(l.worked_example || '')
  const [checks, setChecks] = useState(
    (l.check_questions || []).map((cq) => (typeof cq === 'string' ? cq : cq.q || '')).join('\n'),
  )

  async function review(disposition, edits) {
    setBusy(disposition)
    setFail(null)
    try {
      const body = { reviewer: getRole(), disposition }
      if (edits) body.edits = edits
      await api.patch(`/misconceptions/lessons/${l.id}`, body)
      onAnswered?.(
        disposition === 'rejected'
          ? 'Done — recorded. The lesson will not be used.'
          : 'Done — recorded. The lesson is approved and can now reach students.',
      )
    } catch (e) {
      setFail(e.message)
    } finally {
      setBusy('')
    }
  }

  function saveEdits() {
    review('approved_with_edits', {
      title,
      key_points: keyPoints.split('\n').map((s) => s.trim()).filter(Boolean),
      worked_example: worked,
      check_questions: checks.split('\n').map((s) => s.trim()).filter(Boolean),
    })
  }

  const field =
    'w-full rounded-[10px] border border-line bg-panel px-3.5 py-2.5 text-[14.5px] leading-relaxed text-slate-100 outline-none placeholder:text-slate-500 focus:border-zt-cyan/60'

  return (
    <AskTurn
      headline={`I drafted a short lesson — “${l.title}”.`}
      storyLabel="Read the lesson"
      story={
        <>
          <p>
            It comes from the question your class keeps getting wrong — “{l.question}” in{' '}
            {l.module}. Nothing reaches students until you say yes.
          </p>
          {Array.isArray(l.key_points) && l.key_points.length > 0 && (
            <div>
              <p className="font-semibold text-slate-100">The key points</p>
              <ul className="mt-1 list-inside list-disc space-y-1">
                {l.key_points.map((k, i) => (
                  <li key={i}>{k}</li>
                ))}
              </ul>
            </div>
          )}
          {l.worked_example && (
            <div>
              <p className="font-semibold text-slate-100">A worked example</p>
              <p className="mt-1">{l.worked_example}</p>
            </div>
          )}
          {Array.isArray(l.check_questions) && l.check_questions.length > 0 && (
            <div>
              <p className="font-semibold text-slate-100">Check questions</p>
              <ul className="mt-1 list-inside list-disc space-y-1">
                {l.check_questions.map((cq, i) => (
                  <li key={i}>{typeof cq === 'string' ? cq : cq.q || ''}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      }
    >
      {editing ? (
        <div className="space-y-2.5">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            aria-label="Lesson title"
            className={field}
          />
          <textarea
            value={keyPoints}
            onChange={(e) => setKeyPoints(e.target.value)}
            rows={4}
            aria-label="Key points, one per line"
            placeholder="Key points, one per line"
            className={field}
          />
          <textarea
            value={worked}
            onChange={(e) => setWorked(e.target.value)}
            rows={3}
            aria-label="Worked example"
            placeholder="Worked example"
            className={field}
          />
          <textarea
            value={checks}
            onChange={(e) => setChecks(e.target.value)}
            rows={3}
            aria-label="Check questions, one per line"
            placeholder="Check questions, one per line"
            className={field}
          />
          <Chips>
            <Chip tone="go" busy={busy === 'approved_with_edits'} onClick={saveEdits}>
              Save my changes and approve
            </Chip>
            <Chip busy={!!busy} onClick={() => setEditing(false)}>
              Keep the lesson as it is
            </Chip>
          </Chips>
        </div>
      ) : (
        <Chips>
          <Chip tone="go" busy={busy === 'approved'} onClick={() => review('approved')}>
            Approve the lesson
          </Chip>
          <Chip busy={!!busy} onClick={() => setEditing(true)}>
            Change it first
          </Chip>
          <Chip tone="no" busy={busy === 'rejected'} onClick={() => review('rejected')}>
            Say no
          </Chip>
        </Chips>
      )}
      {fail && <Fail text={fail} />}
    </AskTurn>
  )
}
