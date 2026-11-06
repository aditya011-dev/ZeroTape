import { useState } from 'react'
import { BookOpen, CheckCheck, ClipboardList, Eye, PencilLine, Send, ThumbsDown, ThumbsUp } from 'lucide-react'
import { api, getRole } from '../api'
import { useApi } from '../hooks'
import { ActionButton, ChunkBar, Panel, PanelState, fmtTs } from '../components/ui'
import EvidenceReport from '../components/EvidenceReport'
import DigestPanel from '../components/DigestPanel'
import EvidenceIntake from '../components/EvidenceIntake'
import CoursesPanel from '../components/CoursesPanel'
import TasksPanel from '../components/TasksPanel'
import AskPanel from '../components/AskPanel'
import DirectiveAnswers from '../components/DirectiveAnswers'
import SeeMore from '../components/SeeMore'
import { CanDoPanel, StatusLine, WatchesStrip, WhatsHappening } from '../components/Seamless'
import { humanize } from '../plain'

// Teacher / Mentor console, seamless (beta.17). Teacher and Mentor share
// this console completely — same tools, same access, neither above the
// other. The shape: one status line; a needs-you zone holding ONLY what
// waits for this person (lessons to approve, feedback to read, work to
// decide on); the plain-words digest; what is happening; what ZeroTape
// watches; then the working areas behind "See more" doors. Everything
// here is decision SUPPORT: the at-risk list is an explainable score,
// lessons stay drafts until a teacher approves them, and evidence is
// per-method similarity evidence that a human decides on. The system
// never grades, never accuses, never decides alone.

const BAND_STYLES = {
  low: 'border-zt-teal/40 bg-zt-teal/10 text-zt-teal',
  moderate: 'border-zt-cyan/40 bg-zt-cyan/10 text-zt-cyan',
  high: 'border-zt-yellow/40 bg-zt-yellow/10 text-zt-yellow',
  critical: 'border-zt-rose/40 bg-zt-rose/10 text-zt-rose',
}

// Bar tone for the load level bar, keyed by the backend's own band.
const BAND_TONE = {
  low: 'lime',
  moderate: 'blue',
  high: 'amber',
  critical: 'rose',
}

