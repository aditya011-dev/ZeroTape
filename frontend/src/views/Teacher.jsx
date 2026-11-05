import { useEffect, useState } from 'react'
import {
  BookOpen,
  ClipboardList,
  Eye,
  MessageSquare,
  PencilLine,
  Send,
  ThumbsDown,
  ThumbsUp,
  Users,
} from 'lucide-react'
import { api, getRole } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel, PanelState, fmtTs } from '../components/ui'
import EvidenceReport from '../components/EvidenceReport'
import DigestPanel from '../components/DigestPanel'
import EvidenceIntake from '../components/EvidenceIntake'
import CoursesPanel from '../components/CoursesPanel'
import TasksPanel from '../components/TasksPanel'
import AskPanel from '../components/AskPanel'

// Teacher / Mentor console. Everything here is decision SUPPORT: the
// at-risk list is an explainable score, misconception lessons stay DRAFT
// until a teacher approves them, and evidence is per-method similarity
// evidence that a human dispositions. The system never grades, never
// accuses, never decides alone.

const BAND_STYLES = {
  low: 'border-zt-teal/40 bg-zt-teal/10 text-zt-teal',
  moderate: 'border-zt-cyan/40 bg-zt-cyan/10 text-zt-cyan',
  high: 'border-zt-yellow/40 bg-zt-yellow/10 text-zt-yellow',
  critical: 'border-zt-rose/40 bg-zt-rose/10 text-zt-rose',
}

// Fill colour for the load level bar, keyed by the backend's own band.
const BAND_FILL = {
  low: 'bg-zt-teal',
  moderate: 'bg-zt-cyan',
  high: 'bg-zt-yellow',
  critical: 'bg-zt-rose',
}

// Teacher and Mentor share this console completely — same tools, same
// access, neither above the other. The digest (report card) comes first:
// it is the 20-second answer to "how is my class doing?".
export default function Teacher() {
  const [queueNonce, setQueueNonce] = useState(0)
  return (
    <div className="space-y-4">
      <DigestPanel />
      <AtRiskPanel />
      <EvidenceIntake onCreated={() => setQueueNonce((n) => n + 1)} />
      <EvidenceQueuePanel key={queueNonce} />
      <MisconceptionsPanel />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <CoursesPanel />
        <TasksPanel title="Teaching tasks" />
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <FeedbackPanel />
        <AskPanel />
      </div>
    </div>
  )
}

function AtRiskPanel() {
  const { data, error, loading, refresh } = useApi('/students/at-risk')
  const rows = data?.at_risk || []
  return (
    <Panel
      title="At-risk students — explainable load score"
      icon={Users}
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
            <article key={s.id} className="rounded-lg border border-line bg-panel2 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-slate-100">{s.alias}</span>
                <span className="font-mono text-[11px] text-slate-500">
                  {s.id} · {s.cohort}
                </span>
                <span
                  className={`ml-auto inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${BAND_STYLES[s.load.band] || BAND_STYLES.low}`}
                >
                  load {s.load.score} · {s.load.band}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                {s.deadlines_7d} deadline(s) in the next 7 days · grade trend {s.grade_drop_pct}% down
                · modules {(s.modules || []).join(', ')}
              </p>
              <div
                className="mt-2 h-2 w-full overflow-hidden rounded-full bg-ink"
                role="img"
                aria-label={`Load ${s.load.score} of 100 (${s.load.band})`}
              >
                <div
                  className={`h-full rounded-full ${BAND_FILL[s.load.band] || BAND_FILL.low}`}
                  style={{ width: `${Math.min(100, Math.max(0, Number(s.load.score) || 0))}%` }}
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                load {s.load.score} of 100 · {s.load.band}
              </p>
              <p className="mt-1 font-mono text-[11px] text-slate-500">{s.load.explain}</p>
            </article>
          ))}
        </div>
      )}
      {data && (
        <div className="mt-3 space-y-1 border-t border-line/60 pt-3 text-xs leading-relaxed text-slate-500">
          <p>
            <span className="font-medium text-slate-400">Method:</span> {data.method}
          </p>
          <p>
            <span className="font-medium text-slate-400">Formula:</span>{' '}
            <span className="font-mono">{data.formula}</span>
          </p>
          <p>
            {data.opt_out_note} ({data.opted_out_excluded} opted out and excluded.)
          </p>
        </div>
      )}
    </Panel>
  )
}

