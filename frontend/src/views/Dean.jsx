import { useMemo, useState } from 'react'
import { FileText } from 'lucide-react'
import { api } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel, PanelState, fmtNum } from '../components/ui'
import { ContractCard, ReceiptModal } from '../components/ContractCard'
import CoursesPanel from '../components/CoursesPanel'
import TasksPanel from '../components/TasksPanel'
import AskPanel from '../components/AskPanel'
import AgentsAtWork from '../components/AgentsAtWork'
import BrainSummary from '../components/BrainSummary'
import SeeMore from '../components/SeeMore'
import TwinFairness from '../components/TwinFairness'
import DirectiveAnswers, { useDirectiveCount } from '../components/DirectiveAnswers'
import { CanDoPanel, StatusLine, WatchesStrip, WhatsHappening } from '../components/Seamless'

// The Dean's desk, seamless (beta.17): one status line, the decisions that
// need a person, a short feed of what is happening, what ZeroTape watches
// and what it can do — in that order, in plain words. Everything heavier
// (courses, the what-if test, the brain, the helpers, tasks) lives behind
// one "See more" door per area. All the raw clutter lives in the
// Controller, where it belongs.
export default function Dean({ health, healthError, refreshHealth }) {
  const [receiptFor, setReceiptFor] = useState(null)
  const escQ = useApi('/contracts?status=ESCALATED')
  const escalated = Array.isArray(escQ.data) ? [...escQ.data].reverse() : []
  const dirCount = useDirectiveCount()
  const pending = (Array.isArray(escQ.data) ? escQ.data.length : 0) + dirCount.count

  return (
    <div className="space-y-5">
      <StatusLine needs={pending} />

      <DirectiveAnswers />

      {pending > 0 && (
        <Panel title="Needs you" kicker="Waiting for a person">
          <p className="mb-3 text-sm leading-relaxed text-slate-400">
            The helpers could not agree on these, so they stopped and are waiting for a person.
            Day to day these are decided at the Assistant&apos;s desk — they are shown here so you
            can see them, read the proof, and challenge anything that looks wrong.
          </p>
          <div className="space-y-3">
            {escalated.map((c) => (
              <ContractCard key={c.contract_id} contract={c} onOpenReceipt={setReceiptFor} />
            ))}
          </div>
        </Panel>
      )}

      <Panel title="What is happening" kicker="The latest, in plain words">
        <WhatsHappening />
      </Panel>

      <Panel title="What ZeroTape watches for you" kicker="Always watching">
        <WatchesStrip />
      </Panel>

      <CanDoPanel />

      <ContractsPanel onOpenReceipt={setReceiptFor} />

      <SeeMore label="Your university at a glance">
        <CountsStrip health={health} healthError={healthError} refreshHealth={refreshHealth} />
      </SeeMore>

      <SeeMore label="Courses, subjects and the what-if test">
        <CoursesPanel />
        <TwinPanel />
      </SeeMore>

      <SeeMore label="The brain and the six helpers">
        <BrainSummary />
        <AgentsAtWork />
      </SeeMore>

      <SeeMore label="Tasks and questions">
        <TasksPanel title="Tasks across the university" />
        <AskPanel />
      </SeeMore>

      {receiptFor && <ReceiptModal contractId={receiptFor} onClose={() => setReceiptFor(null)} />}
    </div>
  )
}

function CountsStrip({ health, healthError, refreshHealth }) {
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

const FILTERS = [
  { id: 'ALL', label: 'All decisions' },
  { id: 'ESCALATED', label: 'Needs a human' },
  { id: 'COMMITTED', label: 'Approved' },
  { id: 'REJECTED', label: 'Turned down' },
]

function ContractsPanel({ onOpenReceipt }) {
  const [filter, setFilter] = useState('ALL')
  const path = filter === 'ALL' ? '/contracts' : `/contracts?status=${filter}`
  const { data, error, loading, refresh } = useApi(path)
  const contracts = Array.isArray(data) ? data : []
  const shown = useMemo(() => [...contracts].reverse(), [contracts])

  return (
    <Panel
      title="Decisions and their receipts"
      kicker="Everything the helpers decided"
      right={
        <button onClick={refresh} className="text-xs text-slate-400 transition hover:text-zt-cyan">
          Refresh
        </button>
      }
    >
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        Decisions the helpers made — or are still making. Every settled decision carries its
        receipt right here: scan code, check code and the English / हिंदी text. If a decision
        looks wrong, say so on its card — a checker reads the whole record and answers.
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
            ALL: 'Nothing here yet — when the helpers discuss or decide something, it appears here.',
            ESCALATED:
              "No decisions are waiting for a human. When the helpers can't agree, the decision lands here for a human.",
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
