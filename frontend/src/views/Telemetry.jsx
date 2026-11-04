import { Radio } from 'lucide-react'
import { useApi } from '../hooks'
import { Panel, PanelState, fmtTs } from '../components/ui'

const KIND_STYLES = {
  proposal: 'text-zt-cyan',
  objection: 'text-orange-300',
  counter: 'text-violet-300',
  vote: 'text-slate-300',
  commit: 'text-zt-teal',
  reject: 'text-red-300',
  escalate: 'text-zt-yellow',
  fallback: 'text-zt-yellow',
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
    <div className="space-y-4">
      <Panel
        title="Telemetry — recent agent events"
        icon={Radio}
        right={
          <span className="flex items-center gap-1.5 text-xs text-slate-500">
            <span className={`h-2 w-2 rounded-full ${error ? 'bg-red-400' : 'bg-zt-teal'}`} />
            {error ? 'stream unreachable' : 'polling every 5s'}
          </span>
        }
      >
        <PanelState
          loading={loading}
          error={error}
          empty={!loading && !error && events.length === 0}
          emptyText="No telemetry events yet. Run a demo scenario from the System Controller and the negotiation will appear here."
          onRetry={refresh}
        />
        {events.length > 0 && (
          <ol className="zt-scroll max-h-[60vh] space-y-1 overflow-y-auto pr-1">
            {events.map((ev, i) => (
              <li key={`${ev.ts}-${i}`} className="flex gap-2 rounded-md bg-panel2 px-2.5 py-1.5 text-xs leading-relaxed">
                <span className="shrink-0 font-mono text-slate-500">{fmtTs(ev.ts)}</span>
                <span className="w-16 shrink-0 font-semibold text-slate-200">{ev.agent}</span>
                <span className={`w-16 shrink-0 font-mono ${KIND_STYLES[ev.kind] || 'text-slate-400'}`}>{ev.kind}</span>
                <span className="min-w-0 text-slate-300">
                  {ev.text}
                  {ev.contract_id && <span className="ml-1 font-mono text-[10px] text-slate-500">[{ev.contract_id}]</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-3 text-xs text-slate-600">
          Source: GET /telemetry/recent. A live WebSocket stream is available at /ws/telemetry for the Developer view in a later milestone.
        </p>
      </Panel>
    </div>
  )
}
