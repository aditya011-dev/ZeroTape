import { useApi } from '../hooks'
import { ChunkBar, Panel, PanelState } from './ui'
import { humanize, kindWord } from '../plain'

// "Agents at work" — the swarm made visible. Six agents, each with its
// live on/off/shadow state (GET /agents), what it is watching for (its
// real wake triggers, in plain words), the newest thing it actually did
// (GET /telemetry/recent), its real negotiation counts, and its trust
// score as a chunky bar. The footer ties it to the tamper-evident audit
// log (GET /audit/verify). Nothing here is decorative or estimated.

const WATCH_WORDS = {
  module_failure_rate_high: 'a course failing too many students',
  budget_threshold: 'big spending',
  grade_drop: 'grades dropping',
  deadline_cluster: 'deadlines piling up',
  midterm_results_in: 'midterm results landing',
  contract_proposed: 'every new suggestion',
  error: 'system errors',
  api_timeout: 'the university system not answering',
}

function watchWords(wakes) {
  return (wakes || []).map((w) => WATCH_WORDS[w] || humanize(w)).join(' · ')
}

function ago(ts) {
  if (!ts) return null
  const s = Math.max(0, (Date.now() - new Date(ts).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}

export default function AgentsAtWork({ kicker = 'Agents at work' }) {
  const agentsQ = useApi('/agents')
  const teleQ = useApi('/telemetry/recent', { intervalMs: 15000 })
  const auditQ = useApi('/audit/verify')
  const agents = Array.isArray(agentsQ.data) ? agentsQ.data : []
  const events = Array.isArray(teleQ.data) ? teleQ.data : []

  const latestByAgent = {}
  for (const ev of events) {
    // /telemetry/recent is chronological — the last write wins.
    if (ev.agent) latestByAgent[ev.agent] = ev
  }

  return (
    <Panel
      title="Agents at work"
      kicker={kicker}
      right={
        <button onClick={() => { agentsQ.refresh(); teleQ.refresh(); auditQ.refresh() }} className="text-xs text-slate-400 transition hover:text-zt-teal">
          Refresh
        </button>
      }
    >
      <PanelState
        loading={agentsQ.loading}
        error={agentsQ.error}
        empty={!agentsQ.loading && !agentsQ.error && agents.length === 0}
        emptyText="No agents were returned."
        onRetry={agentsQ.refresh}
      />
      {agents.length > 0 && (
        <div className="grid gap-x-8 sm:grid-cols-2 xl:grid-cols-3">
          {agents.map((a) => {
            const last = latestByAgent[a.name]
            const state = a.shadow
              ? { label: 'Test only — rehearsing, never acting', cls: 'text-zt-yellow', dot: 'bg-zt-yellow' }
              : a.on
                ? { label: 'Working', cls: 'text-zt-teal', dot: 'bg-zt-teal' }
                : { label: 'Switched off', cls: 'text-zt-rose', dot: 'bg-zt-rose' }
            return (
              <div key={a.name} className="border-t border-line py-4 first:border-t-0 sm:[&:nth-child(2)]:border-t-0 xl:[&:nth-child(3)]:border-t-0">
                <div className="flex items-baseline gap-2">
                  <h3 className="text-lg font-semibold text-slate-50">{a.name}</h3>
                  <span className={`ml-auto inline-flex items-center gap-1.5 text-[11px] font-semibold ${state.cls}`}>
                    <span className={`h-2 w-2 rounded-full ${state.dot}`} />
                    {a.shadow ? 'TEST ONLY' : a.on ? 'ON' : 'OFF'}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">{state.label}</p>
                <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Watching for
                </p>
                <p className="mt-0.5 text-[13px] leading-relaxed text-slate-300">{watchWords(a.wakes_on) || '—'}</p>
                <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Latest move
                </p>
                {last ? (
                  <p className="mt-0.5 text-[13px] leading-relaxed text-slate-400">
                    <span className="line-clamp-2">{last.text}</span>
                    <span className="mt-0.5 block text-[11px] text-slate-500">
                      {kindWord(last.kind)} · {ago(last.ts)}
                    </span>
                  </p>
                ) : (
                  <p className="mt-0.5 text-[13px] text-slate-500">Nothing yet this session.</p>
                )}
                <p className="mt-3 text-xs text-slate-500">
                  <span className="text-slate-300">{a.proposals}</span> suggestions ·{' '}
                  <span className="text-slate-300">{a.commits}</span> approved ·{' '}
                  <span className="text-slate-300">{a.vetoes}</span> blocks ·{' '}
                  <span className="text-slate-300">{a.fallbacks}</span> times the built-in rules stepped in
                </p>
                {a.trust_score !== null && a.trust_score !== undefined && (
                  <div className="mt-2.5 flex items-center gap-3">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Trust</span>
                    <ChunkBar pct={Number(a.trust_score) * 100} tone="lime" mini className="flex-1" />
                    <span className="font-mono text-sm font-semibold text-slate-100">
                      {Number(a.trust_score).toFixed(2)}
                    </span>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      {auditQ.data && (
        <p className="mt-2 border-t border-line pt-3 text-xs text-slate-500">
          Every move above is written into the record log, which cannot be quietly changed —{' '}
          <span className="text-slate-300">{auditQ.data.records} records</span>,{' '}
          <span className={auditQ.data.ok ? 'text-zt-teal' : 'text-zt-rose'}>
            {auditQ.data.ok ? 'checked and intact' : `BROKEN at record ${auditQ.data.first_broken_seq}`}
          </span>
          .
        </p>
      )}
    </Panel>
  )
}
