import { useCallback, useEffect, useState } from 'react'
import { Upload, X } from 'lucide-react'
import { api, getRole } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel } from './ui'
import { countWords, numWord } from '../convo/sentences'

// Assessment checking (beta.44) — the teacher's side. One assessment:
// the answer key, the marking notes, and the class's work — written
// files, photographed handwritten pages, or PDFs. ZeroTape reads
// what it can (and says plainly what it could not read, and why),
// checks each piece against the key, compares the class's work with
// each other, and — where a live AI key is set — suggests a mark per
// student with its reasoning. Every mark here is a suggestion: only
// the teacher's own confirmation records a final mark.

const KIND_BY_EXT = {
  py: 'code', ipynb: 'notebook', txt: 'text', md: 'text',
  jpg: 'image', jpeg: 'image', png: 'image', webp: 'image', pdf: 'pdf',
}
const METHOD_WORDS = {
  text_similarity: 'Wording match',
  code_similarity: 'Code match',
  ast_similarity: 'Code shape match',
  notebook_similarity: 'Notebook match',
}

function kindOf(name) {
  const parts = name.split('.')
  const ext = parts.length > 1 ? parts.pop().toLowerCase() : ''
  return KIND_BY_EXT[ext] || null
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = reject
    r.readAsDataURL(file)
  })
}

function summaryLine(s) {
  if (!s) return ''
  const bits = [`${countWords(s.submissions || 0)} pieces of work`]
  if (s.read) bits.push(`${numWord(s.read)} read`)
  if (s.unread) bits.push(`${numWord(s.unread)} could not be read`)
  if (s.evaluated) bits.push(`${numWord(s.evaluated)} evaluated`)
  if (s.waiting) bits.push(`${numWord(s.waiting)} waiting for the AI evaluation`)
  if (s.confirmed) bits.push(`${numWord(s.confirmed)} mark${s.confirmed === 1 ? '' : 's'} confirmed`)
  return bits.join(' · ')
}

