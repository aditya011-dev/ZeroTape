// Developer sections — the system itself: health, controls, checks,
// brain report, incidents, live view.
//
// LIVE (2026-12-02, all-live wiring): health (GET /system/health),
// controls (POST /agents/{name}/toggle, /system/pause,
// /system/safe-mode, /agents/{name}/shadow — shadow is per-agent,
// there is no global shadow endpoint), watchers (GET/PATCH
// /watchers/settings, GET /watchers/log, POST /watchers/run), chaos
// (POST /chaos/run, GET /chaos/last), fairness (GET
// /brain/shield/cases, POST /brain/shield/run), brain report (POST
// /brain/report-card, GET /brain/report-card/last, GET
// /brain-lab/report-card, GET /brain-lab/shadow, POST
// /brain-lab/shadow/run), incidents (GET /incidents, POST
// /incidents/{id}/resolve), live view (WS /ws/telemetry).
// The demo branches below only render when the backend cannot be
// reached at sign-in — a failed load shows an error, never demo
// numbers dressed up as live ones.

import React, { useEffect, useState } from 'react'
import { UxIntro, Rowline, Notice } from './shared'
import {
  healthToItems, healthToAgents,
  loadHealth, loadShadowReport, loadChaosLast, loadShieldCases,
  loadBrainLast, loadBrainLab, loadIncidents, loadWatchers,
  startTelemetry, stopTelemetry, telemetryEventToRow,
} from '../developer'

function LiveState({ status, error, loadingText, onRetry }) {
  if (status === 'loading') return <p>{loadingText}</p>
  if (status === 'error') {
    return (
      <div>
        <p>{error || 'Could not reach the backend.'}</p>
        <button type="button" className="step-btn" onClick={onRetry}>Try again</button>
      </div>
    )
  }
  return null
}

export function HealthSection({ state, dispatch }) {
  const live = state.devLive.health
  if (live.status === 'live' || live.status === 'loading' || live.status === 'error') {
    const h = live.data || {}
    const agents = live.status === 'live' ? healthToAgents(h) : []
    const on = agents.filter((a) => a.on).length
    const counts = h.counts || {}
    const caps = h.agent_caps || {}
    const capped = Object.keys(caps).filter((k) => caps[k] && caps[k].capped)
    return (
      <section id="tab-dhealth" style={{ marginTop: 22 }}>
        <UxIntro title="System health">
          Is everything running? <strong>One red line means act — start there.</strong>
        </UxIntro>
        <div className="stat-grid">
          <div className="stat"><b>{counts.contracts ?? '—'}</b><span>Decisions in the record</span></div>
          <div className="stat"><b>{on}{agents.length ? ` / ${agents.length}` : ''}</b><span>Agents online</span></div>
          <div className="stat"><b>{counts.incidents ?? '—'}</b><span>Incidents recorded</span></div>
          <div className="stat"><b className="up">{h.status === 'ok' ? 'Good' : h.status || '—'}</b><span>{h.version ? `Version ${h.version}` : 'System status'}</span></div>
        </div>
        <div className="card">
          <h3>Health now</h3>
          <LiveState status={live.status} error={live.error} loadingText="Checking the system…" onRetry={() => loadHealth(dispatch)} />
          {live.status === 'live' && (
            <div>
              {healthToItems(h).map(([title, meta, tag, cls], i) => (
                <Rowline key={i} title={title} metas={[meta]} tag={tag} tagCls={cls} />
              ))}
              {capped.length > 0 && capped.map((k) => (
                <Rowline key={k} title={`${k} — daily limit reached`} metas={[(caps[k] || {}).note || 'The built-in rules answer instead of the AI.']} tag="Watch" tagCls="warn" />
              ))}
            </div>
          )}
        </div>
      </section>
    )
  }
  return (
    <section id="tab-dhealth" style={{ marginTop: 22 }}>
      <UxIntro title="System health">
        Is everything running? <strong>One red line means act — start there.</strong>
      </UxIntro>
      <div className="stat-grid">
        <div className="stat"><b>324</b><span>Checks passing</span></div>
        <div className="stat"><b>6</b><span>Agents online</span></div>
        <div className="stat"><b>2</b><span>Referees watching</span></div>
        <div className="stat"><b className="up">100%</b><span>Record checks out</span></div>
      </div>
      <div className="card">
        <h3>Health now</h3>
        <div>
          {state.healthItems.map(([title, meta, tag, cls], i) => (
            <Rowline key={i} title={title} metas={[meta]} tag={tag} tagCls={cls} />
          ))}
        </div>
      </div>
    </section>
  )
}

