import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { api, getRole } from '../api'
import { ActionButton } from './ui'

const ROLE_LABELS = {
  student: 'Student',
  teacher: 'Teacher',
  mentor: 'Mentor',
  assistant: "Dean's Assistant",
  dean: 'Dean',
  developer: 'Developer',
}

const SETTLED = ['COMMITTED', 'REJECTED', 'ESCALATED']

// The named approver of an academic case is the subject's mentor or
// teacher — never the Dean's Assistant (truth table, beta.22).
const APPROVER_OPTIONS = [
  { id: 'mentor', label: 'Mentor' },
  { id: 'teacher', label: 'Teacher' },
]

// The human loop on a settled decision: was it right? "Yes" is written
// down as checked feedback. "No" sends the decision to the checker, which
// reads the whole record and either lets it stand or overturns it and
// sends it to a person for the final say. Only settled decisions can be
// challenged — anything else renders nothing.
//
// The Dean has a second mode (beta.20): "Stop this decision and give a
// direction". No checker sits over the Dean — the decision is paused at
// once and the person she names answers for this one case only.
export default function ChallengeBox({ contract, onChanged }) {
  const role = getRole()
  const roleLabel = ROLE_LABELS[role] || 'Teacher'
  const [stage, setStage] = useState('idle') // idle | reason | directive | done-yes | done-appeal | done-directive
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [name, setName] = useState(roleLabel)
  const [reason, setReason] = useState('')
  const [direction, setDirection] = useState('')
  const [approver, setApprover] = useState('mentor')
  const [appealResult, setAppealResult] = useState(null)
  const [directiveResult, setDirectiveResult] = useState(null)
  const [whyOpen, setWhyOpen] = useState(false)

  if (!contract || !SETTLED.includes(contract.status)) return null

  async function sayYes() {
    setBusy(true)
    setError(null)
    try {
      await api.post('/feedback', {
        text: 'Said this decision was right.',
        submitter: name || roleLabel,
        role,
        category: 'decision_check',
        contract_id: contract.contract_id,
      })
      setStage('done-yes')
    } catch (e) {
      setError(e.message)
      setStage('idle')
    } finally {
      setBusy(false)
    }
  }

  async function sendAppeal() {
    setBusy(true)
    setError(null)
    try {
      const data = await api.post(`/contracts/${contract.contract_id}/appeal`, {
        by: name || roleLabel,
        reason: reason.trim(),
      })
      setAppealResult(data)
      setStage('done-appeal')
      onChanged?.()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function sendDirective() {
    if (!direction.trim()) {
      setError('Write the direction first — the person you name will read exactly these words.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const data = await api.post(`/contracts/${contract.contract_id}/appeal`, {
        by: name || roleLabel,
        reason: direction.trim(),
        direction: direction.trim(),
        needs_approval_from: approver,
      })
      setDirectiveResult(data)
      setStage('done-directive')
      onChanged?.()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (stage === 'done-yes') {
    return (
      <div className="mt-3 border-t border-line pt-3">
        <p className="text-sm font-medium text-zt-teal">Thank you — written down.</p>
      </div>
    )
  }

  if (stage === 'done-appeal' && appealResult) {
    const review = appealResult.courtroom_review || {}
    const overturned = review.outcome === 'overturned'
    return (
      <div className="mt-3 border-t border-line pt-3">
        {overturned ? (
          <div className="rounded-lg border border-zt-yellow/40 bg-zt-yellow/5 px-3.5 py-3">
            <p className="text-sm font-semibold leading-relaxed text-zt-yellow">
              The decision was overturned. It now goes to a person for the final say.
            </p>
            {appealResult.learning_note && (
              <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                A learning note was written for the {appealResult.learning_note_attached_to}{' '}
                helper, so this is remembered.
              </p>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-line bg-panel px-3.5 py-3">
            <p className="text-sm font-semibold leading-relaxed text-zt-teal">The decision stood.</p>
          </div>
        )}
        {review.reasoning && (
          <div className="mt-2.5">
            <button
              onClick={() => setWhyOpen((v) => !v)}
              aria-expanded={whyOpen}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 transition hover:text-slate-200"
            >
              {whyOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              Why the checker said this
            </button>
            {whyOpen && (
              <p className="mt-1.5 text-sm leading-relaxed text-slate-300">{review.reasoning}</p>
            )}
          </div>
        )}
      </div>
    )
  }

  if (stage === 'done-directive' && directiveResult) {
    const d = directiveResult.directive || {}
    const who = APPROVER_OPTIONS.find((o) => o.id === d.needs_approval_from)?.label || 'the person you named'
    return (
      <div className="mt-3 border-t border-line pt-3">
        <div className="rounded-lg border border-zt-yellow/40 bg-zt-yellow/5 px-3.5 py-3">
          <p className="text-sm font-semibold leading-relaxed text-zt-yellow">
            This decision is paused. It will not rest until the {who} answers for this case.
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
            Your direction: “{d.direction}”. If the {who} says yes, the decision stands as it was
            decided. If they say no, this case is turned down. No other case changes — and later
            cases like this one will be paused the same way, following your direction, until you
            retire it on the Challenges page.
          </p>
        </div>
      </div>
    )
  }

  if (stage === 'directive') {
    return (
      <div className="mt-3 space-y-3 border-t border-line pt-3">
        <p className="text-sm font-medium text-slate-200">Stop this decision and give a direction</p>
        <p className="text-sm leading-relaxed text-slate-400">
          You are the Dean — no checker sits over you. This decision is paused at once, and the
          person you name looks at this one case again and answers. This pauses only this one
          case. It does not make a rule for everyone.
        </p>
        <label className="block">
          <span className="mb-1 block text-xs text-slate-400">Your direction for this one case</span>
          <textarea
            value={direction}
            onChange={(e) => setDirection(e.target.value)}
            rows={3}
            placeholder="For example: Must ask the mentor, if she wants to approve this deadline"
            className="w-full rounded-md border border-line bg-ink px-3 py-2 text-sm leading-relaxed text-slate-100 outline-none focus:border-zt-cyan/60"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-slate-400">Whose approval does this case need?</span>
          <select
            value={approver}
            onChange={(e) => setApprover(e.target.value)}
            className="w-full rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
          >
            {APPROVER_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <ActionButton tone="escalate" busy={busy} onClick={sendDirective}>
            Pause this decision and send the direction
          </ActionButton>
          <ActionButton
            busy={busy}
            onClick={() => {
              setStage('idle')
              setError(null)
            }}
          >
            Go back
          </ActionButton>
        </div>
      </div>
    )
  }

  if (stage === 'reason') {
    return (
      <div className="mt-3 space-y-3 border-t border-line pt-3">
        <p className="text-sm font-medium text-slate-200">Tell the checker about this decision</p>
        <label className="block">
          <span className="mb-1 block text-xs text-slate-400">Your name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-slate-400">Tell us why this decision was wrong</span>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            className="w-full rounded-md border border-line bg-ink px-3 py-2 text-sm leading-relaxed text-slate-100 outline-none focus:border-zt-cyan/60"
          />
        </label>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <ActionButton tone="escalate" busy={busy} onClick={sendAppeal}>
            Send it to the checker
          </ActionButton>
          <ActionButton
            busy={busy}
            onClick={() => {
              setStage('idle')
              setError(null)
            }}
          >
            Go back
          </ActionButton>
        </div>
      </div>
    )
  }

  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="text-sm font-medium text-slate-200">Was this decision right?</p>
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <ActionButton tone="approve" busy={busy} onClick={sayYes}>
          Yes, it was right
        </ActionButton>
        <ActionButton tone="escalate" busy={busy} onClick={() => setStage('reason')}>
          No — it was wrong
        </ActionButton>
        {role === 'dean' && (
          <ActionButton tone="escalate" busy={busy} onClick={() => setStage('directive')}>
            Stop this decision and give a direction
          </ActionButton>
        )}
      </div>
      {role === 'dean' && (
        <p className="mt-2 text-xs leading-relaxed text-slate-500">
          As Dean you can also stop a decision outright: it is paused at once, and the person you
          name answers for that one case. No checker sits over you.
        </p>
      )}
    </div>
  )
}
