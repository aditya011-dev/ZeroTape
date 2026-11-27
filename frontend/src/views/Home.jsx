import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Wrench, X } from 'lucide-react'
import { getRole, getStudentId, setStudentId } from '../api'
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
  RuleAsk,
} from '../convo/Asks'
import { useNav } from '../convo/nav'
import {
  capWord,
  didItem,
  greeting,
  lessonDidItem,
  moduleAlertSentence,
  taskDidItem,
} from '../convo/sentences'
import { kindWord, plainAction, plainOutcome, storyEvents } from '../plain'
import {
  DecisionsAboutYouSection,
  LoadSection,
  WhatZeroTapeHoldsSection,
  daysLeft,
} from '../convo/StudentSections'
import { AskTurn } from '../convo/ShellBits'

// The role homes (beta.21's conversation, in the approved app shell,
// beta.24): the home is the thread itself. A slim status row of real
// numbers sits fixed under the top bar (reported to the shell from
// here); the one scroll region runs: what ZeroTape did (one line
// each), the greeting, what needs you — headline + tap answers, the
// story folded behind a tap — then the Centre thread, with the
// composer pinned in the shell's dock. Every number and sentence
// traces to an API response; nothing is composed from anything else.
// Teacher and Mentor share one home, exactly (parity).

const SETTLED = ['COMMITTED', 'REJECTED']
const IN_FLIGHT = ['PROPOSED', 'OBJECTED', 'COUNTERED', 'VOTING', 'ESCALATED', 'ON_HOLD']

export default function Home() {
  const role = getRole()
  if (role === 'student') return <StudentHome />
  if (role === 'teacher' || role === 'mentor') return <TeacherHome role={role} />
  return <StaffHome role={role} />
}

// ---------- shared pieces ----------

// "Earlier today" — one-line finished work. Since beta.29 it is
// drawn the iOS way: a small-caps section label over one grouped
// card, a green check in front of each job (rose where the job was a
// turn-down), the receipt one tap away at the row's end.
// The home's discipline (beta.35, the approved mock): at most
// three asks and three finished lines on the home itself. The rest
// is never hidden — a plain line says it is there, one tap away.
function MoreAsksLine({ count }) {
  const { go } = useNav()
  if (!count) return null
  return (
    <div className="ios-shadow lift flex items-center gap-3 rounded-[20px] border border-line bg-panel px-5 py-4">
      <p className="flex-1 text-[15px] text-slate-200">
        {count} more {count === 1 ? 'thing needs' : 'things need'} your word — waiting in
        Jobs and Decisions.
      </p>
      <button
        type="button"
        onClick={() => go({ name: 'tasks' })}
        className="sh-press shrink-0 rounded-full border border-line bg-panel2 px-4 py-2 text-[13.5px] font-semibold text-slate-50"
      >
        See them all
      </button>
    </div>
  )
}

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

// The greeting: since beta.29 it is the home's large title, the way
// an iOS app opens — "Good morning." big, and the day's sentence
// under it in ZeroTape's voice. When the greeting carries markup
// (the system-problem line), it stays one turn, as before.
function GreetingTurn({ children }) {
  if (typeof children === 'string' && children.includes('. ')) {
    const cut = children.indexOf('. ')
    return (
      <div>
        <h1 className="text-[30px] font-semibold leading-[1.12] tracking-[-0.022em] text-slate-50">
          {children.slice(0, cut + 1)}
        </h1>
        <div className="mt-3.5">
          <ZTTurn>
            <p className="text-[16.5px] font-medium leading-[1.5] text-slate-100">
              {children.slice(cut + 2)}
            </p>
          </ZTTurn>
        </div>
      </div>
    )
  }
  return (
    <ZTTurn>
      <p className="text-[17px] font-medium leading-[1.5] text-slate-50">{children}</p>
    </ZTTurn>
  )
}

