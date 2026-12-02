// Mentor / Teacher sections — one console for both seats (Mentor =
// Teacher: same access, same lists, same actions). The only thing that
// ever differs is the seat name in "Signed in as …".
// Check-work rule, always: similarity is shown split by method and is
// never a verdict. The only actions are suggest a short oral check or
// clear it — a person decides. Evidence is teacher-upload only:
// students never upload their own work here.
//
// LIVE (2026-12-02, all-live wiring): At-risk (GET /students/at-risk
// + POST /students/{id}/notes), Check work (GET /evidence/jobs +
// report + disposition + teacher upload), Short lessons (GET
// /misconceptions + lessons + draft + approve), Requests (GET
// /contracts + POST /contracts/{id}/decision), Suggest a rule (POST
// /rules/propose), Courses (GET /modules + POST /modules). Start a
// class stays demo: GET /cohorts has no contract row.

import React, { useState } from 'react'
import { UxIntro, Rowline, Notice, Glossary, Field } from './shared'
import { loadAtRisk, loadEvidence, loadEvidenceReport, uploadEvidenceLive, loadLessons, draftLessonLive, loadTeacherRequests } from '../learning'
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

export function AtRiskSection({ state, dispatch, role }) {
  const [note, setNote] = useState('')
  const live = state.atRiskLive
  if (live.status === 'live' || live.status === 'loading' || live.status === 'error') {
    return (
      <section id="tab-atrisk" style={{ marginTop: 22 }}>
        <UxIntro title="At-risk students">
          Who is falling behind, and why. <strong>Check in with one student today.</strong>
        </UxIntro>
        <div className="card">
          <h3>Needs help first</h3>
          <p>Short reasons only — no labels, just what changed.</p>
          <LiveState status={live.status} error={live.error} loadingText="Loading students who need help…" onRetry={() => loadAtRisk(dispatch, role.toLowerCase())} />
          {live.status === 'live' && live.students.length === 0 && (
            <p>No one is falling behind right now.</p>
          )}
          {live.status === 'live' && (
            <div>
              {live.students.map((s) => (
                <Rowline key={s.id} title={s.name} metas={[s.why]} tag={s.tag} tagCls={s.cls}>
                  {s.done
                    ? <span className="tag good">Done</span>
                    : <button type="button" className="mini-btn" disabled={live.actingId === s.id} onClick={() => { dispatch({ type: 'CHECK_IN', id: s.id, role }); setNote('Done — marked as checked in and saved in the record.') }}>{live.actingId === s.id ? 'Saving…' : 'I checked in'}</button>}
                </Rowline>
              ))}
            </div>
          )}
          <Notice text={note || live.error} />
        </div>
      </section>
    )
  }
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
  const [alias, setAlias] = useState('')
  const [kind, setKind] = useState('text')
  const [content, setContent] = useState('')
  const live = state.evidenceLive
  const report = live.report
  if (live.status === 'live' || live.status === 'loading' || live.status === 'error') {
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
          <LiveState status={live.status} error={live.error} loadingText="Loading work to check…" onRetry={() => loadEvidence(dispatch, role.toLowerCase())} />
          {live.status === 'live' && live.jobs.length === 0 && (
            <p>Nothing waiting — no work has been flagged for a check.</p>
          )}
          {live.status === 'live' && (
            <div>
              {live.jobs.map((w) => (
                <Rowline key={w.id} title={w.title} metas={[w.student, w.parts, w.note]} tag={w.status} tagCls={w.cls}>
                  {!w.acted && (
                    <button type="button" className="mini-btn" disabled={live.reportStatus === 'loading'} onClick={() => loadEvidenceReport(dispatch, role.toLowerCase(), w.id)}>Open the check</button>
                  )}
                </Rowline>
              ))}
            </div>
          )}
          <Notice text={note || live.error} />
        </div>
        {report && (
          <div className="card">
            <h3>What was found</h3>
            {live.reportStatus === 'loading' && <p>Opening the check…</p>}
            {live.reportStatus === 'live' && (
              <>
                <p>{report.next}</p>
                {report.pairs.length === 0 && <p>No pairs stood out in this check.</p>}
                <div>
                  {report.pairs.map((p, i) => (
                    <Rowline key={i} title={`${p.a} · ${p.b}`} metas={[`${p.kind} · ${p.scores}`, p.excerpt ? `Shared words: “${p.excerpt}”` : '']} tag={p.priority} tagCls="warn" />
                  ))}
                </div>
                {report.disclaimer && <p>{report.disclaimer}</p>}
                <div className="step-btns">
                  <button type="button" className="mini-btn" disabled={live.actingId === report.id} onClick={() => { dispatch({ type: 'ACT_ON_WORK', id: report.id, decision: 'viva', role }); setNote('Booked — short oral check suggested. You decide after the talk — this is not a verdict.') }}>Suggest a short oral check</button>
                  <button type="button" className="mini-btn" disabled={live.actingId === report.id} onClick={() => { dispatch({ type: 'ACT_ON_WORK', id: report.id, decision: 'clear', role }); setNote('Cleared — your call is saved in the record.') }}>Looks fine — clear it</button>
                  <button type="button" className="mini-btn" onClick={() => dispatch({ type: 'EVIDENCE_REPORT_CLOSED' })}>Close</button>
                </div>
              </>
            )}
          </div>
        )}
        <div className="card">
          <h3>Upload work for a check</h3>
          <p>Only teachers upload here. Paste one student's work — the check compares it with the rest of the class.</p>
          <form onSubmit={(e) => {
            e.preventDefault()
            const a = alias.trim()
            const c = content.trim()
            if (!a || !c) return
            uploadEvidenceLive(dispatch, a, kind, c, role)
            setNote('Uploaded — the check is running and will appear above.')
            setAlias('')
            setContent('')
          }}>
            <Field label="Student — as they appear in class" htmlFor="evAlias" help="A name or alias, not a student number.">
              <input className="c-field" id="evAlias" placeholder="e.g. Student C" required value={alias} onChange={(e) => setAlias(e.target.value)} />
            </Field>
            <div style={{ marginBottom: 12 }}>
              <label className="flabel" htmlFor="evKind">What kind of work?</label>
              <select className="c-field" id="evKind" value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="text">Written work</option>
                <option value="code">Code</option>
                <option value="notebook">Notebook</option>
              </select>
            </div>
            <Field label="The work itself" htmlFor="evContent" help="Paste the full text. Nothing is run, only compared.">
              <textarea className="c-field" id="evContent" rows={4} placeholder="Paste the student's work here…" required value={content} onChange={(e) => setContent(e.target.value)} />
            </Field>
            <button type="submit" className="step-btn" disabled={live.actingId !== null}>Upload for a check</button>
          </form>
          <Notice text={note} />
        </div>
      </section>
    )
  }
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
  const live = state.lessonsLive
  if (live.status === 'live' || live.status === 'loading' || live.status === 'error') {
    return (
      <section id="tab-lessons" style={{ marginTop: 22 }}>
        <UxIntro title="Short lessons">
          Where students keep getting it wrong. <strong>Approve a 5-minute lesson to send it.</strong>
        </UxIntro>
        <div className="card">
          <h3>Where they get stuck</h3>
          <p>Groups of students who got the same question wrong, biggest first. Ask for a draft lesson for any group.</p>
          <LiveState status={live.status} error={live.error} loadingText="Loading short lessons…" onRetry={() => loadLessons(dispatch, role.toLowerCase())} />
          {live.status === 'live' && live.clusters.length === 0 && (
            <p>No mix-ups standing out right now.</p>
          )}
          {live.status === 'live' && (
            <div>
              {live.clusters.map((c) => (
                <Rowline key={c.id} title={c.title} metas={[c.meta, c.question]} tag="Needs a lesson" tagCls="warn">
                  <button type="button" className="mini-btn" disabled={live.actingId === c.id} onClick={() => { draftLessonLive(dispatch, c.id, role.toLowerCase()); setNote('Drafting — the lesson will appear below when it is ready.') }}>{live.actingId === c.id ? 'Drafting…' : 'Draft a 5-minute lesson'}</button>
                </Rowline>
              ))}
            </div>
          )}
        </div>
        <div className="card">
          <h3>Ready for you</h3>
          <p>Each lesson fixes one mix-up. Nothing sends until you approve it.</p>
          {live.status === 'live' && live.lessons.length === 0 && (
            <p>No drafts yet — ask for one above.</p>
          )}
          {live.status === 'live' && (
            <div>
              {live.lessons.map((l) => (
                <Rowline key={l.id} title={l.title} metas={[l.who, l.body]} tag={l.status} tagCls={l.cls}>
                  {!l.sent && (
                    <>
                      <button type="button" className="mini-btn" disabled={live.actingId === l.id} onClick={() => { dispatch({ type: 'APPROVE_LESSON', id: l.id, role }); setNote(`Sent — “${l.title}” is with students now and saved in the record.`) }}>Approve &amp; send</button>
                      <button type="button" className="mini-btn" disabled={live.actingId === l.id} onClick={() => { dispatch({ type: 'REJECT_LESSON', id: l.id, role }); setNote(`Turned down — “${l.title}” will not go to students.`) }}>Turn down</button>
                    </>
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
  const live = state.teacherRequestsLive
  if (live.status === 'live' || live.status === 'loading' || live.status === 'error') {
    return (
      <section id="tab-trequests" style={{ marginTop: 22 }}>
        <UxIntro title="Requests">
          Student requests in your classes. <strong>Say yes, no, or send it up to the Dean.</strong>
        </UxIntro>
        <div className="card">
          <h3>Waiting for you</h3>
          <p>For each one: yes, no, or send it up.</p>
          <LiveState status={live.status} error={live.error} loadingText="Loading requests…" onRetry={() => loadTeacherRequests(dispatch, role.toLowerCase())} />
          {live.status === 'live' && live.requests.length === 0 && (
            <p>No requests waiting on you right now.</p>
          )}
          {live.status === 'live' && (
            <div>
              {live.requests.map((c) => (
                <Rowline
                  key={c.id} title={c.title}
                  metas={[`${c.meta} · `, <span className="ref" key="ref">Ref {c.id}</span>]}
                  tag={c.status} tagCls={c.cls}
                >
                  <button type="button" className="mini-btn" disabled={c.decided || live.decidingId === c.id} onClick={() => dispatch({ type: 'DECIDE_TEACHER_REQUEST', id: c.id, decision: 'approve', role })}>Approve — yes</button>
                  <button type="button" className="mini-btn" disabled={c.decided || live.decidingId === c.id} onClick={() => dispatch({ type: 'DECIDE_TEACHER_REQUEST', id: c.id, decision: 'reject', role })}>Reject — no</button>
                  <button type="button" className="mini-btn" disabled={c.decided || live.decidingId === c.id} onClick={() => dispatch({ type: 'DECIDE_TEACHER_REQUEST', id: c.id, decision: 'escalate', role })}>Send up</button>
                </Rowline>
              ))}
            </div>
          )}
          {live.status === 'live' && live.error && <Notice text={live.error} />}
        </div>
      </section>
    )
  }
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
  const [module, setModule] = useState('')
  const live = state.suggestLive
  const modules = state.modulesLive.rawModules || []
  const ownScope = scope === 'My classes only'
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
          dispatch({ type: 'SUGGEST_RULE', text: t, scope, module: ownScope ? module : '', role })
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
          {ownScope && modules.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <label className="flabel" htmlFor="suggestModule">Which course?</label>
              <select className="c-field" id="suggestModule" value={module} onChange={(e) => setModule(e.target.value)}>
                <option value="">Pick a course</option>
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>{m.id} — {m.name}</option>
                ))}
              </select>
            </div>
          )}
          <button type="submit" className="step-btn" disabled={live.sending}>{live.sending ? 'Sending…' : 'Send to the Dean'}</button>
        </form>
        <Notice text={live.note || live.error} />
      </div>
      <div className="card">
        <h3>Your suggestions</h3>
        <div>
          {state.suggestedRules.map((r, i) => (
            <Rowline key={i} title={r.text} metas={[`Covers: ${r.scope}${r.note ? ` · ${r.note}` : ''}`]} tag={r.status} tagCls={r.cls} />
          ))}
        </div>
      </div>
    </section>
  )
}

export function TeacherCoursesSection({ state, dispatch, role }) {
  const live = state.modulesLive
  const courses = live.status === 'live' ? live.courses : state.courses
  return (
    <section id="tab-tcourses" style={{ marginTop: 22 }}>
      <UxIntro title="Courses">
        Courses you teach. <strong>Codes can’t be changed — ask the Dean to add a new one.</strong>
      </UxIntro>
      <div className="card">
        <h3>Your courses</h3>
        <LiveState status={live.status} error={live.error} loadingText="Loading courses…" onRetry={() => loadModules(dispatch, role.toLowerCase())} />
        {live.status === 'live' && live.courses.length === 0 && (
          <p>No courses yet.</p>
        )}
        {(live.status === 'live' || live.status === 'demo') && (
          <div>
            {courses.map((c) => (
              <Rowline key={c[0]} title={`${c[0]} — ${c[1]}`} metas={[`${c[2]} · the code can’t be changed`]} tag="Live" tagCls="good" />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
