// Dean sections — Decisions, Department setup, Policy & rules.
// Same copy and behaviour as the prototype. The Dean decides; the
// Assistant only proposes, the Auditor only vetoes.
// Plain words only. Pause-with-direction and Policy approve are
// demo-local (no contracted endpoint yet — see data.js ENDPOINTS).
// LIVE (2026-12-02): department setup (GET/POST /departments +
// classes/people/policy), deadlines (GET /deadlines), courses
// (GET/POST /modules), policy versions + handbook compile (GET
// /policy/versions + POST /policy/compile).

import React, { useState } from 'react'
import { UxIntro, Rowline, Notice, Field } from './shared'
import { StageCard } from './SharedSections'
import { loadDepartments, loadDepartment, addDepartmentLive, addClassLive, addPersonLive, setCeilingsLive, loadDeadlines, dueWords } from '../departments'
import { loadPolicyVersions, compilePolicyLive } from '../rules'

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
  const [deptName, setDeptName] = useState('')
  const [className, setClassName] = useState('')
  const [classPathway, setClassPathway] = useState('')
  const [classMentor, setClassMentor] = useState('')
  const [personName, setPersonName] = useState('')
  const [personRole, setPersonRole] = useState('teacher')
  const [personEmail, setPersonEmail] = useState('')
  const [ceilExt, setCeilExt] = useState(7)
  const [ceilTa, setCeilTa] = useState(1)
  const [ceilWeeks, setCeilWeeks] = useState(6)
  const [deptNote, setDeptNote] = useState('')
  const live = state.departmentsLive
  const mods = state.modulesLive
  const dl = state.deadlinesLive
  const courses = mods.status === 'live' ? mods.courses : state.courses
  const isLive = live.status === 'live' || live.status === 'loading' || live.status === 'error'
  const detail = live.detail
  const ceilings = (detail && detail.ceilings) || {}
  const mentors = detail && Array.isArray(detail.people) ? detail.people.filter((p) => p.role === 'mentor' || p.role === 'teacher') : []
  if (!isLive) {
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
  const totalClasses = live.departments.reduce((n, d) => n + (d.classes || 0), 0)
  const totalPeople = live.departments.reduce((n, d) => n + (d.people || 0), 0)
  const totalSubjects = live.departments.reduce((n, d) => n + (d.subjects || 0), 0)
  return (
    <section id="tab-dept" style={{ marginTop: 22 }}>
      <UxIntro title="Department setup">
        Departments, classes and courses. <strong>Add a course below to make it live.</strong>
      </UxIntro>
      <div className="stat-grid">
        <div className="stat"><b>{live.departments.length}</b><span>Departments</span></div>
        <div className="stat"><b>{totalClasses}</b><span>Classes</span></div>
        <div className="stat"><b>{totalPeople}</b><span>People</span></div>
        <div className="stat"><b>{totalSubjects}</b><span>Subjects live</span></div>
      </div>
      <div className="card">
        <h3>Departments</h3>
        {live.status === 'loading' && <p>Loading departments…</p>}
        {live.status === 'error' && (
          <div>
            <p>{live.error || 'Could not reach the backend.'}</p>
            <button type="button" className="step-btn" onClick={() => loadDepartments(dispatch, role.toLowerCase())}>Try again</button>
          </div>
        )}
        {live.status === 'live' && live.departments.length === 0 && <p>No departments yet — add one below.</p>}
        {live.status === 'live' && (
          <div>
            {live.departments.map((d) => (
              <Rowline key={d.id} title={d.name} metas={[d.meta]} tag={detail && detail.id === d.id ? 'Open' : 'Live — ready to use'} tagCls="good">
                <button type="button" className="mini-btn" onClick={() => loadDepartment(dispatch, role.toLowerCase(), d.id)}>Open</button>
              </Rowline>
            ))}
          </div>
        )}
        <form onSubmit={(e) => {
          e.preventDefault()
          const n = deptName.trim()
          if (!n) return
          addDepartmentLive(dispatch, n, role.toLowerCase())
          setDeptNote(`Added — “${n}” is set up with the standard limits.`)
          setDeptName('')
        }} style={{ marginTop: 12 }}>
          <Field label="New department" htmlFor="deptName" help="Starts with the standard limits: 7 extra days, 1 teaching assistant, 6 weeks.">
            <input className="c-field" id="deptName" placeholder="e.g. Computer Science & Engineering" required value={deptName} onChange={(e) => setDeptName(e.target.value)} />
          </Field>
          <button type="submit" className="step-btn" disabled={live.acting}>Add department</button>
        </form>
        <Notice text={deptNote || live.error} />
      </div>
      {detail && (
        <>
          <div className="card">
            <h3>{detail.name} — classes, people, subjects</h3>
            {live.detailStatus === 'loading' && <p>Opening…</p>}
            {live.detailStatus === 'live' && (
              <>
                <p>Classes</p>
                <div>
                  {(detail.classes || []).map((c) => (
                    <Rowline key={c.id} title={c.name} metas={[`${c.pathway || ''}${c.mentor ? ` · Mentor: ${c.mentor}` : ''} · ${c.students || 0} students`]} tag="Live" tagCls="good" />
                  ))}
                  {(detail.classes || []).length === 0 && <p>No classes yet.</p>}
                </div>
                <p>People</p>
                <div>
                  {(detail.people || []).map((p) => (
                    <Rowline key={p.id} title={p.name} metas={[`${p.role}${p.email ? ` · ${p.email}` : ' · no email on file'}`]} tag="On record" tagCls="sky" />
                  ))}
                  {(detail.people || []).length === 0 && <p>No people yet.</p>}
                </div>
                <p>Subjects</p>
                <div>
                  {(detail.subjects || []).map((s) => (
                    <Rowline key={s.id} title={`${s.id} — ${s.name}`} metas={[`${(s.teachers || []).join(', ') || 'No teacher named yet'}${s.mentor ? ` · Mentor: ${s.mentor}` : ''}`]} tag="Live" tagCls="good" />
                  ))}
                  {(detail.subjects || []).length === 0 && <p>No subjects yet.</p>}
                </div>
              </>
            )}
          </div>
          <div className="card">
            <h3>Add a class</h3>
            <form onSubmit={(e) => {
              e.preventDefault()
              const n = className.trim()
              if (!n) return
              addClassLive(dispatch, detail.id, n, classPathway.trim(), classMentor, role.toLowerCase())
              setDeptNote(`Added — “${n}” is live in ${detail.name}.`)
              setClassName('')
              setClassPathway('')
            }}>
              <Field label="Class name" htmlFor="className">
                <input className="c-field" id="className" placeholder="e.g. York 2+2 — BSc-2027" required value={className} onChange={(e) => setClassName(e.target.value)} />
              </Field>
              <Field label="Pathway — optional" htmlFor="classPathway">
                <input className="c-field" id="classPathway" placeholder="e.g. York 2+2" value={classPathway} onChange={(e) => setClassPathway(e.target.value)} />
              </Field>
              <div style={{ marginBottom: 12 }}>
                <label className="flabel" htmlFor="classMentor">Mentor — optional</label>
                <select className="c-field" id="classMentor" value={classMentor} onChange={(e) => setClassMentor(e.target.value)}>
                  <option value="">No mentor yet</option>
                  {mentors.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} ({p.role})</option>
                  ))}
                </select>
              </div>
              <button type="submit" className="step-btn" disabled={live.acting}>Add class</button>
            </form>
          </div>
          <div className="card">
            <h3>Add a person</h3>
            <form onSubmit={(e) => {
              e.preventDefault()
              const n = personName.trim()
              if (!n) return
              addPersonLive(dispatch, detail.id, n, personRole, personEmail.trim(), role.toLowerCase())
              setDeptNote(`Added — ${n} is on the record for ${detail.name}.`)
              setPersonName('')
              setPersonEmail('')
            }}>
              <Field label="Name" htmlFor="personName">
                <input className="c-field" id="personName" placeholder="e.g. Dr. A. Sharma" required value={personName} onChange={(e) => setPersonName(e.target.value)} />
              </Field>
              <div style={{ marginBottom: 12 }}>
                <label className="flabel" htmlFor="personRole">Role</label>
                <select className="c-field" id="personRole" value={personRole} onChange={(e) => setPersonRole(e.target.value)}>
                  <option value="teacher">Teacher</option>
                  <option value="mentor">Mentor</option>
                  <option value="dean">Dean</option>
                  <option value="assistant">Assistant</option>
                </select>
              </div>
              <Field label="Email — optional" htmlFor="personEmail" help="Needed if mail should reach them.">
                <input className="c-field" id="personEmail" type="email" placeholder="name@university.edu" value={personEmail} onChange={(e) => setPersonEmail(e.target.value)} />
              </Field>
              <button type="submit" className="step-btn" disabled={live.acting}>Add person</button>
            </form>
          </div>
          <div className="card">
            <h3>Department limits</h3>
            <p>These are the ceilings every rule in this department must stay inside.</p>
            <form onSubmit={(e) => {
              e.preventDefault()
              setCeilingsLive(dispatch, detail.id, {
                max_extension_days: Number(ceilExt) || 0,
                ta_budget_cap: Number(ceilTa) || 0,
                ta_max_weeks: Number(ceilWeeks) || 0,
              }, role.toLowerCase())
              setDeptNote('Saved — the new limits are in force for this department.')
            }}>
              <Field label="Most extra days without asking" htmlFor="ceilExt">
                <input className="c-field" id="ceilExt" type="number" min="0" value={ceilExt} onChange={(e) => setCeilExt(e.target.value)} />
              </Field>
              <Field label="Most teaching assistants per course" htmlFor="ceilTa">
                <input className="c-field" id="ceilTa" type="number" min="0" value={ceilTa} onChange={(e) => setCeilTa(e.target.value)} />
              </Field>
              <Field label="Most weeks for a teaching assistant" htmlFor="ceilWeeks">
                <input className="c-field" id="ceilWeeks" type="number" min="0" value={ceilWeeks} onChange={(e) => setCeilWeeks(e.target.value)} />
              </Field>
              <button type="submit" className="step-btn" disabled={live.acting}>Save limits</button>
            </form>
            <p>Now: {ceilings.max_extension_days ?? '—'} days · {ceilings.ta_budget_cap ?? '—'} assistants · {ceilings.ta_max_weeks ?? '—'} weeks.</p>
          </div>
        </>
      )}
      <div className="card">
        <h3>Deadlines</h3>
        {dl.status === 'loading' && <p>Loading deadlines…</p>}
        {dl.status === 'error' && (
          <div>
            <p>{dl.error || 'Could not reach the backend.'}</p>
            <button type="button" className="step-btn" onClick={() => loadDeadlines(dispatch, role.toLowerCase())}>Try again</button>
          </div>
        )}
        {dl.status === 'live' && dl.deadlines.length === 0 && <p>No deadlines on the record yet.</p>}
        {dl.status === 'live' && (
          <div>
            {dl.deadlines.map((d) => (
              <Rowline key={d.id} title={d.title} metas={[`${d.module} · all classes`]} tag={dueWords(d.due)} tagCls="warn" />
            ))}
          </div>
        )}
      </div>
      <div className="card">
        <h3>Courses &amp; subjects</h3>
        {mods.status === 'loading' && <p>Loading courses…</p>}
        {mods.status === 'error' && <p>{mods.error || 'Could not reach the backend.'}</p>}
        {(mods.status === 'live' || mods.status === 'demo') && <CourseList courses={courses} />}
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

