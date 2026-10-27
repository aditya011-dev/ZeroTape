import { useState } from 'react'
import { api } from '../api'
import { StatusBadge, btnPrimary, btnGhost, btnDanger, input, label } from './ui'

const TERMINAL = ['COMMITTED', 'REJECTED']

function Timeline({ contract }) {
  const objections = contract.objections || []
  const votes = contract.votes || {}
  const hasVotes = Object.keys(votes).length > 0
  const steps = [
    { name: 'Proposed', done: true, detail: `by ${contract.proposer || '—'}` },
    { name: 'Objected', done: objections.length > 0, detail: objections.length ? objections.map((o) => o.by).join(', ') : 'no objections' },
    { name: 'Countered', done: (contract.round || 1) > 1, detail: `round ${contract.round || 1} of 3` },
    { name: 'Voting', done: hasVotes, detail: hasVotes ? Object.entries(votes).map(([a, v]) => `${a}: ${v}`).join(' · ') : 'not voted yet' },
    { name: contract.status || 'Pending', done: TERMINAL.includes(contract.status) || contract.status === 'ESCALATED', detail: 'current status' },
  ]
  return (
    <ol className="mt-3 flex flex-wrap items-center gap-y-2">
      {steps.map((s, i) => (
        <li key={s.name} className="flex items-center">
          <div className="flex flex-col">
            <span className={`flex items-center gap-1.5 text-xs font-semibold ${s.done ? 'text-zt-teal' : 'text-zt-muted'}`}>
              <span className={`h-2 w-2 rounded-full ${s.done ? 'bg-zt-teal' : 'bg-zt-line'}`} />
              {s.name}
            </span>
            <span className="pl-3.5 text-[11px] text-zt-muted">{s.detail}</span>
          </div>
          {i < steps.length - 1 && <span className="mx-2 h-px w-5 bg-zt-line" />}
        </li>
      ))}
    </ol>
  )
}

