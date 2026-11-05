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

// The human loop on a settled decision: was it right? "Yes" is written
// down as checked feedback. "No" sends the decision to the checker, which
// reads the whole record and either lets it stand or overturns it and
// sends it to a person for the final say. Only settled decisions can be
// challenged — anything else renders nothing.
export default function ChallengeBox({ contract, onChanged }) {
  const role = getRole()
  const roleLabel = ROLE_LABELS[role] || 'Teacher'
  const [stage, setStage] = useState('idle') // idle | reason | done-yes | done-appeal
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [name, setName] = useState(roleLabel)
  const [reason, setReason] = useState('')
  const [appealResult, setAppealResult] = useState(null)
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
      </div>
    </div>
  )
}