export function PolicySection({ state, dispatch, role }) {
  const [pauseCase, setPauseCase] = useState(PAUSE_CASES[0])
  const [pauseText, setPauseText] = useState('')
  const [pauseWho, setPauseWho] = useState('Teacher')
  const [pauseNote, setPauseNote] = useState('')
  const [handbookText, setHandbookText] = useState('')
  const policy = state.policyLive
  const isLive = policy.status === 'live' || policy.status === 'loading' || policy.status === 'error'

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
      {isLive && (
        <>
          <div className="card">
            <h3>Rule versions</h3>
            <p>Each compiled version of the rules, newest first. The one in force now is marked.</p>
            {policy.status === 'loading' && <p>Loading rule versions…</p>}
            {policy.status === 'error' && (
              <div>
                <p>{policy.error || 'Could not reach the backend.'}</p>
                <button type="button" className="step-btn" onClick={() => loadPolicyVersions(dispatch, role.toLowerCase())}>Try again</button>
              </div>
            )}
            {policy.status === 'live' && policy.versions.length === 0 && (
              <p>No compiled versions yet — compile the handbook below to make the first one.</p>
            )}
            {policy.status === 'live' && (
              <div>
                {policy.versions.map((v) => (
                  <Rowline key={v.version} title={v.title} metas={[v.meta, v.contradictions ? `${v.contradictions} rule${v.contradictions === 1 ? '' : 's'} where the sources disagree — cited, not enforced` : '']} tag={v.active ? 'In force now' : 'Earlier version'} tagCls={v.active ? 'good' : ''} />
                ))}
              </div>
            )}
          </div>
          <div className="card">
            <h3>Handbook to rules</h3>
            <p>Paste handbook text — the numbered rules in it become the live limits at once. Rules whose sources disagree are cited, not enforced, until a person resolves them.</p>
            <form onSubmit={(e) => {
              e.preventDefault()
              const t = handbookText.trim()
              if (!t) return
              compilePolicyLive(dispatch, t, role)
              setHandbookText('')
            }}>
              <Field label="Handbook text" htmlFor="handbookText" help="One rule per line, e.g. “Maximum extension is 7 days (Handbook p.42)”">
                <textarea className="c-field" id="handbookText" rows={4} placeholder="Maximum extension is 7 days (Handbook p.42)" required value={handbookText} onChange={(e) => setHandbookText(e.target.value)} />
              </Field>
              <button type="submit" className="step-btn" disabled={policy.compiling}>{policy.compiling ? 'Compiling…' : 'Compile into live rules'}</button>
            </form>
            <Notice text={policy.compileNote || policy.error} />
          </div>
        </>
      )}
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
