import { useState } from 'react'
import {
  Activity,
  FlaskConical,
  Gauge,
  Link2,
  Pause,
  Play,
  PlayCircle,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'
import { api } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel, PanelState, fmtNum, fmtTs } from '../components/ui'

const SCENARIOS = [
  { id: 'failing-module', label: 'Failing module' },
  { id: 'grade-drop', label: 'Grade drop' },
  { id: 'deadline-collision', label: 'Deadline collision' },
  { id: 'outage-test', label: 'Outage test' },
  { id: 'deadlock', label: 'Deadlock' },
]

export default function Controller({ health, healthError, refreshHealth }) {
  return (
    <div className="space-y-4">
      <ServicesPanel health={health} healthError={healthError} refreshHealth={refreshHealth} />
      <ControlsPanel health={health} healthError={healthError} refreshHealth={refreshHealth} />
      <ScenariosPanel />
      <div className="grid gap-4 xl:grid-cols-2">
        <IncidentsPanel />
        <AuditPanel />
      </div>
      <TrustPanel />
      <BrainPanel />
    </div>
  )
}

// Brain Report Card + chaos checklist (developer surfaces): both run in a
// THROWAWAY database on the backend and only store a summary. Raw output
// is shown as-is — this is a developer view.
function BrainPanel() {
  const cardQ = useApi('/brain/report-card/last')
  const chaosQ = useApi('/chaos/last')
  const [busy, setBusy] = useState('')
  const [feedback, setFeedback] = useState(null)

  async function run(kind) {
    setBusy(kind)
    setFeedback(null)
    try {
      if (kind === 'card') await api.post('/brain/report-card')
      else await api.post('/chaos/run')
      setFeedback({ ok: true, text: kind === 'card' ? 'Report card run complete.' : 'Chaos checklist run complete.' })
      cardQ.refresh()
      chaosQ.refresh()
    } catch (e) {
      setFeedback({ ok: false, text: e.message })
    } finally {
      setBusy('')
    }
  }

  const card = cardQ.data
  const chaos = chaosQ.data
  const score = card?.summary?.score ?? card?.score ?? card?.overall_score

  return (
    <Panel title="Brain report card & chaos" icon={FlaskConical}>
      <PanelState
        loading={cardQ.loading || chaosQ.loading}
        error={cardQ.error || chaosQ.error}
        onRetry={() => { cardQ.refresh(); chaosQ.refresh() }}
      />
      {card && chaos && (
        <div className="space-y-3 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg bg-panel2 px-3 py-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Brain report card</p>
              {card.ran === false ? (
                <p className="mt-1 text-slate-400">{card.note}</p>
              ) : (
                <p className="mt-1 text-slate-200">
                  {score !== undefined && score !== null ? (
                    <>score <span className="font-mono text-zt-teal">{Number(score).toFixed(2)}</span> · </>
                  ) : null}
                  last run <span className="font-mono text-slate-400">{fmtTs(card.ran_at || card.created_at)}</span>
                </p>
              )}
              <ActionButton className="mt-2" busy={busy === 'card'} onClick={() => run('card')}>
                Run report card
              </ActionButton>
            </div>
            <div className="rounded-lg bg-panel2 px-3 py-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Chaos checklist</p>
              {chaos.ran === false ? (
                <p className="mt-1 text-slate-400">{chaos.note}</p>
              ) : (
                <p className="mt-1 text-slate-200">
                  {chaos.passed !== undefined && chaos.total !== undefined ? (
                    <>
                      <span className="font-mono text-zt-teal">{chaos.passed}/{chaos.total}</span> checks passed ·{' '}
                    </>
                  ) : null}
                  last run <span className="font-mono text-slate-400">{fmtTs(chaos.ran_at || chaos.created_at)}</span>
                </p>
              )}
              <ActionButton className="mt-2" busy={busy === 'chaos'} onClick={() => run('chaos')}>
                Run chaos checklist
              </ActionButton>
            </div>
          </div>
          <details>
            <summary className="cursor-pointer text-xs text-slate-500 hover:text-slate-300">Raw summaries</summary>
            <pre className="zt-scroll mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-ink p-3 font-mono text-[11px] leading-relaxed text-slate-400">
              {JSON.stringify({ report_card: card, chaos }, null, 2)}
            </pre>
          </details>
          {feedback && <p className={feedback.ok ? 'text-zt-teal' : 'text-red-400'}>{feedback.text}</p>}
          <p className="text-xs text-slate-600">
            Both run against a throwaway database; the live data is never touched. The Paraphrase
            Shield battery lives behind GET /brain/shield/cases + POST /brain/shield/run.
          </p>
        </div>
      )}
    </Panel>
  )
}

