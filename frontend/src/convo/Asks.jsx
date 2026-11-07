import { useState } from 'react'
import { api, getRole } from '../api'
import { useNav } from './nav'
import { Chip, Chips, Quote, ZTTurn } from './Thread'
import { contractHeadline } from '../plain'
import { humanize } from '../plain'
import { jobHeadline, understoodLine } from './sentences'

// Needs-you, as conversation asks (beta.21): each real pending item for
// the role, asked by ZeroTape in sentences, with its REAL action wired
// underneath. After the person answers, the ask stays in place and
// ZeroTape acknowledges it in words — "Done — recorded." Nothing here
// fakes an action: every button posts to the same endpoints the old
// panels used, with the same payloads.

export const ROLE_LABELS = {
  student: 'Student',
  teacher: 'Teacher',
  mentor: 'Mentor',
  assistant: "Dean's Assistant",
  dean: 'Dean',
  developer: 'Developer',
}

function AskFrame({ children }) {
  return <ZTTurn tag={{ text: 'Needs you', tone: 'rose' }}>{children}</ZTTurn>
}

function Fail({ text }) {
  return <p className="text-[15px] text-red-300">{text}</p>
}

// A case the Dean paused, waiting for this role's answer. Yes: the
// decision rests as it was decided. No: that one case is turned down.
export function DirectiveAsk({ directive: d, onAnswered }) {
  const role = getRole()
  const [busy, setBusy] = useState('')
  const [fail, setFail] = useState(null)
  const headline = d.case
    ? contractHeadline({ action: d.case.action, params: d.case.params, status: d.previous_status })
    : 'One decision'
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
    <AskFrame>
      {named ? (
        <p>
          One case is waiting for your answer. {headline} —{' '}
          {d.kind === 'precedent'
            ? 'then it paused on its own, because it is like an earlier case the Dean directed. Her words from that case:'
            : 'then the Dean stopped it, and directed that you look at this one case again. Her words:'}
        </p>
      ) : (
        <p>
          {d.kind === 'precedent'
            ? `This case paused on its own, following your direction on an earlier case like it, and it is waiting on ${who}. `
            : `This case is paused by your direction, and it is waiting on ${who}. `}
          {headline}. Your words:
        </p>
      )}
      <Quote>{d.direction}</Quote>
      <p>
        {named
          ? 'If you say yes, the decision stands. If you say no, this case is turned down.'
          : `The ${who.replace('the ', '')} can answer this — or you can, here. If the answer is yes, the decision stands; if no, this case is turned down.`}
      </p>
      <Chips>
        <Chip tone="go" busy={busy === 'approve'} onClick={() => answer(true)}>
          Approve for this case
        </Chip>
        <Chip tone="no" busy={busy === 'reject'} onClick={() => answer(false)}>
          Say no for this case
        </Chip>
      </Chips>
      <p className="text-[13.5px] leading-relaxed text-slate-500">
        {named
          ? "Your answer is for this one case only. It changes nothing for anyone else — and it is written into the record, next to the Dean's words."
          : 'Your answer is for this one case only. It changes nothing for anyone else — and it is written into the record, next to your words.'}
      </p>
      {fail && <Fail text={fail} />}
    </AskFrame>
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
    <AskFrame>
      <p>
        A {p.proposer_role === 'mentor' ? 'mentor' : 'teacher'} suggested a new rule, and it is
        waiting for your word:
      </p>
      <Quote>{p.text}</Quote>
      {understood ? (
        <p>
          I understood it as: <span className="text-slate-100">{understood}</span>. If you approve
          it, that is the rule that goes live.
        </p>
      ) : (
        <p>
          I cannot turn it into a numbered limit — if you approve it, it travels as a guidance
          note a person reads, never as a rule the helpers enforce.
        </p>
      )}
      <>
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
      </>
      {fail && <Fail text={fail} />}
    </AskFrame>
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
    <AskFrame>
      <p>A {f.role || 'person'} left a note for a person to read:</p>
      <Quote>{f.text}</Quote>
      <p className="text-[15px] text-slate-400">
        From {f.submitter} · about {humanize(f.category)}. Unread feedback changes nothing —
        reading it is what counts.
      </p>
      <Chips>
        <Chip busy={busy} onClick={markRead}>
          Mark as read
        </Chip>
      </Chips>
      {fail && <Fail text={fail} />}
    </AskFrame>
  )
}

// Work that looked alike, waiting for a person's decision — the
// decision itself happens on the Evidence page, never here.
export function EvidenceAsk({ job: j }) {
  const { go } = useNav()
  return (
    <AskFrame>
      <p>
        Two pieces of work in a check I ran look alike — {jobHeadline(j)} I never decide this
        myself: a person looks at the pair, side by side, and decides.
      </p>
      <Chips>
        <Chip onClick={() => go({ name: 'evidence' })}>Look at the pair</Chip>
      </Chips>
    </AskFrame>
  )
}

// Decisions the helpers could not settle. The deciding happens on the
// Decisions page, where the full record sits next to the buttons.
export function EscalationAsk({ count, decider = false }) {
  const { go } = useNav()
  return (
    <AskFrame>
      <p>
        The helpers could not agree on {count === 1 ? 'one decision' : `${count} decisions`}, so
        they stopped and are waiting for a person.{' '}
        {decider
          ? 'Deciding them is your job — each one is on the Decisions page, with its full record.'
          : 'They are decided at the Assistant’s desk — you can read every one, with its proof, on the Decisions page.'}
      </p>
      <Chips>
        <Chip onClick={() => go({ name: 'decisions' })}>Open the decisions</Chip>
      </Chips>
    </AskFrame>
  )
}

// A short lesson ZeroTape drafted, waiting for a teacher's or mentor's
// yes. Approve / say no are wired here; reading or changing the words
// happens on the teaching desk page, where the full lesson sits.
export function LessonAsk({ lesson: l, onAnswered }) {
  const { go } = useNav()
  const [busy, setBusy] = useState('')
  const [fail, setFail] = useState(null)

  async function review(disposition) {
    setBusy(disposition)
    setFail(null)
    try {
      await api.patch(`/misconceptions/lessons/${l.id}`, { reviewer: getRole(), disposition })
      onAnswered?.(
        disposition === 'approved'
          ? 'Done — recorded. The lesson is approved and can now reach students.'
          : 'Done — recorded. The lesson will not be used.',
      )
    } catch (e) {
      setFail(e.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <AskFrame>
      <p>
        I drafted a short lesson from the question your class keeps getting wrong — “
        {l.question}” in {l.module}. It is called “{l.title}”. Nothing reaches students until you
        say yes.
      </p>
      <Chips>
        <Chip tone="go" busy={busy === 'approved'} onClick={() => review('approved')}>
          Approve the lesson
        </Chip>
        <Chip busy={!!busy} onClick={() => go({ name: 'more' })}>
          Read or change it first
        </Chip>
        <Chip tone="no" busy={busy === 'rejected'} onClick={() => review('rejected')}>
          Say no
        </Chip>
      </Chips>
      {fail && <Fail text={fail} />}
    </AskFrame>
  )
}
