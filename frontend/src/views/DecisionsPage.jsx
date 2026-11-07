import { useMemo, useState } from 'react'
import { CheckCircle2, ShieldQuestion, XCircle } from 'lucide-react'
import { api, getRole } from '../api'
import { useApi } from '../hooks'
import { ActionButton, PanelState } from '../components/ui'
import { ContractCard, ReceiptModal } from '../components/ContractCard'
import PageHead from '../components/PageHead'
import { plainVeto, statusWord } from '../plain'

// Decisions and their receipts (beta.21): every decision the helpers
// made — or are still making — with its receipt, its challenge box and,
// for the roles whose job it is, the deciding buttons on the ones the
// helpers could not settle. The filters and the card are the old Dean
// desk's, kept whole; the deciding flow is the Assistant desk's.
const FILTERS = [
  { id: 'ALL', label: 'All decisions' },
  { id: 'ESCALATED', label: 'Needs a human' },
  { id: 'COMMITTED', label: 'Approved' },
  { id: 'REJECTED', label: 'Turned down' },
]

const EMPTY = {
  ALL: 'Nothing here yet — when the helpers discuss or decide something, it appears here.',
  ESCALATED: "No decisions are waiting for a human. When the helpers can't agree, the decision lands here for a human.",
  COMMITTED: 'Nothing approved yet — approved decisions will appear here.',
  REJECTED: 'Nothing has been blocked or turned down yet.',
}

export default function DecisionsPage() {
  const role = getRole()
  const [filter, setFilter] = useState('ALL')
  const [receiptFor, setReceiptFor] = useState(null)
  const path = filter === 'ALL' ? '/contracts' : `/contracts?status=${filter}`
  const { data, error, loading, refresh } = useApi(path)
  const contracts = Array.isArray(data) ? data : []
  const shown = useMemo(() => [...contracts].reverse(), [contracts])
  const canDecide = role === 'assistant' || role === 'dean'

  return (
    <div>
      <PageHead
        kicker="Everything the helpers decided"
        title="Decisions and their receipts."
        intro="Every settled decision carries its receipt right here: scan code, check code and the English / हिंदी text. If a decision looks wrong, say so on its card — a checker reads the whole record and answers."
      />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`rounded-full border px-4 py-2 text-[13px] font-medium transition ${
              filter === f.id
                ? 'border-zt-cyan/60 bg-zt-cyan/10 text-zt-cyan'
                : 'border-line bg-panel2 text-slate-400 hover:text-slate-200'
            }`}
          >
            {f.label}
          </button>
        ))}
        <button
          onClick={refresh}
          className="ml-auto text-[13px] text-slate-400 transition hover:text-zt-cyan"
        >
          Refresh
        </button>
      </div>
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && shown.length === 0}
        emptyText={EMPTY[filter]}
        onRetry={refresh}
      />
      {shown.length > 0 && (
        <div className="space-y-4">
          {shown.map((c) => (
            <ContractCard
              key={c.contract_id}
              contract={c}
              onOpenReceipt={setReceiptFor}
              footer={
                canDecide && c.status === 'ESCALATED' ? (
                  <DecideButtons contract={c} onDecided={refresh} />
                ) : null
              }
            />
          ))}
        </div>
      )}
      {receiptFor && <ReceiptModal contractId={receiptFor} onClose={() => setReceiptFor(null)} />}
    </div>
  )
}

// The human decision on a contract the helpers could not settle —
// POST /contracts/{cid}/decision, the Assistant desk's flow, kept with
// its fairness note.
function DecideButtons({ contract: c, onDecided }) {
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
        text: `Decision saved — you chose “${decision}”. It is now: ${statusWord(out.status)}.`,
      })
      onDecided()
    } catch (e) {
      setFeedback({ ok: false, text: e.message })
    } finally {
      setBusy('')
    }
  }

  const veto = auditorNotes.find((o) => o.hard_veto)
  return (
    <div className="w-full">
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
      <p className="mt-2 text-xs leading-relaxed text-slate-400">
        Approve → it goes ahead · Reject → it stops here · Escalate → the Dean decides.
      </p>
      <p className="mt-1 text-xs leading-relaxed text-slate-500">
        <span className="font-semibold text-slate-400">Fairness check:</span>{' '}
        {veto
          ? plainVeto(veto)
          : auditorNotes.length > 0
            ? 'The fairness checker raised a concern — open Details on the card above to read it in full.'
            : 'No fairness concerns on this one.'}
      </p>
      {feedback && (
        <p className={`mt-1.5 text-xs leading-relaxed ${feedback.ok ? 'text-zt-teal' : 'text-red-400'}`}>
          {feedback.text}
        </p>
      )}
    </div>
  )
}
