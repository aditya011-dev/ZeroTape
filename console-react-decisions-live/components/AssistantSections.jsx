// Dean's Assistant sections — the Dean's office, organised. The
// digest is the day in short; proposals go to the Dean, who alone
// makes the final call. The Assistant never decides alone.

import React, { useState } from 'react'
import { UxIntro, Rowline, Notice, Field } from './shared'
import { CourseList, AddCourseForm } from './DeanSections'

export function DigestSection({ state, dispatch }) {
  const [note, setNote] = useState('')
  return (
    <section id="tab-adigest" style={{ marginTop: 22 }}>
      <UxIntro title="Daily digest">
        The day in short, ready for the Dean. <strong>Check it, then send it.</strong>
      </UxIntro>
      <div className="card">
        <h3>Today, in short</h3>
        <div>
          {state.digestItems.map(([title, meta], i) => (
            <Rowline key={i} title={title} metas={[meta]} tag="In digest" tagCls="sky" />
          ))}
        </div>
        <div className="step-btns">
          <button
            type="button" className="step-btn" disabled={state.digestSent}
            onClick={() => { dispatch({ type: 'SEND_DIGEST' }); setNote('Sent — the Dean has today’s digest. A copy is saved in the record.') }}
          >
            {state.digestSent ? 'Sent to the Dean ✓' : 'Send to the Dean'}
          </button>
        </div>
        <Notice text={note} />
      </div>
    </section>
  )
}

export function ProposeSection({ state, dispatch }) {
  const [title, setTitle] = useState('')
  const [why, setWhy] = useState('')
  const [note, setNote] = useState('')
  return (
    <section id="tab-apropose" style={{ marginTop: 22 }}>
      <UxIntro title="Propose a decision">
        You set it up — the Dean makes the final call. <strong>You never decide alone.</strong>
      </UxIntro>
      <div className="card">
        <h3>New proposal</h3>
        <form onSubmit={(e) => {
          e.preventDefault()
          const t = title.trim()
          const w = why.trim()
          if (!t || !w) return
          dispatch({ type: 'PROPOSE_DECISION', title: t, why: w })
          setNote('Sent — the Dean sees it now and makes the final call. You will hear the answer in Mail.')
          setTitle('')
          setWhy('')
        }}>
          <Field label="What needs deciding?" htmlFor="proposeTitle" help="One line, in plain words.">
            <input className="c-field" id="proposeTitle" placeholder="e.g. Student asks for a lab re-sit" required value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Why — in one line" htmlFor="proposeWhy">
            <input className="c-field" id="proposeWhy" placeholder="e.g. Voting closes today" required value={why} onChange={(e) => setWhy(e.target.value)} />
          </Field>
          <button type="submit" className="step-btn">Send to the Dean</button>
        </form>
        <Notice text={note} />
      </div>
      <div className="card">
        <h3>Your proposals</h3>
        <div>
          {state.proposals.map((p, i) => (
            <Rowline key={i} title={p.title} metas={[`${p.why} · the Dean makes the final call`]} tag={p.status} tagCls={p.cls} />
          ))}
        </div>
      </div>
    </section>
  )
}

export function AssistantCoursesSection({ state, dispatch, role }) {
  return (
    <section id="tab-acourses" style={{ marginTop: 22 }}>
      <UxIntro title="Courses">
        Courses and subjects, kept tidy. <strong>Add a course below to make it live.</strong>
      </UxIntro>
      <div className="card">
        <h3>Courses &amp; subjects</h3>
        <CourseList courses={state.courses} />
      </div>
      <div className="card">
        <h3>Add a course</h3>
        <AddCourseForm dispatch={dispatch} role={role} noteId="acourse" />
      </div>
    </section>
  )
}
