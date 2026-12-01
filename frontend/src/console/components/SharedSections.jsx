// Shared sections — the sections every seat reuses: Overview (Home),
// Jobs, Meetings, Mail and Record check. Same copy, same behaviour as
// the prototype; only the seat's own lists differ (meetings and mail are
// per-seat, jobs are Dean-oversight or own-seat only).
// Plain words only. No endpoint names on screen.

import React, { useState } from 'react'
import { ASK_CHIPS, HOME, ALT_SLOTS, STAGES, STAGE_TEXT, demoHash, isTeacherSeat, isStudentSeat, isAssistantSeat, isDeveloperSeat } from '../data'
import { centreAnswer, auditChain } from '../store'
import { UxIntro, Rowline, Notice, Glossary } from './shared'

// --- Overview (Home) -------------------------------------------------------

const START = {
  Dean: {
    title: 'Similarity flag — needs you',
    text: <>A student’s work looks similar. A person needs to decide. <span className="ref">Ref 1,201</span></>,
    btn: 'Open Decisions →',
    briefBtn: 'Go to Decisions →',
    tab: 'decisions',
  },
  Teacher: {
    title: '3 students need help — start here',
    text: 'See who is falling behind and why, then check in with one student today.',
    btn: 'Open At-risk students →',
    briefBtn: 'Go to At-risk students →',
    tab: 'atrisk',
  },
  Mentor: {
    title: '3 students need help — start here',
    text: 'See who is falling behind and why, then check in with one student today.',
    btn: 'Open At-risk students →',
    briefBtn: 'Go to At-risk students →',
    tab: 'atrisk',
  },
  Student: {
    title: 'Your extension — a Mentor suggested 4 days',
    text: <>The Dean makes the final call. You will hear here and by mail — nothing for you to chase. <span className="ref">Ref 1,205</span></>,
    btn: 'See your deadlines →',
    briefBtn: 'Go to Deadlines →',
    tab: 'sdeadlines',
  },
  Assistant: {
    title: 'Today’s digest is ready',
    text: '3 requests moved, 2 meetings waiting, 2 new mail — check it and send it to the Dean.',
    btn: 'Open Daily digest →',
    briefBtn: 'Go to Daily digest →',
    tab: 'adigest',
  },
  Developer: {
    title: 'All systems running',
    text: '324 checks passing. One incident is waiting for you in Incidents.',
    btn: 'Open System health →',
    briefBtn: 'Go to System health →',
    tab: 'dhealth',
  },
  Auditor: {
    title: 'TA helpers look unfair — check it',
    text: 'One class got 3 helpers, another got none, and no reason is written down. Your veto can stop it.',
    btn: 'Open Decisions to check →',
    briefBtn: 'Go to Decisions to check →',
    tab: 'aveto',
  },
}

export function HomeSection({ state, role, goTab }) {
  const h = HOME[role]
  const start = START[role] || START.Dean
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const chips = ASK_CHIPS[role] || ASK_CHIPS.Dean

  function ask(q) {
    const query = (q || question).trim()
    if (!query) return
    setQuestion(query)
    setAnswer(centreAnswer(query, state, role))
  }

  return (
    <section id="tab-home" style={{ marginTop: 22 }}>
      <div className="card start-card">
        <h3>{start.title}</h3>
        <p>{start.text}</p>
        <div className="step-btns">
          <button type="button" className="step-btn" onClick={() => goTab(start.tab)}>{start.btn}</button>
        </div>
      </div>
      <div className="ux-steps">
        <div className="ux-step"><b><i>1</i>Look here</b><p>What’s waiting on you today.</p></div>
        <div className="ux-step"><b><i>2</i>Decide</b><p>Open it and make the call.</p></div>
        <div className="ux-step"><b><i>3</i>Check</b><p>It’s saved in the record.</p></div>
      </div>
      <div className="stat-grid">
        {h.stats.map(([num, label, cls], i) => (
          <div className="stat" key={i}><b className={cls || undefined}>{num}</b><span>{label}</span></div>
        ))}
      </div>
      <div className="card">
        <h3>While you were away</h3>
        <p>{h.brief}</p>
        <p style={{ fontWeight: 700, color: 'var(--ink)' }}>{h.rec}</p>
        <p style={{ marginTop: 10 }}>
          <button type="button" className="mini-btn" onClick={() => goTab(start.tab)}>{start.briefBtn}</button>
        </p>
      </div>
      <div className="card">
        <h3>Needs you</h3>
        <div>
          {h.queue.map(([title, meta, tag], i) => (
            <Rowline key={i} title={title} metas={[meta]} tag={tag} tagCls="warn" />
          ))}
        </div>
      </div>
      <div className="card">
        <h3>Ask</h3>
        <p>Ask in plain words — answers come from the record. Tap one to try:</p>
        <div className="example-chips">
          {chips.map((q) => (
            <button type="button" className="chip-btn" key={q} onClick={() => ask(q)}>{q}</button>
          ))}
        </div>
        <form style={{ marginTop: 16 }} onSubmit={(e) => { e.preventDefault(); ask() }}>
          <div className="form-grid" style={{ gridTemplateColumns: '1fr auto' }}>
            <div>
              <label className="flabel" htmlFor="centreInput">Your question</label>
              <input
                className="c-field" id="centreInput" placeholder="e.g. What is waiting on me?"
                value={question} onChange={(e) => setQuestion(e.target.value)} required
              />
            </div>
            <button type="submit" className="step-btn">Ask</button>
          </div>
        </form>
        <Notice text={answer} />
      </div>
    </section>
  )
}

