// Student sections — only the student's own things: deadlines,
// decisions about them, what is held on them, and their appeals.
// No upload panel anywhere: work checks are teacher-upload only.

import React, { useState } from 'react'
import { UxIntro, Rowline, Notice, Field } from './shared'

export function DeadlinesSection({ state }) {
  return (
    <section id="tab-sdeadlines" style={{ marginTop: 22 }}>
      <UxIntro title="Deadlines">
        What is due, and when. <strong>Start with the nearest one.</strong>
      </UxIntro>
      <div className="card">
        <h3>Coming up</h3>
        <div>
          {state.sDeadlines.map((d, i) => (
            <Rowline key={i} title={d.what} metas={[`${d.course}${d.note ? ` · ${d.note}` : ''}`]} tag={d.when} tagCls={d.cls} />
          ))}
        </div>
      </div>
    </section>
  )
}

export function StudentDecisionsSection({ state }) {
  return (
    <section id="tab-sdecisions" style={{ marginTop: 22 }}>
      <UxIntro title="Decisions about you">
        Requests about you, and where they stand. <strong>You hear the answer here and by mail.</strong>
      </UxIntro>
      <div className="card">
        <h3>Your requests</h3>
        <div>
          {state.sDecisions.map((d) => (
            <Rowline
              key={d.id} title={d.title}
              metas={[`${d.meta} · `, <span className="ref" key="ref">Ref {d.id}</span>]}
              tag={d.status} tagCls={d.cls}
            />
          ))}
        </div>
      </div>
    </section>
  )
}

export function HoldingsSection({ state }) {
  return (
    <section id="tab-sdata" style={{ marginTop: 22 }}>
      <UxIntro title="What we hold about you">
        Everything ZeroTape keeps on you — nothing hidden. <strong>Anything look wrong? Ask on the home page.</strong>
      </UxIntro>
      <div className="card">
        <h3>On your record</h3>
        <div>
          {state.sHoldings.map(([title, meta], i) => (
            <Rowline key={i} title={title} metas={[meta]} tag="On record" tagCls="sky" />
          ))}
        </div>
      </div>
    </section>
  )
}

export function AppealSection({ state, dispatch }) {
  const [caseTitle, setCaseTitle] = useState('7-day extension — Data Structures')
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  return (
    <section id="tab-sappeal" style={{ marginTop: 22 }}>
      <UxIntro title="Appeal">
        Think a decision about you is wrong? <strong>Say why, in your own words — a person reads it.</strong>
      </UxIntro>
      <div className="card">
        <h3>New appeal</h3>
        <form onSubmit={(e) => {
          e.preventDefault()
          const t = text.trim()
          if (!t) return
          dispatch({ type: 'FILE_APPEAL', title: caseTitle, text: t })
          setNote('Sent — the Dean reads it. The answer comes here and by mail.')
          setText('')
        }}>
          <Field label="Which decision?" htmlFor="appealCase">
            <select className="c-field" id="appealCase" value={caseTitle} onChange={(e) => setCaseTitle(e.target.value)}>
              <option value="7-day extension — Data Structures">7-day extension — Data Structures · Ref 1,205</option>
              <option value="Library fine waived">Library fine waived · Ref 1,198</option>
            </select>
          </Field>
          <Field label="Why is it wrong? — in plain words" htmlFor="appealText" help="Short and clear — the Dean reads this.">
            <input className="c-field" id="appealText" placeholder="e.g. The outage lasted 3 days, not 2" required value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <button type="submit" className="step-btn">Send appeal</button>
        </form>
        <Notice text={note} />
      </div>
      <div className="card">
        <h3>Your appeals</h3>
        <div>
          {state.appeals.length ? state.appeals.map((a, i) => (
            <Rowline key={i} title={a.title} metas={[`You said: ${a.text}`]} tag={a.status} tagCls={a.cls} />
          )) : <p style={{ margin: 0 }}>No appeals yet.</p>}
        </div>
      </div>
    </section>
  )
}