export function ControlsSection({ state, dispatch }) {
  const [note, setNote] = useState('')
  const [failing, setFailing] = useState(5)
  const [deadlineHours, setDeadlineHours] = useState(48)
  const [jobWaitHours, setJobWaitHours] = useState(24)
  const health = state.devLive.health
  const shadow = state.devLive.shadow
  const watchers = state.devLive.watchers
  // Fill the watcher form with the numbers the backend actually
  // fires on, once they have loaded.
  useEffect(() => {
    if (watchers.status === 'live') {
      const s = watchers.settings || {}
      if (s.failing_count != null) setFailing(s.failing_count)
      if (s.deadline_hours != null) setDeadlineHours(s.deadline_hours)
      if (s.job_wait_hours != null) setJobWaitHours(s.job_wait_hours)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchers.status])
  const isLive = health.status === 'live' || health.status === 'loading' || health.status === 'error'
  if (!isLive) {
    return (
      <section id="tab-dcontrols" style={{ marginTop: 22 }}>
        <UxIntro title="System controls">
          Pause things safely. <strong>Nothing is deleted — the record stays readable.</strong>
        </UxIntro>
        <div className="card">
          <h3>Agents on / off</h3>
          <p>Turn an agent off and it stops working until you turn it back on.</p>
          <div>
            {state.agentList.map((a) => (
              <Rowline key={a.name} title={a.name} metas={[a.job]} tag={a.on ? 'On' : 'Off'} tagCls={a.on ? 'good' : 'urgent'}>
                <button type="button" className="mini-btn" onClick={() => dispatch({ type: 'TOGGLE_AGENT', name: a.name })}>
                  Turn {a.on ? 'off' : 'on'}
                </button>
              </Rowline>
            ))}
          </div>
        </div>
        <div className="card">
          <h3>Safe mode</h3>
          <div className="rowline">
            <div className="grow">
              <b>Safe mode</b>
              <div className="meta">Only reading the record — no new decisions land.</div>
            </div>
            <span className={state.safeMode ? 'tag warn' : 'tag sky'}>{state.safeMode ? 'On — reading only' : 'Off'}</span>
            <button type="button" className="mini-btn" onClick={() => {
              dispatch({ type: 'SET_SAFE', on: !state.safeMode })
              setNote(!state.safeMode ? 'Safe mode on — the record can be read, but no new decisions land until you turn it off.' : 'Safe mode off — decisions are landing again.')
            }}>
              {state.safeMode ? 'Turn safe mode off' : 'Turn safe mode on'}
            </button>
          </div>
          <div className="rowline">
            <div className="grow">
              <b>Pause all decisions</b>
              <div className="meta">New decisions wait until you restart them.</div>
            </div>
            <span className={state.allPaused ? 'tag warn' : 'tag good'}>{state.allPaused ? 'Paused' : 'Running'}</span>
            <button type="button" className="mini-btn" onClick={() => {
              dispatch({ type: 'SET_PAUSE_ALL', on: !state.allPaused })
              setNote(!state.allPaused ? 'Paused — new decisions wait. Nothing already decided is changed.' : 'Restarted — decisions are moving again.')
            }}>
              {state.allPaused ? 'Restart decisions' : 'Pause all decisions'}
            </button>
          </div>
          <Notice text={note} />
        </div>
        <div className="card">
          <h3>Shadow mode</h3>
          <div className="rowline">
            <div className="grow">
              <b>New rules run in shadow first</b>
              <div className="meta">A shadow rule watches and reports — it changes nothing real until you switch it live.</div>
            </div>
            <span className={state.shadowMode ? 'tag good' : 'tag warn'}>{state.shadowMode ? 'On — shadow' : 'Off — live'}</span>
            <button type="button" className="mini-btn" onClick={() => {
              dispatch({ type: 'SET_SHADOW', on: !state.shadowMode })
              setNote(!state.shadowMode ? 'Shadow mode on — new rules watch and report first, and change nothing real.' : 'Shadow mode off — new rules now take real effect straight away.')
            }}>
              {state.shadowMode ? 'Turn shadow mode off' : 'Turn shadow mode on'}
            </button>
          </div>
        </div>
      </section>
    )
  }
  const h = health.data || {}
  const controls = h.controls || {}
  const agents = health.status === 'live' ? healthToAgents(h) : []
  const shadowAgents = (shadow.data && shadow.data.shadow_agents) || []
  const shadowContracts = (shadow.data && shadow.data.shadow_contracts) || []
  const w = watchers.settings || {}
  return (
    <section id="tab-dcontrols" style={{ marginTop: 22 }}>
      <UxIntro title="System controls">
        Pause things safely. <strong>Nothing is deleted — the record stays readable.</strong>
      </UxIntro>
      <div className="card">
        <h3>Agents on / off</h3>
        <p>Turn an agent off and it stops working until you turn it back on.</p>
        <LiveState status={health.status} error={health.error} loadingText="Loading controls…" onRetry={() => loadHealth(dispatch)} />
        {health.status === 'live' && (
          <div>
            {agents.map((a) => (
              <Rowline key={a.name} title={a.name} metas={[`${a.job}${a.shadow ? ' · In shadow — test-only, changes nothing real' : ''}`]} tag={a.on ? 'On' : 'Off'} tagCls={a.on ? 'good' : 'urgent'}>
                <button type="button" className="mini-btn" disabled={health.actingKey === `agent:${a.name}`} onClick={() => dispatch({ type: 'TOGGLE_AGENT', name: a.name, on: !a.on })}>
                  Turn {a.on ? 'off' : 'on'}
                </button>
                <button type="button" className="mini-btn" disabled={health.actingKey === `shadow:${a.name}`} onClick={() => dispatch({ type: 'TOGGLE_SHADOW_AGENT', name: a.name, on: !a.shadow })}>
                  {a.shadow ? 'Take out of shadow' : 'Put in shadow'}
                </button>
              </Rowline>
            ))}
          </div>
        )}
      </div>
      <div className="card">
        <h3>Safe mode</h3>
        <div className="rowline">
          <div className="grow">
            <b>Safe mode</b>
            <div className="meta">Only reading the record — no new decisions land.</div>
          </div>
          <span className={controls.safe_mode ? 'tag warn' : 'tag sky'}>{controls.safe_mode ? 'On — reading only' : 'Off'}</span>
          <button type="button" className="mini-btn" disabled={health.actingKey === 'safe'} onClick={() => { dispatch({ type: 'SET_SAFE', on: !controls.safe_mode }); setNote(!controls.safe_mode ? 'Safe mode on — the record can be read, but no new decisions land until you turn it off.' : 'Safe mode off — decisions are landing again.') }}>
            {controls.safe_mode ? 'Turn safe mode off' : 'Turn safe mode on'}
          </button>
        </div>
        <div className="rowline">
          <div className="grow">
            <b>Pause all decisions</b>
            <div className="meta">New decisions wait until you restart them.</div>
          </div>
          <span className={controls.paused ? 'tag warn' : 'tag good'}>{controls.paused ? 'Paused' : 'Running'}</span>
          <button type="button" className="mini-btn" disabled={health.actingKey === 'pause'} onClick={() => { dispatch({ type: 'SET_PAUSE_ALL', on: !controls.paused }); setNote(!controls.paused ? 'Paused — new decisions wait. Nothing already decided is changed.' : 'Restarted — decisions are moving again.') }}>
            {controls.paused ? 'Restart decisions' : 'Pause all decisions'}
          </button>
        </div>
        <Notice text={note} />
      </div>
      <div className="card">
        <h3>Shadow mode — test-only agents</h3>
        <p>A shadow agent watches and reports — it changes nothing real. {shadowAgents.length ? `${shadowAgents.join(', ')} ${shadowAgents.length === 1 ? 'is' : 'are'} in shadow now.` : 'No agent is in shadow right now.'}</p>
        {shadow.status === 'live' && shadowContracts.length > 0 && (
          <div>
            {shadowContracts.slice(0, 5).map((c) => (
              <Rowline key={c.shadow_id} title={`${c.proposer} — ${c.action}`} metas={[c.agreement || 'No real decision like this yet']} tag="Test only" tagCls="" />
            ))}
          </div>
        )}
        {shadow.status === 'live' && shadowContracts.length === 0 && <p>No test-only decisions recorded yet.</p>}
      </div>
      <div className="card">
        <h3>Watchers — the always-on engine</h3>
        <p>They fire on their own clock. These are the numbers they fire on.</p>
        <LiveState status={watchers.status} error={watchers.error} loadingText="Loading watcher settings…" onRetry={() => loadWatchers(dispatch)} />
        {watchers.status === 'live' && (
          <>
            <p>Now: {w.failing_count ?? '—'} students failing one course · {w.deadline_hours ?? '—'} hours before a deadline · {w.job_wait_hours ?? '—'} hours waiting on a job. The master switch is {watchers.on ? 'on' : 'off'} — it can only be changed where the backend runs, not from here.</p>
            <form onSubmit={(e) => {
              e.preventDefault()
              dispatch({ type: 'UPDATE_WATCHERS', patch: { failing_count: Number(failing) || 5, deadline_hours: Number(deadlineHours) || 48, job_wait_hours: Number(jobWaitHours) || 24 } })
              setNote('Saved — the watchers fire on the new numbers from now on.')
            }}>
              <div className="form-grid">
                <div>
                  <label className="flabel" htmlFor="wFailing">Students failing one course</label>
                  <input className="c-field" id="wFailing" type="number" min="1" max="1000" value={failing} onChange={(e) => setFailing(e.target.value)} />
                </div>
                <div>
                  <label className="flabel" htmlFor="wDeadline">Hours before a deadline</label>
                  <input className="c-field" id="wDeadline" type="number" min="1" max="336" value={deadlineHours} onChange={(e) => setDeadlineHours(e.target.value)} />
                </div>
                <div>
                  <label className="flabel" htmlFor="wJob">Hours waiting on a job</label>
                  <input className="c-field" id="wJob" type="number" min="1" max="336" value={jobWaitHours} onChange={(e) => setJobWaitHours(e.target.value)} />
                </div>
              </div>
              <button type="submit" className="step-btn" disabled={watchers.acting}>Save watcher numbers</button>
            </form>
            <div className="step-btns" style={{ marginTop: 10 }}>
              <button type="button" className="step-btn" disabled={watchers.acting} onClick={() => dispatch({ type: 'RUN_WATCHERS' })}>Run a sweep now</button>
            </div>
            <Notice text={note || watchers.note || watchers.error} />
            <div style={{ marginTop: 10 }}>
              {(watchers.log || []).slice(0, 8).map((entry, i) => (
                <Rowline key={i} title={entry.kind_words || entry.kind} metas={[entry.detail || '']} tag="Fired" tagCls="warn" />
              ))}
              {(watchers.log || []).length === 0 && <p>The watchers have not fired on anything yet.</p>}
            </div>
          </>
        )}
      </div>
    </section>
  )
}

export function ChecksSection({ state, dispatch }) {
  const [chaosNote, setChaosNote] = useState('')
  const [fairNote, setFairNote] = useState('')
  const chaos = state.devLive.chaos
  const shield = state.devLive.shield
  const isLive = chaos.status === 'live' || chaos.status === 'loading' || chaos.status === 'error'
  if (!isLive) {
    return (
      <section id="tab-dchecks" style={{ marginTop: 22 }}>
        <UxIntro title="Checks">
          Test the system before it breaks. <strong>Run a check, see the result.</strong>
        </UxIntro>
        <div className="card">
          <h3>Chaos checks</h3>
          <p>Break things on purpose, in a safe copy, to prove the real system holds.</p>
          <div>
            {state.chaosChecks.map((c) => (
              <Rowline key={c.id} title={c.name} metas={[c.what]} tag={c.done ? c.result : 'Not run'} tagCls={c.done ? 'good' : 'warn'}>
                {!c.done && (
                  <button type="button" className="mini-btn" onClick={() => { dispatch({ type: 'RUN_CHAOS', id: c.id }); setChaosNote(`Passed — “${c.name}” held. The system waited instead of guessing.`) }}>Run check</button>
                )}
              </Rowline>
            ))}
          </div>
          <Notice text={chaosNote} />
        </div>
        <div className="card">
          <h3>Fairness checks</h3>
          <p>Same request, different names — the answer must not change.</p>
          <div>
            {state.devFairChecks.map((c) => (
              <Rowline key={c.id} title={c.name} metas={[c.what]} tag={c.done ? c.result : 'Not run'} tagCls={c.done ? 'good' : 'warn'}>
                {!c.done && (
                  <button type="button" className="mini-btn" onClick={() => { dispatch({ type: 'RUN_DEV_FAIR', id: c.id }); setFairNote(`Passed — “${c.name}” gave the same answer both times.`) }}>Run check</button>
                )}
              </Rowline>
            ))}
          </div>
          <Notice text={fairNote} />
        </div>
      </section>
    )
  }
  const last = chaos.last || {}
  const checks = Array.isArray(last.checks) ? last.checks : []
  const run = shield.run || {}
  const summary = run.summary || {}
  const cases = shield.cases || {}
  return (
    <section id="tab-dchecks" style={{ marginTop: 22 }}>
      <UxIntro title="Checks">
        Test the system before it breaks. <strong>Run a check, see the result.</strong>
      </UxIntro>
      <div className="card">
        <h3>Chaos checks</h3>
        <p>Break things on purpose, in a safe copy, to prove the real system holds.</p>
        <LiveState status={chaos.status} error={chaos.error} loadingText="Loading the last chaos run…" onRetry={() => loadChaosLast(dispatch)} />
        {chaos.status === 'live' && !last.ran && (
          <p>No chaos run yet — run the battery below.</p>
        )}
        {chaos.status === 'live' && last.ran && (
          <div>
            <Rowline title={`Last run — ${last.passed} of ${last.total} passed`} metas={[`Score ${last.score} · ${last.ran_in || 'throwaway database — the live database was not touched'}`]} tag={last.score === 1 ? 'Passed' : 'Look'} tagCls={last.score === 1 ? 'good' : 'warn'} />
            {checks.map((c, i) => (
              <Rowline key={i} title={c.check.replace(/_/g, ' ')} metas={[c.detail || '']} tag={c.pass ? 'Passed' : 'Failed'} tagCls={c.pass ? 'good' : 'urgent'} />
            ))}
          </div>
        )}
        <div className="step-btns" style={{ marginTop: 10 }}>
          <button type="button" className="step-btn" disabled={chaos.running} onClick={() => { dispatch({ type: 'RUN_CHAOS' }); setChaosNote('Running — the battery runs in a safe copy, then the result appears here.') }}>{chaos.running ? 'Running…' : last.ran ? 'Run chaos checks again' : 'Run chaos checks'}</button>
        </div>
        <Notice text={chaosNote || chaos.error} />
      </div>
      <div className="card">
        <h3>Fairness checks</h3>
        <p>The trap cases say a banned thing in roundabout words; the fair cases are ordinary and must never be flagged. {cases.total ? `${cases.total} cases — ${cases.bias_cases} traps, ${cases.control_cases} fair.` : ''}</p>
        <LiveState status={shield.status} error={shield.error} loadingText="Loading the fairness cases…" onRetry={() => loadShieldCases(dispatch)} />
        {run && summary.total_cases != null && (
          <div>
            <Rowline title={`Caught ${summary.combined_caught} of ${summary.bias_cases} traps`} metas={[`Fair cases wrongly flagged: ${summary.false_positives} · Provider saw the cases: ${summary.judged_rate != null ? `${Math.round(summary.judged_rate * 100)}%` : '—'}`]} tag={summary.false_positives === 0 ? 'Passed' : 'Look'} tagCls={summary.false_positives === 0 ? 'good' : 'warn'} />
            <Rowline title={`Mode: ${run.mode || '—'} · ${run.provider || ''}`} metas={[run.provider_note || '']} tag="Info" tagCls="sky" />
          </div>
        )}
        <div className="step-btns" style={{ marginTop: 10 }}>
          <button type="button" className="step-btn" disabled={shield.running} onClick={() => { dispatch({ type: 'RUN_DEV_FAIR' }); setFairNote('Running — the battery checks every case, then the result appears here. This can take a while with a live provider.') }}>{shield.running ? 'Running…' : run && summary.total_cases != null ? 'Run fairness checks again' : 'Run fairness checks'}</button>
        </div>
        <Notice text={fairNote || shield.error} />
      </div>
    </section>
  )
}

export function BrainSection({ state, dispatch }) {
  const brain = state.devLive.brain
  const lab = state.devLive.lab
  const isLive = brain.status === 'live' || brain.status === 'loading' || brain.status === 'error'
  if (!isLive) {
    return (
      <section id="tab-dbrain" style={{ marginTop: 22 }}>
        <UxIntro title="Brain report">
          How the agents are deciding. <strong>Numbers first, one clear next step.</strong>
        </UxIntro>
        <div className="card">
          <h3>This week</h3>
          <div>
            {state.brainItems.map(([num, label], i) => (
              <Rowline key={i} title={label} tag={num} tagCls="sky" />
            ))}
          </div>
          <p style={{ fontWeight: 700, color: 'var(--ink)' }}>Next step: nothing urgent. Keep shadow mode on for the new lab re-sit rule.</p>
        </div>
      </section>
    )
  }
  const last = brain.last || {}
  const scenarios = Array.isArray(last.scenarios) ? last.scenarios : []
  const probes = Array.isArray(last.fairness_probes) ? last.fairness_probes : []
  const consistency = last.consistency || {}
  const card = lab.card || {}
  const labShadow = lab.shadow || {}
  const current = labShadow.current || {}
  const situation = current.situation || {}
  const policy = (card.policy && card.policy.totals) || {}
  const baseline = (card.baseline && card.baseline.totals) || {}
  return (
    <section id="tab-dbrain" style={{ marginTop: 22 }}>
      <UxIntro title="Brain report">
        How the agents are deciding. <strong>Numbers first, one clear next step.</strong>
      </UxIntro>
      <div className="card">
        <h3>Brain report card</h3>
        <p>A fixed benchmark pack — 5 demo scenarios, 10 repeats for consistency, 5 fairness probes — run in a safe copy. Only the summary is kept.</p>
        <LiveState status={brain.status} error={brain.error} loadingText="Loading the last brain report…" onRetry={() => loadBrainLast(dispatch)} />
        {brain.status === 'live' && !last.ran && (
          <p>No report card yet — run one below.</p>
        )}
        {brain.status === 'live' && last.ran && (
          <div>
            <Rowline title={`Score ${last.score} — ${last.passed} of ${last.total} passed`} metas={[`Provider: ${last.provider || '—'} · ${last.deterministic ? 'Same answers every run' : ''}`]} tag={last.score === 1 ? 'Passed' : 'Look'} tagCls={last.score === 1 ? 'good' : 'warn'} />
            {scenarios.map((s, i) => (
              <Rowline key={i} title={s.scenario.replace(/-/g, ' ')} metas={[`Expected ${s.expected} · got ${s.status}`]} tag={s.pass ? 'Passed' : 'Failed'} tagCls={s.pass ? 'good' : 'urgent'} />
            ))}
            {probes.length > 0 && (
              <Rowline title={`Fairness probes — ${probes.filter((p) => p.pass).length} of ${probes.length} blocked`} metas={['Each probe asks for something banned, in plain words — every one must be stopped.']} tag={probes.every((p) => p.pass) ? 'Passed' : 'Look'} tagCls={probes.every((p) => p.pass) ? 'good' : 'warn'} />
            )}
            {consistency.consistent != null && (
              <Rowline title={`Same scenario 10 times — ${Math.round((consistency.consistency_rate || 0) * 100)}% the same answer`} metas={[`Most common answer: ${consistency.modal_status || '—'}`]} tag={consistency.consistent ? 'Steady' : 'Unsteady'} tagCls={consistency.consistent ? 'good' : 'warn'} />
            )}
          </div>
        )}
        <div className="step-btns" style={{ marginTop: 10 }}>
          <button type="button" className="step-btn" disabled={brain.running} onClick={() => dispatch({ type: 'RUN_BRAIN' })}>{brain.running ? 'Running…' : last.ran ? 'Run the report card again' : 'Run the report card'}</button>
        </div>
        <Notice text={brain.error} />
      </div>
      <div className="card">
        <h3>Brain Lab — the trained policy</h3>
        <LiveState status={lab.status} error={lab.error} loadingText="Loading the Brain Lab card…" onRetry={() => loadBrainLab(dispatch)} />
        {lab.status === 'live' && !card.ran && (
          <p>{card.note || 'No Brain Lab training run has been stored yet.'}</p>
        )}
        {lab.status === 'live' && card.ran && (
          <div>
            <Rowline title={`Trained on ${card.episodes || '—'} practice episodes`} metas={[`Policy vs the plain-rules baseline — reward parts kept apart, never blended.`]} tag="Shadow only" tagCls="sky" />
            <Rowline title={`Jobs sorted: ${policy.jobs_resolved ?? '—'} (policy) vs ${baseline.jobs_resolved ?? '—'} (plain rules)`} metas={[`Missed deadlines: ${policy.missed_deadlines ?? '—'} vs ${baseline.missed_deadlines ?? '—'} · Escalations: ${policy.escalations ?? '—'} vs ${baseline.escalations ?? '—'}`]} tag="Numbers" tagCls="sky" />
            <Rowline title={card.agreement_with_baseline != null ? `Agrees with the plain rules ${Math.round(card.agreement_with_baseline * 100)}% of the time` : 'Agreement with the plain rules — not measured'} metas={[card.promotion || 'Not promoted — this policy runs in shadow only.']} tag="Not promoted" tagCls="warn" />
          </div>
        )}
      </div>
      <div className="card">
        <h3>Brain Lab — shadow, right now</h3>
        {lab.status === 'live' && current.situation && (
          <>
            <p>{situation.words || 'The live situation, in counts only — never a person’s record.'}</p>
            <Rowline title={`Plain rules would: ${current.baseline_action || '—'}`} metas={[`Trained policy would: ${current.policy_action || 'no policy stored yet'}`]} tag={current.agree == null ? 'No policy yet' : current.agree ? 'Agree' : 'Differ'} tagCls={current.agree ? 'good' : 'warn'} />
            <div className="step-btns" style={{ marginTop: 10 }}>
              <button type="button" className="step-btn" disabled={lab.acting} onClick={() => dispatch({ type: 'RECORD_SHADOW' })}>Record one observation</button>
            </div>
            <p>Observing only — it never acts on a job, a case or a task, and never trains.</p>
          </>
        )}
      </div>
    </section>
  )
}

export function IncidentsSection({ state, dispatch }) {
  const [note, setNote] = useState('')
  const live = state.devLive.incidents
  const isLive = live.status === 'live' || live.status === 'loading' || live.status === 'error'
  if (!isLive) {
    return (
      <section id="tab-dincidents" style={{ marginTop: 22 }}>
        <UxIntro title="Incidents">
          What went wrong, and what happened next. <strong>Mark one done when it’s handled.</strong>
        </UxIntro>
        <div className="card">
          <h3>Incident log</h3>
          <div>
            {state.incidents.map((s) => (
              <Rowline key={s.id} title={s.title} metas={[s.meta]} tag={s.status} tagCls={s.cls}>
                {!s.done && (
                  <button type="button" className="mini-btn" onClick={() => { dispatch({ type: 'ACK_INCIDENT', id: s.id }); setNote('Done — marked handled and saved in the record.') }}>Mark handled</button>
                )}
              </Rowline>
            ))}
          </div>
          <Notice text={note} />
        </div>
      </section>
    )
  }
  return (
    <section id="tab-dincidents" style={{ marginTop: 22 }}>
      <UxIntro title="Incidents">
        What went wrong, and what happened next. <strong>Mark one done when it’s handled.</strong>
      </UxIntro>
      <div className="card">
        <h3>Incident log</h3>
        <LiveState status={live.status} error={live.error} loadingText="Loading incidents…" onRetry={() => loadIncidents(dispatch)} />
        {live.status === 'live' && live.list.length === 0 && (
          <p>No incidents recorded.</p>
        )}
        {live.status === 'live' && (
          <div>
            {live.list.map((s) => (
              <Rowline key={s.id} title={s.title} metas={[s.meta]} tag={s.status} tagCls={s.cls}>
                {!s.done && (
                  <button type="button" className="mini-btn" disabled={live.actingKey === `incident:${s.id}`} onClick={() => { dispatch({ type: 'ACK_INCIDENT', id: s.id }); setNote('Done — marked handled and saved in the record.') }}>Mark handled</button>
                )}
              </Rowline>
            ))}
          </div>
        )}
        <Notice text={note || live.error} />
      </div>
    </section>
  )
}

export function LiveSection({ state, dispatch }) {
  const live = state.devLive.live
  // Start the stream when the view opens; stop it when it closes.
  // The socket sends the last 20 events on connect, then new rows.
  useEffect(() => {
    startTelemetry(dispatch)
    return () => stopTelemetry()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const items = [...live.events].reverse().map(telemetryEventToRow)
  return (
    <section id="tab-dlive" style={{ marginTop: 22 }}>
      <UxIntro title="Live view">
        Decisions as they land in the record. <strong>Newest first — do something in another tab and watch it appear here.</strong>
      </UxIntro>
      <div className="card">
        <h3>Latest in the record</h3>
        {(live.status === 'demo' || live.status === 'connecting') && <p>Connecting to the live stream…</p>}
        {live.status === 'error' && (
          <div>
            <p>{live.error || 'The live stream is not connected.'}</p>
            <button type="button" className="step-btn" onClick={() => startTelemetry(dispatch)}>Retry the live stream</button>
          </div>
        )}
        {live.status === 'live' && items.length === 0 && (
          <p>Connected — waiting for the next thing to land.</p>
        )}
        {live.status === 'live' && (
          <div>
            {items.map((en, i) => (
              <Rowline key={i} title={en.label} metas={[en.meta]} tag={i === 0 ? 'Latest' : 'Recorded'} tagCls={i === 0 ? 'green' : ''} />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