// ---------------- misconceptions + micro-lessons ----------------

function MisconceptionsPanel() {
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
      setNote({ ok: true, text: `Draft created: “${lesson.title}” — it stays a DRAFT below until a teacher approves it.` })
      lessonsQ.refresh()
    } catch (e) {
      setNote({ ok: false, text: e.message })
    } finally {
      setDrafting('')
    }
  }

  return (
    <Panel title="Misconception cohorts & micro-lessons" icon={BookOpen}>
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        {clustersQ.data?.method ||
          'Students are clustered by the exact question or topic they failed, ranked by cluster size.'}{' '}
        Drafting a micro-lesson never sends anything to students — a teacher reviews and approves
        first (approval itself is teacher-only; mentors can draft and read).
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
                  <BookOpen size={13} /> Draft 5-minute micro-lesson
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
          Micro-lesson drafts & reviews
        </h3>
        <PanelState
          loading={lessonsQ.loading}
          error={lessonsQ.error}
          empty={!lessonsQ.loading && !lessonsQ.error && lessons.length === 0}
          emptyText="No micro-lessons drafted yet. Draft one from a cluster above."
          onRetry={lessonsQ.refresh}
        />
        {lessons.length > 0 && (
          <div className="space-y-2.5">
            {[...lessons].reverse().map((l) => (
              <LessonCard key={l.id} lesson={l} onReviewed={lessonsQ.refresh} />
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

function LessonCard({ lesson: l, onReviewed }) {
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [title, setTitle] = useState(l.title)
  const [keyPoints, setKeyPoints] = useState((l.key_points || []).join('\n'))
  const [worked, setWorked] = useState(l.worked_example || '')
  const [checks, setChecks] = useState((l.check_questions || []).join('\n'))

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
      setFeedback({ ok: true, text: `Recorded: ${disposition} → lesson is now ${out.status}.` })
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
          className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${LESSON_STATUS[l.status] || LESSON_STATUS.DRAFT}`}
        >
          {l.status}
        </span>
        <span className="font-mono text-[11px] text-slate-500">
          {l.id} · {l.module} · drafted by {l.created_by}
        </span>
        <span className="ml-auto text-[11px] text-slate-500">{fmtTs(l.created_at)}</span>
      </div>
      <h4 className="mt-2 text-sm font-semibold text-slate-100">{l.title}</h4>
      <p className="mt-0.5 text-xs text-slate-500">
        For question “{l.question}” · audience: {(l.audience || []).join(', ') || '—'}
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
        <p className="mt-2 text-xs text-slate-400">
          Check questions: {l.check_questions.join(' · ')}
        </p>
      )}
      {l.review && (
        <p className="mt-2 text-xs text-slate-500">
          Reviewed by {l.review.reviewer}: <span className="font-mono">{l.review.disposition}</span>
        </p>
      )}

      {l.status === 'DRAFT' && !editing && (
        <div className="mt-3 flex flex-wrap gap-2">
          <ActionButton tone="approve" onClick={() => review('approved')} busy={busy === 'approved'}>
            <ThumbsUp size={13} /> Approve
          </ActionButton>
          <ActionButton onClick={() => setEditing(true)}>
            <PencilLine size={13} /> Edit, then approve
          </ActionButton>
          <ActionButton tone="reject" onClick={() => review('rejected')} busy={busy === 'rejected'}>
            <ThumbsDown size={13} /> Reject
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
              <ThumbsUp size={13} /> Save edits & approve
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

// ---------------- evidence review queue ----------------

const DISPOSITIONS = [
  ['discuss_with_students', 'Discuss with students — short viva / spot-check'],
  ['no_further_action', 'No further action — evidence does not warrant it'],
  ['request_resubmission', 'Request a resubmission'],
  ['escalate_to_dean', 'Escalate to the Dean'],
]

function EvidenceQueuePanel() {
  const { data, error, loading, refresh } = useApi('/evidence/jobs')
  const jobs = Array.isArray(data) ? data : []
  const [filter, setFilter] = useState('awaiting')
  const [selectedId, setSelectedId] = useState('')
  const shown =
    filter === 'awaiting' ? jobs.filter((j) => j.status === 'open' && !j.disposition) : [...jobs].reverse()
  const selected = selectedId || shown[0]?.job_id || ''

  return (
    <Panel
      title="Evidence review queue"
      icon={ClipboardList}
      right={
        <button onClick={refresh} className="text-xs text-slate-400 transition hover:text-zt-cyan">
          Refresh
        </button>
      }
    >
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        Each job holds <span className="text-slate-300">similarity evidence, reported per method</span>{' '}
        — never combined into one figure, never a verdict. Your disposition is a human decision
        recorded in the audit trail; the system makes no determination itself.
      </p>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {[
          ['awaiting', 'Awaiting review'],
          ['all', 'All jobs'],
        ].map(([id, label]) => (
          <button
            key={id}
            onClick={() => setFilter(id)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              filter === id
                ? 'border-zt-cyan/60 bg-zt-cyan/10 text-zt-cyan'
                : 'border-line bg-panel2 text-slate-400 hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && shown.length === 0}
        emptyText={
          filter === 'awaiting'
            ? 'Nothing is waiting for review — when work is submitted for comparison, it lands here for your call.'
            : 'No comparisons have been run yet — submitted work will appear here.'
        }
        onRetry={refresh}
      />
      {shown.length > 0 && (
        <ul className="mb-4 space-y-1.5">
          {shown.map((j) => (
            <li key={j.job_id}>
              <button
                onClick={() => setSelectedId(j.job_id)}
                className={`flex w-full flex-wrap items-center gap-2 rounded-md border px-2.5 py-2 text-left text-xs transition ${
                  selected === j.job_id
                    ? 'border-zt-cyan/60 bg-zt-cyan/5 text-slate-100'
                    : 'border-line bg-panel2 text-slate-300 hover:border-line hover:text-slate-100'
                }`}
              >
                <span className="font-mono text-zt-cyan">{j.job_id}</span>
                <span className="text-slate-500">by {j.created_by}</span>
                <span>
                  {j.pairs} pair(s) over threshold
                </span>
                <span className="ml-auto flex items-center gap-2 text-slate-500">
                  {j.disposition ? (
                    <span className="font-mono text-zt-teal">disposition: {j.disposition.disposition}</span>
                  ) : (
                    <span className="font-mono text-zt-yellow">{j.status}</span>
                  )}
                  {fmtTs(j.created_at)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected && <EvidenceDetail key={selected} jobId={selected} onDisposed={refresh} />}
    </Panel>
  )
}

function EvidenceDetail({ jobId, onDisposed }) {
  const [report, setReport] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [reviewer, setReviewer] = useState(getRole())
  const [disposition, setDisposition] = useState(DISPOSITIONS[0][0])
  const [noteText, setNoteText] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)

  async function load() {
    setLoading(true)
    setError(null)
    try {
      setReport(await api.get(`/evidence/jobs/${jobId}/report`))
    } catch (e) {
      setError(e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId])

  async function record() {
    setBusy(true)
    setFeedback(null)
    try {
      const out = await api.post(`/evidence/jobs/${jobId}/disposition`, {
        reviewer: reviewer.trim() || getRole(),
        disposition,
        note: noteText.trim(),
      })
      setFeedback({
        ok: true,
        text: `Disposition recorded: ${out.disposition.disposition}. The job is now marked disposition_recorded.`,
      })
      await load()
      onDisposed()
    } catch (e) {
      setFeedback({ ok: false, text: e.message })
    } finally {
      setBusy(false)
    }
  }

  const inputCls =
    'w-full rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60'
  const labelCls = 'mb-1 block text-[11px] uppercase tracking-wide text-slate-500'

  return (
    <div className="border-t border-line/60 pt-4">
      <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-slate-100">
        <Eye size={15} className="text-zt-cyan" /> Job <span className="font-mono text-zt-cyan">{jobId}</span>
        {report && <span className="ml-1 font-mono text-xs font-normal text-slate-500">status: {report.status}</span>}
      </h3>
      <PanelState loading={loading} error={error} empty={!loading && !error && !report} onRetry={load} />
      {report && <EvidenceReport report={report} />}
      {report && !report.disposition && (
        <div className="mt-4 space-y-2.5 border-t border-line/60 pt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Record your disposition (human decision)
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className="block">
              <span className={labelCls}>Reviewer</span>
              <input value={reviewer} onChange={(e) => setReviewer(e.target.value)} className={inputCls} />
            </label>
            <label className="block">
              <span className={labelCls}>Disposition</span>
              <select value={disposition} onChange={(e) => setDisposition(e.target.value)} className={inputCls}>
                {DISPOSITIONS.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block">
            <span className={labelCls}>Note (goes into the audit trail)</span>
            <textarea
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              rows={2}
              placeholder="What did you observe, and why this disposition?"
              className={inputCls}
            />
          </label>
          <ActionButton onClick={record} busy={busy} className="py-2" tone="approve">
            <ClipboardList size={13} /> Record disposition
          </ActionButton>
        </div>
      )}
      {feedback && (
        <p className={`mt-3 text-sm leading-relaxed ${feedback.ok ? 'text-zt-teal' : 'text-red-400'}`}>
          {feedback.text}
        </p>
      )}
    </div>
  )
}

// ---------------- feedback ----------------

function FeedbackPanel() {
  const [text, setText] = useState('')
  const [category, setCategory] = useState('general')
  const [contractId, setContractId] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [fail, setFail] = useState(null)

  async function submit(e) {
    e.preventDefault()
    if (!text.trim()) return
    setBusy(true)
    setFail(null)
    setResult(null)
    try {
      const out = await api.post('/feedback', {
        text: text.trim(),
        submitter: getRole(),
        role: getRole(),
        category,
        contract_id: contractId.trim() || null,
      })
      setResult(out)
      setText('')
      setContractId('')
    } catch (err) {
      setFail(err)
    } finally {
      setBusy(false)
    }
  }

  const inputCls =
    'w-full rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60'
  const labelCls = 'mb-1 block text-[11px] uppercase tracking-wide text-slate-500'

  return (
    <Panel title="Give feedback" icon={MessageSquare}>
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        Feedback enters a human review queue. Unreviewed feedback{' '}
        <span className="text-slate-300">never</span> changes agent behaviour — only a reviewed,
        versioned change can.
      </p>
      <form onSubmit={submit} className="space-y-2.5">
        <label className="block">
          <span className={labelCls}>Feedback</span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            placeholder="What should the ZeroTape team look at?"
            className={inputCls}
          />
        </label>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <label className="block">
            <span className={labelCls}>Category</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
              {['general', 'teaching', 'fairness', 'bug', 'other'].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={labelCls}>Related contract (optional)</span>
            <input
              value={contractId}
              onChange={(e) => setContractId(e.target.value)}
              placeholder="k-…"
              className={`${inputCls} font-mono`}
            />
          </label>
        </div>
        <ActionButton busy={busy} className="py-2">
          <Send size={13} /> Submit feedback
        </ActionButton>
      </form>
      {fail && <p className="mt-3 text-sm text-red-400">{fail.message}</p>}
      {result && (
        <p className="mt-3 text-sm leading-relaxed text-zt-teal">
          Recorded as <span className="font-mono">{result.feedback_id}</span> ({result.status}).{' '}
          <span className="text-slate-400">{result.note}</span>
        </p>
      )}
    </Panel>
  )
}