function ReportCard({ rep, jobId, onConfirmed }) {
  const [mark, setMark] = useState(rep.suggested_mark ?? '')
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState(null)
  const r = rep.report || {}
  const ev = r.evaluation || {}

  async function confirm() {
    if (mark === '' || Number.isNaN(Number(mark))) return
    setBusy(true)
    setFail(null)
    try {
      await api.post(`/checking/jobs/${jobId}/confirm`, {
        student_alias: rep.student_alias,
        final_mark: Number(mark),
        confirmed_by: getRole(),
      })
      onConfirmed?.()
    } catch (e) {
      setFail(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="rounded-[12px] bg-panel2 px-4 py-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-sm font-medium text-slate-100">{rep.student_alias}</p>
        {rep.filename && <p className="text-xs text-slate-500">{rep.filename}</p>}
        <p className={`text-xs ${rep.read_status === 'read' ? 'text-zt-teal' : 'text-zt-yellow'}`}>
          {rep.read_status === 'read' ? 'Read' : 'Could not be read'}
        </p>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-slate-500">{rep.read_note}</p>

      {Array.isArray(r.questions) && r.questions.length > 0 && (
        <ul className="mt-2.5 space-y-1">
          {r.questions.map((q) => (
            <li key={q.label} className="text-sm leading-relaxed text-slate-300">
              <span className={q.present ? 'text-zt-teal' : 'text-zt-yellow'}>
                {q.present ? 'There — ' : 'Not found — '}
              </span>
              {q.finding}
            </li>
          ))}
        </ul>
      )}

      {Array.isArray(r.findings) && r.findings.map((f, i) => (
        <p key={i} className="mt-1.5 text-sm leading-relaxed text-slate-300">{f}</p>
      ))}

      {Array.isArray(r.similar_work) && r.similar_work.length > 0 && (
        <div className="mt-2.5 rounded-lg border border-line px-3 py-2">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
            Work that looks like this
          </p>
          {r.similar_work.map((s, i) => (
            <p key={i} className="mt-1 text-sm leading-relaxed text-slate-300">
              {s.with}:{' '}
              {Object.entries(s.methods || {})
                .map(([k, v]) => `${METHOD_WORDS[k] || k} ${Number(v).toFixed(2)}`)
                .join(' · ')}
              <span className="block text-xs text-slate-500">{s.note}</span>
            </p>
          ))}
        </div>
      )}

      {ev.status === 'done' ? (
        <div className="mt-2.5">
          <p className="text-sm leading-relaxed text-slate-200">
            <span className="font-medium text-slate-100">AI evaluation:</span>{' '}
            {ev.reasoning}
          </p>
          {Array.isArray(ev.per_question) && ev.per_question.map((q, i) => (
            <p key={i} className="mt-1 text-sm leading-relaxed text-slate-300">
              {q.question} — {q.finding}
            </p>
          ))}
          {ev.suggested_mark != null && (
            <p className="mt-1.5 text-sm text-slate-100">
              Suggested mark: {ev.suggested_mark}
              {ev.out_of != null ? ` of ${ev.out_of}` : ''}
            </p>
          )}
        </div>
      ) : (
        ev.note && (
          <p className="mt-2.5 text-sm leading-relaxed text-slate-400">{ev.note}</p>
        )
      )}

      {Array.isArray(r.rules_applied) && r.rules_applied.map((line, i) => (
        <p key={i} className="mt-1.5 text-sm leading-relaxed text-zt-teal">{line}</p>
      ))}

      {r.pass_line && (
        <p className="mt-1.5 text-sm leading-relaxed text-slate-200">
          Pass mark {r.pass_line.pass_mark_pct}% — this work&rsquo;s mark (
          {r.pass_line.mark_pct}%) sits {r.pass_line.standing}, judged on{' '}
          {r.pass_line.based_on}.
        </p>
      )}

      <div className="mt-3 border-t border-line pt-3">
        {rep.final_mark != null ? (
          <p className="text-sm text-slate-100">
            Final mark: {rep.final_mark} — confirmed by the teacher and on the record.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-sm text-slate-300" htmlFor={`mark-${rep.report_id}`}>
              Final mark
            </label>
            <input
              id={`mark-${rep.report_id}`}
              type="number"
              step="any"
              value={mark}
              onChange={(e) => setMark(e.target.value)}
              className="w-24 rounded-md border border-line bg-ink px-2.5 py-1.5 text-sm text-slate-100"
            />
            <ActionButton busy={busy} onClick={confirm}>
              Confirm this mark
            </ActionButton>
            <span className="text-xs text-slate-500">
              Your number is the one that goes on the record — the suggestion is only advice.
            </span>
          </div>
        )}
        {fail && <p className="mt-2 text-sm text-zt-rose">{fail}</p>}
      </div>
    </article>
  )
}

export default function CheckingPanel({ kicker }) {
  const modulesQ = useApi('/modules')
  const modules = modulesQ.data?.modules || modulesQ.data || []
  const [title, setTitle] = useState('')
  const [moduleId, setModuleId] = useState('')
  const [answerKey, setAnswerKey] = useState('')
  const [criteria, setCriteria] = useState('')
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState(null)
  const [jobs, setJobs] = useState([])
  const [openJob, setOpenJob] = useState(null)

  const refreshJobs = useCallback(async () => {
    try {
      const out = await api.get('/checking/jobs')
      setJobs(out.jobs || [])
    } catch {
      setJobs([])
    }
  }, [])
  useEffect(() => { refreshJobs() }, [refreshJobs])

  async function openJobById(jid) {
    try {
      setOpenJob(await api.get(`/checking/jobs/${jid}`))
    } catch (e) {
      setFail(e.message)
    }
  }

  function pick(list) {
    const incoming = Array.from(list || []).map((f) => ({
      file: f,
      name: f.name,
      kind: kindOf(f.name),
      alias: f.name.replace(/\.[^.]+$/, ''),
      daysLate: 0,
    }))
    setFiles((prev) => [...prev, ...incoming])
  }

  async function submit(e) {
    e.preventDefault()
    const usable = files.filter((f) => f.kind && f.alias.trim())
    if (!title.trim() || !answerKey.trim() || usable.length === 0) return
    setBusy(true)
    setFail(null)
    try {
      const submissions = await Promise.all(usable.map(async (f) => {
        const base = {
          student_alias: f.alias.trim(),
          kind: f.kind,
          filename: f.name,
          days_late: Number(f.daysLate) || 0,
        }
        if (f.kind === 'image' || f.kind === 'pdf') {
          const url = await readAsDataUrl(f.file)
          return { ...base, content_b64: url.split(',')[1] || '', media_type: f.file.type || '' }
        }
        return { ...base, content: await f.file.text() }
      }))
      const out = await api.post('/checking/jobs', {
        created_by: getRole(),
        title: title.trim(),
        module: moduleId || null,
        answer_key: answerKey,
        criteria,
        submissions,
      })
      setOpenJob(out)
      setFiles([])
      setTitle('')
      setAnswerKey('')
      setCriteria('')
      refreshJobs()
    } catch (err) {
      setFail(err.message || 'The checking could not be started.')
    } finally {
      setBusy(false)
    }
  }

  const inputCls =
    'block w-full rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500'

  return (
    <>
      <Panel title="Check an assessment" kicker={kicker}>
        <p className="mb-3 text-xs leading-relaxed text-slate-500">
          Send in one assessment: your answer key and the class&rsquo;s work — written files,
          photographed pages, or a PDF. ZeroTape reads what it can and says plainly what it
          could not read. Each piece is checked against your key, the class&rsquo;s work is
          compared with each other, and where a live AI key is set, a mark is suggested with
          its reasoning. <span className="text-slate-300">You confirm every mark — nothing is
          final until you do.</span>
        </p>
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Assessment name — e.g. Biology test 1"
              className={inputCls}
            />
            <select
              value={moduleId}
              onChange={(e) => setModuleId(e.target.value)}
              className={inputCls}
            >
              <option value="">Course (if it belongs to one)</option>
              {(Array.isArray(modules) ? modules : []).map((m) => (
                <option key={m.id} value={m.id}>{m.id} — {m.name}</option>
              ))}
            </select>
          </div>
          <textarea
            value={answerKey}
            onChange={(e) => setAnswerKey(e.target.value)}
            placeholder={'Your answer key — one question after another, e.g.\nQ1. What is mitosis? (5 marks)\nMitosis is cell division…'}
            rows={5}
            className={inputCls}
          />
          <textarea
            value={criteria}
            onChange={(e) => setCriteria(e.target.value)}
            placeholder="Marking notes (not required) — what a good answer must show"
            rows={2}
            className={inputCls}
          />
          <div className="rounded-lg border border-dashed border-line p-3">
            <input
              type="file"
              multiple
              accept=".py,.ipynb,.txt,.md,.jpg,.jpeg,.png,.webp,.pdf"
              onChange={(e) => { pick(e.target.files); e.target.value = '' }}
              className="block w-full cursor-pointer rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-300 file:mr-3 file:cursor-pointer file:rounded-md file:border file:border-line file:bg-panel2 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-100"
            />
            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              Name each file after its student, or fix the name in the list below. Photographed
              pages are read by the AI reader where a live AI key is set; on this machine
              without one, a page is kept safely and marked as not read — its words are never
              guessed.
            </p>
            {files.length > 0 && (
              <ul className="mt-3 space-y-2">
                {files.map((f, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-slate-200">{f.name}</span>
                    <span className="text-xs text-slate-500">
                      {f.kind ? f.kind : 'this file kind cannot be checked'}
                    </span>
                    <input
                      value={f.alias}
                      onChange={(e) => setFiles((fs) => fs.map((x, j) => j === i ? { ...x, alias: e.target.value } : x))}
                      aria-label="Student name for this file"
                      className="w-44 rounded-md border border-line bg-ink px-2 py-1 text-sm text-slate-100"
                    />
                    <label className="text-xs text-slate-500">
                      days late{' '}
                      <input
                        type="number"
                        min="0"
                        value={f.daysLate}
                        onChange={(e) => setFiles((fs) => fs.map((x, j) => j === i ? { ...x, daysLate: e.target.value } : x))}
                        className="w-16 rounded-md border border-line bg-ink px-2 py-1 text-sm text-slate-100"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setFiles((fs) => fs.filter((_, j) => j !== i))}
                      className="text-slate-500 transition hover:text-zt-rose"
                      aria-label={`Remove ${f.name}`}
                    >
                      <X size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <ActionButton type="submit" busy={busy}>
            <Upload size={14} className="mr-1.5 inline" />
            Start the checking
          </ActionButton>
          {fail && <p className="text-sm text-zt-rose">{fail}</p>}
        </form>
      </Panel>

      <Panel title="Checking jobs" kicker={kicker}>
        {jobs.length === 0 ? (
          <p className="text-sm text-slate-500">No checking jobs yet. The first one you start will be listed here.</p>
        ) : (
          <ul className="space-y-2">
            {jobs.map((j) => (
              <li key={j.job_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[12px] bg-panel2 px-4 py-3">
                <span className="text-sm font-medium text-slate-100">{j.title}</span>
                {j.module && <span className="text-xs text-slate-500">{j.module}</span>}
                <span className="text-xs text-slate-400">{summaryLine(j.summary)}</span>
                <span className="text-xs text-slate-500">{j.status}</span>
                <button
                  type="button"
                  onClick={() => openJobById(j.job_id)}
                  className="ml-auto text-sm font-medium text-zt-cyan transition hover:text-slate-100"
                >
                  Open
                </button>
              </li>
            ))}
          </ul>
        )}
        {openJob && (
          <div className="mt-4 space-y-3">
            <p className="text-sm leading-relaxed text-slate-300">
              {openJob.title} — {summaryLine(openJob.summary)}
            </p>
            {(openJob.reports || []).map((rep) => (
              <ReportCard
                key={rep.report_id}
                rep={rep}
                jobId={openJob.job_id}
                onConfirmed={() => { openJobById(openJob.job_id); refreshJobs() }}
              />
            ))}
            <p className="text-xs leading-relaxed text-slate-500">{openJob.disclaimer}</p>
          </div>
        )}
      </Panel>
    </>
  )
}
