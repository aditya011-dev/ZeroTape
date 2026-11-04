import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  Eye,
  FileCheck2,
  GraduationCap,
  Info,
  MessageSquare,
  Scale,
  Send,
  Upload,
  UserCheck,
} from 'lucide-react'
import { api, getStudentId, setStudentId } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel, PanelState, StatusChip } from '../components/ui'
import { ReceiptModal } from '../components/ContractCard'
import EvidenceReport from '../components/EvidenceReport'
import { humanize, plainAction, plainTrait } from '../plain'

// Student Survival Guide. Identity follows the backend's own convention
// (see GET /students/{sid}/transparency): the caller identifies with the
// X-ZT-Student-Id header; with none set, the demo identity is the first
// seeded student. The selector below lists the real seeded students from
// GET /students — nothing is hardcoded here.

const BAND_STYLES = {
  low: 'border-zt-teal/40 bg-zt-teal/10 text-zt-teal',
  moderate: 'border-zt-cyan/40 bg-zt-cyan/10 text-zt-cyan',
  high: 'border-zt-yellow/40 bg-zt-yellow/10 text-zt-yellow',
  critical: 'border-red-400/40 bg-red-400/10 text-red-300',
}

// Fill colour for the load meter, keyed by the backend's own band label.
const BAND_FILL = {
  low: 'bg-zt-teal',
  moderate: 'bg-zt-cyan',
  high: 'bg-zt-yellow',
  critical: 'bg-red-400',
}

// One plain line per band — the band itself comes from the backend payload;
// these sentences only translate that label, they set no thresholds.
const LOAD_LINES = {
  low: 'Your next two weeks look light.',
  moderate: 'Your next two weeks look manageable.',
  high: 'Your next two weeks look heavy.',
  critical: 'Your next two weeks look very heavy.',
}

