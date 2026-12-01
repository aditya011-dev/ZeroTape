// Developer sections — the system itself: health, controls, checks,
// brain report, incidents, live view. DEMO-LOCAL: none of these has a
// contracted endpoint yet (see data.js ENDPOINTS) — they work in-memory
// here and must not be wired to src/api.js until Aditya contracts them.

import React, { useState } from 'react'
import { UxIntro, Rowline, Notice } from './shared'

export function HealthSection({ state }) {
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

export function ChecksSection({ state, dispatch }) {
  const [chaosNote, setChaosNote] = useState('')
  const [fairNote, setFairNote] = useState('')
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

export function BrainSection({ state }) {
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

export function IncidentsSection({ state, dispatch }) {
  const [note, setNote] = useState('')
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

export function LiveSection({ state }) {
  const items = [...state.auditEntries].reverse()
  return (
    <section id="tab-dlive" style={{ marginTop: 22 }}>
      <UxIntro title="Live view">
        Decisions as they land in the record. <strong>Newest first — do something in another tab and watch it appear here.</strong>
      </UxIntro>
      <div className="card">
        <h3>Latest in the record</h3>
        <div>
          {items.map((en, i) => (
            <Rowline key={i} title={en.label} metas={[en.meta]} tag={i === 0 ? 'Latest' : 'Recorded'} tagCls={i === 0 ? 'green' : ''} />
          ))}
        </div>
      </div>
    </section>
  )
}
