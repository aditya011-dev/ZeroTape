import { useMemo, useState } from 'react'
import { BarChart3, Building2, FileText, Scale, ScrollText } from 'lucide-react'
import { api } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel, PanelState, StatusChip, fmtNum } from '../components/ui'
import { ContractCard, ReceiptModal } from '../components/ContractCard'

export default function Dean({ health, healthError, refreshHealth }) {
  const [receiptFor, setReceiptFor] = useState(null)
  const [filter, setFilter] = useState('ALL')
  const escQ = useApi('/contracts?status=ESCALATED')
  const pending = Array.isArray(escQ.data) ? escQ.data.length : null

  function goToEscalations() {
    setFilter('ESCALATED')
    requestAnimationFrame(() => {
      document.getElementById('dean-contracts')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  return (
    <div className="space-y-4">
      <NeedsYouStrip pending={pending} onGo={goToEscalations} />
      <CountsStrip health={health} healthError={healthError} refreshHealth={refreshHealth} />
      <ModulesPanel />
      <div id="dean-contracts">
        <ContractsPanel filter={filter} setFilter={setFilter} onOpenReceipt={setReceiptFor} />
      </div>
      <TwinPanel />
      {receiptFor && <ReceiptModal contractId={receiptFor} onClose={() => setReceiptFor(null)} />}
    </div>
  )
}

// The first thing the Dean sees: does anything need a human? Derived live
// from the escalated-contracts list — the count is real, and the strip
// either jumps straight to those decisions or says, plainly, that none do.
function NeedsYouStrip({ pending, onGo }) {
  if (pending === null) return null
  if (pending === 0) {
    return (
      <p className="rounded-xl border border-zt-teal/40 bg-zt-teal/5 px-4 py-3 text-sm text-zt-teal">
        ✓ Nothing needs you right now — the agents are handling things.
      </p>
    )
  }
  return (
    <button
      onClick={onGo}
      className="w-full rounded-xl border border-zt-yellow/50 bg-zt-yellow/10 px-4 py-3 text-left text-sm font-medium text-zt-yellow transition hover:bg-zt-yellow/15"
    >
      ⚠ {pending} decision{pending === 1 ? '' : 's'} need you →
    </button>
  )
}

function CountsStrip({ health, healthError, refreshHealth }) {
  const counts = health?.counts || {}
  const items = [
    ['Contracts', counts.contracts],
    ['Tasks', counts.tasks],
    ['Audit records', counts.audit],
    ['Incidents', counts.incidents],
  ]
  return (
    <Panel title="University at a glance" icon={Building2}>
      <PanelState loading={!health && !healthError} error={healthError} onRetry={refreshHealth} />
      {health && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {items.map(([label, v]) => (
            <div key={label} className="rounded-lg bg-panel2 px-3 py-3 text-center">
              <p className="font-mono text-2xl font-semibold text-slate-50">{fmtNum(v)}</p>
              <p className="mt-1 text-[11px] uppercase tracking-wide text-slate-500">{label}</p>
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

// Module health as bars (GET /modules): the share of students failing each
// module, red once it passes that module's own intervention line. The white
// tick on each bar is the module's threshold from the same payload — nothing
// is estimated here.
function ModulesPanel() {
  const { data, error, loading, refresh } = useApi('/modules')
  const modules = Array.isArray(data) ? data : []
  const asPct = (v) => (v <= 1 ? v * 100 : v)
  return (
    <Panel
      title="Module health"
      icon={BarChart3}
      right={
        <button onClick={refresh} className="text-xs text-slate-400 transition hover:text-zt-cyan">
          Refresh
        </button>
      }
    >
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        How many students are failing each module. A red bar means the module has passed the line
        where the university steps in — the white tick marks that line.
      </p>
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && modules.length === 0}
        emptyText="No modules on record yet — they appear here once the university's module data is loaded."
        onRetry={refresh}
      />
      {modules.length > 0 && (
        <ul className="space-y-3.5">
          {modules.map((m) => {
            const pct = asPct(m.fail_rate)
            const thr = asPct(m.threshold)
            return (
              <li key={m.id}>
                <div className="flex flex-wrap items-baseline gap-x-2 text-xs">
                  <span className="font-mono text-zt-cyan">{m.id}</span>
                  <span className="text-slate-200">{m.name}</span>
                  <span className="ml-auto text-slate-400">
                    {Math.round(pct)}% failing · {fmtNum(m.students)} students
                  </span>
                </div>
                <div
                  className="relative mt-1.5 h-2.5 w-full rounded-full bg-ink"
                  role="img"
                  aria-label={`${m.name}: ${Math.round(pct)}% failing, intervention line at ${Math.round(thr)}%`}
                >
                  <div
                    className={`h-full rounded-full ${m.alert ? 'bg-red-400' : 'bg-zt-teal'}`}
                    style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                  />
                  <span
                    className="absolute -top-[3px] h-4 w-0.5 bg-slate-100/80"
                    style={{ left: `${Math.min(100, Math.max(0, thr))}%` }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  {m.alert ? (
                    <span className="text-red-300">Past the intervention line ({Math.round(thr)}%) — needs attention.</span>
                  ) : (
                    <>Intervention line: {Math.round(thr)}%</>
                  )}
                </p>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}

const FILTERS = [
  { id: 'ALL', label: 'All contracts' },
  { id: 'ESCALATED', label: 'Escalations' },
  { id: 'COMMITTED', label: 'Committed' },
  { id: 'REJECTED', label: 'Rejected' },
]

function ContractsPanel({ filter, setFilter, onOpenReceipt }) {
  const path = filter === 'ALL' ? '/contracts' : `/contracts?status=${filter}`
  const { data, error, loading, refresh } = useApi(path)
  const contracts = Array.isArray(data) ? data : []
  const shown = useMemo(() => [...contracts].reverse(), [contracts])

  return (
    <Panel
      title="Contracts"
      icon={ScrollText}
      right={
        <button onClick={refresh} className="text-xs text-slate-400 transition hover:text-zt-cyan">
          Refresh
        </button>
      }
    >
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        Decisions the agents made — or are still making.
      </p>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              filter === f.id
                ? 'border-zt-cyan/60 bg-zt-cyan/10 text-zt-cyan'
                : 'border-line bg-panel2 text-slate-400 hover:text-slate-200'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && shown.length === 0}
        emptyText={
          {
            ALL: 'Nothing here yet — when the agents discuss or decide something, it appears here.',
            ESCALATED:
              "No decisions are waiting for a human. When the agents can't agree, the decision lands here for a human.",
            COMMITTED: 'Nothing approved yet — approved decisions will appear here.',
            REJECTED: 'Nothing has been blocked or turned down yet.',
          }[filter]
        }
        onRetry={refresh}
      />
      {shown.length > 0 && (
        <div className="space-y-3">
          {shown.map((c) => (
            <ContractCard key={c.contract_id} contract={c} onOpenReceipt={onOpenReceipt} />
          ))}
        </div>
      )}
    </Panel>
  )
}

function TwinPanel() {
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
    <Panel title="Digital twin — what-if simulator" icon={Scale}>
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        Try a change here first — nothing is carried out.
      </p>
      <form onSubmit={simulate} className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-slate-500">Module</span>
          <input
            value={module}
            onChange={(e) => setModule(e.target.value)}
            className="w-32 rounded-md border border-line bg-ink px-3 py-2 font-mono text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] uppercase tracking-wide text-slate-500">Shift deadlines by (days)</span>
          <input
            type="number"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className="w-28 rounded-md border border-line bg-ink px-3 py-2 font-mono text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
          />
        </label>
        <ActionButton busy={busy} className="py-2">
          <FileText size={13} /> Simulate
        </ActionButton>
      </form>

      {error && <p className="mt-3 text-sm text-red-400">{error.message}</p>}

      {result && (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-slate-300">
            Module <span className="font-mono text-zt-cyan">{result.module}</span> · cohort of {fmtNum(result.cohort_size)} · shifting
            deadlines by {result.deadline_shift_days} day{result.deadline_shift_days === 1 ? '' : 's'}
          </p>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg bg-panel2 px-3 py-2">
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Overloaded</p>
              <p className="mt-1 font-mono text-sm text-slate-200">
                {result.before.overload_count} → <span className="text-zt-teal">{result.after.overload_count}</span>
              </p>
              <p className="text-[11px] text-slate-500">Δ {result.delta.overload}</p>
            </div>
            <div className="rounded-lg bg-panel2 px-3 py-2">
              <p className="text-[11px] uppercase tracking-wide text-slate-500">At fail risk</p>
              <p className="mt-1 font-mono text-sm text-slate-200">
                {result.before.fail_risk_count} → <span className="text-zt-teal">{result.after.fail_risk_count}</span>
              </p>
              <p className="text-[11px] text-slate-500">Δ {result.delta.fail_risk}</p>
            </div>
            <div className="rounded-lg bg-panel2 px-3 py-2">
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Fairness disparity</p>
              <p className={`mt-1 font-mono text-sm ${result.fairness_slice?.disparity_flag ? 'text-zt-yellow' : 'text-zt-teal'}`}>
                {result.fairness_slice?.disparity_flag ? 'flagged' : 'within threshold'}
              </p>
              <p className="text-[11px] text-slate-500">
                avg negative impact {result.fairness_slice ? Number(result.fairness_slice.average_negative_impact_rate).toFixed(3) : '—'}
              </p>
            </div>
          </div>
          {result.after.by_cohort && (
            <div className="zt-scroll overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-slate-500">
                    <th className="py-1.5 pr-3 font-medium">Cohort</th>
                    <th className="py-1.5 pr-3 font-medium">Students</th>
                    <th className="py-1.5 pr-3 font-medium">Overloaded after</th>
                    <th className="py-1.5 font-medium">Fail risk after</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(result.after.by_cohort).map(([cohort, v]) => (
                    <tr key={cohort} className="border-b border-line/60 text-slate-300 last:border-0">
                      <td className="py-1.5 pr-3 font-mono">{cohort}</td>
                      <td className="py-1.5 pr-3">{v.n}</td>
                      <td className="py-1.5 pr-3">{v.overload}</td>
                      <td className="py-1.5">{v.fail_risk}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-slate-600">
            Simulation only — nothing is executed. Fairness is sliced by cohort, never by protected attributes.
          </p>
        </div>
      )}
      {!result && !error && (
        <p className="mt-3 flex items-center gap-2 text-xs text-slate-600">
          <StatusChip status="COMMITTED" /> Results appear here from the real backend — no simulated mock data in this UI.
        </p>
      )}
    </Panel>
  )
}