// The closing line of the needs-you run. When nothing needs the
// person, it says the WHOLE picture in one line (fixing pass,
// Scope C) — needs / waiting / done, counts from the real record
// (the briefing's picture), never a bare "all quiet".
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
      /* storage unavailable — notices simply show again next time */
    }
  }, [meetsQ.data, notices, role])
  return notices
    .filter((n) => !seenBefore.has(n.key))
    .map((n) => (
      <ZTTurn key={`notice-${n.key}`} arrive>
        <p>{n.text}</p>
      </ZTTurn>
    ))
}

// The while-you-were-away briefing (the brain reference,
// 2026-11-14): what moved in the record since this home last showed
// it, in numbers, with at most one recommendation line under it.
// The once-only memory is the meet notices' own shape: the newest
// point shown is kept locally and sent back as `since`; the
// briefing itself is composed on the server from recorded state
// changes alone, so it can never claim work the record does not
// show. Nothing changed means no turn at all.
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
      /* storage unavailable — the briefing simply shows again */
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
      /* storage unavailable — check-ins simply show again */
    }
  }, [data, role])
  const checkinTurns = (data?.checkins || []).map((c) => (
    <CheckinTurn key={`checkin-${c.key}`} checkin={c} sendRef={sendRef} />
  ))
  if (!data || !(data.events || []).length) {
    return { turns: [], checkins: checkinTurns, picture: data?.picture || null,
             ownModules: data?.own_modules || null }
  }
  return {
    turns: [
      <ZTTurn key="briefing" arrive>
        {(data.lines || []).map((line, i) => (
          <p key={i}>{line}</p>
        ))}
        {data.recommendation && <p className="font-medium">{data.recommendation}</p>}
      </ZTTurn>,
    ],
    checkins: checkinTurns,
    picture: data?.picture || null,
    ownModules: data?.own_modules || null,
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
// staff homes; every line comes from a real response.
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

// The greeting line, composed from the real record: never a calm
// "everything is on track" before the record has actually been read,
// and a system problem is said out loud, in rose. When nothing needs
// the person, the calm line must still carry one real fact (fixing
// pass, Scope B) — the next deadline in their world — or it is not
// said at all.
function greetingLine({ needs, incidents, loading, fact }) {
  const open = (incidents || []).filter((i) => i.status !== 'resolved')
  const greet = greeting()
  if (loading) return `${greet}. Let me look at everything.`
  if (open.length > 0) {
    const message = String(open[0].message || 'something is wrong')
    return (
      <>
        {greet}.{' '}
        <span className="text-zt-rose">
          There is a system problem: {message.charAt(0).toUpperCase() + message.slice(1)}
        </span>
      </>
    )
  }
  if (needs > 0) {
    return `${greet}. ${capWord(needs)} thing${needs === 1 ? ' needs' : 's need'} you.`
  }
  if (fact) return `${greet}. Everything is on track — ${fact}.`
  return `${greet}. Everything is on track.`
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
    .filter((t) => t.status === 'Resolved')
    .map((t) => ({ ...taskDidItem(t), at: t.created_at || '' }))
  const fromLessons = (lessons || [])
    .filter((l) => l.status === 'APPROVED')
    .map((l) => ({ ...lessonDidItem(l), at: l.created_at || '' }))
  return [...fromContracts, ...fromTasks, ...fromLessons]
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .slice(0, 6)
}

function doneTodayCount(did) {
  const today = new Date().toLocaleDateString('en-CA')
  return did.filter((d) => d.at && String(d.at).slice(0, 10) === today).length
}

// The status row's first cell, from the real module record: the
// course with the most students failing, its meter against its own
// limit line. Rose past the limit, amber close to it, lime calm.
function worstModuleCell(modules) {
  const list = Array.isArray(modules) ? modules : []
  if (list.length === 0) return null
  const worst = list[0] // /modules arrives ordered by fail_rate, worst first
  const out = Math.round((worst.fail_rate || 0) * 100)
  const limit = Math.round((worst.threshold ?? 0.2) * 100)
  const tone = worst.alert ? 'rose' : out >= limit * 0.85 ? 'amber' : 'lime'
  const caption = worst.alert
    ? `${worst.id} below the line`
    : tone === 'amber'
      ? `${worst.id} close to the line`
      : `${worst.id} is the highest`
  return { value: out, of: 100, caption, tone, meter: { pct: out, tickPct: limit } }
}

// ---------- Dean + Assistant ----------

function StaffHome({ role }) {
  const { go, reportNeeds, setStatusCells } = useNav()
  const isDean = role === 'dean'
  const contractsQ = useApi('/contracts')
  const directivesQ = useApi(`/directives?for_role=${role}`)
  const proposalsQ = useApi(isDean ? '/rules/proposals' : null)
  const tasksQ = useApi('/tasks')
  const deadlinesQ = useApi('/deadlines')
  const modulesQ = useApi('/modules')
  const telemetryQ = useApi('/telemetry/recent?limit=40')
  const incidentsQ = useApi('/incidents')
  const meetsQ = useApi('/meets')
  const [receiptFor, setReceiptFor] = useState(null)
  const [answered, mark] = useAnswered()

  const contracts = Array.isArray(contractsQ.data) ? contractsQ.data : []
  const directives = Array.isArray(directivesQ.data) ? directivesQ.data : []
  const waiting = (Array.isArray(proposalsQ.data) ? proposalsQ.data : []).filter(
    (p) => p.status === 'waiting',
  )
  const escalated = contracts.filter((c) => c.status === 'ESCALATED')
  const meetAsks = meetAsksOf(meetsQ.data)
  const noticeTurns = useMeetNoticeTurns(meetsQ, role)
  const sendRef = useRef(null)
  const briefing = useBriefingTurns(role, true, sendRef)
  const needs =
    directives.filter((d) => !answered[`dir-${d.id}`]).length +
    waiting.filter((p) => !answered[`rule-${p.id}`]).length +
    meetAsks.filter((m) => !answered[`meet-${m.id}-${m.status}`]).length +
    escalated.length
  const stillLoading =
    (contractsQ.loading && !contractsQ.data) ||
    (directivesQ.loading && !directivesQ.data) ||
    (isDean && proposalsQ.loading && !proposalsQ.data)
  const greet = greetingLine({
    needs, incidents: incidentsQ.data, loading: stillLoading,
    fact: nextDeadlineFact(deadlinesQ.data, briefing.ownModules),
  })
  const did = useMemo(
    () => settledDid(contracts, tasksQ.data, []),
    [contracts, tasksQ.data],
  )

  useEffect(() => {
    reportNeeds(needs)
  }, [needs, reportNeeds])
  useEffect(() => {
    const cell = worstModuleCell(modulesQ.data)
    if (cell) {
      setStatusCells([
        cell,
        { value: needs, caption: 'Waiting on people', tone: needs > 0 ? 'amber' : 'lime' },
        { value: doneTodayCount(did), caption: 'Done today', tone: 'lime' },
      ])
    }
  }, [modulesQ.data, needs, did, setStatusCells])
  useEffect(() => () => setStatusCells(null), [setStatusCells])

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
        .filter((t) => !['Resolved', 'Cancelled'].includes(t.status))
        .map(taskCtx),
      ...(Array.isArray(deadlinesQ.data) ? deadlinesQ.data : []).map(deadlineCtx),
    ],
    [directives, contracts, waiting, tasksQ.data, deadlinesQ.data],
  )

  const anyNeeds =
    directives.length > 0 || waiting.length > 0 || escalated.length > 0 || meetAsks.length > 0

  // At most three asks on the home (beta.35); the rest wait under
  // Jobs and Decisions, and MoreAsksLine below says so.
  const dirShown = directives.slice(0, 3)
  const ruleShown = waiting.slice(0, Math.max(0, 3 - dirShown.length))
  const meetShown = meetAsks.slice(0, Math.max(0, 3 - dirShown.length - ruleShown.length))
  const showEscalation =
    escalated.length > 0 && dirShown.length + ruleShown.length + meetShown.length < 3
  const moreAsks =
    directives.length -
    dirShown.length +
    (waiting.length - ruleShown.length) +
    (meetAsks.length - meetShown.length) +
    (escalated.length > 0 && !showEscalation ? 1 : 0)

  return (
    <div>
      <div className="zt-stagger space-y-9">
        <GreetingTurn>{greet}</GreetingTurn>

        {dirShown.map((d) =>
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
          asks={meetShown}
          answered={answered}
          mark={mark}
          refresh={meetsQ.refresh}
        />
        {ruleShown.map((p) =>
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
        {showEscalation && <EscalationAsk count={escalated.length} />}
        <MoreAsksLine count={moreAsks} />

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

// ---------- Teacher + Mentor (one home — parity) ----------

function TeacherHome({ role }) {
  const { go, reportNeeds, setStatusCells } = useNav()
  const contractsQ = useApi('/contracts')
  const directivesQ = useApi(`/directives?for_role=${role}`)
  const lessonsQ = useApi('/misconceptions/lessons')
  const feedbackQ = useApi('/feedback')
  const jobsQ = useApi('/evidence/jobs')
  const modulesQ = useApi('/modules')
  const telemetryQ = useApi('/telemetry/recent?limit=40')
  const incidentsQ = useApi('/incidents')
  const miscQ = useApi('/misconceptions')
  const deadlinesQ = useApi('/deadlines')
  const tasksQ = useApi('/tasks')
  const meetsQ = useApi('/meets')
  const [receiptFor, setReceiptFor] = useState(null)
  const [showFeedback, setShowFeedback] = useState(false)
  const [answered, mark] = useAnswered()

  const contracts = Array.isArray(contractsQ.data) ? contractsQ.data : []
  const directives = Array.isArray(directivesQ.data) ? directivesQ.data : []
  const lessons = Array.isArray(lessonsQ.data) ? lessonsQ.data : []
  const draftLessons = lessons.filter((l) => l.status === 'DRAFT')
  const feedback = Array.isArray(feedbackQ.data) ? feedbackQ.data : []
  const unread = feedback.filter((f) => f.status === 'unreviewed')
  const jobs = Array.isArray(jobsQ.data) ? jobsQ.data : []
  const openJobs = jobs.filter((j) => j.status === 'open' && !j.disposition)

  const meetAsks = meetAsksOf(meetsQ.data)
  const noticeTurns = useMeetNoticeTurns(meetsQ, role)
  const sendRef = useRef(null)
  const briefing = useBriefingTurns(role, true, sendRef)
  const needs =
    directives.filter((d) => !answered[`dir-${d.id}`]).length +
    draftLessons.filter((l) => !answered[`lesson-${l.id}`]).length +
    unread.filter((f) => !answered[`fb-${f.id}`]).length +
    meetAsks.filter((m) => !answered[`meet-${m.id}-${m.status}`]).length +
    openJobs.length
  const stillLoading =
    (directivesQ.loading && !directivesQ.data) ||
    (lessonsQ.loading && !lessonsQ.data) ||
    (feedbackQ.loading && !feedbackQ.data) ||
    (jobsQ.loading && !jobsQ.data)
  const greet = greetingLine({
    needs, incidents: incidentsQ.data, loading: stillLoading,
    fact: nextDeadlineFact(deadlinesQ.data, briefing.ownModules),
  })
  const did = useMemo(
    () => settledDid(contracts, [], lessons),
    [contracts, lessons],
  )

  // Personal Jarvis law: a teacher's or mentor's home speaks about
  // THEIR courses — the status cell and the story turns are scoped
  // to their own world, never the department's worst course.
  const ownModuleRows = useMemo(() => {
    const all = Array.isArray(modulesQ.data) ? modulesQ.data : []
    return briefing.ownModules ? all.filter((m) => briefing.ownModules.includes(m.id)) : all
  }, [modulesQ.data, briefing.ownModules])

  useEffect(() => {
    reportNeeds(needs)
  }, [needs, reportNeeds])
  useEffect(() => {
    const cell = worstModuleCell(ownModuleRows)
    if (cell) {
      setStatusCells([
        cell,
        { value: needs, caption: 'Waiting on people', tone: needs > 0 ? 'amber' : 'lime' },
        { value: doneTodayCount(did), caption: 'Done today', tone: 'lime' },
      ])
    }
  }, [ownModuleRows, needs, did, setStatusCells])
  useEffect(() => () => setStatusCells(null), [setStatusCells])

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
        .filter((t) => !['Resolved', 'Cancelled'].includes(t.status))
        .map(taskCtx),
    ],
    [directives, contracts, unread, jobs, deadlinesQ.data, tasksQ.data],
  )

  const anyNeeds =
    directives.length + draftLessons.length + unread.length + openJobs.length + meetAsks.length >
    0

  // At most three asks on the home (beta.35); the rest wait under
  // Jobs and Decisions, and MoreAsksLine below says so.
  const dirShown = directives.slice(0, 3)
  const lessonShown = draftLessons.slice(0, Math.max(0, 3 - dirShown.length))
  const meetShown = meetAsks.slice(
    0,
    Math.max(0, 3 - dirShown.length - lessonShown.length),
  )
  const fbShown = unread.slice(
    0,
    Math.max(0, 3 - dirShown.length - lessonShown.length - meetShown.length),
  )
  const jobShown = openJobs.slice(
    0,
    Math.max(
      0,
      3 - dirShown.length - lessonShown.length - meetShown.length - fbShown.length,
    ),
  )
  const moreAsks =
    directives.length -
    dirShown.length +
    (draftLessons.length - lessonShown.length) +
    (meetAsks.length - meetShown.length) +
    (unread.length - fbShown.length) +
    (openJobs.length - jobShown.length)

  return (
    <div>
      <div className="zt-stagger space-y-9">
        <GreetingTurn>{greet}</GreetingTurn>

        {/* The week's digest, as the first card of the conversation
            (beta.29): the old teaching desk's digest panel, moved
            into the thread where the teacher actually looks. */}
        <DigestPanel />

        {dirShown.map((d) =>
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
        {lessonShown.map((l) =>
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
          asks={meetShown}
          answered={answered}
          mark={mark}
          refresh={meetsQ.refresh}
        />
        {fbShown.map((f) =>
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
        {jobShown.map((j) => (
          <EvidenceAsk key={j.job_id} job={j} />
        ))}
        <MoreAsksLine count={moreAsks} />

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

function StudentHome() {
  const { reportNeeds, setStatusCells } = useNav()
  const studentsQ = useApi('/students')
  const radarQ = useApi('/collision-radar')
  const students = Array.isArray(studentsQ.data) ? studentsQ.data : []
  const [chosen, setChosen] = useState(getStudentId())
  const sid = chosen || students[0]?.id || ''
  const me = students.find((s) => s.id === sid)
  const tQ = useApi(sid ? `/students/${sid}/transparency` : null)
  const meetsQ = useApi(sid ? `/meets?student=${sid}` : null)
  const [receiptFor, setReceiptFor] = useState(null)
  const [answered, mark] = useAnswered()

  const t = tQ.data
  const myCollisions = (radarQ.data?.warnings || []).filter((w) => w.student_id === sid)
  const soon = (t?.deadlines || []).filter((d) => daysLeft(d.due_date) <= 3 && daysLeft(d.due_date) >= 0)
  const overdue = (t?.deadlines || []).filter((d) => daysLeft(d.due_date) < 0)
  const meetAsks = meetAsksOf(meetsQ.data)
  const noticeTurns = useMeetNoticeTurns(meetsQ, 'student')
  const sendRef = useRef(null)
  const briefing = useBriefingTurns('student', Boolean(sid), sendRef)
  const needs =
    myCollisions.length +
    soon.length +
    overdue.length +
    meetAsks.filter((m) => !answered[`meet-${m.id}-${m.status}`]).length
  const settledMine = (t?.actions_affecting_you || []).filter((a) => SETTLED.includes(a.status))

  const greet = greeting()
  const myFact = nextDeadlineFact(t?.deadlines, null)
  const greetText = !t
    ? `${greet}. Let me look at your record.`
    : needs > 0
      ? `${greet}. ${capWord(needs)} thing${needs === 1 ? ' needs' : 's need'} your eye, below.`
      : myFact
        ? `${greet}. Everything is on track with your work — ${myFact}.`
        : `${greet}. Everything is on track with your work.`

  useEffect(() => {
    reportNeeds(needs)
  }, [needs, reportNeeds])
  useEffect(() => {
    if (t?.load) {
      const score = t.load.score
      setStatusCells([
        {
          value: score,
          of: 100,
          caption: `Your workload — ${t.load.band}`,
          tone: score >= 70 ? 'rose' : score >= 40 ? 'amber' : 'lime',
          meter: { pct: score },
        },
        { value: needs, caption: 'Needs your eye', tone: needs > 0 ? 'rose' : 'lime' },
        { value: settledMine.length, caption: 'Decisions about you', tone: 'lime' },
      ])
    }
  }, [t, needs, settledMine.length, setStatusCells])
  useEffect(() => () => setStatusCells(null), [setStatusCells])

  const did = useMemo(
    () =>
      (t?.actions_affecting_you || [])
        .filter((a) => SETTLED.includes(a.status) || a.status === 'ESCALATED')
        .map(studentDidItem),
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

  function pickStudent(v) {
    setChosen(v)
    setStudentId(v)
  }

  const anyNeeds =
    myCollisions.length > 0 || soon.length > 0 || overdue.length > 0 || meetAsks.length > 0

  // At most three asks on the home (beta.35); the rest wait under
  // Jobs and Decisions, and MoreAsksLine below says so.
  const collShown = myCollisions.slice(0, 3)
  const showDeadlineAsk = (soon.length > 0 || overdue.length > 0) && collShown.length < 3
  const meetShown = meetAsks.slice(
    0,
    Math.max(0, 3 - collShown.length - (showDeadlineAsk ? 1 : 0)),
  )
  const moreAsks =
    myCollisions.length -
    collShown.length +
    ((soon.length > 0 || overdue.length > 0) && !showDeadlineAsk ? 1 : 0) +
    (meetAsks.length - meetShown.length)

  return (
    <div>
      {students.length > 0 && (
        <div className="mb-8 flex flex-wrap items-center gap-3 text-[13.5px] text-slate-400">
          <label htmlFor="student-i-am">I am</label>
          <select
            id="student-i-am"
            value={sid}
            onChange={(e) => pickStudent(e.target.value)}
            className="cursor-pointer appearance-none rounded-full bg-panel2 py-[7px] pl-3.5 pr-6 text-[14px] font-medium text-slate-100 outline-none"
          >
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.alias} ({s.roll_no || s.id}) · {s.cohort}
              </option>
            ))}
          </select>
          <span className="text-slate-500">You can only read your own record.</span>
        </div>
      )}

      <div className="zt-stagger space-y-9">
        <GreetingTurn>{greetText}</GreetingTurn>

        {collShown.map((w, i) => (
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
        {showDeadlineAsk && (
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
                <p>
                  <QuietLink
                    onClick={() =>
                      document.getElementById('student-deadlines')?.scrollIntoView({
                        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                          ? 'auto'
                          : 'smooth',
                      })
                    }
                  >
                    See all your deadlines
                  </QuietLink>
                </p>
              </>
            }
          />
        )}

        <MeetAsks
          asks={meetShown}
          answered={answered}
          mark={mark}
          refresh={meetsQ.refresh}
        />
        <MoreAsksLine count={moreAsks} />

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
