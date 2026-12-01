import { useEffect, useState } from 'react'
import {
  HOME, INITIAL_AUDIT, INITIAL_COURSES, INITIAL_JOBS, OTHER_CASES,
  STAGES, STAGE_TEXT, centreAnswer, demoHash,
} from '../data'

// Working console prototype behind the login — synthetic demo data only,
// all state in-memory, nothing persisted, no backend, no API endpoints.
// Role-aware Home, Decisions (Case 1,205 stepper), Courses & Subjects,
// per-seat Jobs (Dean-only Remind), The Centre (answers from the record),
// SHA-256-style Audit Log (demoHash — NOT real SHA-256, see data.js).

const TABS = [
  ['home', 'Home'],
  ['decisions', 'Decisions'],
  ['courses', 'Courses & Subjects'],
  ['jobs', 'Jobs'],
  ['centre', 'The Centre'],
  ['audit', 'Audit Log'],
]

export default function Console({ role, onSignOut }) {
  const [tab, setTab] = useState('home')
  const [stageIdx, setStageIdx] = useState(0)
  const [courses, setCourses] = useState(INITIAL_COURSES)
  const [jobs] = useState(INITIAL_JOBS)
  const [reminded, setReminded] = useState({})
  const [auditEntries, setAuditEntries] = useState(INITIAL_AUDIT)
  const [auditFresh, setAuditFresh] = useState(false)
  const [courseCode, setCourseCode] = useState('')
  const [courseName, setCourseName] = useState('')
  const [courseNote, setCourseNote] = useState(false)
  const [centreInput, setCentreInput] = useState('')
  const [centreAnswerText, setCentreAnswerText] = useState('')

  const home = HOME[role]
  const canEditCourses = role !== 'Student'

  // Prototype behaviour: the newest audit entry slides in once, then the
  // highlight clears (the prototype reset its flag inside renderAudit).
  useEffect(() => {
    if (!auditFresh) return undefined
    const t = window.setTimeout(() => setAuditFresh(false), 600)
    return () => window.clearTimeout(t)
  }, [auditFresh])

  function addAudit(label, meta) {
    setAuditEntries((prev) => [...prev, { label, meta }])
    setAuditFresh(true)
  }

  function advanceStage() {
    if (stageIdx >= STAGES.length - 1) return
    const next = stageIdx + 1
    if (next === STAGES.length - 1) {
      addAudit('Case 1,205 sealed — COMMITTED (4 days granted per counter)', 'Decisions · just now')
    }
    setStageIdx(next)
  }

  function submitCourse(e) {
    e.preventDefault()
    const code = courseCode.trim().toUpperCase()
    const name = courseName.trim()
    if (!code || !name) return
    setCourses((prev) => [...prev, [code, name, `${role} seat`]])
    addAudit(`Course ${code} ${name} added by ${role}`, 'Courses · just now')
    setCourseNote(true)
    setCourseCode('')
    setCourseName('')
  }

  function askCentre() {
    const ans = centreAnswer(centreInput, role, stageIdx, courses, auditEntries.length)
    setCentreAnswerText(ans)
    addAudit(`Centre answered a question for the ${role} seat`, 'Centre · just now')
  }

  function renderAudit() {
    let prev = '0'.repeat(64)
    return auditEntries.map((en, i) => {
      const last = i === auditEntries.length - 1
      const h = demoHash(prev + en.label)
      const row = (
        <div key={i} className={`rowline${last && auditFresh ? ' audit-new' : ''}`}>
          <div className="grow">
            <b>#{i + 1} — {en.label}</b>
            <div className="meta">{en.meta}</div>
            <div className="hash">hash <b>{h.slice(0, 32)}<br />{h.slice(32)}</b><br />prev {prev.slice(0, 32)}<br />{prev.slice(32)}</div>
          </div>
          <span className={`tag${last ? ' green' : ''}`}>{last ? 'Chain head' : 'Sealed'}</span>
        </div>
      )
      prev = h
      return row
    })
  }

  return (
    <div className="console" id="consoleView">
      <div className="console-in">
        <div className="c-top">
          <span className="role-pill"><i aria-hidden="true" /><span>{role}</span></span>
          <span className="demo-tag">Prototype · demo data</span>
          <button className="c-signout" type="button" onClick={onSignOut}>Sign out</button>
        </div>
        <p className="kicker" style={{ marginTop: 14 }}>ZeroTape console</p>
        <h1>Welcome back.</h1>
        <p className="sub" style={{ marginBottom: 0 }}>Signed in as {role}. Here’s what needs you today.</p>

        <nav className="c-nav" aria-label="Console sections">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" className={`c-tab${tab === id ? ' sel' : ''}`} data-tab={id} onClick={() => setTab(id)}>{label}</button>
          ))}
        </nav>

        {tab === 'home' && (
          <section id="tab-home" className="tab-in">
            <div className="stat-grid">
              {home.stats.map(([v, label, tone]) => (
                <div className="stat" key={label}><b className={tone}>{v}</b><span>{label}</span></div>
              ))}
            </div>
            <div className="card"><h3>While you were away</h3><p>{home.brief}</p><p style={{ fontWeight: 700, color: 'var(--ink)' }}>{home.rec}</p></div>
            <div className="card"><h3>Needs you first</h3>
              {home.queue.map(([title, meta, tag]) => (
                <div className="rowline" key={title}><div className="grow"><b>{title}</b><div className="meta">{meta}</div></div><span className="tag warn">{tag}</span></div>
              ))}
            </div>
          </section>
        )}

        {tab === 'decisions' && (
          <section id="tab-decisions" className="tab-in">
            <div className="card">
              <span className="tag green">Case 1,205</span>
              <span className="tag warn">{STAGES[stageIdx] === 'Sealed' ? 'Committed' : STAGES[stageIdx]}</span>
              <h3 style={{ marginTop: 8 }}>7 extra days for Data Structures</h3>
              <p>A student proposes 7 extra days on the Data Structures assignment after a documented outage. The Mentor counters with the precedent from Case 1,180 — 4 days granted. Groq and Gemini sit as veto-only referees: they can block, never vote.</p>
              <div className="stepper" aria-label="Case 1,205 progress">
                {STAGES.map((s, i) => (
                  <div key={s} className={`step ${i < stageIdx ? 'done' : i === stageIdx ? 'now' : ''}`}>{s}<small>{i < stageIdx ? 'Done' : i === stageIdx ? 'Now' : 'Pending'}</small></div>
                ))}
              </div>
              <p key={stageIdx} className="stage-in" style={{ fontWeight: 600, color: 'var(--ink)' }}>{STAGE_TEXT[stageIdx]}</p>
              <div className="step-btns">
                <button type="button" className="step-btn ghost" disabled={stageIdx === 0} onClick={() => setStageIdx(stageIdx - 1)}>← Back a stage</button>
                <button type="button" className="step-btn" disabled={stageIdx === STAGES.length - 1} onClick={advanceStage}>{stageIdx === STAGES.length - 2 ? 'Seal the case →' : 'Next stage →'}</button>
              </div>
              {stageIdx === STAGES.length - 1 && (
                <div className="notice show" role="status">Sealed. Case 1,205 is committed and written to the audit log below — hash-chained, so any later edit would break the chain.</div>
              )}
            </div>
            <div className="card"><h3>Other open cases</h3>
              {OTHER_CASES.map((c) => (
                <div className="rowline" key={c.title}><div className="grow"><b>{c.title}</b><div className="meta">{c.meta}</div></div><span className={`tag ${c.tone}`}>{c.tag}</span></div>
              ))}
            </div>
          </section>
        )}

        {tab === 'courses' && (
          <section id="tab-courses" className="tab-in">
            <div className="card"><h3>Courses &amp; Subjects</h3><p>Codes are immutable once created. Students can view this list but can’t change it.</p>
              {courses.map(([code, name, seat]) => (
                <div className="rowline" key={code}><div className="grow"><b>{code} — {name}</b><div className="meta">{seat} · code immutable</div></div><span className="tag good">Live</span></div>
              ))}
            </div>
            {canEditCourses && (
              <div className="card"><h3>Add a course / subject</h3>
                <form onSubmit={submitCourse}><div className="form-grid">
                  <div><label className="flabel" htmlFor="courseCode">Code</label><input className="c-field" id="courseCode" placeholder="e.g. CS-204" required value={courseCode} onChange={(e) => setCourseCode(e.target.value)} /></div>
                  <div><label className="flabel" htmlFor="courseName">Name</label><input className="c-field" id="courseName" placeholder="e.g. Operating Systems" required value={courseName} onChange={(e) => setCourseName(e.target.value)} /></div>
                  <button type="submit" className="step-btn">Add</button>
                </div></form>
                {courseNote && <div className="notice show" role="status">Added. It’s in the list above and written to the audit log.</div>}
              </div>
            )}
          </section>
        )}

        {tab === 'jobs' && (
          <section id="tab-jobs" className="tab-in">
            <div className="card"><h3>Jobs — one list per seat</h3><p>Every seat gets its own jobs. <span>{role === 'Dean' ? 'As Dean you can nudge any seat with Remind.' : `You are signed in as ${role} — your seat’s jobs are marked. Only the Dean seat gets Remind.`}</span></p>
              {jobs.map(([seat, job, status], i) => {
                const mine = seat === role
                const canRemind = role === 'Dean' && status === 'Waiting'
                return (
                  <div className="rowline" key={seat}><div className="grow"><b>{seat}{mine ? ' (you)' : ''} — {job}</b><div className="meta">Seat job · per-seat list</div></div>
                    <span className={`tag ${status === 'Done' ? 'good' : status === 'Waiting' ? 'warn' : ''}`}>{status}</span>
                    {canRemind && (
                      <button type="button" className={`mini-btn${reminded[i] ? ' done' : ''}`} disabled={!!reminded[i]} onClick={() => { if (reminded[i]) return; setReminded((p) => ({ ...p, [i]: true })); addAudit(`Dean reminded the ${seat} seat`, 'Jobs · just now') }}>
                        {reminded[i] ? 'Reminded ✓' : 'Remind'}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </section>
        )}

        {tab === 'centre' && (
          <section id="tab-centre" className="tab-in">
            <div className="card"><h3>The Centre</h3><p>Ask anything about the record — deadlines, a case, who’s waiting on what. Answers come from the record, in this demo from the synthetic data on this page.</p>
              <label className="flabel" htmlFor="centreInput">Ask the Centre</label>
              <textarea className="c-field" id="centreInput" placeholder="e.g. What is waiting on me today?" value={centreInput} onChange={(e) => setCentreInput(e.target.value)} />
              <div className="step-btns"><button type="button" className="step-btn" onClick={askCentre}>Ask</button></div>
              {centreAnswerText && <div className="notice show" role="status" style={{ borderColor: 'var(--line)', color: 'var(--soft)' }}>{centreAnswerText}</div>}
            </div>
          </section>
        )}

        {tab === 'audit' && (
          <section id="tab-audit" className="tab-in">
            <div className="card"><h3>SHA-256 audit log</h3><p>Every sealed action is hash-chained: each entry carries the previous entry’s hash, so tampering breaks the chain. Hashes below are demo values generated in your browser for this prototype.</p><div id="auditList">{renderAudit()}</div></div>
          </section>
        )}
      </div>
    </div>
  )
}
