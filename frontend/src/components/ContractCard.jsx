import { useEffect, useState } from 'react'
import { AlertOctagon, FileCheck2, X } from 'lucide-react'
import { api } from '../api'
import { PanelState, StatusChip, VoteChip } from './ui'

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

// Shared contract card: id, action, proposer, subject, status chip (real
// statuses only), round, votes, rationale, objections with hard-veto
// highlighting, and a receipt link.
export function ContractCard({ contract: c, onOpenReceipt, footer = null }) {
  const objections = c.objections || []
  const votes = c.votes || {}
  const subject = subjectOf(c)
  return (
    <article className="rounded-lg border border-line bg-panel2 p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs text-zt-cyan">{c.contract_id}</span>
        <StatusChip status={c.status} />
        <span className="ml-auto text-[11px] text-slate-500">round {c.round} / 3</span>
      </div>

      <h3 className="mt-2 text-sm font-semibold text-slate-100">
        {c.action}
        {subject && <span className="font-normal text-slate-400"> — {subject}</span>}
      </h3>
      <p className="mt-0.5 text-xs text-slate-500">
        proposed by <span className="text-slate-300">{c.proposer}</span>
        {Array.isArray(c.affected_agents) && c.affected_agents.length > 0 && (
          <> · reviewed by {c.affected_agents.join(', ')}</>
        )}
      </p>

      {c.rationale && <p className="mt-2 text-sm leading-relaxed text-slate-300">{c.rationale}</p>}

      {objections.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {objections.map((o, i) => (
            <li
              key={i}
              className={`flex items-start gap-2 rounded-md border px-2.5 py-1.5 text-xs leading-relaxed ${
                o.hard_veto
                  ? 'border-red-500/60 bg-red-500/10 text-red-200'
                  : 'border-orange-400/30 bg-orange-400/5 text-slate-300'
              }`}
            >
              {o.hard_veto && <AlertOctagon size={14} className="mt-0.5 shrink-0 text-red-400" />}
              <span>
                <span className="font-semibold">{o.by}</span>
                {o.hard_veto && (
                  <span className="ml-1.5 rounded bg-red-500/20 px-1 py-px font-mono text-[10px] font-bold text-red-300">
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
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {Object.entries(votes).map(([agent, vote]) => (
            <VoteChip key={agent} agent={agent} vote={vote} />
          ))}
        </div>
      )}

      {Array.isArray(c.policy_citations) && c.policy_citations.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {c.policy_citations.map((pc, i) => (
            <span key={i} className="rounded bg-ink px-2 py-0.5 font-mono text-[10px] text-slate-400">
              policy: {typeof pc === 'string' ? pc : pc.key || pc.rule || JSON.stringify(pc)}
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
        {footer}
      </div>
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