export default function ContractCard({ contract, onChanged, canDecide = false, allowAppeal = false, defaultBy = '' }) {
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [receipt, setReceipt] = useState(null)
  const [showAppeal, setShowAppeal] = useState(false)
  const [appealBy, setAppealBy] = useState(defaultBy)
  const [appealReason, setAppealReason] = useState('')
  const [appealResult, setAppealResult] = useState(null)
  const id = contract.contract_id
  const terminal = TERMINAL.includes(contract.status)

  async function act(name, fn) {
    setBusy(name); setErr('')
    try { await fn(); onChanged?.() } catch (e) { setErr(e.message) } finally { setBusy('') }
  }

  return (
    <article className="zt-in rounded-xl border border-zt-line bg-zt-panel2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-mono text-xs text-zt-cyan">{id}</p>
          <h3 className="mt-0.5 text-sm font-semibold text-white">
            {contract.action || 'contract'} <span className="font-normal text-zt-muted">· proposed by {contract.proposer || '—'}</span>
          </h3>
        </div>
        <StatusBadge status={contract.status} />
      </div>

      {contract.rationale && <p className="mt-2 text-sm text-zt-muted">{contract.rationale}</p>}

      {contract.params && Object.keys(contract.params).length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {Object.entries(contract.params).map(([k, v]) => (
            <span key={k} className="rounded-md border border-zt-line bg-zt-ink px-2 py-0.5 font-mono text-[11px] text-zt-muted">
              {k}={typeof v === 'object' ? JSON.stringify(v) : String(v)}
            </span>
          ))}
        </div>
      )}

      {(contract.affected_agents || []).length > 0 && (
        <p className="mt-2 text-xs text-zt-muted">Affected agents: {contract.affected_agents.join(', ')}</p>
      )}

      <Timeline contract={contract} />

      {(contract.objections || []).length > 0 && (
        <div className="mt-3 space-y-1.5">
          {contract.objections.map((o, i) => (
            <p key={i} className="rounded-lg border border-zt-yellow/30 bg-zt-yellow/5 px-3 py-2 text-xs text-zt-muted">
              <span className="font-semibold text-zt-yellow">{o.by || 'agent'}</span>
              {o.severity ? ` · ${o.severity}` : ''} — {o.reason || ''}
              {o.hard_veto ? ' · HARD VETO' : ''}
            </p>
          ))}
        </div>
      )}

      {contract.receipt && !receipt && (
        <p className="mt-3 rounded-lg border border-zt-line bg-zt-ink px-3 py-2 text-xs text-zt-muted">🧾 {contract.receipt}</p>
      )}
      {receipt && (
        <div className="mt-3 rounded-lg border border-zt-teal/40 bg-zt-teal/5 px-3 py-2 text-xs">
          <p className="font-semibold text-zt-teal">Receipt</p>
          <p className="mt-1 whitespace-pre-wrap text-zt-muted">
            {typeof receipt === 'string' ? receipt : receipt.receipt || receipt.text || receipt.plain_language || JSON.stringify(receipt, null, 2)}
          </p>
          {(receipt.hash || contract.hash) && (
            <p className="mt-1 break-all font-mono text-[11px] text-zt-muted">hash: {receipt.hash || contract.hash}</p>
          )}
          {receipt.verified !== undefined && <p className="mt-1 text-zt-muted">Chain verified: {receipt.verified ? '✓ yes' : '✗ no'}</p>}
        </div>
      )}

      {err && <p className="mt-2 text-xs text-zt-danger" role="alert">{err}</p>}
      {appealResult && (
        <p className="mt-2 rounded-lg border border-zt-cyan/40 bg-zt-cyan/5 px-3 py-2 text-xs text-zt-muted">
          ⚖️ Courtroom review: {typeof appealResult === 'string' ? appealResult : appealResult.outcome || appealResult.decision || JSON.stringify(appealResult)}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button className={btnGhost} disabled={!!busy}
          onClick={() => act('receipt', async () => setReceipt(await api.contractReceipt(id)))}>
          {busy === 'receipt' ? 'Loading…' : 'View receipt'}
        </button>
        {canDecide && !terminal && (
          <>
            <button className={btnPrimary} disabled={!!busy}
              onClick={() => act('approve', () => api.decideContract(id, 'approve', defaultBy || 'human'))}>Approve</button>
            <button className={btnGhost} disabled={!!busy}
              onClick={() => act('escalate', () => api.decideContract(id, 'escalate', defaultBy || 'human'))}>Escalate</button>
            <button className={btnDanger} disabled={!!busy}
              onClick={() => act('reject', () => api.decideContract(id, 'reject', defaultBy || 'human'))}>Reject</button>
          </>
        )}
        {allowAppeal && (
          <button className={btnGhost} disabled={!!busy} onClick={() => setShowAppeal((s) => !s)}>Appeal this decision</button>
        )}
      </div>

      {showAppeal && (
        <form className="mt-3 grid gap-2 rounded-lg border border-zt-line bg-zt-ink p-3"
          onSubmit={(e) => { e.preventDefault(); act('appeal', async () => { setAppealResult(await api.appealContract(id, appealBy || 'student', appealReason)); setShowAppeal(false) }) }}>
          <div>
            <label className={label} htmlFor={`appeal-by-${id}`}>Your alias / name</label>
            <input id={`appeal-by-${id}`} className={input} value={appealBy} onChange={(e) => setAppealBy(e.target.value)} required />
          </div>
          <div>
            <label className={label} htmlFor={`appeal-reason-${id}`}>Why should a human / judge agent review this?</label>
            <textarea id={`appeal-reason-${id}`} className={input} rows={3} value={appealReason} onChange={(e) => setAppealReason(e.target.value)} required />
          </div>
          <button className={btnPrimary} disabled={!!busy}>{busy === 'appeal' ? 'Submitting…' : 'Submit appeal'}</button>
        </form>
      )}
    </article>
  )
}
