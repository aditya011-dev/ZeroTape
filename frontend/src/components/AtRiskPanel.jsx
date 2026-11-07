import { useApi } from '../hooks'
import { ChunkBar, Panel, PanelState } from './ui'

const BAND_STYLES = {
  low: 'border-zt-teal/40 bg-zt-teal/10 text-zt-teal',
  moderate: 'border-zt-cyan/40 bg-zt-cyan/10 text-zt-cyan',
  high: 'border-zt-yellow/40 bg-zt-yellow/10 text-zt-yellow',
  critical: 'border-zt-rose/40 bg-zt-rose/10 text-zt-rose',
}

// Bar tone for the load level bar, keyed by the backend's own band.
const BAND_TONE = {
  low: 'lime',
  moderate: 'blue',
  high: 'amber',
  critical: 'rose',
}

export default function AtRiskPanel() {
  const { data, error, loading, refresh } = useApi('/students/at-risk')
  const rows = data?.at_risk || []
  return (
    <Panel
      title="At-risk students — the workload score, explained"
      kicker="At-risk students"
      right={
        <button onClick={refresh} className="text-xs text-slate-400 transition hover:text-zt-cyan">
          Refresh
        </button>
      }
    >
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        Students whose workload or grades need a look.
      </p>
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && !!data && rows.length === 0}
        emptyText="Nobody needs attention right now — students appear here when their workload or grades start slipping."
        onRetry={refresh}
      />
      {data && rows.length > 0 && (
        <div className="space-y-2.5">
          {rows.map((s) => (
            <article key={s.id} className="rounded-lg border border-line bg-panel2 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-semibold text-slate-100">{s.alias}</span>
                <span className="font-mono text-[11px] text-slate-500">
                  {s.id} · {s.cohort}
                </span>
                <span className="ml-auto flex items-baseline gap-2">
                  <span className="text-2xl font-semibold leading-none text-slate-50">{s.load.score}</span>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold ${BAND_STYLES[s.load.band] || BAND_STYLES.low}`}
                  >
                    {s.load.band} workload
                  </span>
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                {s.deadlines_7d} deadline(s) in the next 7 days · grades{' '}
                {s.grade_drop_pct > 0
                  ? `${s.grade_drop_pct}% down`
                  : s.grade_drop_pct < 0
                    ? `${Math.abs(s.grade_drop_pct)}% up`
                    : 'steady'}{' '}
                · modules {(s.modules || []).join(', ')}
              </p>
              <div
                className="mt-2.5"
                role="img"
                aria-label={`Workload ${s.load.score} of 100 (${s.load.band})`}
              >
                <ChunkBar pct={Number(s.load.score) || 0} tone={BAND_TONE[s.load.band] || 'lime'} />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                workload {s.load.score} of 100 · {s.load.band}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{s.load.explain}</p>
            </article>
          ))}
        </div>
      )}
      {data && (
        <div className="mt-3 space-y-1 border-t border-line/60 pt-3 text-xs leading-relaxed text-slate-500">
          <p>
            <span className="font-medium text-slate-400">How this list is made:</span> {data.method}
          </p>
          <p>
            <span className="font-medium text-slate-400">How the score is worked out:</span>{' '}
            {data.formula}
          </p>
          <p>
            {data.opt_out_note} ({data.opted_out_excluded} left out.)
          </p>
        </div>
      )}
    </Panel>
  )
}

// ---------------- misconceptions + micro-lessons ----------------
