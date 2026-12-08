import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Wrench, X } from 'lucide-react'
import { api, getRole, getStudentId } from '../api'
import { useApi } from '../hooks'
import { ReceiptModal } from '../components/ContractCard'
import DigestPanel from '../components/DigestPanel'
import FeedbackForm from '../components/FeedbackForm'
import Thread, { QuietLink, ZTTurn } from '../convo/Thread'
import {
  DirectiveAsk,
  EscalationAsk,
  EvidenceAsk,
  FeedbackAsk,
  LessonAsk,
  MeetAsk,
  ROLE_LABELS,
  RuleAsk,
} from '../convo/Asks'
import { authCall } from './AuthScreens'
import { useNav } from '../convo/nav'
import {
  capWord,
  countWords,
  didItem,
  greeting,
  jobHeadline,
  lessonDidItem,
  moduleAlertSentence,
  taskDidItem,
  understoodLine,
} from '../convo/sentences'
import { humanize, kindWord, plainAction, plainOutcome, storyEvents } from '../plain'
import {
  DecisionsAboutYouSection,
  LoadSection,
  WhatZeroTapeHoldsSection,
  daysLeft,
} from '../convo/StudentSections'
import { AskTurn } from '../convo/ShellBits'

// The role homes (beta.36 — the composition rebuild). beta.35
// shipped the approved glass mock's colours; the owner's live-test
// catch was that the homes did not match the mock's COMPOSITION.
// So the home is now the mock, element for element: the greeting
// with the person's first name and one plain day line under it;
// ONE status sentence in a glass panel with the lime dot, built
// from real counts in words (never a score); a plain "Needs you"
// heading over large cards — a bold headline, one plain line
// stating ZeroTape's move, ONE white pill button at the bottom
// right — at most three, the rest named in one line; then
// "What's happening", up to three one-line entries. No chat thread
// lives on the home any more: the conversation is its own view
// (Talk, below), reached from the shell's composer or a card, with
// Home as the way back — and everything the old home surfaced
// (every ask in full, the story, the finished work) lives there,
// in the Jobs and Decisions pages, or in the cards themselves.
// Every number and sentence traces to an API response; nothing is
// composed from anything else. Teacher and Mentor share one home,
// exactly (parity).

const SETTLED = ['COMMITTED', 'REJECTED']
const IN_FLIGHT = ['PROPOSED', 'OBJECTED', 'COUNTERED', 'VOTING', 'ESCALATED', 'ON_HOLD']

export default function Home() {
  const role = getRole()
  if (role === 'student') return <StudentHome view="home" />
  if (role === 'teacher' || role === 'mentor') return <TeacherHome role={role} view="home" />
  return <StaffHome role={role} view="home" />
}

// The conversation view: the full thread the home used to carry —
// every ask in full, the story, the finished work — inside the
// same glass shell. The shell's composer on the home sends its
// words here as the first message (the talk seed).
export function Talk() {
  const role = getRole()
  if (role === 'student') return <StudentHome view="talk" />
  if (role === 'teacher' || role === 'mentor') return <TeacherHome role={role} view="talk" />
  if (role === 'developer') return null
  return <StaffHome role={role} view="talk" />
}

// ---------- the home composition (the approved mock) ----------

// "Harpreet Kaur" → "Harpreet"; "Dr Priya Sadana" → "Priya". The
// greeting carries the person's own first name, from the briefing's
// identity — the record's name for the seat being viewed.
function firstNameOf(name) {
  if (!name) return ''
  const clean = String(name).replace(/^(Dr|Mr|Mrs|Ms|Prof)\.?\s+/i, '')
  return clean.trim().split(/\s+/)[0] || ''
}

// "Friday, 27 November" — the mock's day line opens with the date
// in words, comma and all.
function dayWords(d = new Date()) {
  const weekday = d.toLocaleDateString('en-GB', { weekday: 'long' })
  const month = d.toLocaleDateString('en-GB', { month: 'long' })
  return `${weekday}, ${d.getDate()} ${month}`
}

