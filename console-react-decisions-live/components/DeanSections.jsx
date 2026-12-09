// Dean sections — Decisions, Department setup, Policy & rules.
// Same copy and behaviour as the prototype. The Dean decides; the
// Assistant only proposes, the Auditor only vetoes.
// Plain words only. Pause-with-direction and Policy approve are
// demo-local (no contracted endpoint yet — see data.js ENDPOINTS).

import React, { useState } from 'react'
import { UxIntro, Rowline, Notice, Field } from './shared'
import { StageCard } from './SharedSections'

function DecideButtons({ item, onDecide, disabled }) {
  return (
    <>
      <button type="button" className="mini-btn" title="Yes, do it" disabled={disabled} onClick={() => onDecide(item.id, 'approve')}>Approve — yes</button>
      <button type="button" className="mini-btn" title="No, do not do it" disabled={disabled} onClick={() => onDecide(item.id, 'reject')}>Reject — no</button>
      <button type="button" className="mini-btn" title="Send it up for someone else to decide" disabled={disabled} onClick={() => onDecide(item.id, 'escalate')}>Send up</button>
    </>
  )
}

export function DecisionsSection({ state, dispatch, reloadDecisions, makeTestCase }) {
  const status = state.decisionsStatus
  return (
    <section id="tab-decisions" style={{ marginTop: 22 }}>
      <UxIntro title="Decisions">
        Requests that need a person to call it. <strong>Walk one through, or decide below.</strong>
      </UxIntro>
      <StageCard state={state} dispatch={dispatch} />
      <div className="card">
        <h3>Waiting for you</h3>
        <p>For each one: yes, no, or send it up.</p>
        {(status === 'demo' || status === 'loading') && (
          <p>Loading decisions from the backend…</p>
        )}
        {status === 'error' && (
          <div>
            <p>{state.decisionsError || 'Could not reach the backend.'}</p>
            <button type="button" className="step-btn" onClick={reloadDecisions}>Try again</button>
          </div>
        )}
        {status === 'live' && state.contracts.length === 0 && (
          <div>
            <p>No decisions yet. A fresh backend has no cases until something creates one.</p>
            <button type="button" className="step-btn" onClick={makeTestCase}>Make a test case appear</button>
          </div>
        )}
        {status === 'live' && state.contracts.length > 0 && (
          <div>
            {state.contracts.map((c) => (
              <Rowline
                key={c.id} title={c.title}
                metas={[`${c.meta} · `, <span className="ref" key="ref">Ref {c.id}</span>]}
                tag={c.status} tagCls={c.cls}
              >
                <DecideButtons
                  item={c} disabled={c.decided || state.decidingId === c.id}
                  onDecide={(id, decision) => dispatch({ type: 'DECIDE_CONTRACT', id, decision, role: 'Dean' })}
                />
              </Rowline>
            ))}
          </div>
        )}
        {status === 'live' && state.decisionsError && (
          <Notice text={state.decisionsError} />
        )}
      </div>
    </section>
  )
}

function CourseList({ courses }) {
  return (
    <div>
      {courses.map((c) => (
        <Rowline
          key={c[0]} title={`${c[0]} — ${c[1]}`}
          metas={[`${c[2]} · the code can’t be changed`]} tag="Live" tagCls="good"
        />
      ))}
    </div>
  )
}

function AddCourseForm({ dispatch, role, noteId }) {
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [done, setDone] = useState(false)
  return (
    <>
      <form onSubmit={(e) => {
        e.preventDefault()
        const c = code.trim().toUpperCase()
        const n = name.trim()
        if (!c || !n) return
        dispatch({ type: 'ADD_MODULE', code: c, name: n, role })
        setDone(true)
        setCode('')
        setName('')
      }}>
        <div className="form-grid">
          <Field label="Short code" htmlFor={`${noteId}-code`} help="Can’t be changed later.">
            <input className="c-field" id={`${noteId}-code`} placeholder="e.g. CS-204" required value={code} onChange={(e) => setCode(e.target.value)} />
          </Field>
          <Field label="Full name" htmlFor={`${noteId}-name`} help="As students see it.">
            <input className="c-field" id={`${noteId}-name`} placeholder="e.g. Operating Systems" required value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <button type="submit" className="step-btn">Add course</button>
        </div>
      </form>
      <Notice text={done ? 'Done — added. It’s in the list above and saved in the record.' : ''} />
    </>
  )
}

