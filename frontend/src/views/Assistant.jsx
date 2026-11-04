import { useState } from 'react'
import { CheckCircle2, Inbox, ShieldQuestion, XCircle } from 'lucide-react'
import { api, getRole } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel, PanelState } from '../components/ui'
import { ContractCard, ReceiptModal } from '../components/ContractCard'

// Decision Queue: contracts the swarm could not settle (status ESCALATED)
// wait here for a named human. Decisions go through
// POST /contracts/{cid}/decision with { decision, by }.
export default function Assistant() {
  const { data, error, loading, refresh } = useApi('/contracts?status=ESCALATED')
  const [receiptFor, setReceiptFor] = useState(null)
  const queue = Array.isArray(data) ? [...data].reverse() : []

  return (
    <div className="space-y-4">
      <Panel
        title="Decision queue — waiting for a human"
        icon={Inbox}
        right={
          <button onClick={refresh} className="text-xs text-slate-400 transition hover:text-zt-cyan">
            Refresh
          </button>
        }
      >
        <p className="mb-3 text-sm leading-relaxed text-slate-400">
          These contracts hit the 3-round negotiation limit without consensus, so the swarm escalated them instead of
          acting alone. Review the Auditor&apos;s objections, then decide. Every decision is written into the
          hash-chained audit log.
        </p>
        <PanelState
          loading={loading}
          error={error}
          empty={!loading && !error && queue.length === 0}
          emptyText="Queue is clear — nothing is waiting for a human decision. Trigger the deadlock scenario from the System Controller to see an item land here."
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
        text: `Recorded: ${decision} → contract is now ${out.status}. It will leave this queue on refresh.`,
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
              <ShieldQuestion size={13} /> Escalate further
            </ActionButton>
          </div>
        }
      />
      <div className="mt-1.5 space-y-1 px-1 text-xs leading-relaxed">
        <p className="text-slate-500">
          <span className="font-semibold text-slate-400">Auditor / policy summary:</span>{' '}
          {auditorNotes.length > 0
            ? auditorNotes.map((o) => `${o.reason}${o.hard_veto ? ' (HARD VETO)' : ''}`).join(' · ')
            : 'No Auditor objections on this contract.'}
          {c.receipt && <> Outcome note so far: {c.receipt}</>}
        </p>
        {feedback && <p className={feedback.ok ? 'text-zt-teal' : 'text-red-400'}>{feedback.text}</p>}
      </div>
    </div>
  )
}