// "Monday 1 December" for a stored date (YYYY-MM-DD).
function dayMonth(iso) {
  if (!iso) return ''
  return new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

// The feed's left-hand word, bucketed from the real time.
function whenLabel(ts) {
  if (!ts) return 'This week'
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return 'This week'
  const startOf = (x) => {
    const y = new Date(x)
    y.setHours(0, 0, 0, 0)
    return y
  }
  const days = Math.round((startOf(new Date()) - startOf(d)) / 86400000)
  if (days <= 0) return d.getHours() < 12 ? 'This morning' : 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return 'This week'
  return 'Earlier'
}

function capSentence(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s
}

// One needs-you card, the mock's shape exactly: a bold headline,
// ONE line stating ZeroTape's move, ONE white pill button at
// the bottom right. After the person answers, the card stays in
// place as the acknowledgement — the house rule from the thread.
function NeedCard({ what, move, fail, action, answeredText }) {
  if (answeredText) {
    return (
      <article className="mock-glass home-card">
        <p className="need-what">{answeredText}</p>
      </article>
    )
  }
  return (
    <article className="mock-glass lift home-card">
      <p className="need-what">{what}</p>
      {move && <p className="need-move">{move}</p>}
      {fail && <p className="need-fail">{fail}</p>}
      {action && (
        <div className="need-row">
          <button
            type="button"
            className="need-btn sh-press"
            disabled={action.busy}
            onClick={action.onClick}
          >
            {action.label}
          </button>
        </div>
      )}
    </article>
  )
}

// The rest of the needs, named in one line with a way
// through — the mock's discipline: at most three cards on the
// home, and nothing hidden.
function MoreLine({ count }) {
  const { go } = useNav()
  if (!count) return null
  return (
    <p className="home-more">
      {capSentence(countWords(count))} more {count === 1 ? 'is' : 'are'} waiting under{' '}
      <button
        type="button"
        onClick={() => go({ name: 'tasks' })}
        className="font-semibold text-slate-200 underline decoration-slate-400/60 underline-offset-4 transition hover:text-slate-50"
      >
        Jobs
      </button>
      .
    </p>
  )
}

// The home composition: greeting with the name, the day line,
// then the seat's own DESK (beta.45 — the role's real first work:
// a teacher's classes, a mentor's class, the Assistant's office),
// the one status sentence, Needs you, What's happening. The Dean's
// home carries no desk — her approved composition is the reference
// the other seats are differentiated away from.
function HomeComposition({ name, daySentence, status, cards, ackCards, moreCount, feed, desk }) {
  const first = firstNameOf(name)
  return (
    <div className="mt-7">
      <section aria-label="Your day">
        <h1 className="home-h1">
          {greeting()}
          {first ? `, ${first}` : ''}.
        </h1>
        <p className="home-day">
          {dayWords()}. {daySentence}
        </p>
      </section>

      {desk}

      {status && (
        <section aria-label="The one thing to know" className="mock-glass mock-glass-deep home-status">
          <span className="zt-status-dot" aria-hidden="true" />
          <p className="home-status-text">{status}</p>
        </section>
      )}

      {(cards.length > 0 || ackCards.length > 0 || moreCount > 0) && (
        <section aria-label="Needs you" className="home-group">
          <h2 className="home-h2">Needs you</h2>
          <div className="flex flex-col gap-[14px]">
            {ackCards}
            {cards}
          </div>
          <MoreLine count={moreCount} />
        </section>
      )}

      {feed.length > 0 && (
        <section aria-label="What's happening" className="home-group">
          <h2 className="home-h2">What's happening</h2>
          <div className="mock-glass mock-glass-deep home-feed">
            {feed.map((l, i) => (
              <div key={i} className="feed-line">
                <span className="feed-when">{l.when}</span>
                <span>{l.text}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

// ---------- the desks (beta.45): each seat's first work ----------
// The visibility law shapes the payloads on the backend; the desks
// shape the home around the seat's real day. A teacher leads with
// her classes; a mentor leads with her class; the Dean's Assistant
// leads with the office. The Dean's home is the reference and
// carries no desk.

function courseStateWord(m) {
  const fr = m.fail_rate || 0
  const th = m.threshold ?? 0.2
  if (fr > th) return 'Needs attention'
  if (fr >= th * 0.85) return 'Being watched'
  return 'Keeping up'
}

function CourseRows({ modules, go }) {
  if (!modules?.length) return null
  return (
    <div className="mock-glass mock-glass-deep home-feed">
      {modules.map((m) => {
        const below = Math.round((m.fail_rate || 0) * (m.students || 0))
        return (
          <button
            key={m.id}
            type="button"
            onClick={() => go({ name: 'course', id: m.id })}
            className="feed-line w-full text-left transition hover:text-slate-50"
          >
            <span className="feed-when">{m.id}</span>
            <span>
              {m.name} — {countWords(below)} of {countWords(m.students || 0)} students under
              the pass mark. {courseStateWord(m)}.
            </span>
          </button>
        )
      })}
    </div>
  )
}

function TeacherDesk({ modules, atRisk, checkingJobs, evidenceOpen, go }) {
  const waitingMarks = (checkingJobs || []).reduce(
    (n, j) => n + Math.max(0, (j.summary?.submissions || 0) - (j.summary?.confirmed || 0)),
    0,
  )
  const belowNames = (atRisk || []).slice(0, 4)
  return (
    <>
      <section aria-label="Your classes" className="home-group">
        <h2 className="home-h2">Your classes</h2>
        <CourseRows modules={modules} go={go} />
      </section>
      <section aria-label="Check work" className="home-group">
        <h2 className="home-h2">Check work</h2>
        <div className="mock-glass mock-glass-deep home-feed">
          <div className="feed-line">
            <span className="feed-when">Waiting</span>
            <span>
              {waitingMarks > 0
                ? `${capSentence(countWords(waitingMarks))} mark${waitingMarks === 1 ? '' : 's'} waiting for your confirmation.`
                : 'No marks are waiting for your confirmation.'}
              {evidenceOpen > 0
                ? ` ${capSentence(countWords(evidenceOpen))} pair${evidenceOpen === 1 ? '' : 's'} of alike work to look at.`
                : ''}
            </span>
          </div>
          <div className="feed-line">
            <span className="feed-when">Open</span>
            <button
              type="button"
              onClick={() => go({ name: 'evidence' })}
              className="font-semibold text-slate-200 underline decoration-slate-400/60 underline-offset-4 transition hover:text-slate-50"
            >
              Open check work
            </button>
          </div>
        </div>
      </section>
      {belowNames.length > 0 && (
        <section aria-label="Below the line in your classes" className="home-group">
          <h2 className="home-h2">Below the line in your classes</h2>
          <div className="mock-glass mock-glass-deep home-feed">
            {belowNames.map((s) => (
              <div key={s.id} className="feed-line">
                <span className="feed-when">{s.alias}</span>
                <span>
                  {(s.modules || []).join(', ')} — a heavy week on the record. ZeroTape is
                  watching their deadlines.
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

function MentorDesk({ modules, myName, atRisk, deadlines, go }) {
  const taught = (modules || []).filter((m) => myName && m.teacher === myName)
  const rest = (modules || []).filter((m) => !taught.includes(m))
  const today = new Date().toLocaleDateString('en-CA')
  const seen = new Set()
  const upcoming = []
  for (const d of [...(deadlines || [])].sort((a, b) =>
    String(a.due_date).localeCompare(String(b.due_date)),
  )) {
    const k = `${d.module}|${d.title}|${d.due_date}`
    if (d.due_date >= today && !seen.has(k)) {
      seen.add(k)
      upcoming.push(d)
    }
  }
  const byDay = {}
  for (const d of upcoming) (byDay[d.due_date] = byDay[d.due_date] || []).push(d)
  const clash = Object.entries(byDay).find(([, v]) => v.length >= 2)
  const mentees = (atRisk || []).slice(0, 4)
  return (
    <>
      <section aria-label="Your class" className="home-group">
        <h2 className="home-h2">Your class</h2>
        <div className="mock-glass mock-glass-deep home-feed">
          {mentees.length > 0 ? (
            mentees.map((s) => (
              <div key={s.id} className="feed-line">
                <span className="feed-when">{s.alias}</span>
                <span>Needs a look — their week is heavy on the record.</span>
              </div>
            ))
          ) : (
            <div className="feed-line">
              <span className="feed-when">Mentees</span>
              <span>No one in your class is flagged on the record right now.</span>
            </div>
          )}
          {upcoming.slice(0, 3).map((d, i) => (
            <div key={i} className="feed-line">
              <span className="feed-when">{dayMonth(d.due_date)}</span>
              <span>
                “{d.title}” ({d.module}) — your class has this coming.
              </span>
            </div>
          ))}
          {clash && (
            <div className="feed-line">
              <span className="feed-when">Same day</span>
              <span>
                {capSentence(countWords(clash[1].length))} deadlines land on{' '}
                {dayMonth(clash[0])} for your class — worth a word with the teachers.
              </span>
            </div>
          )}
        </div>
      </section>
      {taught.length > 0 && (
        <section aria-label="Courses you teach" className="home-group">
          <h2 className="home-h2">Courses you teach</h2>
          <CourseRows modules={taught} go={go} />
        </section>
      )}
      {rest.length > 0 && (
        <section aria-label="Your class's other courses" className="home-group">
          <h2 className="home-h2">Your class&rsquo;s other courses</h2>
          <CourseRows modules={rest} go={go} />
        </section>
      )}
    </>
  )
}

function AssistantDesk({ tasks, meetsWaiting, deadlines }) {
  const open = (tasks || []).filter((t) => !['Done', 'Cancelled'].includes(t.status))
  const week = (deadlines || []).filter((d) => {
    const x = daysLeft(d.due_date)
    return x >= 0 && x <= 7
  })
  return (
    <section aria-label="Your office" className="home-group">
      <h2 className="home-h2">Your office</h2>
      <div className="mock-glass mock-glass-deep home-feed">
        <div className="feed-line">
          <span className="feed-when">Office work</span>
          <span>
            {open.length > 0
              ? `${capSentence(countWords(open.length))} piece${open.length === 1 ? '' : 's'} of office work open — first: “${open[0].title}”.`
              : 'No office work is open right now.'}
          </span>
        </div>
        <div className="feed-line">
          <span className="feed-when">Meetings</span>
          <span>
            {meetsWaiting > 0
              ? `${capSentence(countWords(meetsWaiting))} meeting${meetsWaiting === 1 ? '' : 's'} waiting to be arranged or answered.`
              : 'No meetings are waiting on the office.'}
          </span>
        </div>
        <div className="feed-line">
          <span className="feed-when">This week</span>
          <span>
            {week.length > 0
              ? `${capSentence(countWords(week.length))} deadlines land across the department in the next seven days — the letters and reminders ride on them.`
              : 'No deadlines land across the department in the next seven days.'}
          </span>
        </div>
      </div>
    </section>
  )
}

// Card answers on the home: the primary action runs inline (the
// same endpoint, the same payload, the same acknowledgement words
// as the full ask in the conversation), and the answered card
// stays as the acknowledgement. Every other answer the full ask
// offers — say no, another time, edit first — lives one tap away
// in the conversation view, where the full ask stands.
function useCardAnswers() {
  const [acks, setAcks] = useState([])
  const [busyKey, setBusyKey] = useState('')
  const [fails, setFails] = useState({})
  const run = useCallback(async (key, fn, ack, refresh) => {
    setBusyKey(key)
    setFails((f) => ({ ...f, [key]: null }))
    try {
      const res = await fn()
      const text = typeof ack === 'function' ? ack(res) : ack
      setAcks((a) => [...a.filter((x) => x.key !== key), { key, text }])
      refresh?.()
    } catch (e) {
      setFails((f) => ({ ...f, [key]: e.message }))
    } finally {
      setBusyKey('')
    }
  }, [])
  const ackCards = acks.map((a) => <NeedCard key={a.key} answeredText={a.text} />)
  return { acks, busyKey, fails, run, ackCards }
}

// The day line's one plain sentence (staff and teacher/mentor
// seats), from the real record: a system problem is said out loud;
// needs are counted; otherwise the next real fact, or the
// briefing's picture — never an easy claim before the record has
// been read.
function daySentenceFor({ needs, incidents, loading, fact, picture }) {
  const open = (incidents || []).filter((i) => i.status !== 'resolved')
  if (loading) return 'Let me look at everything.'
  if (open.length > 0) {
    const message = String(open[0].message || 'something is wrong')
    return `There is a system problem: ${capSentence(message)} ZeroTape is on it.`
  }
  if (needs > 0) {
    return `${capWord(needs)} thing${needs === 1 ? ' needs' : 's need'} your word. The rest is being looked after.`
  }
  if (fact) return `Everything is on track — ${fact}.`
  if (picture) {
    const w = picture.waiting || 0
    const d = picture.done_today || 0
    return `${capWord(d)} finished today, and ${countWords(w)} thing${w === 1 ? ' is' : 's are'} waiting on other people.`
  }
  return 'The day is clear so far.'
}

// The status sentence for a staff seat, from the module record:
// the course furthest below the line, its students under the pass
// mark counted in words out of the class size — never the score.
// /modules arrives ordered by fail rate, worst first.
function moduleStatusSentence(m) {
  if (!m) return null
  const below = Math.round((m.fail_rate || 0) * (m.students || 0))
  const line = `${countWords(below)} of ${countWords(m.students || 0)} students are under the pass mark.`
  return m.alert
    ? `${m.name} is below the line — ${line}`
    : `${m.name} is the closest to the line — ${line}`
}

// ---------- shared card builders ----------

// A paused case (the Dean's directive): the card carries the
// approve; the no and the Dean's own words stand in the full ask.
function directiveCard(d, role, cards, refresh) {
  const named = d.needs_approval_from === role
  const who =
    d.needs_approval_from === 'assistant'
      ? "the Dean's Assistant"
      : d.needs_approval_from === 'mentor'
        ? 'the mentor'
        : 'the teacher'
  const key = `dir-${d.id}`
  return {
    key,
    what: d.case
      ? `${plainAction({ action: d.case.action, params: d.case.params })} — paused by the Dean.`
      : 'One decision — paused by the Dean.',
    move: named
      ? 'The Dean directed that you look at this one case again. Your answer is for this case only, and it is written into the record.'
      : `It is waiting for ${who} — or you can answer here. Your answer is for this one case only.`,
    action: {
      label: 'Approve for this case',
      busy: cards.busyKey === key,
      onClick: () =>
        cards.run(
          key,
          () => api.post(`/directives/${d.id}/answer`, { approve: true, by: ROLE_LABELS[role] || role }),
          'Done — recorded. You approved this case, so the decision rests as it was decided.',
          refresh,
        ),
    },
    fail: cards.fails[key],
  }
}

// A meeting ask: the card carries the yes (at the new time, when a
// counter-offer came back); another time and the no stand in the
// full ask in the conversation.
function meetCard(m, cards, refresh) {
  const isTarget = m.side === 'target'
  const other = isTarget ? m.requester_name : m.target_name
  const kind = m.virtual ? 'a virtual meeting' : 'a meeting'
  const countered = m.status === 'COUNTERED'
  const key = `meet-${m.id}-${m.status}`
  return {
    key,
    what: countered
      ? `${other} offered ${m.when_label} instead — your call.`
      : `${other} would like ${kind} ${m.when_label}${m.module ? ` — ${m.module}` : ''}.`,
    move:
      m.clash_note ||
      (countered
        ? 'ZeroTape carried their offer back to you. If you say yes, the meeting is booked at the new time.'
        : 'ZeroTape carried this ask to you. If you say yes, the meeting is booked for you both.'),
    action: {
      label: countered ? 'Book it at the new time' : 'Yes — book it',
      busy: cards.busyKey === key,
      onClick: () =>
        cards.run(
          key,
          () => api.post(`/meets/${m.id}/answer`, { action: 'accept', words: '' }),
          (done) =>
            `Done — recorded. The meeting is booked for ${done.when_label}. ${other} can see it too.`,
          refresh,
        ),
    },
    fail: cards.fails[key],
  }
}

// A sign-in claim waiting for this person's word (beta.34's claim
// flow): the card carries the yes, which sends the key to the
// claimant's own email; the no, with its reason, stands in the
// full surface on the Jobs page. Silent when sign-in is off.
const PART_WORDS = {
  student: 'Student',
  teacher: 'Teacher',
  mentor: 'Mentor',
  assistant: "Dean's Assistant",
  dean: 'Dean',
  developer: 'Developer',
}

function useClaims(active) {
  const [claims, setClaims] = useState([])
  const load = useCallback(async () => {
    try {
      const status = await authCall('/auth/status')
      if (status.auth !== 'on') return
      const out = await authCall('/auth/claims/waiting')
      setClaims(out.claims || [])
    } catch {
      // Sign-in off or unreachable — no claims surface, by design.
    }
  }, [])
  useEffect(() => {
    if (active) load()
  }, [active, load])
  return { claims, reload: load }
}

function claimCard(c, cards, reload) {
  const key = `claim-${c.id}`
  return {
    key,
    what:
      `${c.claimant_name} asks to be a ${PART_WORDS[c.claimed_role] || c.claimed_role}` +
      `${c.class_name ? ` in ${c.class_name}` : ''}${c.department_name ? ` in ${c.department_name}` : ''}.`,
    move: 'Their name could not be matched to the record on its own, so the word is yours. Saying yes sends their key to their email.',
    action: {
      label: 'Yes, send their key',
      busy: cards.busyKey === key,
      onClick: () =>
        cards.run(
          key,
          () => authCall(`/auth/claims/${c.id}/approve`, { method: 'POST', body: {} }),
          'Done — recorded. Their key has been sent to their email.',
          reload,
        ),
    },
    fail: cards.fails[key],
  }
}

// A spontaneous check-in that proposes real work: the card carries
// ZeroTape's move, and its button opens the conversation with the
// proposal sent — the Centre's confirm flow takes it from there,
// exactly as the check-in turn always worked.
function checkinCard(c, startTalk) {
  return {
    key: `checkin-${c.key}`,
    what: c.say,
    move: c.move || null,
    action: { label: 'Set it up', onClick: () => startTalk(c.send) },
  }
}

// The What's happening feed for the staff seats: the record's
// latest moves and the finished work, newest first, with the
// meeting callbacks filling any room left — one line each.
function didFeedText(it) {
  const t = String(it.text || '').replace(/^I /, '')
  return capSentence(t)
}

function staffFeed({ telemetry, did, notices, briefingLines }) {
  const timed = []
  for (const it of [...storyEvents(telemetry)].reverse().slice(0, 2)) {
    timed.push({
      ts: it.ts || '',
      when: whenLabel(it.ts),
      text:
        it.kind === 'provider_busy' ? it.text : `${kindWord(it.kind)}. ${it.text}`,
    })
  }
  for (const d of (did || []).slice(0, 2)) {
    timed.push({ ts: d.at || '', when: whenLabel(d.at), text: didFeedText(d) })
  }
  timed.sort((a, b) => String(b.ts).localeCompare(String(a.ts)))
  const lines = timed.slice(0, 3)
  for (const n of notices || []) {
    if (lines.length >= 3) break
    lines.push({ when: 'Meetings', text: n.text })
  }
  if (lines.length === 0) {
    for (const text of (briefingLines || []).slice(0, 3)) lines.push({ when: 'This week', text })
  } else {
    // beta.38: briefing event lines (a reminder from the Dean, a
    // job that has waited too long) fill any room left in the feed —
    // a reminder has to reach the holder's home even on a busy day.
    // The briefing's header line ("Since you were last here…")
    // belongs to the briefing turn, not to this feed.
    for (const text of briefingLines || []) {
      if (lines.length >= 3) break
      if (String(text).startsWith('Since you were last here')) continue
      lines.push({ when: 'This week', text })
    }
  }
  return lines
}

// ---------- shared pieces (the conversation view) ----------

// "Earlier today" — one-line finished work, drawn the iOS way: a
// small-caps section label over one grouped card, a green check in
// front of each job (rose where the job was a turn-down), the
// receipt one tap away at the row's end. It lives at the foot of
// the conversation view now (beta.36) — the home's finished work
// shows as What's happening lines instead.
function DidList({ items, onReceipt }) {
  const { go } = useNav()
  const shown = items.slice(0, 3)
  return (
    <section aria-label="What ZeroTape did">
      <h2 className="mb-[7px] ml-5 text-[13px] font-semibold uppercase tracking-[0.035em] text-slate-500">
        Earlier today
      </h2>
      {items.length === 0 ? (
        <p className="px-5 text-[14.5px] leading-relaxed text-slate-400">Nothing finished yet.</p>
      ) : (
        <div className="ios-shadow overflow-hidden rounded-[14px] border border-line bg-panel">
          {shown.map((it, i) => {
            // The shell's voice drops the leading "I" ("Gave Asha five
            // more days…"); the sentence underneath is unchanged.
            const text = it.text.replace(/^I /, '')
            return (
              <div
                key={it.key}
                className={`sh-rise flex items-center gap-3 px-[14px] py-[11px] ${i > 0 ? 'border-t border-line' : ''}`}
                style={{ '--d': `${0.05 + i * 0.06}s` }}
              >
                <span
                  className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full text-white ${it.tone === 'rose' ? 'bg-zt-rose' : it.tone === 'amber' ? 'bg-amber-500' : 'bg-zt-teal'}`}
                  aria-hidden="true"
                >
                  {it.tone === 'amber' ? (
                    <Wrench size={11} strokeWidth={2.6} />
                  ) : (
                    <Check size={12} strokeWidth={3.2} />
                  )}
                </span>
                <p className="min-w-0 max-w-[620px] flex-1 text-[14.5px] leading-[1.45] text-slate-200">
                  {text.charAt(0).toUpperCase() + text.slice(1)}
                </p>
                {it.contractId && (
                  <span className="shrink-0">
                    <QuietLink onClick={() => onReceipt(it.contractId)}>Receipt</QuietLink>
                  </span>
                )}
              </div>
            )
          })}
          {items.length > shown.length && (
            <div className="flex items-center gap-3 border-t border-line px-[14px] py-[11px]">
              <p className="flex-1 text-[14.5px] text-slate-400">
                …and {items.length - shown.length} more.
              </p>
              <QuietLink onClick={() => go({ name: 'decisions' })}>See them all</QuietLink>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

// The closing line of the needs-you run in the conversation. When
// nothing needs the person, it says the WHOLE picture in one line
// (fixing pass, Scope C) — needs / waiting / done, counts from the
// real record (the briefing's picture), never a bare all-clear.
function ClosingTurn({ needs, picture }) {
  let text
  if (needs > 0) {
    text = 'Everything else is being looked after.'
  } else if (picture) {
    const w = picture.waiting || 0
    const d = picture.done_today || 0
    text =
      `Nothing needs you. ${w} thing${w === 1 ? ' is' : 's are'} waiting on other people. ` +
      `${d} finished today.`
  } else {
    text = 'That is all for now — I will write when something needs you.'
  }
  return (
    <ZTTurn>
      <p className="text-[15.5px] leading-[1.55] text-slate-300">{text}</p>
    </ZTTurn>
  )
}

// A spontaneous check-in (fixing pass): ZeroTape opens the
// conversation itself when the person's routine + the record say a
// moment matters. It always pairs the moment with ZeroTape's move;
// a proposal that gives work to a person carries a chip that sends
// the exact sentence into the thread, where the Centre's confirm
// flow takes it — nothing is assigned before the yes.
function CheckinTurn({ checkin, sendRef }) {
  return (
    <ZTTurn arrive>
      <p>{checkin.say}</p>
      {checkin.move && <p className="mt-1">{checkin.move}</p>}
      {checkin.send && (
        <p className="mt-2.5">
          <button
            type="button"
            onClick={() => sendRef?.current?.(checkin.send)}
            className="rounded-full bg-zt-teal px-3.5 py-1.5 text-[13px] font-semibold text-white transition hover:brightness-110"
          >
            Set it up
          </button>
        </p>
      )}
    </ZTTurn>
  )
}

// The Centre's thread context (beta.23): the things visible in this
// home, with their ids, so words like "the paused case", "it" and
// "the student" resolve to the thing on the screen. The server adds
// its own candidates from the record — this is a head start, never
// the only source, and it carries no power by itself: every order is
// re-authorised and re-checked server-side.
function contractCtx(c) {
  const p = c?.params || {}
  return {
    kind: 'contract', id: c.contract_id, label: c.plain?.title || plainAction(c),
    student: p.student || null, module: p.module || null,
    days: p.days ?? null, status: c.status, action: c.action,
  }
}
function directiveCtx(d) {
  const p = d.case?.params || {}
  return {
    kind: 'directive', id: d.id,
    label: d.case ? plainAction(d.case) : 'A paused case',
    student: p.student || null, module: p.module || null, days: p.days ?? null,
    needs_approval_from: d.needs_approval_from, direction: d.direction,
    status: 'open',
  }
}
function deadlineCtx(d) {
  return {
    kind: 'deadline', id: d.id,
    label: `${d.title} for ${d.student_id} in ${d.module}`,
    title: d.title, student: d.student_id, module: d.module, due_date: d.due_date,
  }
}
function taskCtx(t) {
  return { kind: 'task', id: t.id, label: t.title, title: t.title, status: t.status, owner_role: t.owner_role }
}

// An answered ask stays in the thread of the page as ZeroTape's
// acknowledgement, even after the lists refresh and the item leaves.
function AnsweredTurn({ text }) {
  return (
    <ZTTurn arrive>
      <p className="font-medium text-zt-teal">{text}</p>
    </ZTTurn>
  )
}

function useAnswered() {
  const [answered, setAnswered] = useState({})
  const mark = (key) => (text) => setAnswered((a) => ({ ...a, [key]: text }))
  return [answered, mark]
}

// Meets (beta.30): the asks that need this person's answer — an
// incoming meeting ask, or a counter-offer come back — and the
// callback: when the other side of one of their meets moves, this
// home hears it, once per state change, never as repeated spam.
// The once-only memory is local (which notices this home has
// already shown); the notices themselves are derived from meet
// state on the server, so they can never disagree with the record.
function meetAsksOf(data) {
  if (!data) return []
  const inc = (data.incoming || []).filter((m) => m.needs_my_answer)
  const out = (data.outgoing || []).filter((m) => m.needs_my_answer)
  return [...inc, ...out]
}

function useMeetNoticeTurns(meetsQ, role) {
  const [seenBefore] = useState(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(`zt-meet-seen-${role}`) || '[]'))
    } catch {
      return new Set()
    }
  })
  const notices = meetsQ.data?.notices || []
  useEffect(() => {
    if (!meetsQ.data) return
    try {
      const prev = JSON.parse(localStorage.getItem(`zt-meet-seen-${role}`) || '[]')
      const all = [...new Set([...prev, ...notices.map((n) => n.key)])]
      localStorage.setItem(`zt-meet-seen-${role}`, JSON.stringify(all))
    } catch {
      /* storage unavailable — notices show again next time */
    }
  }, [meetsQ.data, notices, role])
  const fresh = notices.filter((n) => !seenBefore.has(n.key))
  return {
    notices: fresh,
    turns: fresh.map((n) => (
      <ZTTurn key={`notice-${n.key}`} arrive>
        <p>{n.text}</p>
      </ZTTurn>
    )),
  }
}

// The while-you-were-away briefing (the brain reference,
// 2026-11-14): what moved in the record since this home last showed
// it, in numbers, with at most one recommendation line under it.
// The once-only memory is the meet notices' own shape: the newest
// point shown is kept locally and sent back as `since`; the
// briefing itself is composed on the server from recorded state
// changes alone, so it can never claim work the record does not
// show. Nothing changed means no turn at all. beta.36: the hook
// also hands back the raw material the home composition is built
// from — the seat's identity (the greeting's name), the composed
// lines, and the check-ins as data (the home turns the ones that
// propose work into cards; the conversation keeps the turns).
function useBriefingTurns(role, active = true, sendRef = null) {
  const [since] = useState(() => {
    try {
      return localStorage.getItem(`zt-briefing-seen-${role}`) || ''
    } catch {
      return ''
    }
  })
  // Check-ins are once per occasion: the keys this home has already
  // shown ride with the request, and the server leaves them out.
  const [seenCheckins] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(`zt-checkin-seen-${role}`) || '[]')
    } catch {
      return []
    }
  })
  const params = new URLSearchParams()
  if (since) params.set('since', since)
  if (seenCheckins.length) params.set('seen', seenCheckins.join(','))
  const qs = params.toString()
  const briefingQ = useApi(active ? `/briefing${qs ? `?${qs}` : ''}` : null)
  const data = briefingQ.data
  useEffect(() => {
    if (!data?.newest) return
    try {
      localStorage.setItem(`zt-briefing-seen-${role}`, data.newest)
    } catch {
      /* storage unavailable — the briefing shows again */
    }
  }, [data, role])
  useEffect(() => {
    const keys = (data?.checkins || []).map((c) => c.key)
    if (!keys.length) return
    try {
      const prev = JSON.parse(localStorage.getItem(`zt-checkin-seen-${role}`) || '[]')
      localStorage.setItem(
        `zt-checkin-seen-${role}`,
        JSON.stringify([...new Set([...prev, ...keys])].slice(-60)),
      )
    } catch {
      /* storage unavailable — check-ins show again */
    }
  }, [data, role])
  const checkinTurns = (data?.checkins || []).map((c) => (
    <CheckinTurn key={`checkin-${c.key}`} checkin={c} sendRef={sendRef} />
  ))
  const base = {
    checkins: checkinTurns,
    checkinsData: data?.checkins || [],
    picture: data?.picture || null,
    ownModules: data?.own_modules || null,
    identity: data?.identity || null,
    lines: data?.lines || [],
  }
  if (!data || !(data.events || []).length) {
    return { ...base, turns: [] }
  }
  return {
    ...base,
    turns: [
      <ZTTurn key="briefing" arrive>
        {(data.lines || []).map((line, i) => (
          <p key={i}>{line}</p>
        ))}
        {data.recommendation && <p className="font-medium">{data.recommendation}</p>}
      </ZTTurn>,
    ],
  }
}

function MeetAsks({ asks, answered, mark, refresh }) {
  // An answered meet ask leaves the needs list at once (it is no
  // longer waiting) — but the house rule stands: the ask stays in
  // place as ZeroTape's acknowledgement. The ones answered in this
  // sitting are kept here, under the asks still waiting.
  const [justAnswered, setJustAnswered] = useState([])
  const liveKeys = new Set(asks.map((m) => `meet-${m.id}-${m.status}`))
  return (
    <>
      {asks.map((m) => {
        const key = `meet-${m.id}-${m.status}`
        return answered[key] ? (
          <AnsweredTurn key={key} text={answered[key]} />
        ) : (
          <MeetAsk
            key={key}
            meet={m}
            onAnswered={(text) => {
              mark(key)(text)
              setJustAnswered((j) => [
                ...j.filter((x) => x.key !== key),
                { key, text },
              ])
              refresh()
            }}
          />
        )
      })}
      {justAnswered
        .filter((j) => !liveKeys.has(j.key))
        .map((j) => (
          <AnsweredTurn key={j.key} text={j.text} />
        ))}
    </>
  )
}

// Turns that report what is happening: failing courses, the record's
// latest moves, and anything still being worked on. Shared by the
// staff conversation views; every line comes from a real response.
function storyTurns({ modules, telemetry, contracts, go }) {
  const turns = []
  const alerts = (modules || []).filter((m) => m.alert)
  if (alerts.length > 0) {
    turns.push(
      <ZTTurn key="alerts">
        {alerts.map((m) => {
          // ZeroTape's move, from the record (problem-solver rule):
          // the latest case for this course and where it stands —
          // or, when no case is open, exactly where one starts.
          const mine = (contracts || [])
            .filter((c) => c.params?.module === m.id)
            .slice(-1)[0]
          const move = mine
            ? ` My move: the case for this course — ${(() => { const t = mine.plain?.title || plainAction(mine); return t.charAt(0).toLowerCase() + t.slice(1) })()} — is ${plainOutcome(mine)}, and it is on the Decisions page.`
            : ' My move: I am watching it, and the course page holds the students and the help that can be set in motion.'
          return (
            <p key={m.id}>
              {moduleAlertSentence(m)}
              {move}{' '}
              <QuietLink onClick={() => go({ name: 'course', id: m.id })}>See the course</QuietLink>
            </p>
          )
        })}
      </ZTTurn>,
    )
  }
  // beta.29.1: the story is shaped by plain.storyEvents — provider
  // failures never render (one plain provider_busy line stands in
  // for a day of them, with no "stepped in" prefix), no line repeats.
  const events = [...storyEvents(telemetry)].reverse().slice(0, 5)
  if (events.length > 0) {
    turns.push(
      <ZTTurn key="events">
        <p className="text-slate-300">The latest from the record:</p>
        {events.map((item, i) => item.kind === 'provider_busy' ? (
          <p key={item.id || i} className="text-[15.5px] text-slate-300">{item.text}</p>
        ) : (
          <p key={item.id || i} className="text-[15.5px] text-slate-300">
            <span className="font-medium text-slate-100">{kindWord(item.kind)}.</span> {item.text}
          </p>
        ))}
      </ZTTurn>,
    )
  }
  const inFlight = (contracts || []).filter((c) => IN_FLIGHT.includes(c.status))
  if (inFlight.length > 0) {
    turns.push(
      <ZTTurn key="inflight">
        {inFlight.slice(0, 4).map((c) => (
          <p key={c.contract_id}>
            Still being worked on:{' '}
            {(() => {
              const t = c.plain?.title || plainAction(c)
              return t.charAt(0).toLowerCase() + t.slice(1)
            })()}{' '}
            — {plainOutcome(c)}.
          </p>
        ))}
      </ZTTurn>,
    )
  }
  return turns
}

// "the next deadline is X in CS201, due Friday" — from the real
// deadline list, scoped to the person's own courses when the record
// names them (their briefing's own_modules).
function nextDeadlineFact(deadlines, ownModules) {
  const today = new Date().toLocaleDateString('en-CA')
  const list = (Array.isArray(deadlines) ? deadlines : [])
    .filter((d) => d.due_date >= today)
    .filter((d) => !ownModules || ownModules.includes(d.module))
    .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))
  const d = list[0]
  if (!d) return null
  const when = new Date(`${d.due_date}T12:00:00`).toLocaleDateString('en-GB', {
    weekday: 'long',
  })
  return `the next deadline is “${d.title}” in ${d.module}, due ${when}`
}

function settledDid(contracts, tasks, lessons) {
  const fromContracts = (contracts || [])
    .filter((c) => SETTLED.includes(c.status))
    .map((c) => ({ ...didItem(c), at: c.updated_at || c.created_at || '' }))
  const fromTasks = (tasks || [])
    .filter((t) => t.status === 'Done')
    .map((t) => ({ ...taskDidItem(t), at: t.created_at || '' }))
  const fromLessons = (lessons || [])
    .filter((l) => l.status === 'APPROVED')
    .map((l) => ({ ...lessonDidItem(l), at: l.created_at || '' }))
  return [...fromContracts, ...fromTasks, ...fromLessons]
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .slice(0, 6)
}

// The talk seed (beta.36): words typed into the home's composer
// arrive here and are sent as the person's first message, once.
// Only the conversation view may consume the seed — the home
// instance is still mounted when the seed is set (it unmounts as
// the route swaps), and its send ref is empty by design. The
// thread's own effects run before this view's (children first),
// so the send function is already in the ref.
function useTalkSeed(sendRef, active) {
  const { talkSeed, clearTalkSeed } = useNav()
  const seenNonce = useRef(null)
  useEffect(() => {
    if (!active || !talkSeed || seenNonce.current === talkSeed.nonce) return
    seenNonce.current = talkSeed.nonce
    const text = talkSeed.text
    clearTalkSeed()
    if (text) sendRef.current?.(text)
  }, [active, talkSeed, clearTalkSeed, sendRef])
}

// ---------- Dean + Assistant ----------

function StaffHome({ role, view }) {
  const { go, reportNeeds, startTalk } = useNav()
  const isDean = role === 'dean'
  const contractsQ = useApi('/contracts')
  const directivesQ = useApi(`/directives?for_role=${role}`)
  const proposalsQ = useApi(isDean ? '/rules/proposals' : null)
  const teacherRulesQ = useApi(isDean ? '/teacher-rules' : null)
  const tasksQ = useApi('/tasks')
  const deadlinesQ = useApi('/deadlines')
  const modulesQ = useApi('/modules')
  const telemetryQ = useApi('/telemetry/recent?limit=40')
  const incidentsQ = useApi('/incidents')
  const meetsQ = useApi('/meets')
  const { claims, reload: reloadClaims } = useClaims(view === 'home')
  const [receiptFor, setReceiptFor] = useState(null)
  const [answered, mark] = useAnswered()
  const cards = useCardAnswers()

  const contracts = Array.isArray(contractsQ.data) ? contractsQ.data : []
  const directives = Array.isArray(directivesQ.data) ? directivesQ.data : []
  const waiting = (Array.isArray(proposalsQ.data) ? proposalsQ.data : []).filter(
    (p) => p.status === 'waiting',
  )
  const escalated = contracts.filter((c) => c.status === 'ESCALATED')
  const meetAsks = meetAsksOf(meetsQ.data)
  const { turns: noticeTurns, notices } = useMeetNoticeTurns(meetsQ, role)
  const sendRef = useRef(null)
  const briefing = useBriefingTurns(role, true, sendRef)
  useTalkSeed(sendRef, view === 'talk')
  const needs =
    directives.filter((d) => !answered[`dir-${d.id}`]).length +
    waiting.filter((p) => !answered[`rule-${p.id}`]).length +
    meetAsks.filter((m) => !answered[`meet-${m.id}-${m.status}`]).length +
    escalated.length +
    claims.length
  const stillLoading =
    (contractsQ.loading && !contractsQ.data) ||
    (directivesQ.loading && !directivesQ.data) ||
    (isDean && proposalsQ.loading && !proposalsQ.data)
  const did = useMemo(
    () => settledDid(contracts, tasksQ.data, []),
    [contracts, tasksQ.data],
  )

  useEffect(() => {
    reportNeeds(needs)
  }, [needs, reportNeeds])

  const seeds = useMemo(
    () =>
      storyTurns({
        modules: modulesQ.data,
        telemetry: telemetryQ.data,
        contracts,
        go,
      }),
    [modulesQ.data, telemetryQ.data, contracts, go],
  )
  const centreContext = useMemo(
    () => [
      ...directives.map(directiveCtx),
      ...contracts.map(contractCtx),
      ...waiting.map((p) => ({ kind: 'rule', id: p.id, label: p.text, text: p.text })),
      ...(Array.isArray(tasksQ.data) ? tasksQ.data : [])
        .filter((t) => !['Done', 'Cancelled'].includes(t.status))
        .map(taskCtx),
      ...(Array.isArray(deadlinesQ.data) ? deadlinesQ.data : []).map(deadlineCtx),
    ],
    [directives, contracts, waiting, tasksQ.data, deadlinesQ.data],
  )

  if (view === 'home') {
    // The composition: every need becomes one card in the
    // mock's shape, in the order the old home used — check-ins that
    // propose work, paused cases, meetings, rules (Dean), claims,
    // then the unsettled decisions as one card. At most three show;
    // the rest are named in the line under them.
    const all = []
    for (const c of briefing.checkinsData) {
      if (c.send) all.push(checkinCard(c, startTalk))
    }
    for (const d of directives) all.push(directiveCard(d, role, cards, directivesQ.refresh))
    for (const m of meetAsks) all.push(meetCard(m, cards, meetsQ.refresh))
    if (isDean) {
      for (const p of waiting) {
        const key = `rule-${p.id}`
        const understood = understoodLine(p)
        all.push({
          key,
          what: `A ${p.proposer_role === 'mentor' ? 'mentor' : 'teacher'} suggested a new rule — it is waiting for your word.`,
          move: understood
            ? `ZeroTape understood it as: ${understood}. Approving makes exactly that rule live.`
            : 'ZeroTape cannot turn it into a numbered limit. If you approve, it travels as a guidance note a person reads — never a rule the helpers enforce.',
          action: {
            label: 'Approve — make it live',
            busy: cards.busyKey === key,
            onClick: () =>
              cards.run(
                key,
                () => api.post(`/rules/proposals/${p.id}/decide`, { approve: true, reason: '' }),
                'Done — recorded. The rule is live now, and the helpers already follow it.',
                proposalsQ.refresh,
              ),
          },
          fail: cards.fails[key],
        })
      }
    }
    for (const c of claims) all.push(claimCard(c, cards, reloadClaims))
    if (escalated.length > 0) {
      const n = escalated.length
      all.push({
        key: 'escalated',
        what: `${capSentence(countWords(n))} decision${n === 1 ? '' : 's'} the helpers could not settle — waiting for a person.`,
        move: 'The helpers could not agree, so they stopped. Each one waits with the teacher of its subject, or the Dean.',
        action: { label: 'Open the decisions', onClick: () => go({ name: 'decisions' }) },
      })
    }
    // beta.46: the instant Dean notice — a teacher's rule that the
    // Dean agent passed is live for the time being, and the Dean
    // hears of it here, at once, with the teacher and her classes
    // named and a retire control on the card itself.
    const liveTeacherRules = (Array.isArray(teacherRulesQ.data) ? teacherRulesQ.data : [])
      .filter((r) => r.status === 'live')
    for (const r of liveTeacherRules) {
      const key = `trule-${r.id}`
      all.push({
        key,
        what: `A new rule is live for the time being — ${r.teacher_name} set it for ${(r.modules || []).join(', ') || 'her classes'}.`,
        move: `In her words: “${r.text}”. It shapes only her classes, and the Dean's helper checked it is fair and inside the core rules. Retire it here, or make it a rule for everyone from the Rule book.`,
        action: {
          label: 'Retire this rule',
          busy: cards.busyKey === key,
          onClick: () =>
            cards.run(
              key,
              () => api.post(`/teacher-rules/${r.id}/retire`, {}),
              'Done — recorded. The rule is retired, and it stops shaping her classes from now.',
              teacherRulesQ.refresh,
            ),
        },
        fail: cards.fails[key],
      })
    }
    const acked = new Set(cards.acks.map((a) => a.key))
    const live = all.filter((c) => !acked.has(c.key))
    const shown = live.slice(0, 3)
    const modules = Array.isArray(modulesQ.data) ? modulesQ.data : []
    // The day line counts everything waiting for the person's
    // word — the check-in proposals included.
    const dayNeeds = needs + briefing.checkinsData.filter((c) => c.send).length
    return (
      <HomeComposition
        name={briefing.identity?.name}
        daySentence={daySentenceFor({
          needs: dayNeeds,
          incidents: incidentsQ.data,
          loading: stillLoading,
          fact: nextDeadlineFact(deadlinesQ.data, briefing.ownModules),
          picture: briefing.picture,
        })}
        desk={
          role === 'assistant' ? (
            <AssistantDesk
              tasks={tasksQ.data}
              meetsWaiting={meetAsks.length}
              deadlines={deadlinesQ.data}
            />
          ) : undefined
        }
        status={moduleStatusSentence(modules[0])}
        cards={shown.map((c) => (
          <NeedCard key={c.key} what={c.what} move={c.move} fail={c.fail} action={c.action} />
        ))}
        ackCards={cards.ackCards}
        moreCount={live.length - shown.length}
        feed={staffFeed({
          telemetry: telemetryQ.data,
          did,
          notices,
          briefingLines: briefing.lines,
        })}
      />
    )
  }

  // The conversation view: the full asks, uncapped, the story, the
  // finished work — everything the home carried before beta.36.
  const anyNeeds =
    directives.length > 0 || waiting.length > 0 || escalated.length > 0 || meetAsks.length > 0
  return (
    <div>
      <div className="zt-stagger space-y-9">
        {directives.map((d) =>
          answered[`dir-${d.id}`] ? (
            <AnsweredTurn key={d.id} text={answered[`dir-${d.id}`]} />
          ) : (
            <DirectiveAsk
              key={d.id}
              directive={d}
              onAnswered={(text) => {
                mark(`dir-${d.id}`)(text)
                directivesQ.refresh()
              }}
            />
          ),
        )}
        <MeetAsks
          asks={meetAsks}
          answered={answered}
          mark={mark}
          refresh={meetsQ.refresh}
        />
        {waiting.map((p) =>
          answered[`rule-${p.id}`] ? (
            <AnsweredTurn key={p.id} text={answered[`rule-${p.id}`]} />
          ) : (
            <RuleAsk
              key={p.id}
              proposal={p}
              onAnswered={(text) => {
                mark(`rule-${p.id}`)(text)
                proposalsQ.refresh()
              }}
            />
          ),
        )}
        {escalated.length > 0 && <EscalationAsk count={escalated.length} />}

        {!stillLoading && <ClosingTurn needs={anyNeeds ? needs : 0} picture={briefing.picture} />}

        <Thread
          sendRef={sendRef}
          seedTurns={[...briefing.checkins, ...briefing.turns, ...noticeTurns, ...seeds]}
          contextItems={centreContext}
          starters={
            isDean
              ? [
                  'How is each course doing?',
                  'Which students are falling behind?',
                  'Set up my department',
                ]
              : [
                  'What is on my list today?',
                  'Who is waiting on me?',
                  'Summarise the office week',
                ]
          }
        />
      </div>

      {/* Done comes last (fixing pass, Scope C): needs-you first,
          then what changed, then what is finished. */}
      <div className="mt-10">
        <DidList items={did} onReceipt={setReceiptFor} />
      </div>
      {receiptFor && <ReceiptModal contractId={receiptFor} onClose={() => setReceiptFor(null)} />}
    </div>
  )
}

// ---------- Teacher + Mentor (one engine, two desks — beta.45) ----------
// Parity is about ACCESS — every gate treats the two roles alike,
// and the backend pins it. The homes differ because the work
// differs: a teacher's desk leads with her classes and her check
// queue; a mentor's desk leads with her class. A person who both
// teaches and mentors gets the mentor's desk, which holds both.

function TeacherHome({ role, view }) {
  const { go, reportNeeds, startTalk } = useNav()
  const contractsQ = useApi('/contracts')
  const directivesQ = useApi(`/directives?for_role=${role}`)
  const lessonsQ = useApi('/misconceptions/lessons')
  const feedbackQ = useApi('/feedback')
  const jobsQ = useApi('/evidence/jobs')
  const checkingQ = useApi('/checking/jobs')
  const riskQ = useApi('/students/at-risk')
  const modulesQ = useApi('/modules')
  const telemetryQ = useApi('/telemetry/recent?limit=40')
  const incidentsQ = useApi('/incidents')
  const miscQ = useApi('/misconceptions')
  const deadlinesQ = useApi('/deadlines')
  const tasksQ = useApi('/tasks')
  const meetsQ = useApi('/meets')
  const { claims, reload: reloadClaims } = useClaims(view === 'home')
  const [receiptFor, setReceiptFor] = useState(null)
  const [showFeedback, setShowFeedback] = useState(false)
  const [answered, mark] = useAnswered()
  const cards = useCardAnswers()

  const contracts = Array.isArray(contractsQ.data) ? contractsQ.data : []
  const directives = Array.isArray(directivesQ.data) ? directivesQ.data : []
  const lessons = Array.isArray(lessonsQ.data) ? lessonsQ.data : []
  const draftLessons = lessons.filter((l) => l.status === 'DRAFT')
  const feedback = Array.isArray(feedbackQ.data) ? feedbackQ.data : []
  const unread = feedback.filter((f) => f.status === 'unreviewed')
  const jobs = Array.isArray(jobsQ.data) ? jobsQ.data : []
  const openJobs = jobs.filter((j) => j.status === 'open' && !j.disposition)

  const meetAsks = meetAsksOf(meetsQ.data)
  const { turns: noticeTurns, notices } = useMeetNoticeTurns(meetsQ, role)
  const sendRef = useRef(null)
  const briefing = useBriefingTurns(role, true, sendRef)
  useTalkSeed(sendRef, view === 'talk')
  const needs =
    directives.filter((d) => !answered[`dir-${d.id}`]).length +
    draftLessons.filter((l) => !answered[`lesson-${l.id}`]).length +
    unread.filter((f) => !answered[`fb-${f.id}`]).length +
    meetAsks.filter((m) => !answered[`meet-${m.id}-${m.status}`]).length +
    openJobs.length +
    claims.length
  const stillLoading =
    (directivesQ.loading && !directivesQ.data) ||
    (lessonsQ.loading && !lessonsQ.data) ||
    (feedbackQ.loading && !feedbackQ.data) ||
    (jobsQ.loading && !jobsQ.data)
  const did = useMemo(
    () => settledDid(contracts, [], lessons),
    [contracts, lessons],
  )

  // Personal Jarvis law: a teacher's or mentor's home speaks about
  // THEIR courses — the status sentence and the story turns are
  // scoped to their own world, never the department's worst course.
  const ownModuleRows = useMemo(() => {
    const all = Array.isArray(modulesQ.data) ? modulesQ.data : []
    return briefing.ownModules ? all.filter((m) => briefing.ownModules.includes(m.id)) : all
  }, [modulesQ.data, briefing.ownModules])

  useEffect(() => {
    reportNeeds(needs)
  }, [needs, reportNeeds])

  const seeds = useMemo(() => {
    const base = storyTurns({ modules: ownModuleRows, telemetry: telemetryQ.data, contracts, go })
    const clusters = miscQ.data?.clusters || []
    if (clusters.length > 0) {
      const c = clusters[0]
      base.push(
        <ZTTurn key="cluster">
          <p>
            {capWord(c.size)} students missed the same question in {c.module} — “{c.question}”. A
            five-minute lesson can be drafted from it — it comes here for your yes first.
          </p>
        </ZTTurn>,
      )
    }
    return base
  }, [ownModuleRows, telemetryQ.data, contracts, miscQ.data, go])

  const centreContext = useMemo(
    () => [
      ...directives.map(directiveCtx),
      ...contracts.map(contractCtx),
      ...unread.map((f) => ({ kind: 'feedback', id: f.id, label: (f.text || '').slice(0, 80), text: f.text })),
      ...jobs.map((j) => ({ kind: 'evidence_job', id: j.job_id, label: `Comparison ${j.job_id}`, status: j.status })),
      ...(Array.isArray(deadlinesQ.data) ? deadlinesQ.data : []).map(deadlineCtx),
      ...(Array.isArray(tasksQ.data) ? tasksQ.data : [])
        .filter((t) => !['Done', 'Cancelled'].includes(t.status))
        .map(taskCtx),
    ],
    [directives, contracts, unread, jobs, deadlinesQ.data, tasksQ.data],
  )

  if (view === 'home') {
    const all = []
    for (const c of briefing.checkinsData) {
      if (c.send) all.push(checkinCard(c, startTalk))
    }
    for (const d of directives) all.push(directiveCard(d, role, cards, directivesQ.refresh))
    for (const l of draftLessons) {
      const key = `lesson-${l.id}`
      all.push({
        key,
        what: `A short lesson is drafted — “${l.title}”.`,
        move: `It comes from the question your class keeps getting wrong — “${l.question}” in ${l.module}. Nothing reaches students until you say yes.`,
        action: {
          label: 'Approve the lesson',
          busy: cards.busyKey === key,
          onClick: () =>
            cards.run(
              key,
              () =>
                api.patch(`/misconceptions/lessons/${l.id}`, {
                  reviewer: role,
                  disposition: 'approved',
                }),
              'Done — recorded. The lesson is approved and can now reach students.',
              lessonsQ.refresh,
            ),
        },
        fail: cards.fails[key],
      })
    }
    for (const m of meetAsks) all.push(meetCard(m, cards, meetsQ.refresh))
    for (const f of unread) {
      const key = `fb-${f.id}`
      all.push({
        key,
        what: `A note from a ${f.role || 'person'} is waiting to be read.`,
        move: `From ${f.submitter} · about ${humanize(f.category)}. Reading it is what counts — it is recorded.`,
        action: {
          label: 'Mark as read',
          busy: cards.busyKey === key,
          onClick: () =>
            cards.run(
              key,
              () =>
                api.post(`/feedback/${f.id}/review`, {
                  reviewer: role,
                  disposition: 'read_and_noted',
                }),
              'Done — recorded as read. The note stays in the permanent record.',
              feedbackQ.refresh,
            ),
        },
        fail: cards.fails[key],
      })
    }
    for (const j of openJobs) {
      all.push({
        key: `evidence-${j.job_id}`,
        what: 'Two pieces of work look alike.',
        move: `${jobHeadline(j)} ZeroTape never decides this — a person looks at the pair, side by side, and decides.`,
        action: { label: 'Look at the pair', onClick: () => go({ name: 'evidence' }) },
      })
    }
    for (const c of claims) all.push(claimCard(c, cards, reloadClaims))
    const acked = new Set(cards.acks.map((a) => a.key))
    const live = all.filter((c) => !acked.has(c.key))
    const shown = live.slice(0, 3)
    const allModules = Array.isArray(modulesQ.data) ? modulesQ.data : []
    const statusModule = (ownModuleRows.length ? ownModuleRows : allModules)[0]
    const dayNeeds = needs + briefing.checkinsData.filter((c) => c.send).length
    return (
      <HomeComposition
        name={briefing.identity?.name}
        daySentence={daySentenceFor({
          needs: dayNeeds,
          incidents: incidentsQ.data,
          loading: stillLoading,
          fact: nextDeadlineFact(deadlinesQ.data, briefing.ownModules),
          picture: briefing.picture,
        })}
        desk={
          role === 'mentor' ? (
            <MentorDesk
              modules={ownModuleRows}
              myName={briefing.identity?.name}
              atRisk={riskQ.data?.at_risk || []}
              deadlines={deadlinesQ.data}
              go={go}
            />
          ) : (
            <TeacherDesk
              modules={ownModuleRows}
              atRisk={riskQ.data?.at_risk || []}
              checkingJobs={checkingQ.data?.jobs || []}
              evidenceOpen={openJobs.length}
              go={go}
            />
          )
        }
        status={moduleStatusSentence(statusModule)}
        cards={shown.map((c) => (
          <NeedCard key={c.key} what={c.what} move={c.move} fail={c.fail} action={c.action} />
        ))}
        ackCards={cards.ackCards}
        moreCount={live.length - shown.length}
        feed={staffFeed({
          telemetry: telemetryQ.data,
          did,
          notices,
          briefingLines: briefing.lines,
        })}
      />
    )
  }

  const anyNeeds =
    directives.length + draftLessons.length + unread.length + openJobs.length + meetAsks.length >
    0
  return (
    <div>
      <div className="zt-stagger space-y-9">
        {/* The week's digest, as the first card of the conversation
            (beta.29): the old teaching desk's digest panel, moved
            into the thread where the teacher looks. */}
        <DigestPanel />

        {directives.map((d) =>
          answered[`dir-${d.id}`] ? (
            <AnsweredTurn key={d.id} text={answered[`dir-${d.id}`]} />
          ) : (
            <DirectiveAsk
              key={d.id}
              directive={d}
              onAnswered={(text) => {
                mark(`dir-${d.id}`)(text)
                directivesQ.refresh()
              }}
            />
          ),
        )}
        {draftLessons.map((l) =>
          answered[`lesson-${l.id}`] ? (
            <AnsweredTurn key={l.id} text={answered[`lesson-${l.id}`]} />
          ) : (
            <LessonAsk
              key={l.id}
              lesson={l}
              onAnswered={(text) => {
                mark(`lesson-${l.id}`)(text)
                lessonsQ.refresh()
              }}
            />
          ),
        )}
        <MeetAsks
          asks={meetAsks}
          answered={answered}
          mark={mark}
          refresh={meetsQ.refresh}
        />
        {unread.map((f) =>
          answered[`fb-${f.id}`] ? (
            <AnsweredTurn key={f.id} text={answered[`fb-${f.id}`]} />
          ) : (
            <FeedbackAsk
              key={f.id}
              item={f}
              onAnswered={(text) => {
                mark(`fb-${f.id}`)(text)
                feedbackQ.refresh()
              }}
            />
          ),
        )}
        {openJobs.map((j) => (
          <EvidenceAsk key={j.job_id} job={j} />
        ))}

        {!stillLoading && <ClosingTurn needs={anyNeeds ? needs : 0} picture={briefing.picture} />}

        <Thread
          sendRef={sendRef}
          seedTurns={[...briefing.checkins, ...briefing.turns, ...noticeTurns, ...seeds]}
          contextItems={centreContext}
          starters={[
            'Which students need a look?',
            'What needs my attention this week?',
            'How many decisions were approved?',
          ]}
          extraChips={[{ label: 'Give feedback', onClick: () => setShowFeedback(true) }]}
        />
      </div>

      <div className="mt-10">
        <DidList items={did} onReceipt={setReceiptFor} />
      </div>
      {showFeedback && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Close"
            onClick={() => setShowFeedback(false)}
            className="ios-backdrop-in absolute inset-0 bg-black/30 backdrop-blur-[2px]"
          />
          <div className="ios-sheet-in ios-shadow-lg relative max-h-[85vh] w-full max-w-[560px] overflow-y-auto rounded-[14px]">
            <button
              type="button"
              aria-label="Close the feedback form"
              onClick={() => setShowFeedback(false)}
              className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-panel2 text-slate-300"
            >
              <X size={16} />
            </button>
            <FeedbackForm />
          </div>
        </div>
      )}
      {receiptFor && <ReceiptModal contractId={receiptFor} onClose={() => setReceiptFor(null)} />}
    </div>
  )
}

// ---------- Student (only their own record, ever) ----------

function studentDidItem(a) {
  const done = a.status === 'COMMITTED'
  let doneText
  let what
  if (a.action === 'request_extension') {
    doneText = 'I gave you more time for your work.'
    what = 'more time for your work'
  } else if (a.action === 'book_mentor') {
    doneText = 'I booked a mentor meeting for you.'
    what = 'a mentor meeting'
  } else if (a.action === 'schedule_intervention') {
    doneText = 'I set up extra help for you.'
    what = 'extra help'
  } else {
    what = a.action ? a.action.replace(/_/g, ' ') : 'a decision'
    doneText = `I arranged ${what} for you.`
  }
  return {
    key: a.contract_id,
    text: done
      ? doneText
      : a.status === 'ESCALATED'
        ? `Your ask — ${what} — is with a person now, who will decide.`
        : `The ask for ${what} was turned down. The receipt below says why, in full.`,
    tone: done ? 'lime' : 'rose',
    contractId: a.contract_id,
  }
}

// The student's one status sentence (beta.36): the clash fact in
// words first — the mock's own sentence is the shape — then what
// has passed, then the next deadline, then the workload. Every
// word from the student's own record.
function studentStatus({ collisions, overdue, deadlines, modulesById, load }) {
  let best = null
  for (const w of collisions || []) {
    const byDay = {}
    for (const d of w.cluster || []) {
      ;(byDay[d.due_date] = byDay[d.due_date] || []).push(d)
    }
    for (const [day, items] of Object.entries(byDay)) {
      if (!best || items.length > best.items.length) best = { day, items }
    }
  }
  if (best && best.items.length >= 2) {
    const titles = best.items.map((d) => d.title)
    const joined =
      titles.length === 2
        ? `${titles[0]} and ${titles[1]}`
        : `${titles.slice(0, -1).join(', ')} and ${titles[titles.length - 1]}`
    return `${dayMonth(best.day)} holds ${countWords(best.items.length)} of your tests — ${joined}.`
  }
  if ((overdue || []).length > 0) {
    const n = overdue.length
    return `${capSentence(countWords(n))} of your deadlines ${n === 1 ? 'has' : 'have'} already passed.`
  }
  const today = new Date().toLocaleDateString('en-CA')
  const next = (deadlines || [])
    .filter((d) => d.due_date >= today)
    .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))[0]
  if (next) {
    const where = modulesById?.[next.module]?.name || next.module
    return `Your next deadline is “${next.title}” in ${where}, due ${dayMonth(next.due_date)}.`
  }
  if (load) {
    const n14 = (deadlines || []).filter((d) => {
      const x = daysLeft(d.due_date)
      return x >= 0 && x <= 14
    }).length
    return `Your workload is ${load.band} — ${countWords(n14)} deadlines land in the next two weeks.`
  }
  return null
}

// The student's What's happening: decisions about them, meeting
// callbacks, then the workload line — one line each.
function studentFeed({ did, notices, t, briefingLines }) {
  const lines = []
  for (const d of (did || []).slice(0, 2)) {
    lines.push({ when: whenLabel(d.at), text: didFeedText(d) })
  }
  for (const n of notices || []) {
    if (lines.length >= 3) break
    lines.push({ when: 'Meetings', text: n.text })
  }
  if (lines.length < 3 && t?.load) {
    const n14 = (t.deadlines || []).filter((d) => {
      const x = daysLeft(d.due_date)
      return x >= 0 && x <= 14
    }).length
    lines.push({
      when: 'Your deadlines',
      text: `Your workload is ${t.load.band} — ${countWords(n14)} deadlines land in the next two weeks.`,
    })
  }
  if (lines.length === 0) {
    for (const text of (briefingLines || []).slice(0, 3)) lines.push({ when: 'This week', text })
  }
  return lines.slice(0, 3)
}

function StudentHome({ view }) {
  const { reportNeeds, startTalk } = useNav()
  const studentsQ = useApi('/students')
  const radarQ = useApi('/collision-radar')
  const modulesQ = useApi('/modules')
  const students = Array.isArray(studentsQ.data) ? studentsQ.data : []
  // beta.36: the "I am" row left the home (it is not in the mock).
  // The seat is the stored choice or the first student; switching
  // seats lives on the Courses page, beside the record it scopes.
  const [chosen] = useState(getStudentId())
  const sid = chosen || students[0]?.id || ''
  const me = students.find((s) => s.id === sid)
  const tQ = useApi(sid ? `/students/${sid}/transparency` : null)
  const meetsQ = useApi(sid ? `/meets?student=${sid}` : null)
  const [receiptFor, setReceiptFor] = useState(null)
  const [answered, mark] = useAnswered()
  const cards = useCardAnswers()

  const t = tQ.data
  const myCollisions = (radarQ.data?.warnings || []).filter((w) => w.student_id === sid)
  const soon = (t?.deadlines || []).filter((d) => daysLeft(d.due_date) <= 3 && daysLeft(d.due_date) >= 0)
  const overdue = (t?.deadlines || []).filter((d) => daysLeft(d.due_date) < 0)
  const meetAsks = meetAsksOf(meetsQ.data)
  const { turns: noticeTurns, notices } = useMeetNoticeTurns(meetsQ, 'student')
  const sendRef = useRef(null)
  const briefing = useBriefingTurns('student', Boolean(sid), sendRef)
  useTalkSeed(sendRef, view === 'talk')
  const needs =
    myCollisions.length +
    soon.length +
    overdue.length +
    meetAsks.filter((m) => !answered[`meet-${m.id}-${m.status}`]).length

  useEffect(() => {
    reportNeeds(needs)
  }, [needs, reportNeeds])

  const did = useMemo(
    () =>
      (t?.actions_affecting_you || [])
        .filter((a) => SETTLED.includes(a.status) || a.status === 'ESCALATED')
        .map((a) => ({ ...studentDidItem(a), at: a.updated_at || a.created_at || '' })),
    [t],
  )

  const seeds = useMemo(() => {
    const turns = []
    if (t?.load) {
      turns.push(
        <ZTTurn key="load">
          <p>
            Your workload score is {t.load.score} out of 100 — {t.load.band}. It is worked out
            from your deadlines, how much each piece of work is worth, and your grade trend.
            Nothing else about you is ever scored.
          </p>
        </ZTTurn>,
      )
    }
    const settled = (t?.actions_affecting_you || []).filter((a) => SETTLED.includes(a.status))
    if (settled.length > 0) {
      turns.push(
        <ZTTurn key="mine">
          <p>
            Every decision about you has a checkable receipt, under “Decisions about you”
            below — question any of them there, and a person looks again.
          </p>
        </ZTTurn>,
      )
    }
    return turns
  }, [t])

  const modulesById = useMemo(() => {
    const map = {}
    for (const m of Array.isArray(modulesQ.data) ? modulesQ.data : []) map[m.id] = m
    return map
  }, [modulesQ.data])

  if (view === 'home') {
    const all = []
    for (const m of meetAsks) all.push(meetCard(m, cards, meetsQ.refresh))
    for (const w of myCollisions) {
      all.push({
        key: `collision-${w.student_id}-${(w.cluster || []).map((d) => d.due_date).join('-')}`,
        what: 'Some of your deadlines are landing together.',
        move: w.message || null,
        action: { label: 'See the dates', onClick: () => startTalk(null) },
      })
    }
    if (soon.length > 0 || overdue.length > 0) {
      const parts = []
      if (overdue.length > 0) {
        parts.push(
          `${capWord(overdue.length)} of your deadlines ${overdue.length === 1 ? 'has' : 'have'} already passed.`,
        )
      }
      if (soon.length > 0) {
        parts.push(
          `${capWord(soon.length)} ${soon.length === 1 ? 'lands' : 'land'} in the next three days: ${soon.map((d) => d.title).join(' · ')}.`,
        )
      }
      all.push({
        key: 'deadlines-soon',
        what:
          overdue.length > 0
            ? `${capSentence(countWords(overdue.length))} of your deadlines ${overdue.length === 1 ? 'has' : 'have'} already passed.`
            : `${capSentence(countWords(soon.length))} of your deadlines ${soon.length === 1 ? 'lands' : 'land'} in the next three days.`,
        move: parts.join(' '),
        action: {
          label: 'See all your deadlines',
          onClick: () =>
            document.getElementById('student-deadlines')?.scrollIntoView({
              behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                ? 'auto'
                : 'smooth',
            }),
        },
      })
    }
    for (const c of briefing.checkinsData) {
      if (c.send) all.push(checkinCard(c, startTalk))
    }
    const acked = new Set(cards.acks.map((a) => a.key))
    const live = all.filter((c) => !acked.has(c.key))
    const shown = live.slice(0, 3)

    // The day line's heavy day, from the clash record.
    let heavyDay = null
    for (const w of myCollisions) {
      const days = {}
      for (const d of w.cluster || []) days[d.due_date] = (days[d.due_date] || 0) + 1
      const top = Object.entries(days).sort((a, b) => b[1] - a[1])[0]
      if (top && top[1] >= 2) {
        heavyDay = new Date(`${top[0]}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long' })
        break
      }
    }
    const myFact = nextDeadlineFact(t?.deadlines, null)
    const dayNeeds = needs + briefing.checkinsData.filter((c) => c.send).length
    const daySentence = !t
      ? 'Let me look at your record.'
      : heavyDay
        ? `${heavyDay} is your heavy day. The rest of the week has nothing landing together.`
        : dayNeeds > 0
          ? `${capWord(dayNeeds)} thing${dayNeeds === 1 ? ' needs' : 's need'} your eye, below.`
          : myFact
            ? `Everything is on track with your work — ${myFact}.`
            : 'Your week is clear so far.'

    return (
      <div>
        <HomeComposition
          name={briefing.identity?.name || me?.alias}
          daySentence={daySentence}
          status={studentStatus({
            collisions: myCollisions,
            overdue,
            deadlines: t?.deadlines,
            modulesById,
            load: t?.load,
          })}
          cards={shown.map((c) => (
            <NeedCard key={c.key} what={c.what} move={c.move} fail={c.fail} action={c.action} />
          ))}
          ackCards={cards.ackCards}
          moreCount={live.length - shown.length}
          feed={studentFeed({ did, notices, t, briefingLines: briefing.lines })}
        />

        {sid && (
          <div className="mt-14">
            <LoadSection sid={sid} tQ={tQ} />
            <DecisionsAboutYouSection tQ={tQ} alias={me?.alias || sid} />
            <WhatZeroTapeHoldsSection tQ={tQ} />
          </div>
        )}
        {receiptFor && <ReceiptModal contractId={receiptFor} onClose={() => setReceiptFor(null)} />}
      </div>
    )
  }

  // The conversation view: the full asks (the collision stories
  // with their dates, the deadline story), the thread, the
  // finished work — everything the home carried before beta.36.
  const anyNeeds =
    myCollisions.length > 0 || soon.length > 0 || overdue.length > 0 || meetAsks.length > 0
  return (
    <div>
      <div className="zt-stagger space-y-9">
        {myCollisions.map((w, i) => (
          <AskTurn
            key={i}
            headline="Some of your deadlines are landing together."
            storyLabel="The dates"
            story={
              <>
                <p>{w.message}</p>
                {(w.cluster || []).length > 0 && (
                  <p className="text-[15px] text-slate-300">
                    The dates landing together:{' '}
                    {w.cluster.map((d) => `${d.title} (${d.due_date})`).join(' · ')}.
                  </p>
                )}
                <p className="text-[15px] text-slate-400">
                  If the pile-up is too much, ask for more time — your teachers would rather know
                  early. Your workload score right now is {w.load_score}.
                </p>
              </>
            }
          />
        ))}
        {(soon.length > 0 || overdue.length > 0) && (
          <AskTurn
            headline={
              overdue.length > 0
                ? `${capWord(overdue.length)} of your deadlines ${overdue.length === 1 ? 'has' : 'have'} already passed.`
                : `${capWord(soon.length)} of your deadlines ${soon.length === 1 ? 'lands' : 'land'} in the next three days.`
            }
            story={
              <>
                <p>
                  {overdue.length > 0 &&
                    `${capWord(overdue.length)} of your deadlines ${overdue.length === 1 ? 'has' : 'have'} already passed. `}
                  {soon.length > 0 &&
                    `${capWord(soon.length)} ${soon.length === 1 ? 'lands' : 'land'} in the next three days: ${soon.map((d) => d.title).join(' · ')}.`}
                </p>
                <p className="text-[15px] text-slate-400">
                  Your full deadline list lives on your home, under your day — every date is
                  there, with what ZeroTape holds for you.
                </p>
              </>
            }
          />
        )}

        <MeetAsks
          asks={meetAsks}
          answered={answered}
          mark={mark}
          refresh={meetsQ.refresh}
        />

        {t && <ClosingTurn needs={anyNeeds ? needs : 0} picture={briefing.picture} />}

        <Thread
          sendRef={sendRef}
          seedTurns={[...briefing.checkins, ...briefing.turns, ...noticeTurns, ...seeds]}
          contextItems={[
            ...(t?.deadlines || [])
              .filter((d) => d.id)
              .map((d) => ({
                kind: 'deadline', id: d.id,
                label: `${d.title} in ${d.module || ''}`,
                title: d.title, student: sid, module: d.module || null,
                due_date: d.due_date,
              })),
            ...(t?.actions_affecting_you || []).map((a) => ({
              kind: 'contract', id: a.contract_id, label: plainAction(a),
              student: a.params?.student || sid, module: a.params?.module || null,
              days: a.params?.days ?? null, status: a.status, action: a.action,
            })),
          ]}
          starters={[
            'What has been decided about me?',
            'Are any deadlines piling up?',
            'What needs my attention this week?',
          ]}
        />
      </div>

      <div className="mt-10">
        <DidList items={did} onReceipt={setReceiptFor} />
      </div>
      {receiptFor && <ReceiptModal contractId={receiptFor} onClose={() => setReceiptFor(null)} />}
    </div>
  )
}
