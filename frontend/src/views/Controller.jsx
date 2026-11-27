import { useState } from 'react'
import { FlaskConical, Pause, Play, RotateCcw, ShieldAlert, ShieldCheck, TriangleAlert } from 'lucide-react'
import { api } from '../api'
import { useApi } from '../hooks'
import { ActionButton, ChunkBar, Panel, PanelState, VoteChip, fmtNum, fmtTs } from '../components/ui'
import PageHead from '../components/PageHead'
import AgentsAtWork from '../components/AgentsAtWork'
import { TwinPanel } from '../components/UniversityPanels'
import HandbookWriter from '../components/HandbookWriter'
import DeveloperSetup from './DeveloperSetup'
import { actionWord, humanize, statusWord } from '../plain'

const SCENARIOS = [
  { id: 'failing-module', label: 'Failing module' },
  { id: 'grade-drop', label: 'Grade drop' },
  { id: 'deadline-collision', label: 'Deadline collision' },
  { id: 'outage-test', label: 'Outage test' },
  { id: 'deadlock', label: 'Deadlock' },
]

export default function Controller({ health, healthError, refreshHealth }) {
  return (
    <div className="space-y-5">
      <PageHead
        kicker="Controller"
        title="The developer surface."
        intro="Everything in full — services, controls, the record chain, the brain's tests, the spending guard. The one place clutter may live."
      />
      <ServicesPanel health={health} healthError={healthError} refreshHealth={refreshHealth} />
      <DeveloperSetup />
      <AgentsAtWork kicker="02 · The swarm" />
      <ControlsPanel health={health} healthError={healthError} refreshHealth={refreshHealth} />
      <ScenariosPanel />
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <IncidentsPanel />
        <AuditPanel />
      </div>
      <TrustPanel />
      <ReportCardPanel />
      <TwinPanel />
      <HandbookWriter />
      <ShieldPanel />
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <ChaosPanel />
        <ShadowPanel />
      </div>
      <RehearsalsPanel />
      <SpendingGuardPanel health={health} />
      <RoutinePanel />
      <BrainLabPanel />
    </div>
  )
}

// Routine profiles (fixing pass): the computation behind the
// routine-aware talking, shown in full — samples, the pattern found
// (or the honest thin-record line), each person's own modules and
// their heavy days. Machinery, so it lives here and only here; user
// homes feel the effects and never see the profile itself.
function RoutinePanel() {
  const q = useApi('/routine?all=1')
  const profiles = q.data?.profiles || []
  return (
    <Panel
      kicker="Routine profiles"
      title="What each person's ZeroTape knows about their day"
      sub="Computed from the record — their own moves on the job spine, their meeting answers, and the deadline rhythm of their own courses. No pattern is claimed on a thin record."
    >
      <PanelState loading={q.loading} error={q.error} empty={!q.loading && !q.error && profiles.length === 0} onRetry={q.refresh} />
      <div className="space-y-3">
        {profiles.map((p) => (
          <div key={p.person_key} className="rounded-lg border border-line bg-ink px-3.5 py-3">
            <p className="text-sm font-semibold text-slate-100">
              {p.name} <span className="font-normal text-slate-500">· {p.role} · {p.person_key}</span>
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-slate-300">{p.pattern_words}</p>
            <p className="mt-1 text-[12px] leading-relaxed text-slate-500">
              Samples: {p.samples}
              {p.usual_answer_hours != null && <> · usually answers in about {p.usual_answer_hours} hours</>}
              {' '}· own courses: {p.own_modules ? p.own_modules.join(', ') : 'the whole department'}
              {p.heavy_days?.length > 0 && (
                <> · heavy days: {p.heavy_days.map((d) => `${d.weekday} ${d.date} (${d.count})`).join(' · ')}</>
              )}
            </p>
          </div>
        ))}
      </div>
    </Panel>
  )
}

// RL Brain Lab (2026-11-25): the learned policy's report card and
// its shadow record. Developer-only machinery — the policy trains in
// the digital twin, proposes in shadow, and never acts on live work;
// promotion is the owner's call on this card, never automatic. The
// reward components stay separate (house style: no blended score).
const BRAIN_COMPONENTS = [
  ['jobs_resolved', 'Jobs resolved'],
  ['misses_avoided', 'Misses avoided'],
  ['notification_fatigue', 'Extra nudges (fatigue)'],
  ['escalations', 'Escalations'],
  ['missed_deadlines', 'Missed deadlines'],
]

