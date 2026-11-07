import { useState } from 'react'
import { FileText } from 'lucide-react'
import { api } from '../api'
import { ActionButton, Panel, PanelState, fmtNum } from './ui'
import TwinFairness from './TwinFairness'

// The Dean's "university at a glance" counts and the what-if test,
// moved out of the old Dean view unchanged (beta.21 extraction).

export function CountsStrip({ health, healthError, refreshHealth }) {
  const counts = health?.counts || {}
  const items = [
    ['Decisions', counts.contracts],
    ['Tasks', counts.tasks],
    ['Records kept', counts.audit],
    ['Problems', counts.incidents],
  ]
  return (
    <Panel title="University at a glance" kicker="The whole university">
      <PanelState loading={!health && !healthError} error={healthError} onRetry={refreshHealth} />
      {health && (
        <div className="grid grid-cols-2 gap-y-5 sm:grid-cols-4">
          {items.map(([label, v], i) => (
            <div key={label} className={i > 0 ? 'sm:border-l sm:border-line sm:pl-6' : ''}>
              <p className="text-[42px] font-semibold leading-none tracking-tight text-slate-50">{fmtNum(v)}</p>
              <p className="mt-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">{label}</p>
            </div>
          ))}
        </div>
      )}
      {health && (
        <p className="mt-3 text-xs text-slate-500">
          {health.controls?.paused ? (
            <span className="text-zt-yellow">Agents are paused</span>
          ) : (
            <span className="text-zt-teal">Agents are running</span>
          )}
          {health.controls?.safe_mode && <span className="text-zt-yellow"> · safe mode on — showing saved data only</span>}
          {' · '}Fairness checks on
          {health.services?.second_referee && health.services.second_referee !== 'off' && (
            <span> · a second checker reviews fairness too</span>
          )}
        </p>
      )}
    </Panel>
  )
}

export function TwinPanel() {
  const [module, setModule] = useState('CS201')
  const [days, setDays] = useState(3)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)

  async function simulate(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const d = await api.post('/digital-twin/simulate', {
        deadline_shift_days: Number(days) || 0,
        module: module.trim() || 'CS201',
      })
      setResult(d)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="What-if test — try a change safely" kicker="Test on a copy first">
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        Try a change here first — nothing is carried out. ZeroTape tries it on made-up test
        students and shows who would carry too much, and whether one group would be hit harder
        than the others.
      </p>
      <form onSubmit={simulate} className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-slate-500">Subject</span>
          <input
            value={module}
            onChange={(e) => setModule(e.target.value)}
            className="w-32 rounded-md border border-line bg-ink px-3 py-2 font-mono text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-slate-500">Move deadlines by (days)</span>
          <input
            type="number"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className="w-28 rounded-md border border-line bg-ink px-3 py-2 font-mono text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
          />
        </label>
        <ActionButton busy={busy} className="py-2">
          <FileText size={13} /> Try it
        </ActionButton>
      </form>

      {error && <p className="mt-3 text-sm text-red-400">{error.message}</p>}

      {result && (
        <div className="mt-4 space-y-4">
          <p className="text-sm text-slate-300">
            Subject <span className="font-mono text-zt-cyan">{result.module}</span> · {fmtNum(result.cohort_size)} test
            students · moving deadlines by {result.deadline_shift_days} day{result.deadline_shift_days === 1 ? '' : 's'}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div className="border-l border-line px-3 py-1 first:border-l-0">
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Carrying too much</p>
              <p className="mt-1.5 text-xl font-semibold text-slate-100">
                {result.before.overload_count} → <span className="text-zt-teal">{result.after.overload_count}</span>
              </p>
              <p className="text-[11px] text-slate-500">change {result.delta.overload > 0 ? '+' : ''}{result.delta.overload}</p>
            </div>
            <div className="border-l border-line px-3 py-1">
              <p className="text-[11px] uppercase tracking-wide text-slate-500">At risk of failing</p>
              <p className="mt-1.5 text-xl font-semibold text-slate-100">
                {result.before.fail_risk_count} → <span className="text-zt-teal">{result.after.fail_risk_count}</span>
              </p>
              <p className="text-[11px] text-slate-500">change {result.delta.fail_risk > 0 ? '+' : ''}{result.delta.fail_risk}</p>
            </div>
          </div>
          <TwinFairness slice={result.fairness_slice} />
          <p className="text-xs text-slate-600">A test only — nothing is carried out.</p>
        </div>
      )}
      {!result && !error && (
        <p className="mt-3 text-xs text-slate-600">
          Results come from the real system — nothing here is made up.
        </p>
      )}
    </Panel>
  )
}