function ServicesPanel({ health, healthError, refreshHealth }) {
  const s = health?.services || {}
  const rows = [
    ['Backend status', health?.status],
    ['Version', health?.version],
    ['AI provider', s.ai_provider],
    ['Second referee', s.second_referee],
    ['Switchboard', s.switchboard],
    ['University API', s.university_api],
    ['Database', s.db],
    ['Bedrock', s.bedrock],
  ]
  return (
    <Panel
      title="Services"
      icon={Activity}
      right={
        <button onClick={refreshHealth} className="text-xs text-slate-400 transition hover:text-zt-cyan">
          Refresh
        </button>
      }
    >
      <PanelState loading={!health && !healthError} error={healthError} onRetry={refreshHealth} />
      {health && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          {rows.map(([k, v]) => (
            <div key={k} className="rounded-lg bg-panel2 px-3 py-2">
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">{k}</dt>
              <dd className="mt-0.5 break-words font-mono text-xs text-slate-100">{v ?? '—'}</dd>
            </div>
          ))}
        </dl>
      )}
    </Panel>
  )
}

function ControlsPanel({ health, healthError, refreshHealth }) {
  const [busy, setBusy] = useState('')
  const [feedback, setFeedback] = useState(null)
  const controls = health?.controls
  const agents = controls?.agents || {}

  async function act(key, fn, okText) {
    setBusy(key)
    setFeedback(null)
    try {
      await fn()
      setFeedback({ ok: true, text: okText })
      refreshHealth()
    } catch (e) {
      setFeedback({ ok: false, text: e.message })
    } finally {
      setBusy('')
    }
  }

  return (
    <Panel title="Swarm controls" icon={Gauge}>
      <PanelState loading={!health && !healthError} error={healthError} onRetry={refreshHealth} />
      {controls && (
        <>
          <div className="flex flex-wrap gap-2">
            <ActionButton
              tone={controls.paused ? 'approve' : 'danger'}
              busy={busy === 'pause'}
              onClick={() =>
                act('pause', () => api.post('/system/pause', { on: !controls.paused }), `Swarm ${controls.paused ? 'resumed' : 'paused'}.`)
              }
            >
              {controls.paused ? <Play size={13} /> : <Pause size={13} />}
              {controls.paused ? 'Resume swarm' : 'Pause swarm'}
            </ActionButton>
            <ActionButton
              tone={controls.safe_mode ? 'approve' : 'escalate'}
              busy={busy === 'safe'}
              onClick={() =>
                act('safe', () => api.post('/system/safe-mode', { on: !controls.safe_mode }), `Safe mode ${controls.safe_mode ? 'off' : 'on'}.`)
              }
            >
              <ShieldAlert size={13} />
              Safe mode: {controls.safe_mode ? 'ON' : 'OFF'}
            </ActionButton>
            <span className="ml-auto self-center text-xs text-slate-500">
              paused: <span className={controls.paused ? 'text-zt-yellow' : 'text-zt-teal'}>{String(controls.paused)}</span>
              {' · '}safe mode: <span className={controls.safe_mode ? 'text-zt-yellow' : 'text-zt-teal'}>{String(controls.safe_mode)}</span>
            </span>
          </div>

          <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Agents</h3>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {Object.entries(agents).map(([name, on]) => (
              <div key={name} className="flex items-center justify-between rounded-lg border border-line bg-panel2 px-3 py-2">
                <span className="flex items-center gap-2 text-sm text-slate-200">
                  <span className={`h-2 w-2 rounded-full ${on ? 'bg-zt-teal' : 'bg-red-400'}`} />
                  {name}
                </span>
                <ActionButton
                  busy={busy === `agent-${name}`}
                  onClick={() =>
                    act(`agent-${name}`, () => api.post(`/agents/${name}/toggle`, { on: !on }), `${name} turned ${on ? 'off' : 'on'}.`)
                  }
                >
                  {on ? 'Turn off' : 'Turn on'}
                </ActionButton>
              </div>
            ))}
          </div>

          {feedback && (
            <p className={`mt-3 text-sm ${feedback.ok ? 'text-zt-teal' : 'text-red-400'}`}>{feedback.text}</p>
          )}
          <p className="mt-2 text-xs text-slate-600">Pause, safe-mode and agent toggles are developer-only on the backend — other roles will see a 403 here, by design.</p>
        </>
      )}
    </Panel>
  )
}

