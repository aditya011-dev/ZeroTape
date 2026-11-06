import { useState } from 'react'
import { CheckCircle2, PauseCircle, XCircle } from 'lucide-react'
import { api, getRole } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel } from './ui'
import { contractHeadline } from '../plain'

// Cases the Dean paused that are waiting for THIS role's answer (beta.20).
// The Dean stopped one decision and directed that the named approver look
// at the case again: "Approve for this case" lets the decision rest as it
// was decided; "Say no for this case" turns that one case down. Nothing
// here touches any other case. Renders nothing when nothing is waiting —
// except that the panel is the whole point of the needs-you zone, so it
// only ever appears when there is something to answer.
export const ROLE_LABELS = {
  student: 'Student',
  teacher: 'Teacher',
  mentor: 'Mentor',
  assistant: "Dean's Assistant",
  dean: 'Dean',
  developer: 'Developer',
}

export function useDirectiveCount() {
  const role = getRole()
  const q = useApi(`/directives?for_role=${role}`)
  const items = Array.isArray(q.data) ? q.data : []
  return { count: items.length, refresh: q.refresh }
}

export default function DirectiveAnswers() {
  const role = getRole()
  const q = useApi(`/directives?for_role=${role}`)
  const items = Array.isArray(q.data) ? q.data : []
  // Answers given in this view stay on screen as a confirmation even
  // after the refresh drops the case from the waiting list.
  const [doneNotes, setDoneNotes] = useState({})
  if (q.loading || q.error) return null
  if (items.length === 0 && Object.keys(doneNotes).length === 0) return null
  return (
    <Panel title="Needs you — a case the Dean paused is waiting for your answer" kicker="The Dean's direction">
      <p className="mb-3 text-sm leading-relaxed text-slate-400">
        The Dean stopped these decisions and directed that you look at each case again. Your
        answer is for that one case only: yes — the decision rests as it was decided; no — that
        case is turned down. Either way, your answer is written into the record.
      </p>
      <div className="space-y-3">
        {Object.entries(doneNotes).map(([id, text]) => (
          <article key={id} className="rounded-lg border border-zt-teal/40 bg-zt-teal/5 p-4">
            <p className="text-sm font-medium leading-relaxed text-zt-teal">{text}</p>
          </article>
        ))}
        {items.map((d) => (
          <DirectiveAnswerCard
            key={d.id}
            directive={d}
            onAnswered={(text) => {
              setDoneNotes((prev) => ({ ...prev, [d.id]: text }))
              q.refresh()
            }}
          />
        ))}
      </div>
    </Panel>
  )
}

function DirectiveAnswerCard({ directive: d, onAnswered }) {
  const role = getRole()
  const [busy, setBusy] = useState('')
  const [feedback, setFeedback] = useState(null)
  const headline = d.case
    ? contractHeadline({ action: d.case.action, params: d.case.params, status: d.previous_status })
    : `Decision ${d.contract_id}`

  async function answer(approve) {
    setBusy(approve ? 'approve' : 'reject')
    setFeedback(null)
    try {
      await api.post(`/directives/${d.id}/answer`, {
        approve,
        by: ROLE_LABELS[role] || role,
      })
      onAnswered?.(
        approve
          ? 'You approved this case — the decision now rests as it was decided.'
          : 'You said no for this case — the decision has been turned down.',
      )
    } catch (e) {
      setFeedback({ ok: false, text: e.message })
    } finally {
      setBusy('')
    }
  }

  return (
    <article className="rounded-lg border border-zt-yellow/40 bg-panel2 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 text-[15px] font-semibold leading-snug text-slate-100">{headline}</h3>
        <span className="inline-flex items-center gap-1 rounded-full border border-zt-yellow/40 bg-zt-yellow/10 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-zt-yellow">
          <PauseCircle size={11} /> Paused by the Dean
        </span>
        {d.kind === 'precedent' && (
          <span className="inline-flex items-center rounded-full border border-line bg-panel px-2.5 py-1 text-[11px] font-semibold tracking-wide text-slate-300">
            Follows an earlier direction
          </span>
        )}
      </div>
      <p className="mt-2 text-sm leading-relaxed text-slate-300">
        <span className="font-medium text-slate-400">The Dean&apos;s direction: </span>“{d.direction}”
      </p>
      <p className="mt-1 text-xs leading-relaxed text-slate-500">
        {d.kind === 'precedent'
          ? "This case is like an earlier one the Dean directed, so it was paused the same way, following her direction. It is this case only — not a rule for everyone."
          : 'She stopped this decision and named you to look at this one case again. This is not a rule for everyone — it is this case only.'}
      </p>
      {feedback && !feedback.ok && <p className="mt-2 text-sm text-red-400">{feedback.text}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <ActionButton tone="approve" busy={busy === 'approve'} onClick={() => answer(true)}>
          <CheckCircle2 size={13} /> Approve for this case
        </ActionButton>
        <ActionButton tone="reject" busy={busy === 'reject'} onClick={() => answer(false)}>
          <XCircle size={13} /> Say no for this case
        </ActionButton>
      </div>
    </article>
  )
}
