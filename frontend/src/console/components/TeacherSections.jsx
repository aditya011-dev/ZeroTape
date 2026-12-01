// Mentor / Teacher sections — one console for both seats (Mentor =
// Teacher: same access, same lists, same actions). The only thing that
// ever differs is the seat name in "Signed in as …".
// Check-work rule, always: similarity is shown split by method and is
// never a verdict. The only actions are suggest a short oral check or
// clear it — a person decides. Evidence is teacher-upload only:
// students never upload their own work here.

import React, { useState } from 'react'
import { UxIntro, Rowline, Notice, Glossary, Field } from './shared'

export function AtRiskSection({ state, dispatch, role }) {
  const [note, setNote] = useState('')
  return (
    <section id="tab-atrisk" style={{ marginTop: 22 }}>
      <UxIntro title="At-risk students">
        Who is falling behind, and why. <strong>Check in with one student today.</strong>
      </UxIntro>
      <div className="card">
        <h3>Needs help first</h3>
        <p>Short reasons only — no labels, just what changed.</p>
        <div>
          {state.atRisk.map((s) => (
            <Rowline key={s.id} title={s.name} metas={[s.why]} tag={s.tag} tagCls={s.cls}>
              {s.done
                ? <span className="tag good">Done</span>
                : <button type="button" className="mini-btn" onClick={() => { dispatch({ type: 'CHECK_IN', id: s.id, role }); setNote('Done — marked as checked in and saved in the record.') }}>I checked in</button>}
            </Rowline>
          ))}
        </div>
        <Notice text={note} />
      </div>
    </section>
  )
}

export function CheckWorkSection({ state, dispatch, role }) {
  const [note, setNote] = useState('')
  return (
    <section id="tab-checkwork" style={{ marginTop: 22 }}>
      <UxIntro title="Check student work">
        See how work is similar, by method. <strong>Suggest a short oral check — never a verdict.</strong>
      </UxIntro>
      <div className="card">
        <h3>How to read this</h3>
        <p>Similarity is not copying. Same words, same steps and same method are shown apart, so you can judge fairly. Only teachers upload work here — students never upload their own check.</p>
        <div className="legend">
          <span><i style={{ background: 'var(--warn)' }} />Needs a check</span>
          <span><i style={{ background: 'var(--sky)' }} />Check booked</span>
          <span><i style={{ background: 'var(--good)' }} />Cleared by you</span>
        </div>
      </div>
      <div className="card">
        <h3>Work waiting</h3>
        <div>
          {state.checkWork.map((w) => (
            <Rowline key={w.id} title={w.title} metas={[w.student, w.parts, w.note]} tag={w.status} tagCls={w.cls}>
              {!w.acted && (
                <>
                  <button type="button" className="mini-btn" onClick={() => { dispatch({ type: 'ACT_ON_WORK', id: w.id, decision: 'viva', role }); setNote(`Booked — short oral check for “${w.title}”, Thursday 10 am. You decide after the talk — this is not a verdict.`) }}>Suggest a short oral check</button>
                  <button type="button" className="mini-btn" onClick={() => { dispatch({ type: 'ACT_ON_WORK', id: w.id, decision: 'clear', role }); setNote(`Cleared — “${w.title}” is done. Your call is saved in the record.`) }}>Looks fine — clear it</button>
                </>
              )}
            </Rowline>
          ))}
        </div>
        <Notice text={note} />
      </div>
    </section>
  )
}

export function LessonsSection({ state, dispatch, role }) {
  const [note, setNote] = useState('')
  return (
    <section id="tab-lessons" style={{ marginTop: 22 }}>
      <UxIntro title="Short lessons">
        Where students keep getting it wrong. <strong>Approve a 5-minute lesson to send it.</strong>
      </UxIntro>
      <div className="card">
        <h3>Ready for you</h3>
        <p>Each lesson fixes one mix-up. Nothing sends until you approve it.</p>
        <div>
          {state.lessons.map((l) => (
            <Rowline key={l.id} title={l.title} metas={[l.who, l.body]} tag={l.status} tagCls={l.cls}>
              {!l.sent && (
                <button type="button" className="mini-btn" onClick={() => { dispatch({ type: 'APPROVE_LESSON', id: l.id, role }); setNote(`Sent — “${l.title}” is with students now and saved in the record.`) }}>Approve &amp; send</button>
              )}
            </Rowline>
          ))}
        </div>
        <Notice text={note} />
      </div>
    </section>
  )
}