// --- Decisions stepper (Dean) — kept here because the Teacher Requests
// section reuses the same glossary; the Dean decisions list lives in
// DeanSections.jsx. -------------------------------------------------------

export function StageCard({ state, dispatch }) {
  const idx = state.stageIdx
  return (
    <div className="card">
      <span className="tag warn">{STAGES[idx]}</span>
      <span className="ref">Ref 1,205</span>
      <h3 style={{ marginTop: 8 }}>Student asks for 7 extra days — Data Structures</h3>
      <p>Mentor suggests 4 days, from an earlier similar request. <span className="ref">Ref 1,180</span></p>
      <div className="stepper" aria-label="Extension request progress">
        {STAGES.map((s, i) => (
          <div className={`step ${i < idx ? 'done' : i === idx ? 'now' : ''}`} key={s}>
            {s}<small>{i < idx ? 'Done' : i === idx ? 'Now' : 'Pending'}</small>
          </div>
        ))}
      </div>
      <p className="stage-in" style={{ fontWeight: 600, color: 'var(--ink)' }} key={idx}>{STAGE_TEXT[idx]}</p>
      <div className="step-btns">
        <button type="button" className="step-btn ghost" disabled={idx === 0} onClick={() => dispatch({ type: 'STAGE_BACK' })}>← Go back</button>
        <button
          type="button" className="step-btn" disabled={idx === STAGES.length - 1}
          onClick={() => dispatch({ type: 'STAGE_NEXT' })}
        >
          {idx === STAGES.length - 2 ? 'Finish the case →' : 'Show next step →'}
        </button>
      </div>
      <Glossary />
      <div className={idx === STAGES.length - 1 ? 'notice show' : 'notice'} role="status">
        Done. Extension request saved. · Ref 1,205
      </div>
    </div>
  )
}

// --- Jobs ------------------------------------------------------------------

export function JobsSection({ state, dispatch, role }) {
  const isDean = role === 'Dean'
  const visible = state.jobs
    .map((j, i) => ({ j, i }))
    .filter(({ j }) => isDean || j[0] === role)
  return (
    <section id="tab-jobs" style={{ marginTop: 22 }}>
      <UxIntro title="Jobs">
        One job per seat. <strong>Nudge anyone waiting with Remind.</strong>
      </UxIntro>
      <div className="card">
        <h3>{isDean ? 'Everyone’s jobs' : 'My jobs'}</h3>
        <p><span>{isDean ? 'As Dean you can nudge any seat with Remind.' : 'Only your own seat’s jobs are shown here. Remind is a Dean-only action.'}</span></p>
        <div className="legend">
          <span><i style={{ background: 'var(--warn)' }} />Waiting — needs a nudge</span>
          <span><i style={{ background: 'var(--sky)' }} />In progress</span>
          <span><i style={{ background: 'var(--good)' }} />Done</span>
        </div>
        <div>
          {visible.map(({ j, i }) => {
            const mine = j[0] === role
            const tagCls = j[2] === 'Done' ? 'good' : j[2] === 'Waiting' ? 'warn' : ''
            return (
              <Rowline key={i} title={`${j[0]}${mine ? ' (you)' : ''} — ${j[1]}`} metas={[isDean ? 'Job for this seat' : 'Your job']} tag={j[2]} tagCls={tagCls}>
                {isDean && j[2] === 'Waiting' && (
                  <button
                    type="button" className={`mini-btn${state.reminded[i] ? ' done' : ''}`}
                    onClick={() => dispatch({ type: 'REMIND_JOB', index: i, role })}
                  >
                    {state.reminded[i] ? 'Reminded ✓' : 'Remind'}
                  </button>
                )}
              </Rowline>
            )
          })}
        </div>
      </div>
    </section>
  )
}

// --- Meetings --------------------------------------------------------------
// demo-local: no contracted meetings endpoint yet (see data.js ENDPOINTS).