function ScenariosPanel() {
  const [busy, setBusy] = useState('')
  const [result, setResult] = useState(null)

  async function run(id) {
    setBusy(id)
    setResult(null)
    try {
      const d = await api.post(`/demo/trigger/${id}`)
      setResult({ ok: true, data: d })
    } catch (e) {
      setResult({ ok: false, text: e.message })
    } finally {
      setBusy('')
    }
  }

  async function reset() {
    setBusy('reset')
    setResult(null)
    try {
      const d = await api.post('/demo/reset')
      setResult({ ok: true, data: d })
    } catch (e) {
      setResult({ ok: false, text: e.message })
    } finally {
      setBusy('')
    }
  }

  return (
    <Panel title="Demo scenarios" icon={PlayCircle}>
      <div className="flex flex-wrap gap-2">
        {SCENARIOS.map((s) => (
          <ActionButton key={s.id} busy={busy === s.id} onClick={() => run(s.id)}>
            {s.label}
          </ActionButton>
        ))}
        <ActionButton tone="escalate" busy={busy === 'reset'} onClick={reset}>
          <RotateCcw size={13} /> Reset demo
        </ActionButton>
      </div>
      {result && !result.ok && <p className="mt-3 text-sm text-red-400">{result.text}</p>}
      {result?.ok && (
        <div className="mt-3 rounded-lg border border-line bg-ink p-3 text-sm">
          <p className="text-slate-200">
            <span className="font-mono text-zt-cyan">{result.data.scenario || 'reset'}</span>
            {result.data.contract && (
              <>
                {' → contract '}
                <span className="font-mono text-zt-cyan">{result.data.contract.contract_id}</span>
                {' finished as '}
                <span className="font-semibold text-slate-100">{result.data.contract.status}</span>
              </>
            )}
            {result.data.incident_id && (
              <>
                {' → incident '}
                <span className="font-mono text-zt-yellow">{result.data.incident_id}</span>
                {' opened; safe mode is on. Resolve it in the Incidents panel.'}
              </>
            )}
            {result.data.trigger && <span className="text-slate-400"> · trigger: {result.data.trigger}</span>}
          </p>
          <details className="mt-2">
            <summary className="cursor-pointer text-xs text-slate-500 hover:text-slate-300">Raw backend response</summary>
            <pre className="zt-scroll mt-2 max-h-56 overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-slate-400">
              {JSON.stringify(result.data, null, 2)}
            </pre>
          </details>
        </div>
      )}
      <p className="mt-2 text-xs text-slate-600">Scenarios run real negotiations on the backend (developer / dean roles only).</p>
    </Panel>
  )
}

function IncidentsPanel() {
  const { data, error, loading, refresh } = useApi('/incidents')
  const [busyId, setBusyId] = useState('')
  const [feedback, setFeedback] = useState(null)
  const incidents = Array.isArray(data) ? data : []

  async function resolve(id) {
    setBusyId(id)
    setFeedback(null)
    try {
      await api.post(`/incidents/${id}/resolve`)
      setFeedback({ ok: true, text: `Incident ${id} resolved.` })
      refresh()
    } catch (e) {
      setFeedback({ ok: false, text: e.message })
    } finally {
      setBusyId('')
    }
  }

  return (
    <Panel
      title="Incidents"
      icon={TriangleAlert}
      right={
        <button onClick={refresh} className="text-xs text-slate-400 transition hover:text-zt-cyan">
          Refresh
        </button>
      }
    >
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && incidents.length === 0}
        emptyText="No incidents recorded. The outage-test scenario opens one."
        onRetry={refresh}
      />
      {incidents.length > 0 && (
        <ul className="space-y-2">
          {incidents.map((inc) => (
            <li key={inc.id} className="rounded-lg border border-line bg-panel2 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-zt-yellow">{inc.id}</span>
                <span className="font-mono text-[11px] text-slate-400">{inc.kind}</span>
                <span
                  className={`ml-auto rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                    inc.status === 'resolved'
                      ? 'border-zt-teal/40 bg-zt-teal/10 text-zt-teal'
                      : 'border-red-400/40 bg-red-400/10 text-red-300'
                  }`}
                >
                  {inc.status}
                </span>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-300">{inc.message}</p>
              <p className="mt-1 text-[11px] text-slate-500">
                opened {fmtTs(inc.created_at)}
                {inc.resolved_at && <> · resolved {fmtTs(inc.resolved_at)}</>}
              </p>
              {inc.status !== 'resolved' && (
                <ActionButton className="mt-2" busy={busyId === inc.id} onClick={() => resolve(inc.id)}>
                  <ShieldCheck size={13} /> Resolve
                </ActionButton>
              )}
            </li>
          ))}
        </ul>
      )}
      {feedback && <p className={`mt-3 text-sm ${feedback.ok ? 'text-zt-teal' : 'text-red-400'}`}>{feedback.text}</p>}
    </Panel>
  )
}

