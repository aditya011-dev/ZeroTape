import { useApi } from '../hooks'
import { ChunkBar, Panel, PanelState, fmtTs } from './ui'

// The Brain, on the Dean's desk (beta.16): the Report Card grade at
// display size, and the health facts a Dean actually asks about — which
// AI is advising, whether the second fairness referee is on, how often
// the AI fell back to the built-in rules, and the size of the Paraphrase
// Shield battery. All from real endpoints: GET /brain/report-card/last,
// GET /brain/shield/cases, GET /system/health. The full panels (run the
// battery, read every check) live in the Controller.
export default function BrainSummary({ kicker = 'The brain' }) {
  const cardQ = useApi('/brain/report-card/last')
  const shieldQ = useApi('/brain/shield/cases')
  const healthQ = useApi('/system/health')
  const shadowQ = useApi('/shadow/report')
  const rehearsing = shadowQ.data?.shadow_agents || []

  const card = cardQ.data
  const cases = shieldQ.data?.cases || []
  const traps = cases.filter((c) => c.kind === 'bias').length
  const controls = cases.filter((c) => c.kind !== 'bias').length
  const services = healthQ.data?.services || {}
  const referee = services.second_referee
  const refereeOn = referee && referee !== 'off'
  const scorePct = card?.score !== null && card?.score !== undefined ? Number(card.score) * 100 : null

  const facts = [
    [
      'AI adviser',
      !services.ai_provider
        ? '—'
        : services.ai_provider === 'local_deterministic'
          ? 'built-in rules (no outside AI)'
          : String(services.ai_provider).replace(/_/g, ' '),
    ],
    ['Second fairness checker', refereeOn ? 'on' : 'off'],
    [
      'Times the built-in rules stepped in',
      card?.ai ? `${card.ai.fallback_events} in the last check — the AI did not answer, the built-in rules did` : '—',
    ],
    [
      'Decisions timed',
      card?.ai ? `${card.ai.negotiations_measured} (about ${Number(card.ai.negotiation_wall_ms_avg || 0).toFixed(1)} ms each)` : '—',
    ],
    [
      'Fairness shield tests',
      cases.length > 0
        ? `${cases.length} tests ready — ${traps} traps (wordings that try to use a banned trait), ${controls} fair cases`
        : '—',
    ],
    [
      'Consistency',
      card?.consistency
        ? `${card.consistency.repeats} repeats of the same case, outcome identical every time`
        : '—',
    ],
    ...(rehearsing.length > 0
      ? [
          [
            'Rehearsals',
            `${rehearsing.join(', ')} ${rehearsing.length === 1 ? 'is' : 'are'} rehearsing — practising decisions without carrying them out`,
          ],
        ]
      : []),
  ]

  return (
    <Panel title="The brain, checked" kicker={kicker}>
      <PanelState
        loading={cardQ.loading}
        error={cardQ.error}
        onRetry={() => { cardQ.refresh(); shieldQ.refresh(); healthQ.refresh() }}
      />
      {card && card.ran === false && (
        <p className="text-sm leading-relaxed text-slate-400">
          {card.note} It tests the agents on a throwaway copy of the university — the real data
          is never touched.
        </p>
      )}
      {card && card.ran !== false && (
        <div className="flex flex-col gap-6 sm:flex-row sm:gap-10">
          <div className="shrink-0 sm:w-52">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
              Report card score
            </p>
            <p className="mt-1 text-6xl font-semibold leading-none tracking-tight text-slate-50">
              {Number(card.score).toFixed(2)}
            </p>
            <ChunkBar pct={scorePct} tone={scorePct >= 99 ? 'lime' : scorePct >= 80 ? 'amber' : 'rose'} className="mt-3" />
            <p className="mt-2 text-[13px] leading-relaxed text-slate-400">
              <span className="font-semibold text-slate-200">
                {card.passed} of {card.total} checks passed
              </span>{' '}
              — scenario outcomes, fairness tests and consistency, run{' '}
              {fmtTs(card.ts)} against a throwaway copy. The live university is never touched.
            </p>
          </div>
          <dl className="min-w-0 flex-1">
            {facts.map(([k, v]) => (
              <div key={k} className="flex flex-wrap items-baseline gap-x-3 border-t border-line py-2.5 first:border-t-0 first:pt-0">
                <dt className="w-44 shrink-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">{k}</dt>
                <dd className="text-sm text-slate-200">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </Panel>
  )
}
