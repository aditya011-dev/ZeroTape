import { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useApi } from '../hooks'
import { PanelState } from '../components/ui'
import { ContractCard, ReceiptModal } from '../components/ContractCard'
import PageHead from '../components/PageHead'
import { QuietLink } from '../convo/Thread'
import { plainAction, plainOutcome } from '../plain'

// Decisions, as a sheet — the RECORD (beta.29): read-only. Until now
// this page was a second place to act: paused cases could be
// answered here, waiting rules decided here, unsettled cases given
// their final call here — the same three jobs the home conversation
// asks about, duplicated, which is exactly the confusion the
// de-complexity law removes. Needs-you actions live ONLY in the home
// conversation now. This page keeps the full record readable: what
// is still being worked on (paused cases and cases waiting on a
// person included), then what is settled — one line each, and the
// full record (votes, the challenge box, the receipt) one tap away
// inside the row.
const IN_FLIGHT = ['PROPOSED', 'OBJECTED', 'COUNTERED', 'VOTING', 'ON_HOLD', 'ESCALATED']
const SETTLED = ['COMMITTED', 'REJECTED']

function GroupHead({ children }) {
  return (
    <h2 className="mb-[7px] ml-5 mt-8 text-[13px] font-semibold uppercase tracking-[0.035em] text-slate-500 first:mt-0">
      {children}
    </h2>
  )
}

// One decision as a single line — dot, what was asked, what happened,
// its receipt — with the full record folded inside the row.
function DecisionRow({ contract: c, tone, onOpenReceipt }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <div className="flex items-baseline gap-[11px] px-[14px] py-[13px]">
        <span
          className={`relative -top-px h-[7px] w-[7px] shrink-0 rounded-full ${
            tone === 'rose' ? 'bg-zt-rose' : tone === 'amber' ? 'bg-zt-yellow' : tone === 'blue' ? 'bg-zt-cyan' : 'bg-zt-teal'
          }`}
          aria-hidden="true"
        />
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="min-w-0 flex-1 text-left transition hover:text-slate-200"
        >
          {/* Two lines, one language (fixing pass): line 1 the case
              and its outcome, line 2 what happens next — composed on
              the backend so every surface agrees. */}
          <span className="block text-[14.5px] font-medium leading-[1.5] text-slate-100">
            {c.plain?.line1 || `${plainAction(c)} — ${plainOutcome(c)}`}
          </span>
          <span className="block text-[13px] leading-[1.5] text-slate-400">
            {c.plain?.line2 || ''}
          </span>
        </button>
        <QuietLink onClick={() => onOpenReceipt(c.contract_id)}>Receipt</QuietLink>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? 'Hide the full record' : 'Show the full record'}
          className="shrink-0 translate-y-[3px] text-slate-500 transition hover:text-slate-200"
        >
          <ChevronDown size={15} className={`transition-transform duration-[250ms] ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>
      {open && (
        <div className="sh-sheet px-[14px] pb-4">
          <ContractCard contract={c} onOpenReceipt={onOpenReceipt} />
        </div>
      )}
    </div>
  )
}

export default function DecisionsPage() {
  const [receiptFor, setReceiptFor] = useState(null)
  const contractsQ = useApi('/contracts')
  const contracts = Array.isArray(contractsQ.data) ? contractsQ.data : []

  const { inFlight, settled } = useMemo(() => {
    const newestFirst = [...contracts].reverse()
    return {
      inFlight: newestFirst.filter((c) => IN_FLIGHT.includes(c.status)),
      settled: newestFirst.filter((c) => SETTLED.includes(c.status)),
    }
  }, [contracts])

  return (
    <div>
      <PageHead
        title="Decisions"
        intro="The whole record — in progress and settled, each with its receipt. Reading only: anything that needs you waits at home. If a decision looks wrong, say so on its record."
      />
      <PanelState
        loading={contractsQ.loading}
        error={contractsQ.error}
        empty={false}
        onRetry={contractsQ.refresh}
      />
      {!contractsQ.loading && !contractsQ.error && (
        <div className="sh-sheet">
          {inFlight.length > 0 && (
            <>
              <GroupHead>Being worked on</GroupHead>
              <div className="ios-shadow divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-panel">
                {inFlight.map((c) => (
                  <DecisionRow
                    key={c.contract_id}
                    contract={c}
                    tone={c.status === 'ON_HOLD' ? 'amber' : c.status === 'ESCALATED' ? 'rose' : 'blue'}
                    onOpenReceipt={setReceiptFor}
                  />
                ))}
              </div>
            </>
          )}

          {settled.length > 0 && (
            <>
              <GroupHead>Settled</GroupHead>
              <div className="ios-shadow divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-panel">
                {settled.map((c) => (
                  <DecisionRow
                    key={c.contract_id}
                    contract={c}
                    tone={c.plain?.fixing ? 'amber' : c.status === 'COMMITTED' ? 'lime' : 'rose'}
                    onOpenReceipt={setReceiptFor}
                  />
                ))}
              </div>
            </>
          )}

          {inFlight.length === 0 && settled.length === 0 && (
            <p className="py-4 text-[15.5px] leading-relaxed text-slate-400">
              Nothing here yet — when the helpers discuss or decide something, it appears here.
            </p>
          )}

          <p className="mt-6 max-w-[560px] px-1 text-[13.5px] leading-[1.6] text-slate-500">
            Every decision is in the record — go back to the conversation and ask ZeroTape for
            any of them, by name.
          </p>
        </div>
      )}
      {receiptFor && <ReceiptModal contractId={receiptFor} onClose={() => setReceiptFor(null)} />}
    </div>
  )
}
