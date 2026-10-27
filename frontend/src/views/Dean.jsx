import { useState } from 'react'
import { api, asArray } from '../api'
import { useLoad } from '../hooks/useLoad'
import { useRole } from '../context/RoleContext'
import { Panel, Stat, Bar, States, StatusBadge, btnPrimary, input, label } from '../components/ui'
import ContractCard from '../components/ContractCard'
import DemoBar from '../components/DemoBar'

export default function Dean() {
  const { role } = useRole()
  const dash = useLoad(() => api.dashboard('dean'), [role])
  const modules = useLoad(() => api.modules(), [role])
  const contracts = useLoad(() => api.contracts(), [role])
  const radar = useLoad(() => api.collisionRadar(), [role])
  const policy = useLoad(() => api.policy(), [role])

  const moduleList = asArray(modules.data, 'modules')
  const contractList = asArray(contracts.data, 'contracts')
  const open = contractList.filter((c) => !['COMMITTED', 'REJECTED'].includes(c.status))
  const escalated = contractList.filter((c) => c.status === 'ESCALATED')
  const threshold = policy.data?.fail_threshold ?? policy.data?.rules?.fail_threshold ?? 0.2
  const radarList = asArray(radar.data, 'collisions', 'clusters', 'radar')

  // Digital twin form
  const [shift, setShift] = useState(3)
  const [module, setModule] = useState('CS201')
  const [twin, setTwin] = useState(null)
  const [twinBusy, setTwinBusy] = useState(false)
  const [twinErr, setTwinErr] = useState('')

  async function runTwin(e) {
    e.preventDefault(); setTwinBusy(true); setTwinErr('')
    try { setTwin(await api.digitalTwin({ deadline_shift_days: Number(shift), module })) }
    catch (err) { setTwinErr(err.message) } finally { setTwinBusy(false) }
  }

  const reloadAll = () => { contracts.reload(); modules.reload(); radar.reload(); dash.reload() }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Modules tracked" value={moduleList.length || dash.data?.modules?.length} />
        <Stat label="Open contracts" value={open.length} accent="text-zt-cyan" />
        <Stat label="Escalations waiting" value={escalated.length} accent={escalated.length ? 'text-zt-yellow' : 'text-white'} hint="Need a human decision" />
        <Stat label="TA budget cap / term" value={policy.data?.ta_budget_cap ?? policy.data?.rules?.ta_budget_cap ?? '—'} hint={`Fail threshold: ${threshold}`} />
      </div>

      <Panel title="Run a demo scenario" sub="Scripted, synthetic scenarios — results appear inline and contracts update below.">
        <DemoBar onDone={reloadAll} />
      </Panel>

      <Panel title="Module health" sub="Fail rate vs policy threshold. Modules over the line trigger the Dean agent.">
        <States loading={modules.loading} error={modules.error} onRetry={modules.reload}
          isEmpty={!modules.loading && !modules.error && moduleList.length === 0} emptyText="No modules returned by the backend.">
          <div className="space-y-3">
            {moduleList.map((m, i) => {
              const rate = m.fail_rate ?? m.failure_rate ?? 0
              const over = rate > threshold
              return (
                <div key={m.id || m.code || i} className="rounded-xl border border-zt-line bg-zt-panel2 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-white">{m.id || m.code || m.module} <span className="font-normal text-zt-muted">{m.name || ''}</span></p>
                    <span className={`text-sm font-bold ${over ? 'text-zt-danger' : 'text-zt-ok'}`}>{(rate * 100).toFixed(0)}% fail rate {over ? '· OVER THRESHOLD' : ''}</span>
                  </div>
                  <div className="mt-2"><Bar value={rate} max={Math.max(0.5, threshold * 1.5)} color={over ? 'bg-zt-danger' : 'bg-zt-teal'} /></div>
                  <p className="mt-1 text-xs text-zt-muted">{m.students ?? m.enrolled ?? '—'} students · threshold {(threshold * 100).toFixed(0)}%</p>
                </div>
              )
            })}
          </div>
        </States>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Escalations — your decision queue" sub="Contracts that hit 3 rounds, a hard veto risk, or a budget/policy limit.">
          <States loading={contracts.loading} error={contracts.error} onRetry={contracts.reload}
            isEmpty={!contracts.loading && !contracts.error && escalated.length === 0} emptyText="No escalations. The swarm is handling everything within its authority.">
            <div className="space-y-3">
              {escalated.map((c) => <ContractCard key={c.contract_id} contract={c} canDecide defaultBy="Dean" onChanged={contracts.reload} />)}
            </div>
          </States>
        </Panel>

        <Panel title="Deadline Collision Radar" sub="Predicted deadline clusters in the next 21 days, before students are crushed.">
          <States loading={radar.loading} error={radar.error} onRetry={radar.reload}
            isEmpty={!radar.loading && !radar.error && radarList.length === 0} emptyText="No collisions predicted in the next 21 days.">
            <ul className="space-y-2">
              {radarList.map((r, i) => (
                <li key={r.id || i} className="rounded-xl border border-zt-yellow/30 bg-zt-yellow/5 px-3 py-2 text-sm">
                  <span className="font-semibold text-zt-yellow">⚠ {r.cohort || r.student_alias || r.student || 'Cohort'}</span>
                  <span className="text-zt-muted"> — {r.count ?? r.deadlines ?? r.deadline_count ?? '?'} deadlines{r.window || r.dates ? ` · ${r.window || (r.dates || []).join(', ')}` : ''}{r.predicted_load || r.load ? ` · predicted load ${r.predicted_load ?? r.load}` : ''}</span>
                  {r.detail && <p className="text-xs text-zt-muted">{r.detail}</p>}
                </li>
              ))}
            </ul>
          </States>
        </Panel>
      </div>

      <Panel title="All contracts" sub="Every negotiation the swarm is running or has finished.">
        <States loading={contracts.loading} error={contracts.error} onRetry={contracts.reload}
          isEmpty={!contracts.loading && !contracts.error && contractList.length === 0}
          emptyText="No contracts yet. Run the failing-module demo above to create one.">
          <div className="grid gap-3 lg:grid-cols-2">
            {contractList.map((c) => <ContractCard key={c.contract_id} contract={c} canDecide defaultBy="Dean" onChanged={contracts.reload} />)}
          </div>
        </States>
      </Panel>

      <Panel title="Campus Digital Twin — lite simulator" sub="Simplified simulation (seeded Monte Carlo). Test a deadline shift before it goes live. Not a prediction of real students.">
        <form onSubmit={runTwin} className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className={label} htmlFor="twin-module">Module</label>
            <input id="twin-module" className={input} value={module} onChange={(e) => setModule(e.target.value)} required />
          </div>
          <div>
            <label className={label} htmlFor="twin-shift">Shift deadlines by (days)</label>
            <input id="twin-shift" type="number" min={-14} max={14} className={input} value={shift} onChange={(e) => setShift(e.target.value)} required />
          </div>
          <div className="flex items-end">
            <button className={btnPrimary + ' w-full py-2'} disabled={twinBusy}>{twinBusy ? 'Simulating…' : 'Run simulation'}</button>
          </div>
        </form>
        {twinErr && <p className="mt-2 text-sm text-zt-danger" role="alert">{twinErr}</p>}
        {twin && (
          <div className="zt-in mt-4 grid gap-3 sm:grid-cols-2">
            {['before', 'after'].map((k) => twin[k] && (
              <div key={k} className="rounded-xl border border-zt-line bg-zt-panel2 px-4 py-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-zt-muted">{k}</p>
                {Object.entries(twin[k]).filter(([, v]) => typeof v !== 'object').map(([key, v]) => (
                  <p key={key} className="mt-1 flex justify-between text-sm"><span className="text-zt-muted">{key}</span><span className="font-semibold text-white">{String(v)}</span></p>
                ))}
              </div>
            ))}
            {(twin.fairness_slice || twin.fairness) && (
              <div className="rounded-xl border border-zt-line bg-zt-panel2 px-4 py-3 sm:col-span-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-zt-muted">Fairness slice by cohort</p>
                <pre className="mt-1 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-zt-muted">{JSON.stringify(twin.fairness_slice || twin.fairness, null, 2)}</pre>
              </div>
            )}
            <p className="text-xs text-zt-muted sm:col-span-2">{twin.label || twin.note || 'Simplified simulation — seeded, illustrative only.'}</p>
          </div>
        )}
      </Panel>

      {dash.data && (
        <Panel title="Dean dashboard aggregate" sub="Raw panels from GET /dashboard/dean, for cross-checking the views above.">
          <details>
            <summary className="cursor-pointer text-xs text-zt-cyan">Show aggregate payload</summary>
            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-zt-muted">{JSON.stringify(dash.data, null, 2)}</pre>
          </details>
        </Panel>
      )}
    </div>
  )
}
