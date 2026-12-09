// Dean's Assistant sections — the Dean's office, organised. The
// digest is the day in short; proposals go to the Dean, who alone
// makes the final call. The Assistant never decides alone.
//
// LIVE (2026-12-02, all-live wiring): the digest reads the same live
// briefing the home page uses (GET /briefing); proposals are real
// contracts (POST /contracts, proposer "Assistant"; the list is GET
// /contracts filtered to the Assistant's own). Courses list live from
// GET /modules. "Send the digest to the Dean" has no endpoint and
// stays demo; adding a course is Dean / Teacher / Mentor only (the
// Assistant gets 403), so the add form is not shown when the list
// is live.

import React, { useState } from 'react'
import { UxIntro, Rowline, Notice, Field } from './shared'
import { CourseList, AddCourseForm } from './DeanSections'
import { loadBriefing } from '../briefing'
import { loadProposals } from '../propose'
import { loadModules } from '../modules'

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

export function DigestSection({ state, dispatch, role }) {
  const [note, setNote] = useState('')
  const live = state.briefingLive
  if (live.status === 'live' || live.status === 'loading' || live.status === 'error') {
    const lines = live.lines || []
    const pic = live.picture || { needs_you: 0, waiting: 0, done_today: 0 }
    return (
      <section id="tab-adigest" style={{ marginTop: 22 }}>
        <UxIntro title="Daily digest">
          The day in short, ready for the Dean. <strong>Check it, then send it.</strong>
        </UxIntro>
        <div className="card">
          <h3>Today, in short</h3>
          <LiveState status={live.status} error={live.error} loadingText="Loading today's digest…" onRetry={() => loadBriefing(dispatch, role.toLowerCase(), null, [])} />
          {live.status === 'live' && lines.length === 0 && (
            <p>Nothing has changed since you were last here.</p>
          )}
          {live.status === 'live' && (
            <div>
              {lines.map((line, i) => (
                <Rowline key={i} title={line} metas={[]} tag="In digest" tagCls="sky" />
              ))}
              <Rowline title={`${pic.needs_you} need the Dean · ${pic.waiting} waiting · ${pic.done_today} done today`} metas={[live.recommendation || '']} tag="In digest" tagCls="sky" />
            </div>
          )}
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

export function ProposeSection({ state, dispatch, role }) {
  const [kind, setKind] = useState('extension')
  const [title, setTitle] = useState('')
  const [studentId, setStudentId] = useState('')
  const [module, setModule] = useState('')
  const [days, setDays] = useState(7)
  const [tas, setTas] = useState(1)
  const [weeks, setWeeks] = useState(4)
  const [why, setWhy] = useState('')
  const live = state.proposeLive
  const modules = state.modulesLive.rawModules || []
  const students = state.atRiskLive.students || []
  const isLive = live.status === 'live' || live.status === 'loading' || live.status === 'error'
  const proposals = isLive ? live.proposals : state.proposals
  return (
    <section id="tab-apropose" style={{ marginTop: 22 }}>
      <UxIntro title="Propose a decision">
        You set it up — the Dean makes the final call. <strong>You never decide alone.</strong>
      </UxIntro>
      <div className="card">
        <h3>New proposal</h3>
        {isLive && (
          <p>Only two kinds can be set up honestly from the record: extra days for a student, or teaching assistants for a course. Anything else, write it in the digest for the Dean.</p>
        )}
        <form onSubmit={(e) => {
          e.preventDefault()
          const w = why.trim()
          if (!w) return
          if (isLive) {
            if (kind === 'extension' && (!studentId || !module)) return
            if (kind === 'tas' && !module) return
            dispatch({
              type: 'PROPOSE_DECISION',
              kind,
              studentId,
              module,
              days: Number(days) || 7,
              tas: Number(tas) || 1,
              weeks: Number(weeks) || 4,
              why: w,
            })
            setWhy('')
            return
          }
          const t = title.trim()
          if (!t) return
          dispatch({ type: 'PROPOSE_DECISION', title: t, why: w })
          setTitle('')
          setWhy('')
        }}>
          {isLive ? (
            <>
              <div style={{ marginBottom: 12 }}>
                <label className="flabel" htmlFor="proposeKind">What kind of proposal?</label>
                <select className="c-field" id="proposeKind" value={kind} onChange={(e) => setKind(e.target.value)}>
                  <option value="extension">Extra days for a student</option>
                  <option value="tas">Teaching assistants for a course</option>
                </select>
              </div>
              {kind === 'extension' && (
                <div style={{ marginBottom: 12 }}>
                  <label className="flabel" htmlFor="proposeStudent">Which student?</label>
                  <select className="c-field" id="proposeStudent" value={studentId} onChange={(e) => setStudentId(e.target.value)}>
                    <option value="">Pick a student</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div style={{ marginBottom: 12 }}>
                <label className="flabel" htmlFor="proposeModule">Which course?</label>
                <select className="c-field" id="proposeModule" value={module} onChange={(e) => setModule(e.target.value)}>
                  <option value="">Pick a course</option>
                  {modules.map((m) => (
                    <option key={m.id} value={m.id}>{m.id} — {m.name}</option>
                  ))}
                </select>
              </div>
              {kind === 'extension' ? (
                <Field label="How many extra days?" htmlFor="proposeDays">
                  <input className="c-field" id="proposeDays" type="number" min="1" max="30" value={days} onChange={(e) => setDays(e.target.value)} />
                </Field>
              ) : (
                <>
                  <Field label="How many teaching assistants?" htmlFor="proposeTas">
                    <input className="c-field" id="proposeTas" type="number" min="1" max="10" value={tas} onChange={(e) => setTas(e.target.value)} />
                  </Field>
                  <Field label="For how many weeks?" htmlFor="proposeWeeks">
                    <input className="c-field" id="proposeWeeks" type="number" min="1" max="12" value={weeks} onChange={(e) => setWeeks(e.target.value)} />
                  </Field>
                </>
              )}
            </>
          ) : (
            <Field label="What needs deciding?" htmlFor="proposeTitle" help="One line, in plain words.">
              <input className="c-field" id="proposeTitle" placeholder="e.g. Student asks for a lab re-sit" required value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
          )}
          <Field label="Why — in one line" htmlFor="proposeWhy">
            <input className="c-field" id="proposeWhy" placeholder="e.g. Voting closes today" required value={why} onChange={(e) => setWhy(e.target.value)} />
          </Field>
          <button type="submit" className="step-btn" disabled={live.sending}>{live.sending ? 'Sending…' : 'Send to the Dean'}</button>
        </form>
        <Notice text={live.note || live.error} />
      </div>
      <div className="card">
        <h3>Your proposals</h3>
        <LiveState status={live.status} error={live.error} loadingText="Loading your proposals…" onRetry={() => loadProposals(dispatch, role.toLowerCase())} />
        {isLive && live.status === 'live' && proposals.length === 0 && (
          <p>No proposals yet.</p>
        )}
        <div>
          {proposals.map((p, i) => (
            <Rowline key={i} title={p.title} metas={[`${p.why} · the Dean makes the final call`]} tag={p.status} tagCls={p.cls} />
          ))}
        </div>
      </div>
    </section>
  )
}

export function AssistantCoursesSection({ state, dispatch, role }) {
  const live = state.modulesLive
  const courses = live.status === 'live' ? live.courses : state.courses
  return (
    <section id="tab-acourses" style={{ marginTop: 22 }}>
      <UxIntro title="Courses">
        Courses and subjects, kept tidy. <strong>Add a course below to make it live.</strong>
      </UxIntro>
      <div className="card">
        <h3>Courses &amp; subjects</h3>
        <LiveState status={live.status} error={live.error} loadingText="Loading courses…" onRetry={() => loadModules(dispatch, role.toLowerCase())} />
        {live.status === 'live' && live.courses.length === 0 && (
          <p>No courses yet.</p>
        )}
        {(live.status === 'live' || live.status === 'demo') && <CourseList courses={courses} />}
      </div>
      {live.status === 'demo' ? (
        <div className="card">
          <h3>Add a course</h3>
          <AddCourseForm dispatch={dispatch} role={role} noteId="acourse" />
        </div>
      ) : live.status === 'live' ? (
        <div className="card">
          <h3>Add a course</h3>
          <p>Only the Dean, a Teacher or a Mentor can add a course — ask one of them, or write it in the digest for the Dean.</p>
        </div>
      ) : null}
    </section>
  )
}
