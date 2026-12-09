// Student sections — only the student's own things: deadlines,
// decisions about them, what is held on them, and their appeals.
// No upload panel anywhere: work checks are teacher-upload only.
//
// LIVE (2026-12-02, all-live wiring): Deadlines (GET
// /deadlines?student_id=), Decisions about you (GET /contracts,
// filtered client-side to the student's own id — the list is not
// scoped server-side), What we hold (GET /students/{id}/transparency),
// Appeal (POST /contracts/{id}/appeal). The student's own id comes
// from GET /briefing's identity key, never from the seat picker
// (see student.js). The appeals list comes from the transparency
// record — GET /appeals is staff-only.

import React, { useState } from 'react'
import { UxIntro, Rowline, Notice, Field } from './shared'
import { loadStudent } from '../student'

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

export function DeadlinesSection({ state, dispatch }) {
  const live = state.studentLive
  if (live.status === 'live' || live.status === 'loading' || live.status === 'error') {
    return (
      <section id="tab-sdeadlines" style={{ marginTop: 22 }}>
        <UxIntro title="Deadlines">
          What is due, and when. <strong>Start with the nearest one.</strong>
        </UxIntro>
        <div className="card">
          <h3>Coming up</h3>
          <LiveState status={live.status} error={live.error} loadingText="Loading your deadlines…" onRetry={() => loadStudent(dispatch)} />
          {live.status === 'live' && live.deadlines.length === 0 && (
            <p>Nothing due right now.</p>
          )}
          {live.status === 'live' && (
            <div>
              {live.deadlines.map((d, i) => (
                <Rowline key={i} title={d.what} metas={[`${d.course}${d.note ? ` · ${d.note}` : ''}`]} tag={d.when} tagCls={d.cls} />
              ))}
            </div>
          )}
        </div>
      </section>
    )
  }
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

export function StudentDecisionsSection({ state, dispatch }) {
  const live = state.studentLive
  if (live.status === 'live' || live.status === 'loading' || live.status === 'error') {
    return (
      <section id="tab-sdecisions" style={{ marginTop: 22 }}>
        <UxIntro title="Decisions about you">
          Requests about you, and where they stand. <strong>You hear the answer here and by mail.</strong>
        </UxIntro>
        <div className="card">
          <h3>Your requests</h3>
          <LiveState status={live.status} error={live.error} loadingText="Loading decisions about you…" onRetry={() => loadStudent(dispatch)} />
          {live.status === 'live' && live.decisions.length === 0 && (
            <p>No decisions about you yet.</p>
          )}
          {live.status === 'live' && (
            <div>
              {live.decisions.map((d) => (
                <Rowline
                  key={d.id} title={d.title}
                  metas={[`${d.meta} · `, <span className="ref" key="ref">Ref {d.id}</span>]}
                  tag={d.status} tagCls={d.cls}
                />
              ))}
            </div>
          )}
        </div>
      </section>
    )
  }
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

export function HoldingsSection({ state, dispatch }) {
  const live = state.studentLive
  if (live.status === 'live' || live.status === 'loading' || live.status === 'error') {
    return (
      <section id="tab-sdata" style={{ marginTop: 22 }}>
        <UxIntro title="What we hold about you">
          Everything ZeroTape keeps on you — nothing hidden. <strong>Anything look wrong? Ask on the home page.</strong>
        </UxIntro>
        <div className="card">
          <h3>On your record</h3>
          <LiveState status={live.status} error={live.error} loadingText="Loading what we hold…" onRetry={() => loadStudent(dispatch)} />
          {live.status === 'live' && (
            <div>
              {live.holdings.map(([title, meta], i) => (
                <Rowline key={i} title={title} metas={[meta]} tag="On record" tagCls="sky" />
              ))}
            </div>
          )}
        </div>
      </section>
    )
  }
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
  const [caseId, setCaseId] = useState('')
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const live = state.studentLive
  // Only decided cases can be appealed (COMMITTED / REJECTED /
  // ESCALATED) — the live decisions list carries decided on each row.
  const appealable = live.status === 'live' ? live.decisions.filter((d) => d.decided) : []
  const appeals = live.status === 'live' ? live.appeals : state.appeals
  const selected = appealable.find((d) => d.id === caseId) || appealable[0]
  if (live.status === 'live' || live.status === 'loading' || live.status === 'error') {
    return (
      <section id="tab-sappeal" style={{ marginTop: 22 }}>
        <UxIntro title="Appeal">
          Think a decision about you is wrong? <strong>Say why, in your own words — a person reads it.</strong>
        </UxIntro>
        <div className="card">
          <h3>New appeal</h3>
          <LiveState status={live.status} error={live.error} loadingText="Loading your decisions…" onRetry={() => loadStudent(dispatch)} />
          {live.status === 'live' && appealable.length === 0 && (
            <p>No decided cases to appeal yet — only finished decisions can be appealed.</p>
          )}
          {live.status === 'live' && appealable.length > 0 && (
            <form onSubmit={(e) => {
              e.preventDefault()
              const t = text.trim()
              if (!t || !selected) return
              dispatch({ type: 'FILE_APPEAL', id: selected.id, title: selected.title, text: t })
              setNote('Sent — the Dean reads it. The answer comes here and by mail.')
              setText('')
            }}>
              <Field label="Which decision?" htmlFor="appealCase">
                <select className="c-field" id="appealCase" value={selected ? selected.id : ''} onChange={(e) => setCaseId(e.target.value)}>
                  {appealable.map((d) => (
                    <option key={d.id} value={d.id}>{d.title} · Ref {d.id}</option>
                  ))}
                </select>
              </Field>
              <Field label="Why is it wrong? — in plain words" htmlFor="appealText" help="Short and clear — the Dean reads this.">
                <input className="c-field" id="appealText" placeholder="e.g. The outage lasted 3 days, not 2" required value={text} onChange={(e) => setText(e.target.value)} />
              </Field>
              <button type="submit" className="step-btn" disabled={live.actingId === (selected && selected.id)}>Send appeal</button>
            </form>
          )}
          <Notice text={note || live.error} />
        </div>
        <div className="card">
          <h3>Your appeals</h3>
          <div>
            {appeals.length ? appeals.map((a, i) => (
              <Rowline key={i} title={a.title} metas={[`You said: ${a.text}${a.reasoning ? ` · Answer: ${a.reasoning}` : ''}`]} tag={a.status} tagCls={a.cls} />
            )) : <p style={{ margin: 0 }}>No appeals yet.</p>}
          </div>
        </div>
      </section>
    )
  }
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
          dispatch({ type: 'FILE_APPEAL', title: caseId || '7-day extension — Data Structures', text: t })
          setNote('Sent — the Dean reads it. The answer comes here and by mail.')
          setText('')
        }}>
          <Field label="Which decision?" htmlFor="appealCase">
            <select className="c-field" id="appealCase" value={caseId} onChange={(e) => setCaseId(e.target.value)}>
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