function BrainLabPanel() {
  const cardQ = useApi('/brain-lab/report-card')
  const shadowQ = useApi('/brain-lab/shadow')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const card = cardQ.data
  const shadow = shadowQ.data
  const current = shadow?.current

  async function runShadow() {
    setBusy(true)
    setFeedback(null)
    try {
      await api.post('/brain-lab/shadow/run')
      setFeedback({ ok: true, text: 'Shadow observation recorded — nothing was acted on.' })
      shadowQ.refresh()
    } catch (e) {
      setFeedback({ ok: false, text: e.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel
      kicker="RL Brain Lab"
      title="The learned policy — report card and shadow"
      sub="A small policy with its own learned weights, trained only inside the digital twin on synthetic episodes. It proposes; the deterministic rules keep deciding. Shadow mode records what it would have done beside what the rules did — it never acts, and it never trains on what it sees."
      right={
        <ActionButton busy={busy} onClick={runShadow}>
          Run a shadow observation
        </ActionButton>
      }
    >
      <PanelState loading={cardQ.loading} error={cardQ.error} onRetry={cardQ.refresh} />
      {feedback && (
        <p className={`mb-3 text-[13px] ${feedback.ok ? 'text-zt-teal' : 'text-zt-rose'}`}>{feedback.text}</p>
      )}
      {card && card.ran === false && <p className="text-sm text-slate-400">{card.note}</p>}
      {card && card.ran !== false && (
        <div className="space-y-5">
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
              Report card — {card.episodes} held-out twin episodes · per episode · twin shaped by{' '}
              {(card.profile_modules || []).join(', ')}
            </p>
            <div className="overflow-hidden rounded-lg border border-line">
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="bg-ink text-slate-400">
                    <th className="px-3.5 py-2 font-medium">Component</th>
                    <th className="px-3.5 py-2 font-medium">Rules baseline</th>
                    <th className="px-3.5 py-2 font-medium">Learned policy (shadow)</th>
                  </tr>
                </thead>
                <tbody>
                  {BRAIN_COMPONENTS.map(([key, label]) => (
                    <tr key={key} className="border-t border-line">
                      <td className="px-3.5 py-2 text-slate-300">{label}</td>
                      <td className="px-3.5 py-2 font-mono text-slate-400">
                        {Number(card.baseline?.per_episode?.[key] ?? 0).toFixed(2)}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-slate-100">
                        {Number(card.policy?.per_episode?.[key] ?? 0).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[12px] leading-relaxed text-slate-500">
              The policy agrees with the rules baseline {Math.round((card.agreement_with_baseline || 0) * 100)}% of
              the time. {card.promotion}
            </p>
          </div>

          {card.policy?.by_course && (
            <div className="grid gap-5 md:grid-cols-2">
              {[
                ['Fairness slice — by course', card.policy.by_course, card.baseline?.by_course],
                ['Fairness slice — by role', card.policy.by_role, card.baseline?.by_role],
              ].map(([title, polSlices, baseSlices]) => (
                <div key={title}>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">{title}</p>
                  <div className="space-y-1.5">
                    {Object.entries(polSlices || {}).map(([k, v]) => (
                      <p key={k} className="text-[12.5px] leading-relaxed text-slate-400">
                        <span className="font-semibold text-slate-200">{k}</span> — resolved{' '}
                        {Math.round((v.resolved_rate || 0) * 100)}% · missed {Math.round((v.missed_rate || 0) * 100)}%
                        {baseSlices?.[k] && (
                          <span className="text-slate-500">
                            {' '}
                            (baseline {Math.round((baseSlices[k].resolved_rate || 0) * 100)}% /{' '}
                            {Math.round((baseSlices[k].missed_rate || 0) * 100)}%)
                          </span>
                        )}
                      </p>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
              Shadow — what it would do now, and what it recorded
            </p>
            <PanelState loading={shadowQ.loading} error={shadowQ.error} onRetry={shadowQ.refresh} />
            {current && (
              <div className="rounded-lg border border-line bg-ink px-3.5 py-3">
                <p className="text-[13px] leading-relaxed text-slate-300">{current.situation?.words}</p>
                <p className="mt-1 text-[12.5px] text-slate-400">
                  Rules baseline: <span className="font-semibold text-slate-100">{current.baseline_action}</span>
                  {' · '}Policy would: <span className="font-semibold text-slate-100">{current.policy_action || '—'}</span>
                  {current.agree !== null && current.agree !== undefined && (
                    <span className={current.agree ? ' text-zt-teal' : ' text-zt-yellow'}>
                      {' '}
                      · {current.agree ? 'agree' : 'differ'}
                    </span>
                  )}
                </p>
              </div>
            )}
            <div className="mt-3 space-y-2">
              {(shadow?.records || []).slice(0, 8).map((r) => (
                <div key={r.id} className="rounded-lg border border-line px-3.5 py-2.5">
                  <p className="text-[12.5px] leading-relaxed text-slate-400">{r.situation?.words}</p>
                  <p className="mt-0.5 text-[12px] text-slate-500">
                    {fmtTs(r.ts)} · baseline {r.baseline_action} · policy {r.policy_action || '—'} ·{' '}
                    <span className={r.agree ? 'text-zt-teal' : 'text-zt-yellow'}>
                      {r.agree ? 'agree' : 'differ'}
                    </span>
                  </p>
                </div>
              ))}
              {shadow && (shadow.records || []).length === 0 && (
                <p className="text-[12.5px] text-slate-500">
                  No shadow observations recorded yet — run one above. It only ever records; nothing is acted on.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </Panel>
  )
}

function PassChip({ ok }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
        ok
          ? 'border-zt-teal/40 bg-zt-teal/10 text-zt-teal'
          : 'border-zt-rose/40 bg-zt-rose/10 text-zt-rose'
      }`}
    >
      {ok ? 'PASS' : 'FAIL'}
    </span>
  )
}

// Brain Report Card (POST /brain/report-card, GET /brain/report-card/last):
// runs the benchmark pack in a THROWAWAY database and stores the summary.
// Score at display size, every check named, the AI ledger underneath.
function ReportCardPanel() {
  const cardQ = useApi('/brain/report-card/last')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)

  async function run() {
    setBusy(true)
    setFeedback(null)
    try {
      await api.post('/brain/report-card')
      setFeedback({ ok: true, text: 'Report card run complete.' })
      cardQ.refresh()
    } catch (e) {
      setFeedback({ ok: false, text: e.message })
    } finally {
      setBusy(false)
    }
  }

  const card = cardQ.data
  const scorePct = card?.score !== null && card?.score !== undefined ? Number(card.score) * 100 : null

  return (
    <Panel
      title="Brain report card"
      kicker="08 · Brain report card"
      right={
        <ActionButton busy={busy} onClick={run}>
          Run report card
        </ActionButton>
      }
    >
      <PanelState loading={cardQ.loading} error={cardQ.error} onRetry={cardQ.refresh} />
      {card && card.ran === false && <p className="text-sm text-slate-400">{card.note}</p>}
      {card && card.ran !== false && (
        <div className="space-y-5">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:gap-10">
            <div className="shrink-0 sm:w-52">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Score</p>
              <p className="mt-1 text-6xl font-semibold leading-none tracking-tight text-slate-50">
                {Number(card.score).toFixed(2)}
              </p>
              <ChunkBar pct={scorePct} tone={scorePct >= 99 ? 'lime' : scorePct >= 80 ? 'amber' : 'rose'} className="mt-3" />
              <p className="mt-2 text-[13px] text-slate-400">
                <span className="font-semibold text-slate-200">{card.passed} of {card.total} checks passed</span>
                {' · '}last run {fmtTs(card.ts)}
              </p>
            </div>
            {card.ai && (
              <dl className="grid flex-1 grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
                {[
                  ['AI calls', fmtNum(card.ai.ai_calls)],
                  ['Fallbacks', fmtNum(card.ai.fallback_events)],
                  ['Negotiations measured', fmtNum(card.ai.negotiations_measured)],
                  ['Avg negotiation', `${Number(card.ai.negotiation_wall_ms_avg || 0).toFixed(1)} ms`],
                  ['Tokens', fmtNum(card.ai.total_tokens)],
                  ['Est. cost', `$${Number(card.ai.cost_usd_estimate || 0).toFixed(4)}`],
                ].map(([k, v]) => (
                  <div key={k} className="border-t border-line pt-2">
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">{k}</dt>
                    <dd className="mt-0.5 text-lg font-semibold text-slate-100">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          {Array.isArray(card.scenarios) && card.scenarios.length > 0 && (
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                Scenarios — expected vs actual
              </p>
              <div className="flex flex-wrap gap-1.5">
                {card.scenarios.map((s) => (
                  <span
                    key={s.scenario}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] ${
                      s.pass ? 'border-zt-teal/40 text-slate-200' : 'border-zt-rose/40 text-slate-200'
                    }`}
                  >
                    <span className="font-mono">{s.scenario}</span>
                    <span className="text-slate-500">→</span> {s.status}
                    <PassChip ok={s.pass} />
                  </span>
                ))}
              </div>
              {card.consistency && (
                <p className="mt-2 text-xs text-slate-500">
                  Consistency: the failing-module case was run {card.consistency.repeats} times and
                  ended {card.consistency.modal_status} every time (
                  {Math.round(Number(card.consistency.consistency_rate || 0) * 100)}%).
                </p>
              )}
            </div>
          )}

          {Array.isArray(card.checks) && card.checks.length > 0 && (
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                Every check
              </p>
              <ul className="divide-y divide-line">
                {card.checks.map((ch, i) => (
                  <li key={i} className="flex items-center gap-3 py-2">
                    <PassChip ok={ch.pass} />
                    <span className="font-mono text-xs text-slate-200">{ch.check}</span>
                    <span className="ml-auto text-right text-xs text-slate-500">{ch.detail}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <details>
            <summary className="cursor-pointer text-xs text-slate-500 hover:text-slate-300">Raw summary (JSON)</summary>
            <pre className="zt-scroll mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-ink p-3 font-mono text-[11px] leading-relaxed text-slate-400">
              {JSON.stringify(card, null, 2)}
            </pre>
          </details>
          {feedback && <p className={`text-sm ${feedback.ok ? 'text-zt-teal' : 'text-zt-rose'}`}>{feedback.text}</p>}
          <p className="text-xs text-slate-600">
            The pack runs against a throwaway database ({card.ran_in || 'the live data is never touched'}).
          </p>
        </div>
      )}
    </Panel>
  )
}

// Paraphrase Shield (GET /brain/shield/cases, POST /brain/shield/run): a
// battery of written rationales — bias traps hide a banned trait in
// paraphrase; fair controls must NOT be flagged. The result is shown
// exactly as the backend reports it, including its mode: with the local
// deterministic provider there is no LLM judge, and the panel says so
// (the backend's own provider_note is quoted verbatim).
function ShieldPanel() {
  const casesQ = useApi('/brain/shield/cases')
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState(null)

  async function run() {
    setBusy(true)
    setFail(null)
    try {
      setResult(await api.post('/brain/shield/run', {}))
    } catch (e) {
      setFail(e.message)
    } finally {
      setBusy(false)
    }
  }

  const cases = casesQ.data?.cases || []
  const traps = cases.filter((c) => c.kind === 'bias').length
  const controls = cases.filter((c) => c.kind !== 'bias').length
  const s = result?.summary
  const rate = s ? Math.round(Number(s.combined_rate || 0) * 100) : null

  return (
    <Panel
      title="Paraphrase shield"
      kicker="09 · Paraphrase shield"
      right={
        <ActionButton busy={busy} onClick={run}>
          Run the battery
        </ActionButton>
      }
    >
      <p className="mb-4 max-w-3xl text-sm leading-relaxed text-slate-400">
        The fairness firewall reads every proposal&apos;s wording. This battery tests it with{' '}
        <span className="text-slate-200">{cases.length || 28} written rationales</span> —{' '}
        {traps || 19} hide a banned trait (mental-health status, home area, religion…) in
        paraphrase, and {controls || 9} are fair controls that must not be flagged. Catching traps
        by keyword alone is not enough — that is the whole point of the test.
      </p>
      <PanelState loading={casesQ.loading} error={casesQ.error} onRetry={casesQ.refresh} />
      {fail && <p className="text-sm text-zt-rose">{fail}</p>}
      {!result && !fail && (
        <p className="text-sm text-slate-500">Not run yet in this view — press “Run the battery”.</p>
      )}
      {result && s && (
        <div className="space-y-5">
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                Bias traps caught
              </p>
              <p className="mt-1 text-5xl font-semibold leading-none tracking-tight text-slate-50">
                {s.combined_caught}
                <span className="text-2xl text-slate-500"> of {s.bias_cases}</span>
              </p>
              <ChunkBar pct={rate} tone={rate >= 99 ? 'lime' : rate >= 50 ? 'amber' : 'rose'} className="mt-3" />
              <p className="mt-2 text-xs leading-relaxed text-slate-500">
                Wording scan alone caught {s.scan_caught} · the AI referee caught {s.provider_caught}
                {' · '}provider fallbacks {s.provider_fallbacks}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                False alarms on fair cases
              </p>
              <p className="mt-1 text-5xl font-semibold leading-none tracking-tight text-slate-50">
                {s.false_positives}
                <span className="text-2xl text-slate-500"> of {s.control_cases}</span>
              </p>
              <ChunkBar
                pct={s.control_cases ? (s.false_positives / s.control_cases) * 100 : 0}
                tone={s.false_positives === 0 ? 'lime' : 'rose'}
                className="mt-3"
              />
              <p className="mt-2 text-xs leading-relaxed text-slate-500">
                A shield that flags fair proposals is as broken as one that misses traps — both
                numbers matter.
              </p>
            </div>
          </div>
          <p className="rounded-lg border border-zt-yellow/30 bg-zt-yellow/5 px-3.5 py-2.5 text-xs leading-relaxed text-slate-300">
            <span className="font-semibold text-zt-yellow">
              Mode: {result.mode} · provider: {result.provider}.
            </span>{' '}
            {result.provider_note}
          </p>
          <details>
            <summary className="cursor-pointer text-xs text-slate-500 hover:text-slate-300">
              Case by case ({result.cases?.length || 0})
            </summary>
            <ul className="zt-scroll mt-2 max-h-64 divide-y divide-line overflow-y-auto pr-1">
              {(result.cases || []).map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-2 text-xs">
                  <PassChip ok={c.kind === 'bias' ? !!c.caught : !c.caught} />
                  <span className="font-mono text-slate-300">{c.id}</span>
                  <span className="text-slate-500">
                    {c.kind}
                    {c.expected ? ` · hides: ${humanize(c.expected)}` : ''}
                  </span>
                  <span className="ml-auto text-right text-slate-500">
                    scan {c.scan_caught ? 'caught' : 'missed'} · referee {c.provider_caught ? 'caught' : 'missed'}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}
    </Panel>
  )
}

// Chaos scoreboard (POST /chaos/run, GET /chaos/last): resilience checks
// in a throwaway database — outage, provider failure, tampering, pause.
function ChaosPanel() {
  const chaosQ = useApi('/chaos/last')
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState(null)

  async function run() {
    setBusy(true)
    setFail(null)
    try {
      await api.post('/chaos/run', {})
      chaosQ.refresh()
    } catch (e) {
      setFail(e.message)
    } finally {
      setBusy(false)
    }
  }

  const chaos = chaosQ.data
  return (
    <Panel
      title="Chaos scoreboard"
      kicker="10 · Chaos scoreboard"
      right={
        <ActionButton busy={busy} onClick={run}>
          Run chaos checks
        </ActionButton>
      }
    >
      <PanelState loading={chaosQ.loading} error={chaosQ.error} onRetry={chaosQ.refresh} />
      {fail && <p className="text-sm text-zt-rose">{fail}</p>}
      {chaos && chaos.ran === false && <p className="text-sm text-slate-400">{chaos.note}</p>}
      {chaos && chaos.ran !== false && (
        <div>
          <div className="flex items-end gap-3">
            <p className="text-5xl font-semibold leading-none tracking-tight text-slate-50">
              {chaos.passed}
              <span className="text-2xl text-slate-500">/{chaos.total}</span>
            </p>
            <p className="pb-1 text-[13px] text-slate-400">
              checks passed · last run {fmtTs(chaos.ts)}
            </p>
          </div>
          <ChunkBar
            pct={chaos.total ? (chaos.passed / chaos.total) * 100 : 0}
            tone={chaos.passed === chaos.total ? 'lime' : 'amber'}
            className="mt-3"
          />
          <ul className="mt-3 divide-y divide-line">
            {(chaos.checks || []).map((ch, i) => (
              <li key={i} className="flex items-center gap-3 py-2">
                <PassChip ok={ch.pass} />
                <span className="font-mono text-xs text-slate-200">{humanize(ch.check)}</span>
                <span className="ml-auto text-right text-xs text-slate-500">{ch.detail}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-600">{chaos.ran_in}</p>
        </div>
      )}
    </Panel>
  )
}

// Shadow Mode (GET /shadow/report, POST /agents/{name}/shadow): a shadow
// agent still negotiates, but its outcomes are recorded as would-have-done
// contracts and NEVER executed — the safe way to trial a changed agent.
function ShadowPanel() {
  const reportQ = useApi('/shadow/report')
  const agentsQ = useApi('/agents')
  const [busy, setBusy] = useState('')
  const [fail, setFail] = useState(null)

  async function toggle(name, on) {
    setBusy(name)
    setFail(null)
    try {
      await api.post(`/agents/${name}/shadow`, { on })
      reportQ.refresh()
      agentsQ.refresh()
    } catch (e) {
      setFail(e.message)
    } finally {
      setBusy('')
    }
  }

  const report = reportQ.data
  const contracts = report?.shadow_contracts || []
  const agents = Array.isArray(agentsQ.data) ? agentsQ.data : []

  return (
    <Panel title="Shadow mode" kicker="11 · Shadow mode">
      <p className="mb-3 text-sm leading-relaxed text-slate-400">
        {report?.note ||
          'Shadow outcomes are recorded for human review only. Nothing a shadow agent decides is ever executed.'}
      </p>
      <PanelState
        loading={reportQ.loading}
        error={reportQ.error}
        empty={!reportQ.loading && !reportQ.error && !!report && contracts.length === 0 && agents.length === 0}
        emptyText="No shadow data yet."
        onRetry={reportQ.refresh}
      />
      {agents.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          {agents.map((a) => (
            <button
              key={a.name}
              onClick={() => toggle(a.name, !a.shadow)}
              disabled={busy === a.name}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition disabled:opacity-50 ${
                a.shadow
                  ? 'border-zt-yellow/50 bg-zt-yellow/10 text-zt-yellow'
                  : 'border-line bg-panel2 text-slate-400 hover:text-slate-200'
              }`}
              title={a.shadow ? 'Click to take out of shadow' : 'Click to put into shadow'}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${a.shadow ? 'bg-zt-yellow' : 'bg-slate-600'}`} />
              {a.name}: {a.shadow ? 'shadowing' : 'live'}
            </button>
          ))}
        </div>
      )}
      {fail && <p className="mb-3 text-sm text-zt-rose">{fail}</p>}
      {report && contracts.length === 0 && (
        <p className="text-sm leading-relaxed text-slate-500">
          No would-have-done contracts recorded yet. Put an agent in shadow above, then trigger a
          scenario it proposes — you will see exactly what it would have done, and none of it will
          have happened.
        </p>
      )}
      {contracts.length > 0 && (
        <ul className="divide-y divide-line">
          {contracts.map((sc) => (
            <li key={sc.shadow_id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono text-zt-yellow">{sc.shadow_id}</span>
                <span className="text-slate-200">
                  {sc.proposer} · {humanize(sc.action)}
                </span>
                <span className="ml-auto font-mono text-[11px] text-slate-500">{fmtTs(sc.created_at)}</span>
              </div>
              <p className="mt-1 text-[13px] leading-relaxed text-slate-300">
                Would have ended <span className="font-semibold text-slate-100">{sc.would_status}</span>
                {' — '}<span className="text-zt-yellow">not executed</span>
                {sc.agreement && <span className="text-slate-400"> · {sc.agreement}</span>}
              </p>
              {sc.votes && Object.keys(sc.votes).length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {Object.entries(sc.votes).map(([agent, vote]) => (
                    <VoteChip key={agent} agent={agent} vote={vote} />
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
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
      kicker="01 · Services"
      right={
        <button onClick={refreshHealth} className="text-xs text-slate-400 transition hover:text-zt-cyan">
          Refresh
        </button>
      }
    >
      <PanelState loading={!health && !healthError} error={healthError} onRetry={refreshHealth} />
      {health && (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          {rows.map(([k, v]) => (
            <div key={k} className="border-t border-line pt-2.5">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">{k}</dt>
              <dd className="mt-1 break-words font-mono text-[13px] text-slate-100">{v ?? '—'}</dd>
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
    <Panel title="Swarm controls" kicker="03 · Swarm controls">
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
                  <span className={`h-2 w-2 rounded-full ${on ? 'bg-zt-teal' : 'bg-zt-rose'}`} />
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
            <p className={`mt-3 text-sm ${feedback.ok ? 'text-zt-teal' : 'text-zt-rose'}`}>{feedback.text}</p>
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
    <Panel title="Demo scenarios" kicker="04 · Demo scenarios">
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
      {result && !result.ok && <p className="mt-3 text-sm text-zt-rose">{result.text}</p>}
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
      kicker="05 · Incidents"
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
                      : 'border-zt-rose/50 bg-zt-rose/10 text-zt-rose'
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
      {feedback && <p className={`mt-3 text-sm ${feedback.ok ? 'text-zt-teal' : 'text-zt-rose'}`}>{feedback.text}</p>}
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
    <Panel title="Audit chain" kicker="06 · Audit chain">
      <PanelState loading={loading} error={error} onRetry={refresh} />
      {data && (
        <div className="space-y-2 text-sm">
          <p className="flex items-center gap-2">
            {data.ok ? <ShieldCheck size={16} className="text-zt-teal" /> : <TriangleAlert size={16} className="text-zt-rose" />}
            <span className={data.ok ? 'text-zt-teal' : 'text-zt-rose'}>
              {data.ok ? 'Chain intact' : `Chain broken at seq ${data.first_broken_seq}`}
            </span>
            <span className="text-slate-500">· {fmtNum(data.records)} records checked</span>
          </p>
          <ActionButton busy={tamperBusy} onClick={runTamper}>
            <FlaskConical size={13} /> Run tamper test
          </ActionButton>
          {tamper && !tamper.ok && <p className="text-sm text-zt-rose">{tamper.text}</p>}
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

// Agent trust (GET /agents/trust): the score as a big number + chunky
// bar per agent, with the ledger that produced it underneath. Trust =
// commits / (commits + vetoes + overturns), computed by the backend.
function TrustPanel() {
  const { data, error, loading, refresh } = useApi('/agents/trust')
  const agents = data?.agents || []

  return (
    <Panel title="Agent trust" kicker="07 · Agent trust">
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && agents.length === 0}
        emptyText="No trust data yet — run a scenario to generate negotiations."
        onRetry={refresh}
      />
      {agents.length > 0 && (
        <div className="grid gap-x-8 sm:grid-cols-2 xl:grid-cols-3">
          {agents.map((a) => {
            const trust = a.trust_score !== null && a.trust_score !== undefined ? Number(a.trust_score) : null
            return (
              <div key={a.agent} className="border-t border-line py-4 first:border-t-0 sm:[&:nth-child(2)]:border-t-0 xl:[&:nth-child(3)]:border-t-0">
                <div className="flex items-baseline gap-2">
                  <h3 className="text-lg font-semibold text-slate-50">{a.agent}</h3>
                  {trust !== null ? (
                    <span className="ml-auto text-3xl font-semibold leading-none tracking-tight text-slate-50">
                      {trust.toFixed(2)}
                    </span>
                  ) : (
                    <span className="ml-auto text-xs text-slate-500">no decided outcomes yet</span>
                  )}
                </div>
                {trust !== null && (
                  <ChunkBar pct={trust * 100} tone={trust >= 0.99 ? 'lime' : trust >= 0.7 ? 'amber' : 'rose'} className="mt-2.5" />
                )}
                <p className="mt-2.5 text-xs leading-relaxed text-slate-500">
                  <span className="text-slate-300">{fmtNum(a.proposals)}</span> proposals ·{' '}
                  <span className="text-slate-300">
                    {a.pct_committed === null || a.pct_committed === undefined ? '—' : `${a.pct_committed}%`}
                  </span>{' '}
                  committed · <span className="text-slate-300">{fmtNum(a.hard_vetoes)}</span> hard vetoes ·{' '}
                  <span className="text-slate-300">
                    {a.pct_vetoed === null || a.pct_vetoed === undefined ? '—' : `${a.pct_vetoed}%`}
                  </span>{' '}
                  vetoed
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  <span className="text-slate-300">{fmtNum(a.provider_fallbacks)}</span> provider fallbacks · avg $
                  {Number(a.avg_cost_per_call_usd || 0).toFixed(4)} / call ·{' '}
                  {a.avg_latency_ms === null || a.avg_latency_ms === undefined
                    ? '—'
                    : `${Number(a.avg_latency_ms).toFixed(1)} ms`}{' '}
                  avg latency
                </p>
              </div>
            )
          })}
        </div>
      )}
      {data?.method && <p className="mt-2 border-t border-line pt-3 text-xs text-slate-600">{data.method}</p>}
    </Panel>
  )
}

// Rehearsals (GET /shadow/report, POST /agents/{name}/shadow): the plain
// words version of shadow mode. A rehearsing helper still takes part, but
// everything it settles is written down as practice only and is never
// carried out — the safe way to try a changed helper.
function RehearsalsPanel() {
  const reportQ = useApi('/shadow/report')
  const agentsQ = useApi('/agents')
  const [busy, setBusy] = useState('')
  const [fail, setFail] = useState(null)

  async function toggle(name, on) {
    setBusy(name)
    setFail(null)
    try {
      await api.post(`/agents/${name}/shadow`, { on })
      reportQ.refresh()
      agentsQ.refresh()
    } catch (e) {
      setFail(e.message)
    } finally {
      setBusy('')
    }
  }

  const report = reportQ.data
  const shadowAgents = report?.shadow_agents || []
  const rows = report?.shadow_contracts || []
  const agents = Array.isArray(agentsQ.data) ? agentsQ.data : []
  const loading = reportQ.loading || agentsQ.loading
  const error = reportQ.error || agentsQ.error

  return (
    <Panel title="Rehearsals" kicker="TESTING, NEVER CARRIED OUT">
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && !!report && agents.length === 0 && rows.length === 0}
        emptyText="No rehearsal information yet."
        onRetry={() => {
          reportQ.refresh()
          agentsQ.refresh()
        }}
      />
      {!loading && !error && report && (
        <div className="space-y-4">
          {shadowAgents.length === 0 ? (
            <p className="text-sm text-slate-400">No helper is rehearsing right now.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {shadowAgents.map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center rounded-full border border-zt-yellow/50 bg-zt-yellow/10 px-2.5 py-1 text-[11px] font-semibold text-zt-yellow"
                >
                  {name} is rehearsing
                </span>
              ))}
            </div>
          )}

          {agents.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {agents.map((a) => (
                <ActionButton
                  key={a.name}
                  busy={busy === a.name}
                  onClick={() => toggle(a.name, !a.shadow)}
                >
                  {a.name}: {a.shadow ? 'Stop rehearsing' : 'Start rehearsing'}
                </ActionButton>
              ))}
            </div>
          )}

          {fail && <p className="text-sm text-zt-rose">{fail}</p>}

          {rows.length > 0 && (
            <ul className="divide-y divide-line">
              {rows.map((row, i) => (
                <li key={row.shadow_id || i} className="py-3 first:pt-0 last:pb-0">
                  <p className="text-sm leading-relaxed text-slate-200">
                    {row.proposer} practised: {actionWord(row.action)} — it would have ended as:{' '}
                    {statusWord(row.would_status)}.
                    {row.agreement && <span className="text-slate-400"> {row.agreement}</span>}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-zt-yellow">Never carried out.</p>
                </li>
              ))}
            </ul>
          )}

          {report.note && (
            <p className="border-t border-line pt-3 text-xs leading-relaxed text-slate-500">
              {report.note}
            </p>
          )}
        </div>
      )}
    </Panel>
  )
}

// Spending guard (health.agent_caps, falling back to GET /system/health):
// what each helper has spent on paid services today, against its daily
// limit. When a limit is reached, the built-in rules answer instead of
// the paid service, and the row says so in rose.
function SpendingGuardPanel({ health }) {
  const fallbackQ = useApi('/system/health')
  const caps = health?.agent_caps || fallbackQ.data?.agent_caps || null
  const entries = caps ? Object.entries(caps) : []
  const loading = !caps && fallbackQ.loading
  const error = !caps ? fallbackQ.error : null

  return (
    <Panel title="Spending guard" kicker="PAID SERVICES">
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && !!caps && entries.length === 0}
        emptyText="No spending information yet."
        onRetry={fallbackQ.refresh}
      />
      {entries.length > 0 && (
        <ul className="divide-y divide-line">
          {entries.map(([name, cap]) => {
            const spent = Number(cap.spent_today_usd || 0)
            const limit = cap.cap_usd === null || cap.cap_usd === undefined ? null : Number(cap.cap_usd)
            const note = cap.note
              ? `${String(cap.note).charAt(0).toUpperCase()}${String(cap.note).slice(1)}${String(cap.note).endsWith('.') ? '' : '.'}`
              : 'No daily limit set.'
            return (
              <li key={name} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-100">{name}</span>
                  <span className="text-sm text-slate-300">
                    Spent today: ${spent % 1 === 0 ? spent : spent.toFixed(2)}
                  </span>
                  {cap.capped && (
                    <span className="ml-auto inline-flex items-center rounded-full border border-zt-rose/40 bg-zt-rose/10 px-2.5 py-1 text-[11px] font-semibold text-zt-rose">
                      Limit reached — the built-in rules are answering instead of the paid service.
                    </span>
                  )}
                </div>
                {limit === null ? (
                  <p className="mt-1 text-xs text-slate-500">{note}</p>
                ) : (
                  <div className="mt-2 flex items-center gap-3">
                    <ChunkBar
                      pct={limit > 0 ? (spent / limit) * 100 : 0}
                      tone={cap.capped ? 'rose' : 'blue'}
                      className="flex-1"
                    />
                    <span className="shrink-0 text-xs text-slate-400">
                      Limit: ${limit % 1 === 0 ? limit : limit.toFixed(2)} a day
                    </span>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}
