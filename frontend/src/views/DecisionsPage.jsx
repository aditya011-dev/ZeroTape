import { useMemo, useState } from 'react'
import { CheckCircle2, ChevronDown, ShieldQuestion, XCircle } from 'lucide-react'
import { api, getRole } from '../api'
import { useApi } from '../hooks'
import { ActionButton, PanelState } from '../components/ui'
import { ContractCard, ReceiptModal } from '../components/ContractCard'
import PageHead from '../components/PageHead'
import { Chip, Chips, QuietLink } from '../convo/Thread'
import { DeanQuote } from '../convo/ShellBits'
import { plainAction, plainOutcome, plainVeto, statusWord } from '../plain'
import { understoodLine } from '../convo/sentences'
import { ROLE_LABELS } from '../convo/Asks'

// Decisions, as a sheet (beta.24, the approved shell): what needs a
// person first — as designed cards with the actions wired (a paused
// case answered here, a waiting rule decided here, an unsettled case
// given its final call here, with its full record on the card) — then
// what is still being worked on, then what is settled: one line each,
// the full record (votes, challenge box, receipt) one tap away
// inside the row. Nothing the old page could do is lost.
const IN_FLIGHT = ['PROPOSED', 'OBJECTED', 'COUNTERED', 'VOTING', 'ON_HOLD']
const SETTLED = ['COMMITTED', 'REJECTED']

function GroupHead({ children }) {
  return (
    <div className="mb-1 mt-9 flex items-center gap-3 text-[11px] font-medium uppercase tracking-[0.18em] text-slate-600 after:h-px after:flex-1 after:bg-line first:mt-0">
      {children}
    </div>
  )
}

function ConfirmLine({ tone = 'lime', children }) {
  return (
    <div className="cv-fade-quick flex items-baseline gap-[11px]">
      <span
        className={`relative -top-px h-[7px] w-[7px] shrink-0 rounded-full ${tone === 'rose' ? 'bg-zt-rose' : 'bg-zt-teal'}`}
        aria-hidden="true"
      />
      <p className="text-[15.5px] leading-[1.55] text-slate-200">{children}</p>
    </div>
  )
}

