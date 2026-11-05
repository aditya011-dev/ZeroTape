import { useEffect, useState } from 'react'
import { AlertOctagon, ChevronDown, ChevronUp, FileCheck2, X } from 'lucide-react'
import { api } from '../api'
import { PanelState, StatusChip, VoteChip } from './ui'
import { contractHeadline, journeySteps, plainPolicy, plainVeto, voteSegments, votesSummary } from '../plain'

// Vote bar: one horizontal bar split by outcome — teal approved, amber
// objected, red blocked (veto), grey still waiting. Segments are sized by
// the real counts from plain.js; the legend line under it says the numbers.
function VoteBar({ contract: c }) {
  const seg = voteSegments(c)
  if (seg.total === 0) return null
  const parts = [
    { n: seg.approved, cls: 'bg-zt-teal', label: 'approved' },
    { n: seg.objected, cls: 'bg-amber-400', label: 'objected' },
    { n: seg.vetoed, cls: 'bg-zt-rose', label: 'blocked' },
    { n: seg.waiting, cls: 'bg-slate-700', label: 'waiting' },
  ].filter((p) => p.n > 0)
  return (
    <div
      className="mt-2.5 flex h-2 w-full gap-px overflow-hidden rounded-full"
      role="img"
      aria-label={votesSummary(c) || 'Vote results'}
    >
      {parts.map((p) => (
        <div
          key={p.label}
          className={p.cls}
          style={{ flexGrow: p.n, flexBasis: 0 }}
          title={`${p.n} ${p.label}`}
        />
      ))}
    </div>
  )
}

const STEP_DOT = {
  done: 'border-zt-teal bg-zt-teal',
  current: 'border-zt-cyan bg-zt-cyan/40',
  todo: 'border-line bg-transparent',
}
const STEP_DOT_FINAL = {
  done: 'border-zt-teal bg-zt-teal',
  blocked: 'border-zt-rose bg-zt-rose',
  human: 'border-zt-yellow bg-zt-yellow',
}

