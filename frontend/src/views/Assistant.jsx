import { useState } from 'react'
import { CheckCircle2, Inbox, ShieldQuestion, XCircle } from 'lucide-react'
import { api, getRole } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel, PanelState } from '../components/ui'
import { ContractCard, ReceiptModal } from '../components/ContractCard'
import CoursesPanel from '../components/CoursesPanel'
import TasksPanel from '../components/TasksPanel'
import AskPanel from '../components/AskPanel'
import { plainVeto } from '../plain'

// Decision Queue: contracts the swarm could not settle (status ESCALATED)
// wait here for a named human. Decisions go through
// POST /contracts/{cid}/decision with { decision, by }.
export default function Assistant() {
  const { data, error, loading, refresh } = useApi('/contracts?status=ESCALATED')
  const [receiptFor, setReceiptFor] = useState(null)
  const queue = Array.isArray(data) ? [...data].reverse() : []

  return (
    <div className="space-y-4">
      {!loading && !error && queue.length === 0 && (
        <p className="rounded-xl border border-zt-teal/40 bg-zt-teal/5 px-4 py-3 text-sm text-zt-teal">
          ✓ Nothing needs you right now — the agents are handling things.
        </p>
      )}
      {!loading && !error && queue.length > 0 && (
        <p className="rounded-xl border border-zt-rose/50 bg-zt-rose/10 px-4 py-3 text-sm font-medium text-zt-rose">
          ⚠ {queue.length} decision{queue.length === 1 ? '' : 's'} need you — listed below ↓
        </p>
      )}
      <Panel
        title="These need your decision"
        icon={Inbox}
        right={
          <button onClick={refresh} className="text-xs text-slate-400 transition hover:text-zt-cyan">
            Refresh
          </button>
        }
      >
        <p className="mb-3 text-sm leading-relaxed text-slate-400">
          The agents could not agree on these, so they stopped and are waiting for you. Read what was
          asked and why, then choose below. Every decision you make is written into a permanent
          record that cannot be quietly changed later.
        </p>
        <PanelState
          loading={loading}
          error={error}
          empty={!loading && !error && queue.length === 0}
          emptyText="Nothing needs you right now. When the agents can't agree on something, it lands here for your decision."
          onRetry={refresh}
        />
        {queue.length > 0 && (
          <div className="space-y-3">
            {queue.map((c) => (
              <QueueItem key={c.contract_id} contract={c} onOpenReceipt={setReceiptFor} onDecided={refresh} />
            ))}
          </div>
        )}
      </Panel>
      <TasksPanel title="Your office tasks" ownerFilter="assistant" />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <CoursesPanel />
        <AskPanel />
      </div>
      {receiptFor && <ReceiptModal contractId={receiptFor} onClose={() => setReceiptFor(null)} />}
    </div>
  )
}

function QueueItem({ contract: c, onOpenReceipt, onDecided }) {
  const [busy, setBusy] = useState('')
  const [feedback, setFeedback] = useState(null)
  const auditorNotes = (c.objections || []).filter((o) => o.by === 'Auditor')

  async function decide(decision) {
    setBusy(decision)
    setFeedback(null)
    try {
      const out = await api.post(`/contracts/${c.contract_id}/decision`, {
        decision,
        by: getRole(),
      })
      setFeedback({
        ok: true,
        text: `Decision saved — you chose “${decision}”. The contract is now ${out.status} and will leave this queue on refresh.`,
      })
      onDecided()
    } catch (e) {
      setFeedback({ ok: false, text: e.message })
    } finally {
      setBusy('')
    }
  }

  return (
    <div>
      <ContractCard
        contract={c}
        onOpenReceipt={onOpenReceipt}
        footer={
          <div className="flex flex-wrap gap-2">
            <ActionButton tone="approve" busy={busy === 'approve'} onClick={() => decide('approve')}>
              <CheckCircle2 size={13} /> Approve
            </ActionButton>
            <ActionButton tone="reject" busy={busy === 'reject'} onClick={() => decide('reject')}>
              <XCircle size={13} /> Reject
            </ActionButton>
            <ActionButton tone="escalate" busy={busy === 'escalate'} onClick={() => decide('escalate')}>
              <ShieldQuestion size={13} /> Escalate
            </ActionButton>
          </div>
        }
      />
      <div className="mt-1.5 space-y-1 px-1 text-xs leading-relaxed">
        <p className="text-slate-400">
          Approve → it goes ahead · Reject → it stops here · Escalate → the Dean decides.
        </p>
        <p className="text-slate-500">
          <span className="font-semibold text-slate-400">Fairness check:</span>{' '}
          {(() => {
            const veto = auditorNotes.find((o) => o.hard_veto)
            if (veto) return plainVeto(veto)
            if (auditorNotes.length > 0) return 'The fairness checker raised a concern — open Details on the card above to read it in full.'
            return 'No fairness concerns on this one.'
          })()}
          {c.receipt && <> Note so far: {c.receipt}</>}
        </p>
        {feedback && <p className={feedback.ok ? 'text-zt-teal' : 'text-red-400'}>{feedback.text}</p>}
      </div>
    </div>
  )
}