// A case the Dean paused, as a sheet card: her words as the quote
// moment, the answer wired to the same endpoint as the home ask.
function DirectiveCard({ directive: d, onOpenReceipt, onAnswered }) {
  const role = getRole()
  const [busy, setBusy] = useState('')
  const [fail, setFail] = useState(null)
  const [done, setDone] = useState(null)
  const named = d.needs_approval_from === role
  const who =
    d.needs_approval_from === 'mentor'
      ? 'the mentor'
      : d.needs_approval_from === 'teacher'
        ? 'the teacher'
        : "the Dean's Assistant"

  async function answer(approve) {
    setBusy(approve ? 'approve' : 'reject')
    setFail(null)
    try {
      await api.post(`/directives/${d.id}/answer`, { approve, by: ROLE_LABELS[role] || role })
      setDone(
        approve
          ? { tone: 'lime', text: 'Done — the decision stands as it was decided, and the answer is in the record.' }
          : { tone: 'rose', text: 'Done — this case is turned down, and the answer is in the record.' },
      )
      onAnswered?.()
    } catch (e) {
      setFail(e.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="mb-4 border-2 border-line bg-panel p-5 shadow-[6px_6px_0_#0A0A0A] sm:p-[22px]">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-zt-rose">
        Needs your answer · paused by the Dean
      </p>
      <h2 className="text-[19px] font-semibold leading-[1.35] text-slate-50">
        {d.case ? plainAction(d.case) : 'One decision'}
      </h2>
      {done ? (
        <div className="mt-4">
          <ConfirmLine tone={done.tone}>{done.text}</ConfirmLine>
        </div>
      ) : (
        <>
          <p className="mt-2 max-w-[600px] text-[15.5px] leading-[1.6] text-slate-300">
            {d.kind === 'precedent'
              ? 'This case paused on its own, because it is like an earlier case the Dean directed — it follows her words from that case.'
              : named
                ? 'The helpers had decided this one. Then the Dean stopped it, and directed that you look at this one case again.'
                : `The helpers had decided this one. Then the Dean stopped it; it is waiting on ${who}.`}
          </p>
          <DeanQuote>{d.direction}</DeanQuote>
          <p className="mt-3 max-w-[600px] text-[15.5px] leading-[1.6] text-slate-300">
            If the answer is yes, the decision stands. If no, this case is turned down — for this
            one case only.
          </p>
          <Chips>
            <Chip tone="go" busy={busy === 'approve'} onClick={() => answer(true)}>
              Approve for this case
            </Chip>
            <Chip tone="no" busy={busy === 'reject'} onClick={() => answer(false)}>
              Say no for this case
            </Chip>
          </Chips>
          {fail && <p className="mt-3 text-[15px] text-zt-rose">{fail}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-line pt-[13px] text-[13px] text-slate-500">
            {d.contract_id && (
              <QuietLink onClick={() => onOpenReceipt(d.contract_id)}>
                Receipt — proof of this decision
              </QuietLink>
            )}
            <span>Your answer is for this one case only.</span>
          </div>
        </>
      )}
    </div>
  )
}

// A suggested rule waiting for the Dean, as a sheet card — the same
// decide endpoint and the same no-needs-a-reason rule as the home ask.
function RuleCard({ proposal: p, onAnswered }) {
  const [busy, setBusy] = useState('')
  const [fail, setFail] = useState(null)
  const [saying, setSaying] = useState(false)
  const [reason, setReason] = useState('')
  const [done, setDone] = useState(null)
  const understood = understoodLine(p)

  async function decide(approve) {
    if (!approve && !reason.trim()) {
      setFail('A no needs a reason — the suggester will read it.')
      return
    }
    setBusy(approve ? 'approve' : 'reject')
    setFail(null)
    try {
      await api.post(`/rules/proposals/${p.id}/decide`, { approve, reason: approve ? '' : reason })
      setDone(
        approve
          ? 'Done — the rule is live now, and the helpers already follow it.'
          : 'Done — your no and your reason have gone to the suggester.',
      )
      onAnswered?.()
    } catch (e) {
      setFail(e.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="mb-4 border-2 border-line bg-panel p-5 shadow-[6px_6px_0_#0A0A0A] sm:p-[22px]">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-zt-rose">
        Needs your answer · a suggested rule
      </p>
      <h2 className="text-[19px] font-semibold leading-[1.35] text-slate-50">
        A {p.proposer_role === 'mentor' ? 'mentor' : 'teacher'} suggested a new rule
      </h2>
      {done ? (
        <div className="mt-4">
          <ConfirmLine>{done}</ConfirmLine>
        </div>
      ) : (
        <>
          <DeanQuote caption="Their words">{p.text}</DeanQuote>
          <p className="mt-3 max-w-[600px] text-[15.5px] leading-[1.6] text-slate-300">
            {understood
              ? `Understood as: ${understood}. If you approve it, that is the rule that goes live.`
              : 'It cannot be turned into a numbered limit — if you approve it, it travels as a guidance note a person reads, never as a rule the helpers enforce.'}
          </p>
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
          {fail && <p className="mt-3 text-[15px] text-zt-rose">{fail}</p>}
        </>
      )}
    </div>
  )
}

// One decision as a single line — dot, what was asked, what happened,
// its receipt — with the full record folded inside the row.
function DecisionRow({ contract: c, tone, onOpenReceipt, footer = null }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="border-b border-line">
      <div className="flex items-baseline gap-[11px] px-1 py-[13px]">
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
          className="min-w-0 flex-1 text-left text-[14.5px] leading-[1.55] text-slate-400 transition hover:text-slate-200"
        >
          <span className="font-medium text-slate-100">{plainAction(c)}</span> — {plainOutcome(c)}.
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
        <div className="sh-sheet pb-4">
          <ContractCard contract={c} onOpenReceipt={onOpenReceipt} footer={footer} />
        </div>
      )}
    </div>
  )
}

export default function DecisionsPage() {
  const role = getRole()
  const [receiptFor, setReceiptFor] = useState(null)
  const contractsQ = useApi('/contracts')
  const directivesQ = useApi(`/directives?for_role=${role}`)
  const proposalsQ = useApi(role === 'dean' ? '/rules/proposals' : null)
  const contracts = Array.isArray(contractsQ.data) ? contractsQ.data : []
  const directives = Array.isArray(directivesQ.data) ? directivesQ.data : []
  const waitingRules = (Array.isArray(proposalsQ.data) ? proposalsQ.data : []).filter(
    (p) => p.status === 'waiting',
  )
  // The final human call belongs to the Dean or a teacher/mentor —
  // the backend gate (beta.22); the Assistant never sees these buttons.
  const canDecide = role === 'dean' || role === 'teacher' || role === 'mentor'

  const { escalated, inFlight, settled } = useMemo(() => {
    const directedIds = new Set(directives.map((d) => d.contract_id))
    const newestFirst = [...contracts].reverse()
    return {
      escalated: newestFirst.filter((c) => c.status === 'ESCALATED'),
      inFlight: newestFirst.filter(
        (c) => IN_FLIGHT.includes(c.status) && !directedIds.has(c.contract_id),
      ),
      settled: newestFirst.filter((c) => SETTLED.includes(c.status)),
    }
  }, [contracts, directives])

  const waitingCount = directives.length + waitingRules.length + escalated.length
  const refreshAll = () => {
    contractsQ.refresh()
    directivesQ.refresh()
    proposalsQ.refresh()
  }

  return (
    <div>
      <PageHead
        title="Decisions"
        intro="Every decision the helpers made — or are still making — with its receipt. If a decision looks wrong, say so on its record: a checker reads the whole record and answers."
        note={
          waitingCount > 0
            ? `${waitingCount} waiting for a person`
            : 'Nothing is waiting for a person'
        }
      />
      <PanelState
        loading={contractsQ.loading}
        error={contractsQ.error}
        empty={false}
        onRetry={refreshAll}
      />
      {!contractsQ.loading && !contractsQ.error && (
        <div className="sh-sheet">
          {(directives.length > 0 || waitingRules.length > 0 || escalated.length > 0) && (
            <>
              <GroupHead>Needs a person</GroupHead>
              <div className="pt-3">
                {directives.map((d) => (
                  <DirectiveCard
                    key={d.id}
                    directive={d}
                    onOpenReceipt={setReceiptFor}
                    onAnswered={refreshAll}
                  />
                ))}
                {waitingRules.map((p) => (
                  <RuleCard key={p.id} proposal={p} onAnswered={refreshAll} />
                ))}
                {escalated.map((c) => (
                  <div key={c.contract_id} className="mb-4">
                    <ContractCard
                      contract={c}
                      onOpenReceipt={setReceiptFor}
                      footer={
                        canDecide ? (
                          <DecideButtons contract={c} onDecided={refreshAll} />
                        ) : null
                      }
                    />
                  </div>
                ))}
              </div>
            </>
          )}

          {inFlight.length > 0 && (
            <>
              <GroupHead>Being worked on</GroupHead>
              <div>
                {inFlight.map((c) => (
                  <DecisionRow
                    key={c.contract_id}
                    contract={c}
                    tone={c.status === 'ON_HOLD' ? 'amber' : 'blue'}
                    onOpenReceipt={setReceiptFor}
                  />
                ))}
              </div>
            </>
          )}

          {settled.length > 0 && (
            <>
              <GroupHead>Settled</GroupHead>
              <div>
                {settled.map((c) => (
                  <DecisionRow
                    key={c.contract_id}
                    contract={c}
                    tone={c.status === 'COMMITTED' ? 'lime' : 'rose'}
                    onOpenReceipt={setReceiptFor}
                  />
                ))}
              </div>
            </>
          )}

          {waitingCount === 0 && inFlight.length === 0 && settled.length === 0 && (
            <p className="py-4 text-[15.5px] leading-relaxed text-slate-400">
              Nothing here yet — when the helpers discuss or decide something, it appears here.
            </p>
          )}

          <p className="mt-6 max-w-[560px] text-[13.5px] leading-[1.6] text-slate-600">
            Every decision is in the record — go back to the conversation and ask ZeroTape for
            any of them, by name.
          </p>
        </div>
      )}
      {receiptFor && <ReceiptModal contractId={receiptFor} onClose={() => setReceiptFor(null)} />}
    </div>
  )
}

// The human decision on a contract the helpers could not settle —
// POST /contracts/{cid}/decision, kept with its fairness note.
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
        <p className={`mt-1.5 text-xs leading-relaxed ${feedback.ok ? 'text-zt-teal' : 'text-zt-rose'}`}>
          {feedback.text}
        </p>
      )}
    </div>
  )
}