// Journey stepper: Asked → Discussed → Voted → Done / Blocked / Sent to a
// human. Dots + tiny labels, wraps on a phone screen.
function JourneyStepper({ contract: c }) {
  const steps = journeySteps(c)
  return (
    <ol className="mt-3 flex flex-wrap items-center gap-y-1.5" aria-label="How far this request has got">
      {steps.map((s, i) => {
        const isFinal = i === steps.length - 1
        const dotCls =
          isFinal && s.state === 'done' ? STEP_DOT_FINAL[s.tone] || STEP_DOT.done : STEP_DOT[s.state]
        const prevDone = i > 0 && steps[i - 1].state === 'done'
        return (
          <li key={s.label} className="flex items-center">
            {i > 0 && (
              <span className={`mx-1.5 text-xs font-bold ${prevDone ? 'text-zt-teal' : 'text-slate-600'}`} aria-hidden="true">
                →
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full border-2 ${dotCls}`} />
              <span className={`text-[10px] font-medium ${s.state === 'todo' ? 'text-slate-500' : 'text-slate-300'}`}>
                {s.label}
              </span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function subjectOf(c) {
  const p = c.params || {}
  const bits = []
  if (p.module) bits.push(p.module)
  if (p.student) bits.push(`student ${p.student}`)
  if (p.tas !== undefined) bits.push(`${p.tas} TA${p.tas === 1 ? '' : 's'}`)
  if (p.weeks !== undefined) bits.push(`${p.weeks} weeks`)
  if (p.days !== undefined) bits.push(`${p.days} days`)
  if (p.topic) bits.push(p.topic)
  return bits.join(' · ')
}

// Shared contract card, plain-language first (v2.0.0-beta.2): the top of the
// card says what was asked and what happened, in a few simple words. All the
// raw negotiation detail — contract id, raw action, individual votes and
// objection text — lives behind the "Details" toggle and in the Receipt.
// Developer surfaces (Controller / Telemetry) keep the full raw view.
export function ContractCard({ contract: c, onOpenReceipt, footer = null }) {
  const [detailsOpen, setDetailsOpen] = useState(false)
  const objections = c.objections || []
  const votes = c.votes || {}
  const vetoes = objections.filter((o) => o.hard_veto)
  const concerns = objections.filter((o) => !o.hard_veto)
  const summary = votesSummary(c)
  const subject = subjectOf(c)
  return (
    <article className="rounded-lg border border-line bg-panel2 p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 text-sm font-semibold leading-snug text-slate-100">{contractHeadline(c)}</h3>
        <StatusChip status={c.status} />
        <span className="ml-auto shrink-0 text-[11px] text-slate-500">round {c.round} / 3</span>
      </div>
      <p className="mt-0.5 text-xs text-slate-500">
        asked by <span className="text-slate-300">{c.proposer}</span>
      </p>

      <JourneyStepper contract={c} />

      {vetoes.map((o, i) => (
        <p
          key={i}
          className="mt-2 flex items-start gap-2 rounded-md border border-zt-rose/60 bg-zt-rose/10 px-2.5 py-1.5 text-xs leading-relaxed text-rose-100"
        >
          <AlertOctagon size={14} className="mt-0.5 shrink-0 text-zt-rose" />
          <span>{plainVeto(o)}</span>
        </p>
      ))}

      {c.rationale && (
        <p className="mt-2 text-sm leading-relaxed text-slate-300">
          <span className="font-medium text-slate-400">Reason given: </span>
          {c.rationale}
        </p>
      )}

      <VoteBar contract={c} />
      {summary && <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{summary}</p>}

      {concerns.length > 0 && (
        <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
          {concerns.length} concern{concerns.length === 1 ? '' : 's'} raised by the agents — see Details.
        </p>
      )}

      {Array.isArray(c.policy_citations) && c.policy_citations.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {c.policy_citations.map((pc, i) => (
            <span key={i} className="rounded bg-ink px-2 py-0.5 text-[10px] text-slate-400">
              Rule: {plainPolicy(pc)}
            </span>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {onOpenReceipt && (
          <button
            onClick={() => onOpenReceipt(c.contract_id)}
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-ink px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-zt-teal/50 hover:text-zt-teal"
          >
            <FileCheck2 size={13} /> Receipt
          </button>
        )}
        <button
          onClick={() => setDetailsOpen((v) => !v)}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-slate-400 transition hover:text-slate-200"
          aria-expanded={detailsOpen}
        >
          {detailsOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />} Details
        </button>
        {footer}
      </div>

      {detailsOpen && (
        <div className="mt-3 space-y-3 border-t border-line/60 pt-3">
          <p className="break-all font-mono text-[11px] leading-relaxed text-slate-500">
            contract {c.contract_id} · action {c.action}
            {subject && <> · {subject}</>}
            {Array.isArray(c.affected_agents) && c.affected_agents.length > 0 && (
              <> · reviewed by {c.affected_agents.join(', ')}</>
            )}
          </p>

          {objections.length > 0 && (
            <ul className="space-y-1.5">
              {objections.map((o, i) => (
                <li
                  key={i}
                  className={`flex items-start gap-2 rounded-md border px-2.5 py-1.5 text-xs leading-relaxed ${
                    o.hard_veto
                      ? 'border-zt-rose/60 bg-zt-rose/10 text-rose-100'
                      : 'border-orange-400/30 bg-orange-400/5 text-slate-300'
                  }`}
                >
                  {o.hard_veto && <AlertOctagon size={14} className="mt-0.5 shrink-0 text-zt-rose" />}
                  <span>
                    <span className="font-semibold">{o.by}</span>
                    {o.hard_veto && (
                      <span className="ml-1.5 rounded bg-zt-rose/20 px-1 py-px font-mono text-[10px] font-bold text-zt-rose">
                        HARD VETO
                      </span>
                    )}
                    {o.severity && <span className="ml-1.5 text-slate-500">({o.severity})</span>}: {o.reason}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {Object.keys(votes).length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(votes).map(([agent, vote]) => (
                <VoteChip key={agent} agent={agent} vote={vote} />
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  )
}

// Receipt modal: fetches GET /contracts/{cid}/receipt and renders the
// plain-language receipt, votes, audit hash and chain status. The endpoint
// supports ?lang=en|hi, so the modal carries an EN/HI toggle.
export function ReceiptModal({ contractId, onClose }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [lang, setLang] = useState('en')

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    api
      .get(`/contracts/${contractId}/receipt?lang=${lang}`)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(e))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [contractId, lang])

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        className="zt-scroll max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-line bg-panel shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sticky top-0 flex items-center gap-2 border-b border-line bg-panel px-4 py-3">
          <FileCheck2 size={16} className="text-zt-teal" />
          <h2 className="text-sm font-semibold text-slate-100">
            Receipt · <span className="font-mono text-zt-cyan">{contractId}</span>
          </h2>
          <div className="ml-auto flex items-center gap-1">
            {[
              ['en', 'EN'],
              ['hi', 'हिंदी'],
            ].map(([l, label]) => (
              <button
                key={l}
                onClick={() => setLang(l)}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                  lang === l
                    ? 'border-zt-teal/60 bg-zt-teal/10 text-zt-teal'
                    : 'border-line bg-panel2 text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
            <button onClick={onClose} className="ml-1 rounded-md p-1 text-slate-400 transition hover:bg-panel2 hover:text-slate-100" aria-label="Close receipt">
              <X size={16} />
            </button>
          </div>
        </header>
        <div className="p-4">
          <PanelState loading={loading} error={error} empty={!loading && !error && !data} />
          {data && (
            <div className="space-y-3 text-sm">
              <div className="flex items-center gap-2">
                <StatusChip status={data.status} />
                {data.chain_ok !== undefined && (
                  <span className={`text-xs ${data.chain_ok ? 'text-zt-teal' : 'text-red-400'}`}>
                    audit chain {data.chain_ok ? 'intact' : `broken at seq ${data.chain_first_broken_seq}`}
                  </span>
                )}
              </div>
              {data.what && <p className="leading-relaxed text-slate-200">{data.what}</p>}
              {data.plain_language_receipt && (
                <p className="leading-relaxed text-slate-400">{data.plain_language_receipt}</p>
              )}
              {data.votes && Object.keys(data.votes).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(data.votes).map(([agent, vote]) => (
                    <VoteChip key={agent} agent={agent} vote={vote} />
                  ))}
                </div>
              )}
              {data.receipt_text && (
                <pre className="zt-scroll overflow-x-auto whitespace-pre-wrap rounded-lg border border-line bg-ink p-3 font-mono text-[11px] leading-relaxed text-slate-300">
                  {data.receipt_text}
                </pre>
              )}
              {data.audit_hash && (
                <p className="break-all font-mono text-[11px] text-slate-500">
                  audit hash: {data.audit_hash}
                  {data.audit_seq !== undefined && <> · seq {data.audit_seq} of {data.audit_records}</>}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
