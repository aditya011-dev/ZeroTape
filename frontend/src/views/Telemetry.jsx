import { useApi } from '../hooks'
import { Panel, PanelState, fmtTs } from '../components/ui'
import PageHead from '../components/PageHead'
import { kindWord } from '../plain'

const KIND_STYLES = {
  proposal: 'text-zt-cyan',
  objection: 'text-orange-300',
  counter: 'text-slate-100',
  vote: 'text-slate-300',
  commit: 'text-zt-teal',
  reject: 'text-red-300',
  escalate: 'text-zt-yellow',
  fallback: 'text-zt-yellow',
  shadow: 'text-zt-yellow',
  error: 'text-red-400',
  incident: 'text-red-300',
  thought: 'text-slate-400',
}

// Live telemetry: polls GET /telemetry/recent (the REST fallback for the
// /ws/telemetry stream). Real backend events only.
export default function Telemetry() {
  const { data, error, loading, refresh } = useApi('/telemetry/recent', { intervalMs: 5000 })
  const events = Array.isArray(data) ? [...data].reverse() : []

  return (
    <div className="space-y-5">
      <PageHead
        kicker="Live stream"
        title="What the agents just did."
        intro="The raw record of the helpers' moves, newest first — the same sentences the conversation draws from, unfiltered."
      />
      <Panel
        title="Live stream — what the agents just did"
        kicker="01 · Live stream"
        right={
          <span className="flex items-center gap-1.5 text-xs text-slate-500">
            <span className={`h-2 w-2 rounded-full ${error ? 'bg-red-400' : 'bg-zt-teal'}`} />
            {error ? 'cannot reach the stream' : 'refreshing every 5 seconds'}
          </span>
        }
      >
        <PanelState
          loading={loading}
          error={error}
          empty={!loading && !error && events.length === 0}
          emptyText="Nothing has happened yet. When the agents discuss or decide something, it appears here."
          onRetry={refresh}
        />
        {events.length > 0 && (
          <ol className="zt-scroll max-h-[60vh] space-y-1 overflow-y-auto pr-1">
            {events.map((ev, i) => (
              <li key={`${ev.ts}-${i}`} className="flex gap-2 rounded-md bg-panel2 px-3 py-2 text-[13px] leading-relaxed">
                <span className="shrink-0 font-mono text-xs text-slate-500">{fmtTs(ev.ts)}</span>
                <span className="w-20 shrink-0 font-semibold text-slate-200">{ev.agent}</span>
                <span className={`w-24 shrink-0 text-xs font-medium ${KIND_STYLES[ev.kind] || 'text-slate-400'}`}>{kindWord(ev.kind)}</span>
                <span className="min-w-0 text-slate-300">
                  {ev.text}
                  {ev.contract_id && <span className="ml-1 font-mono text-[10px] text-slate-500">[{ev.contract_id}]</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-3 text-xs text-slate-600">
          This list refreshes itself every 5 seconds. Every line is a real thing an agent just did
          — nothing here is made up.
        </p>
      </Panel>
    </div>
  )
}