export function DeptSection({ state, dispatch, role }) {
  return (
    <section id="tab-dept" style={{ marginTop: 22 }}>
      <UxIntro title="Department setup">
        Departments, classes and courses. <strong>Add a course below to make it live.</strong>
      </UxIntro>
      <div className="stat-grid">
        <div className="stat"><b>3</b><span>Departments</span></div>
        <div className="stat"><b>12</b><span>Classes</span></div>
        <div className="stat"><b>214</b><span>People</span></div>
        <div className="stat"><b>6</b><span>Subjects live</span></div>
      </div>
      <div className="card">
        <h3>Departments</h3>
        <Rowline title="Computer Science & Engineering" metas={['5 classes · 128 people · Dean seat owns setup']} tag="Live — ready to use" tagCls="good" />
        <Rowline title="Mathematics" metas={['4 classes · 52 people']} tag="Live — ready to use" tagCls="good" />
        <Rowline title="Applied Sciences" metas={['3 classes · 34 people']} tag="Setting up — not ready yet" tagCls="sky" />
      </div>
      <div className="card">
        <h3>Deadlines</h3>
        <Rowline title="Data Structures assignment due" metas={['CS-201 · all classes']} tag="Fri 12 Dec" tagCls="warn" />
        <Rowline title="Lab re-sits — last day" metas={['Within 10 working days of the missed lab']} tag="Wed 17 Dec" tagCls="sky" />
        <Rowline title="Marks review closes" metas={['Teachers confirm before this date']} tag="Mon 22 Dec" />
      </div>
      <div className="card">
        <h3>Courses &amp; subjects</h3>
        <CourseList courses={state.courses} />
      </div>
      <div className="card">
        <h3>Add a course</h3>
        <AddCourseForm dispatch={dispatch} role={role} noteId="course" />
      </div>
    </section>
  )
}

const PAUSE_CASES = [
  'Student asks for a lab re-sit',
  'Student asks to miss class — medical reason',
  'Similarity flag — needs a short oral check',
]

export function PolicySection({ state, dispatch }) {
  const [pauseCase, setPauseCase] = useState(PAUSE_CASES[0])
  const [pauseText, setPauseText] = useState('')
  const [pauseWho, setPauseWho] = useState('Teacher')
  const [pauseNote, setPauseNote] = useState('')

  return (
    <section id="tab-policy" style={{ marginTop: 22 }}>
      <UxIntro title="Policy & rules">
        Rules everyone follows. <strong>Approve a suggested rule to put it in force.</strong>
      </UxIntro>
      <div className="card">
        <h3>Rules</h3>
        <Rowline title="No more than 7 extra days without asking the Dean" metas={['Applies to the whole department · already in force']} tag="Approved — in force" tagCls="good" />
        <Rowline title="If work looks similar, suggest a short oral check — never accuse" metas={['Applies to the whole department · already in force']} tag="Approved — in force" tagCls="good" />
        <div className="rowline">
          <div className="grow">
            <b>Lab re-sits must happen within 10 working days</b>
            <div className="meta">Suggested by a Mentor · waiting for you to approve</div>
          </div>
          <span className={state.policyApproved ? 'tag good' : 'tag warn'}>{state.policyApproved ? 'Approved' : 'Waiting for you'}</span>
          <button type="button" className="mini-btn" disabled={state.policyApproved} onClick={() => dispatch({ type: 'APPROVE_POLICY' })}>
            {state.policyApproved ? 'Approved ✓' : 'Approve this rule'}
          </button>
        </div>
      </div>
      <div className="card">
        <h3>Your instructions</h3>
        <Rowline title="Do a short oral check first — similarity flag" metas={[<>Your instruction · waiting for a Teacher to approve · <span className="ref">Ref 1,201</span></>]} tag="Waiting" tagCls="warn" />
      </div>
      <div className="card">
        <h3>Pause a decision</h3>
        <p>Stop a decision for now and say what should happen instead. One person must agree first.</p>
        <form onSubmit={(e) => {
          e.preventDefault()
          const dir = pauseText.trim()
          if (!dir) return
          dispatch({ type: 'PAUSE_DECISION', title: pauseCase, direction: dir, who: pauseWho })
          setPauseNote(`Paused — “${dir}” sent to the ${pauseWho} to agree first.`)
          setPauseText('')
        }}>
          <Field label="Which decision?" htmlFor="pauseCase">
            <select className="c-field" id="pauseCase" value={pauseCase} onChange={(e) => setPauseCase(e.target.value)}>
              <option value="Student asks for a lab re-sit">Student asks for a lab re-sit · Ref 1,204</option>
              <option value="Student asks to miss class — medical reason">Student asks to miss class — medical reason · Ref 1,203</option>
              <option value="Similarity flag — needs a short oral check">Similarity flag — needs a short oral check · Ref 1,201</option>
            </select>
          </Field>
          <Field label="Your direction — in plain words" htmlFor="pauseText" help="Short and clear — the next person reads only this.">
            <input className="c-field" id="pauseText" placeholder="e.g. Wait for the medical note first" required value={pauseText} onChange={(e) => setPauseText(e.target.value)} />
          </Field>
          <div style={{ marginBottom: 12 }}>
            <label className="flabel" htmlFor="pauseWho">Who must agree first?</label>
            <select className="c-field" id="pauseWho" value={pauseWho} onChange={(e) => setPauseWho(e.target.value)}>
              <option value="Teacher">Teacher</option>
              <option value="Mentor">Mentor</option>
            </select>
          </div>
          <button type="submit" className="step-btn">Pause &amp; send direction</button>
        </form>
        <Notice text={pauseNote} />
        <div style={{ marginTop: 6 }}>
          {state.pauses.map((p, i) => (
            <Rowline key={i} title={p.title} metas={[`Direction: ${p.direction} · needs the ${p.who} to agree`]} tag="Paused" tagCls="warn" />
          ))}
        </div>
      </div>
    </section>
  )
}

// Reused by the Assistant's Courses tab (same add-a-course form).
export { CourseList, AddCourseForm }
