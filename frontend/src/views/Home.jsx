import { useMemo, useState } from 'react'
import { getRole, getStudentId, setStudentId } from '../api'
import { useApi } from '../hooks'
import { ReceiptModal } from '../components/ContractCard'
import { CanDoPanel } from '../components/Seamless'
import Hero from '../convo/Hero'
import Thread, { QuietLink, ZTTurn } from '../convo/Thread'
import {
  DirectiveAsk,
  EscalationAsk,
  EvidenceAsk,
  FeedbackAsk,
  LessonAsk,
  RuleAsk,
} from '../convo/Asks'
import { PageLinks, SectionHead, WatchingStrip } from '../convo/Watching'
import { useNav } from '../convo/nav'
import {
  capWord,
  didItem,
  greeting,
  lessonDidItem,
  moduleAlertSentence,
  numWord,
  taskDidItem,
} from '../convo/sentences'
import { kindWord, plainAction, plainOutcome } from '../plain'
import {
  AppealSection,
  EvidenceExplainerSection,
  HoldsSection,
  LoadSection,
  ReceiptsSection,
  daysLeft,
} from '../convo/StudentSections'

// The role homes (beta.21): the conversation is the mainhouse for
// every role. Each home is composed the same way — the hero with one
// live status sentence, what ZeroTape did, what needs you (asked in
// sentences, with the real actions wired), the thread with the
// composer, what ZeroTape is watching, and the doors to the pages.
// Every sentence traces to an API response; nothing is composed from
// anything else. Teacher and Mentor share one home, exactly (parity).

const SETTLED = ['COMMITTED', 'REJECTED']
const IN_FLIGHT = ['PROPOSED', 'OBJECTED', 'COUNTERED', 'VOTING', 'ESCALATED', 'ON_HOLD']

export default function Home() {
  const role = getRole()
  if (role === 'student') return <StudentHome />
  if (role === 'teacher' || role === 'mentor') return <TeacherHome role={role} />
  return <StaffHome role={role} />
}

// ---------- shared pieces ----------