// Load meter: a horizontal gauge over a green→amber→red gradient track (the
// backend scores load 0–100). The filled part and the marker sit at the real
// score; the fill colour is the payload's own band.
function LoadMeter({ score, band }) {
  const pct = Math.min(100, Math.max(0, Number(score) || 0))
  return (
    <div>
      <div className="relative pt-1">
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-gradient-to-r from-zt-teal/25 via-zt-yellow/25 to-red-400/25">
          <div
            className={`h-full rounded-full ${BAND_FILL[band] || BAND_FILL.low}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <span
          className="absolute top-0 h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-slate-100 bg-panel shadow"
          style={{ left: `${pct}%` }}
          aria-hidden="true"
        />
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-slate-500">
        <span>0 · light</span>
        <span>100 · very heavy</span>
      </div>
    </div>
  )
}

function daysLeft(due) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((Date.parse(due) - today.getTime()) / 86400000)
}

export default function Student() {
  const studentsQ = useApi('/students')
  const students = Array.isArray(studentsQ.data) ? studentsQ.data : []
  const [chosen, setChosen] = useState(getStudentId())
  const sid = chosen || students[0]?.id || ''
  const me = students.find((s) => s.id === sid)

  function pickStudent(v) {
    setChosen(v)
    setStudentId(v)
  }

  return (
    <div className="space-y-4">
      <Panel title="I am…" icon={UserCheck}>
        <PanelState
          loading={studentsQ.loading}
          error={studentsQ.error}
          empty={!studentsQ.loading && !studentsQ.error && students.length === 0}
          emptyText="The backend returned no students."
          onRetry={studentsQ.refresh}
        />
        {students.length > 0 && (
          <>
            <select
              value={sid}
              onChange={(e) => pickStudent(e.target.value)}
              className="w-full cursor-pointer rounded-md border border-line bg-panel2 px-2.5 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60 sm:max-w-xs"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.alias} ({s.id}) · {s.cohort}
                </option>
              ))}
            </select>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              Local demo identity: the app tells the backend who you picked, and the backend only
              lets a student read their own record. Contact rule:{' '}
              <span className="text-slate-300">
                students are reached by email only — ZeroTape never calls or texts a student.
              </span>
            </p>
          </>
        )}
      </Panel>

      {sid && <MyRecord key={sid} sid={sid} alias={me?.alias || sid} />}
      {sid && <CollisionsPanel sid={sid} />}
      <AskPanel />
      {sid && <UploadPanel sid={sid} alias={me?.alias || sid} />}
    </div>
  )
}

// One fetch of the transparency record feeds four panels: status, deadlines,
// receipts and the appeal form — exactly the data the backend holds for
// this student, nothing invented.
function MyRecord({ sid, alias }) {
  const { data, error, loading, refresh } = useApi(`/students/${sid}/transparency`)
  const [receiptFor, setReceiptFor] = useState(null)

  return (
    <>
      <StatusPanel data={data} error={error} loading={loading} refresh={refresh} sid={sid} />
      <DeadlinesPanel data={data} error={error} loading={loading} refresh={refresh} />
      <ReceiptsPanel data={data} error={error} loading={loading} refresh={refresh} onOpen={setReceiptFor} />
      <AppealPanel data={data} error={error} loading={loading} refresh={refresh} alias={alias} />
      {receiptFor && <ReceiptModal contractId={receiptFor} onClose={() => setReceiptFor(null)} />}
    </>
  )
}

function StatusPanel({ data, error, loading, refresh, sid }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)

  async function toggleOptOut() {
    setBusy(true)
    setNote(null)
    try {
      const out = await api.post(`/students/${sid}/opt-out`, { on: !data.opt_out.analytics_opt_out })
      setNote(
        out.analytics_opt_out
          ? 'Opted out: load scoring and the at-risk list now skip you. Your own deadlines, receipts and appeals still work.'
          : 'Opted back in: the explainable load score covers you again.',
      )
      refresh()
    } catch (e) {
      setNote(e.message)
    } finally {
      setBusy(false)
    }
  }

  const load = data?.load
  return (
    <Panel title="My status" icon={GraduationCap}>
      <p className="mb-3 text-xs leading-relaxed text-slate-500">How heavy your workload looks right now.</p>
      <PanelState loading={loading} error={error} empty={!loading && !error && !data} onRetry={refresh} />
      {data && load && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <p className="font-mono text-4xl font-semibold text-slate-50">{load.score}</p>
            <div>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${BAND_STYLES[load.band] || BAND_STYLES.low}`}
              >
                {load.band} load
              </span>
              <p className="mt-1 text-xs text-slate-500">{load.explain}</p>
            </div>
            <div className="ml-auto text-right text-xs text-slate-500">
              <p>
                cohort <span className="text-slate-300">{data.cohort}</span>
              </p>
              <p>
                deadlines listed: <span className="text-slate-300">{data.deadlines?.length ?? 0}</span>
              </p>
            </div>
          </div>
          <LoadMeter score={load.score} band={load.band} />
          {LOAD_LINES[load.band] && <p className="text-sm text-slate-200">{LOAD_LINES[load.band]}</p>}
          <p className="text-xs leading-relaxed text-slate-500">
            The load score is an explainable weighted sum —{' '}
            <span className="font-mono text-slate-400">{load.formula}</span> — using only your
            deadlines, assessment weights and grade trend. Nothing else about you is ever scored.
          </p>
          <div className="flex flex-wrap items-center gap-2 border-t border-line/60 pt-3">
            <p className="text-xs text-slate-400">
              Non-essential analytics:{' '}
              <span className={data.opt_out.analytics_opt_out ? 'text-zt-yellow' : 'text-zt-teal'}>
                {data.opt_out.analytics_opt_out ? 'opted out' : 'on'}
              </span>
            </p>
            <ActionButton onClick={toggleOptOut} busy={busy} className="ml-auto">
              {data.opt_out.analytics_opt_out ? 'Opt back in' : 'Opt out of analytics'}
            </ActionButton>
          </div>
          {note && <p className="text-xs leading-relaxed text-slate-400">{note}</p>}
          <div className="grid gap-3 border-t border-line/60 pt-3 text-xs leading-relaxed sm:grid-cols-2">
            <div>
              <p className="mb-1 font-semibold uppercase tracking-wide text-slate-500">Data held about you</p>
              <ul className="list-inside list-disc space-y-0.5 text-slate-400">
                {(data.data_held || []).map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="mb-1 font-semibold uppercase tracking-wide text-slate-500">Never used</p>
              <div className="flex flex-wrap gap-1">
                {(data.never_used || []).map((n) => (
                  <span key={n} className="rounded bg-ink px-1.5 py-0.5 text-[10px] text-slate-400">
                    {plainTrait(n)}
                  </span>
                ))}
              </div>
              <p className="mt-1.5 text-slate-500">{data.contact_rule}</p>
            </div>
          </div>
        </div>
      )}
    </Panel>
  )
}

