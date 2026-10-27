import { useState } from 'react'
import { api } from '../api'
import { btnGhost, btnPrimary } from './ui'

export const SCENARIOS = [
  { id: 'failing-module', label: '📉 Failing module', hint: 'CS201 fail spike → Dean proposes TAs → Auditor objects → counter → commit' },
  { id: 'grade-drop', label: '🎓 Grade drop', hint: 'Student grade drop → mentor booking + extension contract' },
  { id: 'deadline-collision', label: '💥 Deadline collision', hint: 'Clustered deadlines → Student agent negotiates a move' },
  { id: 'outage-test', label: '🔌 Outage test', hint: 'University API down → safe mode + cache fallback + incident' },
  { id: 'deadlock', label: '🧱 Deadlock', hint: '3 rounds, no quorum → escalated to a human' },
]

export default function DemoBar({ onDone }) {
  const [busy, setBusy] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  async function run(id) {
    setBusy(id); setError(''); setResult(null)
    try {
      const r = id === 'reset' ? await api.demoReset() : await api.demoTrigger(id)
      setResult({ id, data: r })
      onDone?.()
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {SCENARIOS.map((s) => (
          <button key={s.id} className={btnGhost} disabled={!!busy} title={s.hint} onClick={() => run(s.id)}>
            {busy === s.id ? 'Running…' : s.label}
          </button>
        ))}
        <button className={btnPrimary} disabled={!!busy} onClick={() => run('reset')}>
          {busy === 'reset' ? 'Resetting…' : '↺ Reset demo'}
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-zt-danger" role="alert">{error}</p>}
      {result && (
        <div className="zt-in mt-3 rounded-lg border border-zt-teal/40 bg-zt-teal/5 px-3 py-2 text-xs text-zt-muted">
          <span className="font-semibold text-zt-teal">{result.id === 'reset' ? 'Demo reset' : `Scenario: ${result.id}`}</span>
          {result.data?.status && <> → status <span className="font-semibold text-white">{result.data.status}</span></>}
          {result.data?.contract_id && <> · contract <span className="font-mono text-zt-cyan">{result.data.contract_id}</span></>}
          {result.data?.plain_language_receipt && <p className="mt-1">{result.data.plain_language_receipt}</p>}
          {result.data?.message && <p className="mt-1">{result.data.message}</p>}
          <details className="mt-1">
            <summary className="cursor-pointer text-zt-cyan">Raw result</summary>
            <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[11px]">{JSON.stringify(result.data, null, 2)}</pre>
          </details>
        </div>
      )}
    </div>
  )
}