function DidList({ items, onReceipt }) {
  return (
    <section aria-label="What ZeroTape did">
      <SectionHead kicker="What ZeroTape did" title="Work already finished." />
      {items.length === 0 ? (
        <p className="text-[16px] leading-relaxed text-slate-400">
          Nothing finished yet — when I complete a piece of work, it will be listed here.
        </p>
      ) : (
        <ul className="space-y-4">
          {items.map((it, i) => (
            <li
              key={it.key}
              className="cv-fade flex items-baseline gap-3.5"
              style={{ animationDelay: `${i * 70}ms` }}
            >
              <span
                className={`mt-[3px] h-2.5 w-2.5 shrink-0 translate-y-[-2px] rounded-full ${it.tone === 'rose' ? 'bg-zt-rose' : 'bg-zt-teal'}`}
                aria-hidden="true"
              />
              <p className="min-w-0 flex-1 text-[16.5px] leading-[1.6] text-slate-100">
                {it.text}{' '}
                {it.contractId && (
                  <QuietLink onClick={() => onReceipt(it.contractId)}>Receipt</QuietLink>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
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

function statusFor({ needs, incidents, loading }) {
  const open = (incidents || []).filter((i) => i.status !== 'resolved')
  const greet = greeting()
  if (loading) {
    // Never flash a calm "everything is on track" before the record
    // has actually been read.
    return {
      status: `${greet}. Let me look at everything.`,
      sub: 'One moment — I am checking what needs you and what I have finished.',
    }
  }
  if (open.length > 0) {
    const message = String(open[0].message || 'something is wrong')
    return {
      status: (
        <>
          {greet}. <span className="text-zt-rose">There is a system problem: {message.charAt(0).toUpperCase() + message.slice(1)}</span>
        </>
      ),
      sub:
        needs > 0
          ? `${capWord(needs)} thing${needs === 1 ? ' needs' : 's need'} you, below. Everything else is being looked after.`
          : 'Everything else is being looked after.',
    }
  }
  if (needs > 0) {
    return {
      status: `${greet}. ${capWord(needs)} thing${needs === 1 ? ' needs' : 's need'} you.`,
      sub: 'Everything else is being looked after. What I finished is just below, and what I still need is under it.',
    }
  }
  return {
    status: `${greet}. Everything is on track.`,
    sub: 'Nothing needs you right now. I will write here when something does.',
  }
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

const STAFF_LINKS = [
  { label: 'Decisions and receipts', line: 'every decision the helpers made, with its proof', route: { name: 'decisions' } },
  { label: 'Courses', line: 'every course, its health, and the course pages', route: { name: 'courses' } },
  { label: 'Rule book', line: 'the rules running now, and how a new one is suggested', route: { name: 'rules' } },
  { label: 'Challenges and directions', line: 'decisions people questioned, and the Dean’s directions', route: { name: 'challenges' } },
  { label: 'Check work', line: 'work that looked alike, checked by a person', route: { name: 'evidence' } },
  { label: 'Check a receipt', line: 'type in a check code and see if the record still matches', route: { name: 'receipt-check' } },
]

// ---------- Dean + Assistant ----------

function StaffHome({ role }) {
  const { go } = useNav()
  const isDean = role === 'dean'
  const contractsQ = useApi('/contracts')
  const directivesQ = useApi(`/directives?for_role=${role}`)
  const proposalsQ = useApi(isDean ? '/rules/proposals' : null)
  const tasksQ = useApi('/tasks')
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
  const { status, sub } = statusFor({ needs, incidents: incidentsQ.data, loading: stillLoading })
  const did = useMemo(
    () => settledDid(contracts, tasksQ.data, []),
    [contracts, tasksQ.data],
  )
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

  const links = [
    ...STAFF_LINKS,
    {
      label: isDean ? 'The university, in full' : 'Office tools',
      line: isDean
        ? 'the counts, the what-if test, the brain and the helpers'
        : 'your office tasks and the rest of your tools',
      route: { name: 'more' },
    },
    { label: 'Controller', line: 'the developer surface — everything, in full detail', route: { name: 'controller' } },
  ]

  return (
    <div className="space-y-14">
      <Hero status={status} sub={sub} />

      <DidList items={did} onReceipt={setReceiptFor} />

      {(directives.length > 0 || waiting.length > 0 || escalated.length > 0) && (
        <section aria-label="Needs you" className="space-y-9">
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
          {escalated.length > 0 && <EscalationAsk count={escalated.length} decider={!isDean} />}
        </section>
      )}

      <section aria-label="The conversation">
        <SectionHead kicker="The conversation" title="Ask me anything." />
        <Thread seedTurns={seeds} />
      </section>

      <WatchingStrip />
      <PageLinks items={links} />
      <CanDoPanel />
      {receiptFor && <ReceiptModal contractId={receiptFor} onClose={() => setReceiptFor(null)} />}
    </div>
  )
}

// ---------- Teacher + Mentor (one home — parity) ----------

function TeacherHome({ role }) {
  const { go } = useNav()
  const contractsQ = useApi('/contracts')
  const directivesQ = useApi(`/directives?for_role=${role}`)
  const lessonsQ = useApi('/misconceptions/lessons')
  const feedbackQ = useApi('/feedback')
  const jobsQ = useApi('/evidence/jobs')
  const modulesQ = useApi('/modules')
  const telemetryQ = useApi('/telemetry/recent?limit=40')
  const incidentsQ = useApi('/incidents')
  const miscQ = useApi('/misconceptions')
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
  const { status, sub } = statusFor({ needs, incidents: incidentsQ.data, loading: stillLoading })
  const did = useMemo(
    () => settledDid(contracts, [], lessons),
    [contracts, lessons],
  )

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

  const links = [
    ...STAFF_LINKS,
    { label: 'Your teaching desk', line: 'your week at a glance, lessons, students who need a look, tasks', route: { name: 'more' } },
    { label: 'Controller', line: 'the developer surface — everything, in full detail', route: { name: 'controller' } },
  ]

  const anyNeeds = directives.length + draftLessons.length + unread.length + openJobs.length > 0

  return (
    <div className="space-y-14">
      <Hero status={status} sub={sub} />

      <DidList items={did} onReceipt={setReceiptFor} />

      {anyNeeds && (
        <section aria-label="Needs you" className="space-y-9">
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
        </section>
      )}

      <section aria-label="The conversation">
        <SectionHead kicker="The conversation" title="Ask me anything." />
        <Thread seedTurns={seeds} />
      </section>

      <WatchingStrip />
      <PageLinks items={links} />
      <CanDoPanel />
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

  const greet = greeting()
  const status = !t
    ? `${greet}. Let me look at your record.`
    : needs > 0
      ? `${greet}. ${capWord(needs)} thing${needs === 1 ? ' needs' : 's need'} your eye, below.`
      : `${greet}. Everything is on track with your work.`
  const sub = t?.load
    ? `Your workload right now is ${t.load.band} — ${t.load.explain.charAt(0).toLowerCase() + t.load.explain.slice(1)}.`
    : 'This page only ever shows your own record.'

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

  const links = [
    { label: 'Rule book', line: 'the rules the helpers follow — the same ones that govern decisions about you', route: { name: 'rules' } },
    { label: 'Check a receipt', line: 'type in a check code and see if the record still matches', route: { name: 'receipt-check' } },
  ]

  return (
    <div className="space-y-14">
      <Hero status={status} sub={sub} />

      {students.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-3 text-[13.5px] text-slate-400">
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

      {(myCollisions.length > 0 || soon.length > 0 || overdue.length > 0) && (
        <section aria-label="Needs you" className="space-y-9">
          {myCollisions.map((w, i) => (
            <ZTTurn key={i} tag={{ text: 'Needs you', tone: 'rose' }}>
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
            </ZTTurn>
          ))}
          {(soon.length > 0 || overdue.length > 0) && (
            <ZTTurn tag={{ text: 'Needs you', tone: 'rose' }}>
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
            </ZTTurn>
          )}
        </section>
      )}

      <section aria-label="The conversation">
        <SectionHead kicker="The conversation" title="Ask me anything." />
        <Thread
          seedTurns={seeds}
          starters={[
            'What has been decided about me?',
            'Are any deadlines piling up?',
            'What needs my attention this week?',
          ]}
        />
      </section>

      {sid && (
        <>
          <LoadSection sid={sid} tQ={tQ} />
          <ReceiptsSection tQ={tQ} />
          <AppealSection tQ={tQ} alias={me?.alias || sid} />
          <HoldsSection tQ={tQ} />
          <EvidenceExplainerSection />
        </>
      )}

      <WatchingStrip />
      <PageLinks items={links} />
      <CanDoPanel />
      {receiptFor && <ReceiptModal contractId={receiptFor} onClose={() => setReceiptFor(null)} />}
    </div>
  )
}