function AuditPanel() {
  const { data, error, loading, refresh } = useApi('/audit/verify')
  const [tamperBusy, setTamperBusy] = useState(false)
  const [tamper, setTamper] = useState(null)

  async function runTamper() {
    setTamperBusy(true)
    setTamper(null)
    try {
      const d = await api.post('/audit/tamper-test')
      setTamper({ ok: true, data: d })
      refresh()
    } catch (e) {
      setTamper({ ok: false, text: e.message })
    } finally {
      setTamperBusy(false)
    }
  }

  return (
    <Panel title="Audit chain" icon={Link2}>
      <PanelState loading={loading} error={error} onRetry={refresh} />
      {data && (
        <div className="space-y-2 text-sm">
          <p className="flex items-center gap-2">
            {data.ok ? <ShieldCheck size={16} className="text-zt-teal" /> : <TriangleAlert size={16} className="text-red-400" />}
            <span className={data.ok ? 'text-zt-teal' : 'text-red-400'}>
              {data.ok ? 'Chain intact' : `Chain broken at seq ${data.first_broken_seq}`}
            </span>
            <span className="text-slate-500">· {fmtNum(data.records)} records checked</span>
          </p>
          <ActionButton busy={tamperBusy} onClick={runTamper}>
            <FlaskConical size={13} /> Run tamper test
          </ActionButton>
          {tamper && !tamper.ok && <p className="text-sm text-red-400">{tamper.text}</p>}
          {tamper?.ok && (
            <p className="text-sm text-slate-300">
              {tamper.data.tamper_detected ? (
                <>
                  Tampering <span className="font-semibold text-zt-teal">detected</span>
                  {tamper.data.first_broken_seq !== null && tamper.data.first_broken_seq !== undefined && (
                    <> — first broken seq {tamper.data.first_broken_seq}</>
                  )}
                  . The test edits a copy; the real log is untouched.
                </>
              ) : (
                <span className="text-zt-yellow">{tamper.data.note || 'Tampering was NOT detected — investigate.'}</span>
              )}
            </p>
          )}
          <p className="text-xs text-slate-600">Verify recomputes the SHA-256 hash chain over every audit record.</p>
        </div>
      )}
    </Panel>
  )
}

function TrustPanel() {
  const { data, error, loading, refresh } = useApi('/agents/trust')
  const agents = data?.agents || []

  return (
    <Panel title="Agent trust" icon={Gauge}>
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && agents.length === 0}
        emptyText="No trust data yet — run a scenario to generate negotiations."
        onRetry={refresh}
      />
      {agents.length > 0 && (
        <div className="zt-scroll overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b border-line text-slate-500">
                <th className="py-2 pr-3 font-medium">Agent</th>
                <th className="py-2 pr-3 font-medium">Proposals</th>
                <th className="py-2 pr-3 font-medium">Committed %</th>
                <th className="py-2 pr-3 font-medium">Hard vetoes</th>
                <th className="py-2 pr-3 font-medium">Vetoed %</th>
                <th className="py-2 pr-3 font-medium">Fallbacks</th>
                <th className="py-2 pr-3 font-medium">Avg cost / call</th>
                <th className="py-2 font-medium">Avg latency</th>
              </tr>
            </thead>
            <tbody>
              {agents.map((a) => (
                <tr key={a.agent} className="border-b border-line/60 text-slate-300 last:border-0">
                  <td className="py-2 pr-3 font-semibold text-slate-100">
                    {a.agent}
                    {a.trust_score !== null && a.trust_score !== undefined && (
                      <span className="ml-2 font-mono text-[11px] text-zt-teal">trust {Number(a.trust_score).toFixed(2)}</span>
                    )}
                  </td>
                  <td className="py-2 pr-3">{fmtNum(a.proposals)}</td>
                  <td className="py-2 pr-3">{a.pct_committed === null || a.pct_committed === undefined ? '—' : `${a.pct_committed}%`}</td>
                  <td className="py-2 pr-3">{fmtNum(a.hard_vetoes)}</td>
                  <td className="py-2 pr-3">{a.pct_vetoed === null || a.pct_vetoed === undefined ? '—' : `${a.pct_vetoed}%`}</td>
                  <td className="py-2 pr-3">{fmtNum(a.provider_fallbacks)}</td>
                  <td className="py-2 pr-3 font-mono">${Number(a.avg_cost_per_call_usd || 0).toFixed(4)}</td>
                  <td className="py-2 font-mono">{a.avg_latency_ms === null || a.avg_latency_ms === undefined ? '—' : `${Number(a.avg_latency_ms).toFixed(1)} ms`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  )
}