export function CohortSection({ state, dispatch, role }) {
  const [name, setName] = useState('')
  const [course, setCourse] = useState('CS-201 — Data Structures')
  const [plan, setPlan] = useState('')
  const [note, setNote] = useState('')
  return (
    <section id="tab-cohort" style={{ marginTop: 22 }}>
      <UxIntro title="Start a class">
        Launch a new class group with a short plan. <strong>Fill the three fields and launch.</strong>
      </UxIntro>
      <div className="card">
        <h3>New class group</h3>
        <form onSubmit={(e) => {
          e.preventDefault()
          const n = name.trim()
          const p = plan.trim()
          if (!n || !p) return
          dispatch({ type: 'LAUNCH_COHORT', name: n, course, plan: p, role })
          setNote(`Live — “${n}” is started and saved in the record. Students join by mail.`)
          setName('')
          setPlan('')
        }}>
          <Field label="Class name" htmlFor="cohortName" help="As students will see it.">
            <input className="c-field" id="cohortName" placeholder="e.g. Data Structures — Group B" required value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Course" htmlFor="cohortCourse">
            <select className="c-field" id="cohortCourse" value={course} onChange={(e) => setCourse(e.target.value)}>
              <option>CS-201 — Data Structures</option>
              <option>CS-305 — Database Systems</option>
              <option>MA-110 — Discrete Mathematics</option>
              <option>CS-410 — Capstone Project</option>
            </select>
          </Field>
          <Field label="First week — in one line" htmlFor="cohortPlan" help="Keep it short — you can add detail later.">
            <input className="c-field" id="cohortPlan" placeholder="e.g. Recursion basics + one lab" required value={plan} onChange={(e) => setPlan(e.target.value)} />
          </Field>
          <button type="submit" className="step-btn">Launch class</button>
        </form>
        <Notice text={note} />
      </div>
      <div className="card">
        <h3>Your classes</h3>
        <div>
          {state.cohorts.map((c, i) => (
            <Rowline key={i} title={c.name} metas={[`${c.course} · First week: ${c.plan}`]} tag={c.status} tagCls="good" />
          ))}
        </div>
      </div>
    </section>
  )
}

export function TeacherRequestsSection({ state, dispatch, role }) {
  return (
    <section id="tab-trequests" style={{ marginTop: 22 }}>
      <UxIntro title="Requests">
        Student requests in your classes. <strong>Say yes, no, or send it up to the Dean.</strong>
      </UxIntro>
      <div className="card">
        <h3>Same request, step by step</h3>
        <p>The 7-day extension is at <strong>Countered</strong> — a Mentor suggested 4 days. Your call moves it on.</p>
        <Glossary />
      </div>
      <div className="card">
        <h3>Waiting for you</h3>
        <p>For each one: yes, no, or send it up.</p>
        <div>
          {state.tRequests.map((c) => (
            <Rowline
              key={c.id} title={c.title}
              metas={[`${c.meta} · `, <span className="ref" key="ref">Ref {c.id}</span>]}
              tag={c.status} tagCls={c.cls}
            >
              <button type="button" className="mini-btn" disabled={c.decided} onClick={() => dispatch({ type: 'DECIDE_TEACHER_REQUEST', id: c.id, decision: 'approve', role })}>Approve — yes</button>
              <button type="button" className="mini-btn" disabled={c.decided} onClick={() => dispatch({ type: 'DECIDE_TEACHER_REQUEST', id: c.id, decision: 'reject', role })}>Reject — no</button>
              <button type="button" className="mini-btn" disabled={c.decided} onClick={() => dispatch({ type: 'DECIDE_TEACHER_REQUEST', id: c.id, decision: 'escalate', role })}>Send up</button>
            </Rowline>
          ))}
        </div>
      </div>
    </section>
  )
}

export function SuggestSection({ state, dispatch, role }) {
  const [text, setText] = useState('')
  const [scope, setScope] = useState('Whole department')
  const [note, setNote] = useState('')
  return (
    <section id="tab-tsuggest" style={{ marginTop: 22 }}>
      <UxIntro title="Suggest a rule">
        A rule you want everyone to follow. <strong>The Dean approves it before it counts.</strong>
      </UxIntro>
      <div className="card">
        <h3>New suggestion</h3>
        <form onSubmit={(e) => {
          e.preventDefault()
          const t = text.trim()
          if (!t) return
          dispatch({ type: 'SUGGEST_RULE', text: t, scope, role })
          setNote('Sent — the Dean sees it now. It only counts once the Dean approves it.')
          setText('')
        }}>
          <Field label="Your rule — in plain words" htmlFor="suggestText" help="One clear sentence.">
            <input className="c-field" id="suggestText" placeholder="e.g. Lab re-sits within 10 working days" required value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <div style={{ marginBottom: 12 }}>
            <label className="flabel" htmlFor="suggestScope">Who should it cover?</label>
            <select className="c-field" id="suggestScope" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="Whole department">Whole department</option>
              <option value="My classes only">My classes only</option>
            </select>
          </div>
          <button type="submit" className="step-btn">Send to the Dean</button>
        </form>
        <Notice text={note} />
      </div>
      <div className="card">
        <h3>Your suggestions</h3>
        <div>
          {state.suggestedRules.map((r, i) => (
            <Rowline key={i} title={r.text} metas={[`Covers: ${r.scope}`]} tag={r.status} tagCls={r.cls} />
          ))}
        </div>
      </div>
    </section>
  )
}

export function TeacherCoursesSection({ state }) {
  return (
    <section id="tab-tcourses" style={{ marginTop: 22 }}>
      <UxIntro title="Courses">
        Courses you teach. <strong>Codes can’t be changed — ask the Dean to add a new one.</strong>
      </UxIntro>
      <div className="card">
        <h3>Your courses</h3>
        <div>
          {state.courses.map((c) => (
            <Rowline key={c[0]} title={`${c[0]} — ${c[1]}`} metas={[`${c[2]} · the code can’t be changed`]} tag="Live" tagCls="good" />
          ))}
        </div>
      </div>
    </section>
  )
}