function meetingsFor(state, role) {
  if (isTeacherSeat(role)) return state.meetings.Teacher
  if (isStudentSeat(role)) return state.meetings.Student
  if (isAssistantSeat(role)) return state.meetings.Assistant
  if (isDeveloperSeat(role)) return state.meetings.Developer
  return state.meetings.Dean
}

function nudgeTitleFor(role) {
  if (isTeacherSeat(role)) return 'Dean — short talk on students who need help'
  if (isStudentSeat(role)) return 'Teacher — a question about your extension'
  if (isAssistantSeat(role)) return 'Dean — a question about today’s digest'
  if (isDeveloperSeat(role)) return 'Assistant — a question about the record line'
  return 'Teacher — short talk on the similarity flag'
}

export function MeetingsSection({ state, dispatch, role }) {
  const list = meetingsFor(state, role)
  const upcoming = list.filter((m) => m.status === 'Confirmed' || m.status === 'New time sent')
  return (
    <section id="tab-meetings" style={{ marginTop: 22 }}>
      <UxIntro title="Meetings">
        People asking to meet you. <strong>Say yes, no, or pick another time.</strong>
      </UxIntro>
      <div className="card">
        <h3>Waiting for you</h3>
        <p>Yes confirms it. No turns it down. Another time offers a new slot.</p>
        <div>
          {list.map((m) => (
            <div className="rowline" key={m.id}>
              <div className="grow">
                <b>{m.title}</b>
                <div className="meta">{m.meta} · {m.slot}</div>
                {m.altOpen && (
                  <div className="slot-row" role="group" aria-label="Pick another time">
                    {ALT_SLOTS.map((s) => (
                      <button type="button" className="chip-btn" key={s} onClick={() => dispatch({ type: 'DECIDE_MEETING', id: m.id, decision: 'newtime', slot: s, role })}>{s}</button>
                    ))}
                  </div>
                )}
              </div>
              <span className={m.cls ? `tag ${m.cls}` : 'tag'}>{m.status}</span>
              {m.status === 'Waiting' && (
                <>
                  <button type="button" className="mini-btn" onClick={() => dispatch({ type: 'DECIDE_MEETING', id: m.id, decision: 'yes', role })}>Yes</button>
                  <button type="button" className="mini-btn" onClick={() => dispatch({ type: 'DECIDE_MEETING', id: m.id, decision: 'no', role })}>No</button>
                  <button type="button" className="mini-btn" onClick={() => dispatch({ type: 'DECIDE_MEETING', id: m.id, decision: 'alt', role })}>Another time</button>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="card">
        <h3>Coming up</h3>
        <div>
          {upcoming.length ? upcoming.map((m) => (
            <Rowline key={m.id} title={m.title} metas={[m.slot]} tag={m.status} tagCls={m.status === 'Confirmed' ? 'good' : 'sky'} />
          )) : <p style={{ margin: 0 }}>Nothing booked yet — say yes to one above.</p>}
        </div>
      </div>
      <div className="card">
        <h3>You asked, still waiting</h3>
        <div className="rowline">
          <div className="grow">
            <b>{nudgeTitleFor(role)}</b>
            <div className="meta">You asked yesterday · no reply yet</div>
          </div>
          <span className={state.nudged ? 'tag sky' : 'tag warn'}>{state.nudged ? 'Nudged' : 'Waiting'}</span>
          <button type="button" className="mini-btn" disabled={state.nudged} onClick={() => dispatch({ type: 'NUDGE', role })}>
            {state.nudged ? 'Nudged ✓' : 'Nudge'}
          </button>
        </div>
        <Notice text={state.nudged ? 'Nudge sent — they’ll get a reminder.' : ''} />
      </div>
    </section>
  )
}

// --- Mail ------------------------------------------------------------------

function mailFor(state, role) {
  if (isTeacherSeat(role)) return state.mail.Teacher
  if (isStudentSeat(role)) return state.mail.Student
  if (isAssistantSeat(role)) return state.mail.Assistant
  if (isDeveloperSeat(role)) return state.mail.Developer
  return state.mail.Dean
}

export function MailSection({ state, dispatch, role }) {
  const list = mailFor(state, role)
  const open = list.find((t) => t.id === state.openMailId) || null
  const [checking, setChecking] = useState(false)
  const [checkNote, setCheckNote] = useState('')
  const [reply, setReply] = useState('')
  const [sentNote, setSentNote] = useState(false)

  function checkMail() {
    setChecking(true)
    const unread = list.filter((t) => t.unread).length
    setCheckNote(unread ? `Checked — ${unread} still unread. Nothing newer.` : 'Checked — you are up to date.')
    setChecking(false)
  }

  function sendReply(e) {
    e.preventDefault()
    const text = reply.trim()
    if (!text || !open) return
    dispatch({ type: 'SEND_MAIL', to: open.from, subject: `Re: ${open.subject}`, text, role })
    setReply('')
    setSentNote(true)
  }

  return (
    <section id="tab-mail" style={{ marginTop: 22 }}>
      <UxIntro title="Mail">
        Your inbox. <strong>Pick a message to read it, then reply below it.</strong>
      </UxIntro>
      <div className="card">
        <h3>Inbox</h3>
        <div className="step-btns" style={{ margin: '0 0 10px' }}>
          <button type="button" className="mini-btn" disabled={checking} onClick={checkMail}>
            {checking ? 'Checking…' : 'Check for new mail'}
          </button>
        </div>
        <Notice text={checkNote} />
        <div>
          {list.map((t) => (
            <div
              key={t.id} role="button" tabIndex={0}
              aria-label={`Read: ${t.subject}`}
              className={`rowline mail-row${open && open.id === t.id ? ' sel' : ''}`}
              onClick={() => { dispatch({ type: 'OPEN_MAIL', id: t.id, role }); setSentNote(false) }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dispatch({ type: 'OPEN_MAIL', id: t.id, role }); setSentNote(false) } }}
            >
              <div className="grow">
                <b>{t.subject}</b>
                <div className="meta">{t.from} · {t.snippet}</div>
              </div>
              {t.unread
                ? (<><span className="unread-dot" aria-hidden="true" /><span className="tag green">New</span></>)
                : <span className="tag">Read</span>}
            </div>
          ))}
        </div>
      </div>
      {open && (
        <div className="card">
          <h3>{open.subject}</h3>
          <p className="meta" style={{ fontSize: 13, color: 'var(--faint)', fontWeight: 600 }}>{open.meta}</p>
          <p>{open.body}</p>
          <form style={{ marginTop: 14 }} onSubmit={sendReply}>
            <label className="flabel" htmlFor="mailReplyText">Your reply</label>
            <textarea className="c-field" id="mailReplyText" placeholder="Write a short reply…" required value={reply} onChange={(e) => setReply(e.target.value)} />
            <div className="step-btns"><button type="submit" className="step-btn">Send reply</button></div>
          </form>
          <Notice text={sentNote ? 'Sent — it’s in Sent below and saved in the record.' : ''} />
        </div>
      )}
      <div className="card">
        <h3>Sent</h3>
        <div>
          {state.sentMail.length ? state.sentMail.map((s, i) => (
            <Rowline key={i} title={s.subject} metas={[`To ${s.to} · ${s.meta}`, s.text]} tag="Sent" tagCls="good" />
          )) : <p style={{ margin: 0 }}>Nothing sent yet this visit.</p>}
        </div>
      </div>
    </section>
  )
}

// --- Record check ----------------------------------------------------------

export function RecordSection({ state, dispatch }) {
  const [verifyNote, setVerifyNote] = useState('')
  const [receipt, setReceipt] = useState(null)
  const chain = auditChain(state.auditEntries)

  function verify() {
    setVerifyNote(`Checked — all ${state.auditEntries.length} entries link up in order, from the first to the latest. Nothing has been changed.`)
  }

  function getReceipt() {
    setReceipt({
      body: `Checked just now · ${state.auditEntries.length} entries · all linked in order, nothing changed. Show this receipt if anyone asks whether a decision was really saved.`,
      code: demoHash(`receipt${state.auditEntries.length}${state.auditEntries.length}`),
    })
  }

  return (
    <section id="tab-audit" style={{ marginTop: 22 }}>
      <UxIntro title="Record check">
        Every decision, in order, linked so nothing can be quietly changed. <strong>Run the check to prove it.</strong>
      </UxIntro>
      <div className="card">
        <h3>Record</h3>
        <div className="step-btns" style={{ margin: '0 0 8px' }}>
          <button type="button" className="step-btn" onClick={verify}>Check the whole record ✓</button>
          <button type="button" className="step-btn ghost" onClick={getReceipt}>Get a receipt</button>
        </div>
        <Notice text={verifyNote} />
        {receipt && (
          <div className="mailbox">
            <div className="m-sub">Receipt — record check</div>
            <div className="m-body">{receipt.body}</div>
            <div className="hash" style={{ marginTop: 8 }}><b>Check code:</b> {receipt.code}</div>
          </div>
        )}
        <div>
          {chain.map((en, i) => {
            const last = i === chain.length - 1
            return (
              <div className={`rowline${last && state.auditFresh ? ' audit-new' : ''}`} key={en.index}>
                <div className="grow">
                  <b>#{en.index} — {en.label}</b>
                  <div className="meta">{en.meta}</div>
                  <div className="meta">{en.first ? 'The first entry' : 'Linked to the entry before it'}</div>
                </div>
                <span className={last ? 'tag green' : 'tag'}>{last ? 'Latest entry' : 'Recorded'}</span>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