export default function Teacher() {
  const [queueNonce, setQueueNonce] = useState(0)
  const [lessonsNonce, setLessonsNonce] = useState(0)
  const lessonsQ = useApi('/misconceptions/lessons')
  const feedbackQ = useApi('/feedback')
  const jobsQ = useApi('/evidence/jobs')
  const dirQ = useApi(`/directives?for_role=${getRole()}`)

  const lessons = Array.isArray(lessonsQ.data) ? lessonsQ.data : []
  const draftLessons = lessons.filter((l) => l.status === 'DRAFT')
  const feedback = Array.isArray(feedbackQ.data) ? feedbackQ.data : []
  const unreadFeedback = feedback.filter((f) => f.status === 'unreviewed')
  const jobs = Array.isArray(jobsQ.data) ? jobsQ.data : []
  const openJobs = jobs.filter((j) => j.status === 'open' && !j.disposition)
  const openDirectives = Array.isArray(dirQ.data) ? dirQ.data : []

  const needs = draftLessons.length + unreadFeedback.length + openJobs.length + openDirectives.length
  const anyLoaded = lessonsQ.data || feedbackQ.data || jobsQ.data || dirQ.data

  function bumpLessons() {
    lessonsQ.refresh()
    setLessonsNonce((n) => n + 1)
  }

  return (
    <div className="space-y-5">
      <StatusLine needs={anyLoaded ? needs : 0} />

      <DirectiveAnswers />

      {needs > 0 && (
        <Panel title="Needs you" kicker="Waiting for you">
          <div className="space-y-6">
            {draftLessons.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-slate-100">
                  Lessons waiting for your yes{' '}
                  <span className="ml-1 rounded-full border border-zt-yellow/40 bg-zt-yellow/10 px-2 py-0.5 text-[11px] font-semibold text-zt-yellow">
                    {draftLessons.length}
                  </span>
                </h3>
                <p className="mb-3 text-xs leading-relaxed text-slate-500">
                  ZeroTape drafted these short lessons from the questions your class keeps
                  getting wrong. Nothing reaches students until you say yes — read it, change
                  it, or say no.
                </p>
                <div className="space-y-2.5">
                  {[...draftLessons].reverse().map((l) => (
                    <LessonCard key={l.id} lesson={l} onReviewed={bumpLessons} />
                  ))}
                </div>
              </div>
            )}

            {unreadFeedback.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-slate-100">
                  Feedback waiting for a read{' '}
                  <span className="ml-1 rounded-full border border-zt-yellow/40 bg-zt-yellow/10 px-2 py-0.5 text-[11px] font-semibold text-zt-yellow">
                    {unreadFeedback.length}
                  </span>
                </h3>
                <p className="mb-3 text-xs leading-relaxed text-slate-500">
                  People wrote this for a person to read. Unread feedback changes nothing —
                  reading it is what counts.
                </p>
                <FeedbackReviewList items={unreadFeedback} onReviewed={feedbackQ.refresh} />
              </div>
            )}

            {openJobs.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-slate-100">
                  Work waiting for your decision{' '}
                  <span className="ml-1 rounded-full border border-zt-yellow/40 bg-zt-yellow/10 px-2 py-0.5 text-[11px] font-semibold text-zt-yellow">
                    {openJobs.length}
                  </span>
                </h3>
                <div className="space-y-1.5">
                  {openJobs.map((j) => (
                    <p key={j.job_id} className="rounded-md border border-line bg-panel2 px-3 py-2 text-sm text-slate-300">
                      Comparison <span className="font-mono text-zt-cyan">{j.job_id}</span> — {j.pairs} pair(s)
                      looked alike enough to check. Your decision is in the “Check work” area below.
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Panel>
      )}

      <DigestPanel kicker="Your week" />

      <Panel title="What is happening" kicker="The latest, in plain words">
        <WhatsHappening />
      </Panel>

      <Panel title="What ZeroTape watches for you" kicker="Always watching">
        <WatchesStrip />
      </Panel>

      <CanDoPanel />

      <div id="teacher-evidence" className="space-y-5">
        <EvidenceIntake onCreated={() => { setQueueNonce((n) => n + 1); jobsQ.refresh() }} kicker="Check work" />
        <EvidenceQueuePanel key={queueNonce} />
      </div>

      <SeeMore label="Students who need a look">
        <AtRiskPanel />
      </SeeMore>

      <SeeMore label="Shared mistakes — where lessons come from">
        <MisconceptionsPanel key={lessonsNonce} onLessonsChanged={bumpLessons} />
      </SeeMore>

      <SeeMore label="Courses, tasks, feedback and questions">
        <CoursesPanel />
        <TasksPanel title="Teaching tasks" />
        <FeedbackPanel />
        <AskPanel />
      </SeeMore>
    </div>
  )
}

// Feedback that nobody has read yet. "Mark as read" records a real review
// (POST /feedback/{id}/review) — the note stays in the permanent record.
function FeedbackReviewList({ items, onReviewed }) {
  const [busyId, setBusyId] = useState('')
  const [fail, setFail] = useState(null)

  async function markRead(f) {
    setBusyId(f.id)
    setFail(null)
    try {
      await api.post(`/feedback/${f.id}/review`, { reviewer: getRole(), disposition: 'read_and_noted' })
      onReviewed()
    } catch (e) {
      setFail(e.message)
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="space-y-2">
      {items.map((f) => (
        <article key={f.id} className="rounded-lg border border-line bg-panel2 p-3">
          <p className="text-sm leading-relaxed text-slate-200">{f.text}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-500">
              from {f.submitter} · {humanize(f.category)}
              {f.contract_id ? <> · about decision <span className="font-mono">{f.contract_id}</span></> : null}
            </span>
            <span className="ml-auto">
              <ActionButton busy={busyId === f.id} onClick={() => markRead(f)} tone="approve">
                <CheckCheck size={13} /> Mark as read
              </ActionButton>
            </span>
          </div>
        </article>
      ))}
      {fail && <p className="text-xs text-red-400">{fail}</p>}
    </div>
  )
}

function AtRiskPanel() {
  const { data, error, loading, refresh } = useApi('/students/at-risk')
  const rows = data?.at_risk || []
  return (
    <Panel
      title="At-risk students — the workload score, explained"
      kicker="At-risk students"
      right={
        <button onClick={refresh} className="text-xs text-slate-400 transition hover:text-zt-cyan">
          Refresh
        </button>
      }
    >
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        Students whose workload or grades need a look.
      </p>
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && !!data && rows.length === 0}
        emptyText="Nobody needs attention right now — students appear here when their workload or grades start slipping."
        onRetry={refresh}
      />
      {data && rows.length > 0 && (
        <div className="space-y-2.5">
          {rows.map((s) => (
            <article key={s.id} className="rounded-lg border border-line bg-panel2 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-semibold text-slate-100">{s.alias}</span>
                <span className="font-mono text-[11px] text-slate-500">
                  {s.id} · {s.cohort}
                </span>
                <span className="ml-auto flex items-baseline gap-2">
                  <span className="text-2xl font-semibold leading-none text-slate-50">{s.load.score}</span>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold ${BAND_STYLES[s.load.band] || BAND_STYLES.low}`}
                  >
                    {s.load.band} workload
                  </span>
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                {s.deadlines_7d} deadline(s) in the next 7 days · grades{' '}
                {s.grade_drop_pct > 0
                  ? `${s.grade_drop_pct}% down`
                  : s.grade_drop_pct < 0
                    ? `${Math.abs(s.grade_drop_pct)}% up`
                    : 'steady'}{' '}
                · modules {(s.modules || []).join(', ')}
              </p>
              <div
                className="mt-2.5"
                role="img"
                aria-label={`Workload ${s.load.score} of 100 (${s.load.band})`}
              >
                <ChunkBar pct={Number(s.load.score) || 0} tone={BAND_TONE[s.load.band] || 'lime'} />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                workload {s.load.score} of 100 · {s.load.band}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{s.load.explain}</p>
            </article>
          ))}
        </div>
      )}
      {data && (
        <div className="mt-3 space-y-1 border-t border-line/60 pt-3 text-xs leading-relaxed text-slate-500">
          <p>
            <span className="font-medium text-slate-400">How this list is made:</span> {data.method}
          </p>
          <p>
            <span className="font-medium text-slate-400">How the score is worked out:</span>{' '}
            {data.formula}
          </p>
          <p>
            {data.opt_out_note} ({data.opted_out_excluded} left out.)
          </p>
        </div>
      )}
    </Panel>
  )
}

// ---------------- misconceptions + micro-lessons ----------------

function MisconceptionsPanel({ onLessonsChanged }) {
  const clustersQ = useApi('/misconceptions')
  const lessonsQ = useApi('/misconceptions/lessons')
  const clusters = clustersQ.data?.clusters || []
  const lessons = Array.isArray(lessonsQ.data) ? lessonsQ.data : []
  const [drafting, setDrafting] = useState('')
  const [note, setNote] = useState(null)

  async function draft(clusterId) {
    setDrafting(clusterId)
    setNote(null)
    try {
      const lesson = await api.post(`/misconceptions/${clusterId}/micro-lesson`)
      setNote({ ok: true, text: `Draft created: “${lesson.title}” — it is waiting at the top of this page for a teacher or mentor to say yes.` })
      lessonsQ.refresh()
      onLessonsChanged?.()
    } catch (e) {
      setNote({ ok: false, text: e.message })
    } finally {
      setDrafting('')
    }
  }

  function reviewed() {
    lessonsQ.refresh()
    onLessonsChanged?.()
  }

  return (
    <Panel title="Shared mistakes & short lessons" kicker="Shared mistakes">
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        {clustersQ.data?.method ||
          'Students are grouped by the exact question or topic they got wrong, biggest group first.'}{' '}
        Drafting a short lesson never sends anything to students — a teacher or mentor reviews
        and approves it first.
      </p>
      <PanelState
        loading={clustersQ.loading}
        error={clustersQ.error}
        empty={!clustersQ.loading && !clustersQ.error && clusters.length === 0}
        emptyText="No shared mistakes right now — when students keep missing the same question, it shows up here so you can draft a short lesson."
        onRetry={clustersQ.refresh}
      />
      {clusters.length > 0 && (
        <div className="space-y-2.5">
          {clusters.map((c) => (
            <article key={c.cluster_id} className="rounded-lg border border-line bg-panel2 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-ink px-2 py-0.5 font-mono text-[11px] text-zt-cyan">{c.module}</span>
                <span className="text-sm font-medium text-slate-100">{c.topic}</span>
                <span className="ml-auto text-xs text-slate-500">
                  {c.wrong} of {c.attempts} attempts wrong · {c.size} student(s)
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Question: <span className="text-slate-200">{c.question}</span>
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Students who missed it: {(c.students_wrong || []).join(', ') || '—'}
              </p>
              <div className="mt-2.5">
                <ActionButton onClick={() => draft(c.cluster_id)} busy={drafting === c.cluster_id}>
                  <BookOpen size={13} /> Draft a 5-minute lesson
                </ActionButton>
              </div>
            </article>
          ))}
        </div>
      )}
      {note && (
        <p className={`mt-3 text-sm leading-relaxed ${note.ok ? 'text-zt-teal' : 'text-red-400'}`}>{note.text}</p>
      )}

      <div className="mt-5 border-t border-line/60 pt-4">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
          All short lessons — drafts and finished reviews
        </h3>
        <PanelState
          loading={lessonsQ.loading}
          error={lessonsQ.error}
          empty={!lessonsQ.loading && !lessonsQ.error && lessons.length === 0}
          emptyText="No short lessons drafted yet. Draft one from a group above."
          onRetry={lessonsQ.refresh}
        />
        {lessons.length > 0 && (
          <div className="space-y-2.5">
            {[...lessons].reverse().map((l) => (
              <LessonCard key={l.id} lesson={l} onReviewed={reviewed} />
            ))}
          </div>
        )}
      </div>
    </Panel>
  )
}

const LESSON_STATUS = {
  DRAFT: 'border-zt-yellow/40 bg-zt-yellow/10 text-zt-yellow',
  APPROVED: 'border-zt-teal/40 bg-zt-teal/10 text-zt-teal',
  REJECTED: 'border-red-400/40 bg-red-400/10 text-red-300',
}

const LESSON_WORDS = { DRAFT: 'Waiting for a yes', APPROVED: 'Approved', REJECTED: 'Turned down' }

function LessonCard({ lesson: l, onReviewed }) {
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [title, setTitle] = useState(l.title)
  const [keyPoints, setKeyPoints] = useState((l.key_points || []).join('\n'))
  const [worked, setWorked] = useState(l.worked_example || '')
  const [checks, setChecks] = useState(
    (l.check_questions || []).map((cq) => (typeof cq === 'string' ? cq : cq.q || '')).join('\n')
  )

  async function review(disposition) {
    setBusy(disposition)
    setFeedback(null)
    try {
      const body = { reviewer: getRole(), disposition }
      if (disposition === 'approved_with_edits') {
        body.edits = {
          title: title.trim() || l.title,
          key_points: keyPoints.split('\n').map((s) => s.trim()).filter(Boolean),
          worked_example: worked,
          check_questions: checks.split('\n').map((s) => s.trim()).filter(Boolean),
        }
      }
      const out = await api.patch(`/misconceptions/lessons/${l.id}`, body)
      setFeedback({ ok: true, text: `Saved. The lesson is now: ${LESSON_WORDS[out.status] || out.status}.` })
      setEditing(false)
      onReviewed()
    } catch (e) {
      setFeedback({ ok: false, text: e.message })
    } finally {
      setBusy('')
    }
  }

  const inputCls =
    'w-full rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60'
  const labelCls = 'mb-1 block text-[11px] uppercase tracking-wide text-slate-500'

  return (
    <article className="rounded-lg border border-line bg-panel2 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${LESSON_STATUS[l.status] || LESSON_STATUS.DRAFT}`}
        >
          {LESSON_WORDS[l.status] || l.status}
        </span>
        <span className="font-mono text-[11px] text-slate-500">
          {l.id} · {l.module}
        </span>
        <span className="ml-auto text-[11px] text-slate-500">{fmtTs(l.created_at)}</span>
      </div>
      <h4 className="mt-2 text-sm font-semibold text-slate-100">{l.title}</h4>
      <p className="mt-0.5 text-xs text-slate-500">
        For question “{l.question}” · for students: {(l.audience || []).join(', ') || '—'}
      </p>
      {Array.isArray(l.key_points) && l.key_points.length > 0 && (
        <ul className="mt-2 list-inside list-disc space-y-0.5 text-sm text-slate-300">
          {l.key_points.map((k, i) => (
            <li key={i}>{k}</li>
          ))}
        </ul>
      )}
      {l.worked_example && (
        <p className="mt-2 whitespace-pre-wrap rounded-md bg-ink px-2.5 py-2 text-xs leading-relaxed text-slate-300">
          {l.worked_example}
        </p>
      )}
      {Array.isArray(l.check_questions) && l.check_questions.length > 0 && (
        <div className="mt-2 text-xs text-slate-400">
          <p className="font-medium text-slate-300">Check questions</p>
          <ul className="mt-1 list-inside list-disc space-y-0.5">
            {l.check_questions.map((cq, i) => (
              <li key={i}>
                {typeof cq === 'string' ? cq : cq.q}
                {cq && typeof cq === 'object' && cq.answer && (
                  <span className="text-slate-500"> — answer: {cq.answer}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {l.review && (
        <p className="mt-2 text-xs text-slate-500">
          Reviewed by {l.review.reviewer}: {humanize(l.review.disposition)}
        </p>
      )}

      {l.status === 'DRAFT' && !editing && (
        <div className="mt-3 flex flex-wrap gap-2">
          <ActionButton tone="approve" onClick={() => review('approved')} busy={busy === 'approved'}>
            <ThumbsUp size={13} /> Approve
          </ActionButton>
          <ActionButton onClick={() => setEditing(true)}>
            <PencilLine size={13} /> Change it
          </ActionButton>
          <ActionButton tone="reject" onClick={() => review('rejected')} busy={busy === 'rejected'}>
            <ThumbsDown size={13} /> Say no
          </ActionButton>
        </div>
      )}

      {l.status === 'DRAFT' && editing && (
        <div className="mt-3 space-y-2.5 border-t border-line/60 pt-3">
          <label className="block">
            <span className={labelCls}>Title</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
          </label>
          <label className="block">
            <span className={labelCls}>Key points (one per line)</span>
            <textarea value={keyPoints} onChange={(e) => setKeyPoints(e.target.value)} rows={3} className={inputCls} />
          </label>
          <label className="block">
            <span className={labelCls}>Worked example</span>
            <textarea value={worked} onChange={(e) => setWorked(e.target.value)} rows={3} className={inputCls} />
          </label>
          <label className="block">
            <span className={labelCls}>Check questions (one per line)</span>
            <textarea value={checks} onChange={(e) => setChecks(e.target.value)} rows={2} className={inputCls} />
          </label>
          <div className="flex flex-wrap gap-2">
            <ActionButton tone="approve" onClick={() => review('approved_with_edits')} busy={busy === 'approved_with_edits'}>
              <ThumbsUp size={13} /> Save changes & approve
            </ActionButton>
            <ActionButton onClick={() => setEditing(false)}>Cancel</ActionButton>
          </div>
        </div>
      )}
      {feedback && (
        <p className={`mt-2 text-xs leading-relaxed ${feedback.ok ? 'text-zt-teal' : 'text-red-400'}`}>
          {feedback.text}
        </p>
      )}
    </article>
  )
}

// ---------------- evidence queue + detail ----------------

function jobHeadline(j) {
  // The list serializer sends the real counts (pairs_checked / pairs_flagged,
  // computed at creation). Rows stored before the counts existed have no
  // pairs_checked (null) — the headline then only says what is known, and a
  // flagged legacy row still says a pair crossed the line.
  const flagged = j.pairs_flagged || 0
  const checked = j.pairs_checked
  if (flagged > 0)
    return checked
      ? `${checked} pair(s) checked — ${flagged} crossed the line, look closely.`
      : `${flagged} pair(s) crossed the line — look closely.`
  if (checked) return `${checked} pair(s) checked — none crossed the line.`
  return 'Nothing looked alike — nothing to decide.'
}

const JOB_STATUS_CHIP = {
  open: 'border-zt-yellow/40 bg-zt-yellow/10 text-zt-yellow',
  decided: 'border-zt-teal/40 bg-zt-teal/10 text-zt-teal',
}

function EvidenceQueuePanel() {
  const { data, error, loading, refresh } = useApi('/evidence/jobs')
  const [openId, setOpenId] = useState(null)
  const jobs = Array.isArray(data) ? [...data].reverse() : []
  return (
    <Panel
      title="Work turned in — and what you decided"
      kicker="Check work"
      right={
        <button onClick={refresh} className="text-xs text-slate-400 transition hover:text-zt-cyan">
          Refresh
        </button>
      }
    >
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        Similarity evidence, never a verdict. Each check below compares work with several
        separate methods — the numbers are always shown one by one, never mixed into a single
        “copying score”. Nothing here calls anyone a cheat: you read the evidence and decide.
      </p>
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && jobs.length === 0}
        emptyText="No work to check yet. When you send two pieces of work in above, the check appears here."
        onRetry={refresh}
      />
      {jobs.length > 0 && (
        <div className="space-y-2.5">
          {jobs.map((j) => {
            const isOpen = openId === j.job_id
            const decided = j.status === 'decided' || !!j.disposition
            return (
              <article key={j.job_id} className="rounded-lg border border-line bg-panel2">
                <button
                  onClick={() => setOpenId(isOpen ? null : j.job_id)}
                  className="flex w-full flex-wrap items-center gap-2 px-3 py-2.5 text-left"
                >
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${JOB_STATUS_CHIP[decided ? 'decided' : 'open']}`}
                  >
                    {decided ? 'You decided' : 'Waiting for you'}
                  </span>
                  <span className="font-mono text-xs text-zt-cyan">{j.job_id}</span>
                  <span
                    className={`text-xs ${(j.pairs_flagged || 0) > 0 ? 'font-medium text-zt-rose' : 'text-slate-400'}`}
                  >
                    {jobHeadline(j)}
                  </span>
                  <span className="ml-auto flex items-center gap-2 text-[11px] text-slate-500">
                    {fmtTs(j.created_at)}
                    <Eye size={13} className="text-slate-400" />
                    {isOpen ? 'Hide detail' : 'Open detail'}
                  </span>
                </button>
                {isOpen && (
                  <div className="border-t border-line/60 px-3 py-3">
                    <EvidenceDetail job={j} onDecided={refresh} />
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}
    </Panel>
  )
}

function EvidenceDetail({ job, onDecided }) {
  // The detail IS the job's report: GET /evidence/jobs/{id}/report is the
  // only per-job read the backend has (there is no GET /evidence/jobs/{id}
  // — asking for it 404s). The report carries the pairs detail, the
  // methods, the inventory and any decision already recorded, and the
  // shared EvidenceReport renderer knows that exact shape.
  const detailQ = useApi(`/evidence/jobs/${job.job_id}/report`)
  const [form, setForm] = useState({ disposition: '', reason: '' })
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const d = detailQ.data
  // The list row already knows whether a decision was recorded; the report
  // confirms it. Either source is enough to hide the form.
  const recorded = d?.disposition || job.disposition

  async function decide(e) {
    e.preventDefault()
    const decision = form.disposition.trim()
    if (!decision) {
      // A light guard: an empty decision would only bounce back as a
      // validation error — say what to do instead, in plain words.
      setFeedback({ ok: false, text: 'Write your decision first — even a few words — then save it.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      // The backend contract is { reviewer, disposition, note }, and it
      // answers { job_id, disposition } (there is no status field), so the
      // saved line is built from the disposition it returns.
      const out = await api.post(`/evidence/jobs/${job.job_id}/disposition`, {
        reviewer: getRole(),
        disposition: decision,
        note: form.reason.trim(),
      })
      const saved = out.disposition?.disposition || decision
      setFeedback({ ok: true, text: `Decision saved: ${saved}. It is now written into the record.` })
      detailQ.refresh()
      onDecided()
    } catch (err) {
      setFeedback({ ok: false, text: err.message })
    } finally {
      setBusy(false)
    }
  }

  const inputCls =
    'w-full rounded-md border border-line bg-ink px-2.5 py-1.5 text-sm text-slate-100 outline-none focus:border-zt-cyan/60'

  return (
    <div>
      <PanelState loading={detailQ.loading && !d} error={detailQ.error} onRetry={detailQ.refresh} />
      {!d && !detailQ.loading && !detailQ.error && (job.pairs || 0) === 0 && (
        <p className="text-sm text-slate-400">No pairs in this check — nothing looked alike.</p>
      )}
      {d && <EvidenceReport report={d} />}
      {!recorded && (
        <form onSubmit={decide} className="mt-3 space-y-2 border-t border-line/60 pt-3">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <ClipboardList size={13} className="text-zt-cyan" /> Your decision — you decide, not the computer
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              required
              value={form.disposition}
              onChange={(e) => setForm({ ...form, disposition: e.target.value })}
              placeholder="Your call — e.g. talk to both students, ask for a short spoken check, or no action"
              className={inputCls}
            />
            <input
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder="Why (optional)"
              className={inputCls}
            />
          </div>
          <ActionButton type="submit" busy={busy}>
            <Send size={13} /> Save my decision
          </ActionButton>
          <p className="text-[11px] text-slate-500">
            This records your call — nothing is decided automatically.
          </p>
        </form>
      )}
      {feedback && (
        <p className={`mt-2 text-xs leading-relaxed ${feedback.ok ? 'text-zt-teal' : 'text-red-400'}`}>
          {feedback.text}
        </p>
      )}
    </div>
  )
}
// ---------------- feedback ----------------

const FEEDBACK_CATEGORIES = [
  'general',
  'workflow',
  'fairness',
  'deadline',
  'grading',
  'technical',
]

function FeedbackPanel() {
  const [text, setText] = useState('')
  const [category, setCategory] = useState('general')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      const out = await api.post('/feedback', {
        text: text.trim(),
        submitter: getRole(),
        role: getRole(),
        category,
      })
      setMessage({
        ok: true,
        text: `Thanks — your note was saved (${out.feedback_id}). A person reads it. ${out.note_for_agents || ''}`,
      })
      setText('')
    } catch (err) {
      setMessage({ ok: false, text: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Say what is not working" kicker="Feedback">
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        For a person — your note never changes the helpers on its own. A person reads it and
        decides what to do.
      </p>
      <form onSubmit={submit} className="space-y-2.5">
        <textarea
          required
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="What should a person look at?"
          className="w-full rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
        />
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-slate-400">
            Kind{' '}
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="ml-1 rounded-md border border-line bg-ink px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-zt-cyan/60"
            >
              {FEEDBACK_CATEGORIES.map((k) => (
                <option key={k} value={k}>
                  {humanize(k)}
                </option>
              ))}
            </select>
          </label>
          <ActionButton type="submit" busy={busy} className="ml-auto">
            <Send size={13} /> Send feedback
          </ActionButton>
        </div>
        {message && (
          <p className={`text-sm leading-relaxed ${message.ok ? 'text-zt-teal' : 'text-red-400'}`}>{message.text}</p>
        )}
      </form>
    </Panel>
  )
}
