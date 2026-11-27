import { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useApi } from '../hooks'
import { getRole } from '../api'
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
// conversation now. This page keeps the full record readable.
//
// beta.33 — the owner's verdict on this tab was that it read as a
// dead ledger: a list of near-identical settled rows, each repeating
// the same line. So the tab is ordered as live work first, not as a
// ledger: cases being fixed, then cases waiting on the viewer, then
// the rest of the work in progress, and only then what is settled —
// and every row carries its own facts (the backend's line 2 now
// names what this case settled into, when, and who asked), so no
// two rows read the same. Each row still opens onto the full record
// (votes, the challenge box, the receipt) one tap away.
const IN_FLIGHT = ['PROPOSED', 'OBJECTED', 'COUNTERED', 'VOTING', 'ON_HOLD', 'ESCALATED']
const SETTLED = ['COMMITTED', 'REJECTED']

function GroupHead({ children }) {
  return (
    <h2 className="mb-[7px] ml-5 mt-8 text-[13px] font-semibold uppercase tracking-[0.035em] text-slate-500 first:mt-0">
      {children}
    </h2>
  )
}

function Group({ title, items, toneFor, onOpenReceipt }) {
  if (items.length === 0) return null
  return (
    <>
      <GroupHead>
        {title} · {items.length}
      </GroupHead>
      <div className="ios-shadow divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-panel">
        {items.map((c) => (
          <DecisionRow
            key={c.contract_id}
            contract={c}
            tone={toneFor(c)}
            onOpenReceipt={onOpenReceipt}
          />
        ))}
      </div>
    </>
  )
}

// One decision as a single row — dot, what was asked, what happened
// next (or who it is waiting on), and the date it was asked — with
// the full record folded inside the row.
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
              the backend so every surface agrees, and distinct per
              case since beta.33 (what it settled into, when, who
              asked). */}
          <span className="block text-[14.5px] font-medium leading-[1.5] text-slate-100">
            {c.plain?.line1 || `${plainAction(c)} — ${plainOutcome(c)}`}
          </span>
          <span className="block text-[13px] leading-[1.5] text-slate-400">
            {c.plain?.line2 || ''}
          </span>
        </button>
        <span className="flex shrink-0 flex-col items-end gap-[2px]">
          {c.plain?.when && (
            <span className="text-[11.5px] leading-none text-slate-500">{c.plain.when}</span>
          )}
          <QuietLink onClick={() => onOpenReceipt(c.contract_id)}>Receipt</QuietLink>
        </span>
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
  const role = getRole()

  // Live work first: a caught case is being fixed, never settled —
  // it used to sit under Settled because its status is REJECTED.
  // Then the cases waiting on THIS viewer (an escalated case names
  // its owner on the record; anyone else sees it as work in
  // progress), then the rest in flight, then the settled record.
  const { fixing, needsYou, inFlight, settled } = useMemo(() => {
    const newestFirst = [...contracts].reverse()
    const fixing = []
    const needsYou = []
    const inFlight = []
    const settled = []
    for (const c of newestFirst) {
      if (c.plain?.fixing) {
        fixing.push(c)
      } else if (c.status === 'ESCALATED' && c.waiting_on?.role === role) {
        needsYou.push(c)
      } else if (IN_FLIGHT.includes(c.status)) {
        inFlight.push(c)
      } else if (SETTLED.includes(c.status)) {
        settled.push(c)
      }
    }
    return { fixing, needsYou, inFlight, settled }
  }, [contracts, role])

  const total = contracts.length

  return (
    <div>
      <PageHead
        title="Decisions"
        intro="Live work first, then the settled record — each case in plain words, with what is next and who it is waiting on. Reading only: anything that needs you waits at home. If a decision looks wrong, say so on its record."
      />
      <PanelState
        loading={contractsQ.loading}
        error={contractsQ.error}
        empty={false}
        onRetry={contractsQ.refresh}
      />
      {!contractsQ.loading && !contractsQ.error && (
        <div className="sh-sheet">
          <Group
            title="Being fixed"
            items={fixing}
            toneFor={() => 'amber'}
            onOpenReceipt={setReceiptFor}
          />
          <Group
            title="Needs you"
            items={needsYou}
            toneFor={() => 'rose'}
            onOpenReceipt={setReceiptFor}
          />
          <Group
            title="Being worked on"
            items={inFlight}
            toneFor={(c) => (c.status === 'ON_HOLD' ? 'amber' : c.status === 'ESCALATED' ? 'rose' : 'blue')}
            onOpenReceipt={setReceiptFor}
          />
          <Group
            title="Settled"
            items={settled}
            toneFor={(c) => (c.status === 'COMMITTED' ? 'lime' : 'rose')}
            onOpenReceipt={setReceiptFor}
          />

          {total === 0 && (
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
