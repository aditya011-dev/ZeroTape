import { useEffect, useMemo, useState } from 'react'
import { getRole, getStudentId, setStudentId } from '../api'
import { useApi } from '../hooks'
import { ReceiptModal } from '../components/ContractCard'
import { CanDoPanel } from '../components/Seamless'
import Thread, { QuietLink, ZTTurn } from '../convo/Thread'
import {
  DirectiveAsk,
  EscalationAsk,
  EvidenceAsk,
  FeedbackAsk,
  LessonAsk,
  RuleAsk,
} from '../convo/Asks'
import { WatchingStrip } from '../convo/Watching'
import { useNav } from '../convo/nav'
import {
  capWord,
  didItem,
  greeting,
  lessonDidItem,
  moduleAlertSentence,
  taskDidItem,
} from '../convo/sentences'
import { kindWord, plainAction, plainOutcome } from '../plain'
import {
  AppealSection,
  EvidenceExplainerSection,
  HoldsSection,
  LoadSection,
  NotesSection,
  ReceiptsSection,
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

// "Earlier today" — a dayline over one-line finished work.
function DidList({ items, onReceipt }) {
  return (
    <section aria-label="What ZeroTape did">
      <div className="flex items-center gap-3 text-[11px] font-medium uppercase tracking-[0.18em] text-slate-600 after:h-px after:flex-1 after:bg-line">
        Earlier today
      </div>
      {items.length === 0 ? (
        <p className="mt-3.5 text-[14.5px] leading-relaxed text-slate-400">
          Nothing finished yet — when I complete a piece of work, it will be listed here.
        </p>
      ) : (
        <ul className="mt-3.5">
          {items.map((it, i) => {
            // The shell's voice drops the leading "I" ("Gave Asha five
            // more days…"); the sentence underneath is unchanged.
            const text = it.text.replace(/^I /, '')
            return (
              <li
                key={it.key}
                className="sh-rise mb-[11px] flex items-baseline gap-[11px]"
                style={{ '--d': `${0.05 + i * 0.06}s` }}
              >
                <span
                  className={`relative -top-px h-[7px] w-[7px] shrink-0 rounded-full ${it.tone === 'rose' ? 'bg-zt-rose' : 'bg-zt-teal'}`}
                  aria-hidden="true"
                />
                <p className="min-w-0 max-w-[620px] flex-1 text-[14.5px] leading-[1.5] text-slate-300">
                  {text.charAt(0).toUpperCase() + text.slice(1)}{' '}
                  {it.contractId && (
                    <QuietLink onClick={() => onReceipt(it.contractId)}>Receipt</QuietLink>
                  )}
                </p>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

// The greeting: one line inside the thread, in ZeroTape's voice.
function GreetingTurn({ children }) {
  return (
    <ZTTurn>
      <p className="text-[17px] font-medium leading-[1.5] text-slate-50">{children}</p>
    </ZTTurn>
  )
}

// The closing line of the needs-you run.
function ClosingTurn({ needs }) {
  return (
    <ZTTurn>
      <p className="text-[15.5px] leading-[1.55] text-slate-300">
        {needs > 0
          ? 'Everything else is being looked after.'
          : 'That is everything for now. I will write here when something new needs you.'}
      </p>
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
    kind: 'contract', id: c.contract_id, label: plainAction(c),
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

// Turns that report what is happening: failing courses, the record's
// latest moves, and anything still being worked on. Shared by the
// staff homes; every line comes from a real response.
function storyTurns({ modules, telemetry, contracts, go }) {
  const turns = []
  const alerts = (modules || []).filter((m) => m.alert)
  if (alerts.length > 0) {
    turns.push(
      <ZTTurn key="alerts">
        {alerts.map((m) => (
          <p key={m.id}>
            {moduleAlertSentence(m)} I am watching it closely, and help is being arranged.{' '}
            <QuietLink onClick={() => go({ name: 'course', id: m.id })}>See the course</QuietLink>
          </p>
        ))}
      </ZTTurn>,
    )
  }
  const events = Array.isArray(telemetry) ? [...telemetry].reverse().slice(0, 5) : []
  if (events.length > 0) {
    turns.push(
      <ZTTurn key="events">
        <p className="text-slate-300">The latest from the record:</p>
        {events.map((item, i) => (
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
            Still being worked on: {plainAction(c).charAt(0).toLowerCase() + plainAction(c).slice(1)} —{' '}
            {plainOutcome(c)}.
          </p>
        ))}
      </ZTTurn>,
    )
  }
  return turns
}

// The greeting line, composed from the real record: never a calm
// "everything is on track" before the record has actually been read,
// and a system problem is said out loud, in rose.
function greetingLine({ needs, incidents, loading }) {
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
  return `${greet}. Everything is on track.`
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
  const [receiptFor, setReceiptFor] = useState(null)
  const [answered, mark] = useAnswered()

  const contracts = Array.isArray(contractsQ.data) ? contractsQ.data : []
  const directives = Array.isArray(directivesQ.data) ? directivesQ.data : []
  const waiting = (Array.isArray(proposalsQ.data) ? proposalsQ.data : []).filter(
    (p) => p.status === 'waiting',
  )
  const escalated = contracts.filter((c) => c.status === 'ESCALATED')
  const needs =
    directives.filter((d) => !answered[`dir-${d.id}`]).length +
    waiting.filter((p) => !answered[`rule-${p.id}`]).length +
    escalated.length
  const stillLoading =
    (contractsQ.loading && !contractsQ.data) ||
    (directivesQ.loading && !directivesQ.data) ||
    (isDean && proposalsQ.loading && !proposalsQ.data)
  const greet = greetingLine({ needs, incidents: incidentsQ.data, loading: stillLoading })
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

  const anyNeeds = directives.length > 0 || waiting.length > 0 || escalated.length > 0

  return (
    <div>
      <DidList items={did} onReceipt={setReceiptFor} />

      <div className="mt-9 space-y-9">
        <GreetingTurn>{greet}</GreetingTurn>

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

        {!stillLoading && <ClosingTurn needs={anyNeeds ? needs : 0} />}

        <Thread seedTurns={seeds} contextItems={centreContext} />
      </div>

      <div className="mt-14 space-y-12">
        <WatchingStrip />
        <CanDoPanel />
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
  const [receiptFor, setReceiptFor] = useState(null)
  const [answered, mark] = useAnswered()

  const contracts = Array.isArray(contractsQ.data) ? contractsQ.data : []
  const directives = Array.isArray(directivesQ.data) ? directivesQ.data : []
  const lessons = Array.isArray(lessonsQ.data) ? lessonsQ.data : []
  const draftLessons = lessons.filter((l) => l.status === 'DRAFT')
  const feedback = Array.isArray(feedbackQ.data) ? feedbackQ.data : []
  const unread = feedback.filter((f) => f.status === 'unreviewed')
  const jobs = Array.isArray(jobsQ.data) ? jobsQ.data : []
  const openJobs = jobs.filter((j) => j.status === 'open' && !j.disposition)

  const needs =
    directives.filter((d) => !answered[`dir-${d.id}`]).length +
    draftLessons.filter((l) => !answered[`lesson-${l.id}`]).length +
    unread.filter((f) => !answered[`fb-${f.id}`]).length +
    openJobs.length
  const stillLoading =
    (directivesQ.loading && !directivesQ.data) ||
    (lessonsQ.loading && !lessonsQ.data) ||
    (feedbackQ.loading && !feedbackQ.data) ||
    (jobsQ.loading && !jobsQ.data)
  const greet = greetingLine({ needs, incidents: incidentsQ.data, loading: stillLoading })
  const did = useMemo(
    () => settledDid(contracts, [], lessons),
    [contracts, lessons],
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

  const seeds = useMemo(() => {
    const base = storyTurns({ modules: modulesQ.data, telemetry: telemetryQ.data, contracts, go })
    const clusters = miscQ.data?.clusters || []
    if (clusters.length > 0) {
      const c = clusters[0]
      base.push(
        <ZTTurn key="cluster">
          <p>
            {capWord(c.size)} students missed the same question in {c.module} — “{c.question}”. When
            you are ready, a five-minute lesson can be drafted from it on your teaching desk.
          </p>
        </ZTTurn>,
      )
    }
    return base
  }, [modulesQ.data, telemetryQ.data, contracts, miscQ.data, go])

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

  const anyNeeds = directives.length + draftLessons.length + unread.length + openJobs.length > 0

  return (
    <div>
      <DidList items={did} onReceipt={setReceiptFor} />

      <div className="mt-9 space-y-9">
        <GreetingTurn>{greet}</GreetingTurn>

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

        {!stillLoading && <ClosingTurn needs={anyNeeds ? needs : 0} />}

        <Thread seedTurns={seeds} contextItems={centreContext} />
      </div>

      <div className="mt-14 space-y-12">
        <WatchingStrip />
        <CanDoPanel />
      </div>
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
  const [receiptFor, setReceiptFor] = useState(null)

  const t = tQ.data
  const myCollisions = (radarQ.data?.warnings || []).filter((w) => w.student_id === sid)
  const soon = (t?.deadlines || []).filter((d) => daysLeft(d.due_date) <= 3 && daysLeft(d.due_date) >= 0)
  const overdue = (t?.deadlines || []).filter((d) => daysLeft(d.due_date) < 0)
  const needs = myCollisions.length + soon.length + overdue.length
  const settledMine = (t?.actions_affecting_you || []).filter((a) => SETTLED.includes(a.status))

  const greet = greeting()
  const greetText = !t
    ? `${greet}. Let me look at your record.`
    : needs > 0
      ? `${greet}. ${capWord(needs)} thing${needs === 1 ? ' needs' : 's need'} your eye, below.`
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
            Every decision that affects you carries a receipt you can check — they are all under
            “My receipts” below, and if one looks wrong, you can appeal it from this page.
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

  const anyNeeds = myCollisions.length > 0 || soon.length > 0 || overdue.length > 0

  return (
    <div>
      {students.length > 0 && (
        <div className="mb-8 flex flex-wrap items-center gap-3 text-[13.5px] text-slate-400">
          <label htmlFor="student-i-am">I am</label>
          <select
            id="student-i-am"
            value={sid}
            onChange={(e) => pickStudent(e.target.value)}
            className="cursor-pointer rounded-full border border-line bg-panel2 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
          >
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.alias} ({s.id}) · {s.cohort}
              </option>
            ))}
          </select>
          <span className="text-slate-500">
            For this demo, the system only lets a student read their own record.
          </span>
        </div>
      )}

      <DidList items={did} onReceipt={setReceiptFor} />

      <div className="mt-9 space-y-9">
        <GreetingTurn>{greetText}</GreetingTurn>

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


        {t && <ClosingTurn needs={anyNeeds ? needs : 0} />}

        <Thread
          seedTurns={seeds}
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

      {sid && (
        <div className="mt-14">
          <LoadSection sid={sid} tQ={tQ} />
          <NotesSection tQ={tQ} />
          <ReceiptsSection tQ={tQ} />
          <AppealSection tQ={tQ} alias={me?.alias || sid} />
          <HoldsSection tQ={tQ} />
          <EvidenceExplainerSection />
        </div>
      )}

      <div className="mt-14 space-y-12">
        <WatchingStrip />
        <CanDoPanel />
      </div>
      {receiptFor && <ReceiptModal contractId={receiptFor} onClose={() => setReceiptFor(null)} />}
    </div>
  )
}