function DeadlinesPanel({ data, error, loading, refresh }) {
  const deadlines = data?.deadlines || []
  return (
    <Panel title="My deadlines" icon={CalendarClock}>
      <p className="mb-3 text-xs leading-relaxed text-slate-500">What&apos;s due, and whether any dates clash.</p>
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && !!data && deadlines.length === 0}
        emptyText="No deadlines on record for you — new ones appear here as your teachers set them."
        onRetry={refresh}
      />
      {data && deadlines.length > 0 && (
        <ul className="divide-y divide-line/60">
          {deadlines.map((d) => {
            const left = daysLeft(d.due_date)
            return (
              <li key={d.id} className="flex flex-wrap items-center gap-2 py-2.5">
                <span className="rounded bg-ink px-2 py-0.5 font-mono text-[11px] text-zt-cyan">{d.module}</span>
                <span className="text-sm text-slate-200">{d.title}</span>
                <span className="ml-auto flex items-center gap-2 text-xs text-slate-500">
                  <span>weight {d.weight_pct}%</span>
                  <span
                    className={`font-mono font-semibold ${
                      left < 0 ? 'text-red-300' : left <= 3 ? 'text-zt-yellow' : 'text-slate-300'
                    }`}
                  >
                    {left < 0 ? `${-left}d overdue` : left === 0 ? 'due today' : `${left}d left`}
                  </span>
                  <span>{d.due_date}</span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}

function CollisionsPanel({ sid }) {
  const { data, error, loading, refresh } = useApi('/collision-radar')
  const mine = (data?.warnings || []).filter((w) => w.student_id === sid)
  return (
    <Panel title="Collision warnings" icon={AlertTriangle}>
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && mine.length === 0}
        emptyText="No deadline collision predicted for you in the next 21 days — if dates start to pile up, a warning appears here."
        onRetry={refresh}
      />
      {mine.length > 0 &&
        mine.map((w, i) => (
          <div key={i} className="space-y-2">
            <p className="rounded-lg border border-zt-yellow/40 bg-zt-yellow/5 px-3 py-2.5 text-sm leading-relaxed text-slate-200">
              {w.message}
            </p>
            <ul className="space-y-1.5">
              {(w.cluster || []).map((d) => (
                <li
                  key={d.id}
                  className="flex flex-wrap items-center gap-2 rounded-md bg-panel2 px-2.5 py-1.5 text-xs text-slate-300"
                >
                  <span className="font-mono text-zt-cyan">{d.module}</span> {d.title}
                  <span className="ml-auto font-mono text-slate-400">{d.due_date}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-slate-500">
              Predicted from the deadline calendar plus the explainable load score only — your
              current load score is <span className="font-mono text-slate-300">{w.load_score}</span>.
            </p>
          </div>
        ))}
    </Panel>
  )
}

function AskPanel() {
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState(null)
  const [error, setError] = useState(null)

  async function ask(e) {
    e.preventDefault()
    if (!question.trim()) return
    setBusy(true)
    setError(null)
    setAnswer(null)
    try {
      setAnswer(await api.post('/ask', { question: question.trim() }))
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Ask ZeroTape" icon={MessageSquare}>
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        Answers are computed from ZeroTape&apos;s real contracts, audit log and student data —
        templated summaries, never generated guesses. Try “which students are at risk?”, “how many
        contracts committed?” or “were any contracts vetoed?”.
      </p>
      <form onSubmit={ask} className="flex gap-2">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about deadlines, decisions, vetoes, cost…"
          className="min-w-0 flex-1 rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
        />
        <ActionButton busy={busy} className="shrink-0 py-2">
          <Send size={13} /> Ask
        </ActionButton>
      </form>
      {error && <p className="mt-3 text-sm text-red-400">{error.message}</p>}
      {answer && (
        <div className="mt-4 space-y-2">
          <p className="text-sm leading-relaxed text-slate-100">{answer.summary}</p>
          <p className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
            <span className="rounded bg-ink px-1.5 py-0.5">About: {humanize(answer.intent)}</span>
            <span className="inline-flex items-center gap-1">
              <Info size={12} /> Source: {answer.data_source}
            </span>
          </p>
          {Array.isArray(answer.supported_questions) && answer.supported_questions.length > 0 && (
            <ul className="list-inside list-disc space-y-0.5 text-xs text-slate-400">
              {answer.supported_questions.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          )}
          {answer.results && Object.keys(answer.results).length > 0 && (
            <div className="zt-scroll overflow-x-auto rounded-lg border border-line bg-ink p-3">
              <AskResults results={answer.results} />
            </div>
          )}
        </div>
      )}
    </Panel>
  )
}

function AskResults({ results }) {
  return (
    <dl className="space-y-2 text-xs">
      {Object.entries(results).map(([key, value]) => (
        <div key={key} className="flex flex-wrap gap-2">
          <dt className="shrink-0 font-medium text-zt-cyan">{humanize(key)}</dt>
          <dd className="min-w-0 flex-1 text-slate-300">
            {Array.isArray(value) ? (
              value.length === 0 ? (
                <span className="text-slate-500">none</span>
              ) : (
                <ul className="space-y-1">
                  {value.map((item, i) => (
                    <li key={i} className="break-words">
                      {item && typeof item === 'object'
                        ? Object.entries(item)
                            .filter(([, v]) => v === null || ['string', 'number', 'boolean'].includes(typeof v))
                            .map(([k, v]) => `${humanize(k)}: ${v}`)
                            .join(' · ')
                        : String(item)}
                    </li>
                  ))}
                </ul>
              )
            ) : value && typeof value === 'object' ? (
              Object.entries(value)
                .map(([k, v]) => `${humanize(k)}: ${typeof v === 'object' ? JSON.stringify(v) : v}`)
                .join(' · ')
            ) : (
              String(value)
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function ReceiptsPanel({ data, error, loading, refresh, onOpen }) {
  const receipts = data?.receipts || []
  return (
    <Panel title="My receipts" icon={FileCheck2}>
      <p className="mb-3 text-xs leading-relaxed text-slate-500">Proof of every decision that affected you.</p>
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && !!data && receipts.length === 0}
        emptyText="No decision has affected you yet, so there are no receipts. When the agents decide something about you, its receipt lands here."
        onRetry={refresh}
      />
      {data && receipts.length > 0 && (
        <div className="space-y-2.5">
          {receipts.map((r) => (
            <article key={r.contract_id} className="rounded-lg border border-line bg-panel2 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-zt-cyan">{r.contract_id}</span>
                <StatusChip status={r.status} />
                <button
                  onClick={() => onOpen(r.contract_id)}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-line bg-ink px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-zt-teal/50 hover:text-zt-teal"
                >
                  <Eye size={13} /> Full receipt (EN / हिंदी)
                </button>
              </div>
              {r.plain_language_receipt && (
                <p className="mt-2 text-sm leading-relaxed text-slate-300">{r.plain_language_receipt}</p>
              )}
            </article>
          ))}
        </div>
      )}
    </Panel>
  )
}

const DECIDED = ['COMMITTED', 'REJECTED', 'ESCALATED']

function AppealPanel({ data, error, loading, refresh, alias }) {
  const options = useMemo(
    () => (data?.actions_affecting_you || []).filter((a) => DECIDED.includes(a.status)),
    [data],
  )
  const [cid, setCid] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [fail, setFail] = useState(null)
  const selected = cid || options[0]?.contract_id || ''

  async function submit(e) {
    e.preventDefault()
    if (!selected || !reason.trim()) return
    setBusy(true)
    setFail(null)
    setResult(null)
    try {
      const out = await api.post(`/contracts/${selected}/appeal`, { by: alias, reason: reason.trim() })
      setResult(out)
      setReason('')
      refresh()
    } catch (err) {
      setFail(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Appeal a decision" icon={Scale}>
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && !!data && options.length === 0}
        emptyText="Nothing to appeal yet. When a finished decision affects you, you can ask for it to be looked at again here."
        onRetry={refresh}
      />
      {data && options.length > 0 && (
        <>
          <p className="mb-3 text-xs leading-relaxed text-slate-500">
            Appeals go to the Courtroom: a fresh-context judge agent re-reads the full audit trail.
            An overturn is recorded as a learning note for the proposing agent — informational
            only, never auto-applied.
          </p>
          <form onSubmit={submit} className="space-y-2.5">
            <select
              value={selected}
              onChange={(e) => setCid(e.target.value)}
              className="w-full cursor-pointer rounded-md border border-line bg-panel2 px-2.5 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
            >
              {options.map((a) => (
                <option key={a.contract_id} value={a.contract_id}>
                  {plainAction(a)} · {a.status.toLowerCase()}
                </option>
              ))}
            </select>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder="Why should this decision be reviewed? Plain words are fine."
              className="w-full rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
            />
            <ActionButton busy={busy} className="py-2" tone="escalate">
              <Scale size={13} /> Submit appeal
            </ActionButton>
          </form>
          {fail && <p className="mt-3 text-sm text-red-400">{fail.message}</p>}
          {result && (
            <div className="mt-4 rounded-lg border border-zt-teal/30 bg-zt-teal/5 px-3 py-2.5 text-sm leading-relaxed text-slate-200">
              <p>
                Courtroom outcome:{' '}
                <span className="font-semibold uppercase text-zt-teal">{result.courtroom_review.outcome}</span>
                {' · '}contract is now <span className="font-mono">{result.status}</span>
              </p>
              <p className="mt-1 text-slate-300">{result.courtroom_review.reasoning}</p>
              {result.learning_note && (
                <p className="mt-1 text-xs text-slate-500">Learning note recorded for the proposing agent (informational only).</p>
              )}
            </div>
          )}
        </>
      )}
    </Panel>
  )
}

// ---------------- upload place ----------------

const KIND_BY_EXT = { py: 'code', ipynb: 'notebook', txt: 'text', md: 'text' }

function kindOf(name) {
  const parts = name.split('.')
  const ext = parts.length > 1 ? parts.pop().toLowerCase() : ''
  return KIND_BY_EXT[ext] || null
}

function UploadPanel({ sid, alias }) {
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState(null)
  const [result, setResult] = useState(null)
  const [sessionJobs, setSessionJobs] = useState([])
  const [report, setReport] = useState(null)
  const [reportError, setReportError] = useState(null)

  function pick(list) {
    setFail(null)
    const next = Array.from(list || []).map((f) => ({
      file: f,
      name: f.name,
      kind: kindOf(f.name),
      isStarter: /^starter|template|boilerplate/i.test(f.name),
    }))
    setFiles(next)
  }

  async function submit(e) {
    e.preventDefault()
    const usable = files.filter((f) => f.kind)
    if (usable.length === 0) return
    setBusy(true)
    setFail(null)
    setResult(null)
    setReport(null)
    try {
      const submissions = await Promise.all(
        usable.map(async (f) => ({
          student_alias: alias,
          kind: f.kind,
          content: await f.file.text(),
          is_starter: f.isStarter,
        })),
      )
      const out = await api.post('/evidence/jobs', { submissions, created_by: alias })
      setResult(out)
      setSessionJobs((js) => [{ job_id: out.job_id, status: out.status }, ...js])
      setFiles([])
    } catch (err) {
      setFail(err)
    } finally {
      setBusy(false)
    }
  }

  async function loadReport(jobId) {
    setReportError(null)
    setReport(null)
    try {
      setReport(await api.get(`/evidence/jobs/${jobId}/report`))
    } catch (err) {
      setReportError(err)
    }
  }

  const skipped = files.filter((f) => !f.kind)

  return (
    <Panel title="Upload your work — Evidence Engine" icon={Upload}>
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        Your files are compared against other submissions by the Evidence Engine, which reports{' '}
        <span className="text-slate-300">similarity evidence per method — never a single “copying
        percentage” and never a verdict</span>. A teacher reviews the evidence and decides; the
        usual next step is a short viva where you explain your own work. Supported files:{' '}
        <span className="font-mono">.py · .ipynb · .txt · .md</span>. Submitted code is never
        executed.
      </p>
      <form onSubmit={submit} className="space-y-3">
        <input
          type="file"
          multiple
          accept=".py,.ipynb,.txt,.md"
          onChange={(e) => pick(e.target.files)}
          className="block w-full cursor-pointer rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-300 file:mr-3 file:cursor-pointer file:rounded-md file:border file:border-line file:bg-panel2 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-100"
        />
        {files.length > 0 && (
          <ul className="space-y-1.5">
            {files.map((f, i) => (
              <li
                key={`${f.name}-${i}`}
                className="flex flex-wrap items-center gap-2 rounded-md bg-panel2 px-2.5 py-1.5 text-xs text-slate-300"
              >
                <span className="font-mono">{f.name}</span>
                {f.kind ? (
                  <span className="rounded bg-ink px-1.5 py-0.5 font-mono text-[10px] text-zt-cyan">{f.kind}</span>
                ) : (
                  <span className="rounded bg-red-500/10 px-1.5 py-0.5 font-mono text-[10px] text-red-300">
                    unsupported — will be skipped
                  </span>
                )}
                {f.kind && (
                  <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-slate-400">
                    <input
                      type="checkbox"
                      checked={f.isStarter}
                      onChange={(e) =>
                        setFiles((fs) => fs.map((x, j) => (j === i ? { ...x, isStarter: e.target.checked } : x)))
                      }
                      className="accent-zt-yellow"
                    />
                    starter / template code
                  </label>
                )}
              </li>
            ))}
          </ul>
        )}
        {skipped.length > 0 && (
          <p className="text-xs text-slate-500">
            {skipped.length} file(s) use a type the engine cannot read and will be skipped — the
            same rule the backend&apos;s safe ZIP intake applies.
          </p>
        )}
        <ActionButton busy={busy} className="py-2">
          <Upload size={13} /> Submit to the Evidence Engine
        </ActionButton>
      </form>

      {fail && (
        <div className="mt-3 text-sm leading-relaxed text-red-400">
          <p>{fail.message}</p>
          {fail.isDenied && (
            <p className="mt-1 text-xs text-slate-400">
              In this build the Evidence Engine&apos;s intake endpoint is teacher-run
              (backend-enforced RBAC), so a student-role submission is refused. Switch the role
              switcher to <span className="font-mono">teacher</span> to complete a real submission —
              your files and alias above are carried over exactly as chosen.
            </p>
          )}
        </div>
      )}

      {result && (
        <div className="mt-4 border-t border-line/60 pt-3">
          <p className="mb-3 text-sm text-slate-200">
            Submission recorded as evidence job{' '}
            <span className="font-mono text-zt-cyan">{result.job_id}</span> · status{' '}
            <span className="font-mono">{result.status}</span> — awaiting teacher review.
          </p>
          <EvidenceReport report={result} />
        </div>
      )}

      {sessionJobs.length > 0 && (
        <div className="mt-4 border-t border-line/60 pt-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Jobs submitted this session
          </p>
          <ul className="space-y-1.5">
            {sessionJobs.map((j) => (
              <li key={j.job_id} className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <span className="font-mono text-zt-cyan">{j.job_id}</span>
                <span className="text-slate-500">{j.status}</span>
                <button
                  onClick={() => loadReport(j.job_id)}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-line bg-panel2 px-2.5 py-1.5 font-medium text-slate-200 transition hover:border-zt-cyan/50 hover:text-zt-cyan"
                >
                  <Eye size={13} /> Fetch latest report
                </button>
              </li>
            ))}
          </ul>
          {reportError && <p className="mt-2 text-xs text-red-400">{reportError.message}</p>}
          {report && (
            <div className="mt-3">
              <EvidenceReport report={report} />
            </div>
          )}
        </div>
      )}
      <p className="mt-3 text-[11px] leading-relaxed text-slate-600">
        Uploading as {alias} ({sid}). Files are read as text in your browser and sent to the local
        backend only.
      </p>
    </Panel>
  )
}
