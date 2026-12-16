import { useCallback, useEffect, useState } from 'react'
import { Upload, X } from 'lucide-react'
import { api, getRole } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel } from './ui'
import { countWords, numWord } from '../convo/sentences'

// Check work (beta.44; no answer key since beta.48; de-slopped
// beta.51). Questions + class work in, suggested marks out.
// The teacher confirms every mark. Corrections are remembered.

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
  const n = s.submissions || 0
  const bits = [`${countWords(n)} piece${n === 1 ? '' : 's'} of work`]
  if (s.read) bits.push(`${numWord(s.read)} read`)
  if (s.unread) bits.push(`${numWord(s.unread)} could not be read`)
  if (s.evaluated) bits.push(`${numWord(s.evaluated)} evaluated`)
  if (s.waiting) bits.push(`${numWord(s.waiting)} waiting`)
  if (s.confirmed) bits.push(`${numWord(s.confirmed)} mark${s.confirmed === 1 ? '' : 's'} confirmed`)
  return bits.join(' · ')
}

function ReportCard({ rep, jobId, onConfirmed }) {
  const [mark, setMark] = useState(rep.suggested_mark ?? '')
  const [correction, setCorrection] = useState('')
  const [wrongFor, setWrongFor] = useState('')
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState(null)
  const r = rep.report || {}
  const ev = r.evaluation || {}
  const split = r.marks_split || {}
  const wrongOptions = [
    ...new Set([
      ...(Array.isArray(r.questions) ? r.questions.map((q) => q.label) : []),
      ...(Array.isArray(ev.per_question) ? ev.per_question.map((q) => q.question) : []),
    ]),
  ]

  async function confirm() {
    if (mark === '' || Number.isNaN(Number(mark))) return
    setBusy(true)
    setFail(null)
    try {
      const out = await api.post(`/checking/jobs/${jobId}/confirm`, {
        student_alias: rep.student_alias,
        final_mark: Number(mark),
        confirmed_by: getRole(),
        correction: correction.trim(),
        wrong_question: wrongFor || null,
      })
      onConfirmed?.(out)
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
      {rep.read_note && (
        <p className="mt-1 text-xs leading-relaxed text-slate-500">{rep.read_note}</p>
      )}

      {r.judged_against && (
        <p className="mt-1 text-xs leading-relaxed text-slate-400">{r.judged_against}</p>
      )}

      {split.source && Array.isArray(split.per_question) && split.per_question.length > 0 && (
        <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
          {split.source === 'proposed by the AI evaluation' ? (
            <span className="text-zt-yellow">Marks proposed by the AI — check them: </span>
          ) : (
            <span>Marks: </span>
          )}
          {split.per_question.map((p) => `${p.label} — ${p.marks} marks`).join(' · ')}
          {split.total != null ? ` (${split.total} in all)` : ''}
        </p>
      )}

      {r.adjusted_by_correction && (
        <p className="mt-1.5 text-sm font-medium leading-relaxed text-zt-teal">
          Adjusted by your correction: &ldquo;{r.adjusted_by_correction}&rdquo;
        </p>
      )}

      {Array.isArray(r.questions) && r.questions.length > 0 && (
        <ul className="mt-2.5 space-y-1">
          {r.questions.map((q) => (
            <li key={q.label} className="text-sm leading-relaxed text-slate-300">
              <span className={q.present ? 'text-zt-teal' : 'text-zt-yellow'}>
                {q.label} — {q.present ? 'answer found' : 'no answer found'}
              </span>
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
            Looks like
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
            <span className="font-medium text-slate-100">AI:</span>{' '}
            {ev.reasoning}
          </p>
          {Array.isArray(ev.per_question) && ev.per_question.map((q, i) => (
            <p key={i} className="mt-1 text-sm leading-relaxed text-slate-300">
              {q.question} —{' '}
              {q.unsure && <span className="text-zt-yellow">Needs your eye — </span>}
              {q.finding}
              {q.mark != null && q.out_of != null ? ` (${q.mark} of ${q.out_of})` : ''}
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

      {Array.isArray(r.lessons_applied) && r.lessons_applied.map((line, i) => (
        <p key={i} className="mt-1.5 text-sm leading-relaxed text-zt-teal">{line}</p>
      ))}

      {r.pass_line && (
        <p className="mt-1.5 text-sm leading-relaxed text-slate-200">
          Pass mark {r.pass_line.pass_mark_pct}% — this mark ({r.pass_line.mark_pct}%)
          sits {r.pass_line.standing}.
        </p>
      )}

      <div className="mt-3 border-t border-line pt-3">
        {rep.final_mark != null ? (
          <p className="text-sm text-slate-100">
            Final mark: {rep.final_mark} — confirmed, on the record.
          </p>
        ) : (
          <div className="space-y-2.5">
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
              <span className="text-xs text-slate-500">Your number goes on the record.</span>
            </div>
            <div className="flex flex-wrap items-start gap-2">
              <textarea
                value={correction}
                onChange={(e) => setCorrection(e.target.value)}
                placeholder="Correction to remember (not required) — e.g. a labelled diagram earns the mark"
                rows={2}
                aria-label="A correction for ZeroTape to remember"
                className="w-full max-w-xl rounded-md border border-line bg-ink px-2.5 py-1.5 text-sm text-slate-100 placeholder:text-slate-500"
              />
              {wrongOptions.length > 0 && (
                <label className="text-xs leading-relaxed text-slate-500">
                  Finding wrong for{' '}
                  <select
                    value={wrongFor}
                    onChange={(e) => setWrongFor(e.target.value)}
                    className="ml-1 rounded-md border border-line bg-ink px-2 py-1 text-sm text-slate-100"
                  >
                    <option value="">None</option>
                    {wrongOptions.map((label) => (
                      <option key={label} value={label}>{label}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </div>
        )}
        {fail && <p className="mt-2 text-sm text-zt-rose">{fail}</p>}
      </div>
    </article>
  )
}

const LESSON_KIND_WORDS = {
  words: 'in your words',
  mark: 'a mark you changed',
  finding: 'a finding you marked wrong',
}

export default function CheckingPanel({ kicker }) {
  const modulesQ = useApi('/modules')
  const modules = modulesQ.data?.modules || modulesQ.data || []
  const [title, setTitle] = useState('')
  const [moduleId, setModuleId] = useState('')
  const [questions, setQuestions] = useState('')
  const [paperFile, setPaperFile] = useState(null)
  const [criteria, setCriteria] = useState('')
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState(null)
  const [jobs, setJobs] = useState([])
  const [openJob, setOpenJob] = useState(null)
  const [lessons, setLessons] = useState([])
  const [batchNote, setBatchNote] = useState(null)

  const refreshJobs = useCallback(async () => {
    try {
      const out = await api.get('/checking/jobs')
      setJobs(out.jobs || [])
    } catch {
      setJobs([])
    }
  }, [])
  useEffect(() => { refreshJobs() }, [refreshJobs])

  const refreshLessons = useCallback(async () => {
    try {
      const out = await api.get(
        `/checking/lessons?teacher=${encodeURIComponent(getRole())}`)
      setLessons(out.lessons || [])
    } catch {
      setLessons([])
    }
  }, [])
  useEffect(() => { refreshLessons() }, [refreshLessons])

  async function retireLesson(id) {
    try {
      await api.post(`/checking/lessons/${id}/retire`, { teacher: getRole() })
      refreshLessons()
    } catch (e) {
      setFail(e.message)
    }
  }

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

  async function readPayload(f, alias) {
    const base = { student_alias: alias, kind: f.kind, filename: f.name }
    if (f.kind === 'image' || f.kind === 'pdf') {
      const url = await readAsDataUrl(f.file)
      return { ...base, content_b64: url.split(',')[1] || '', media_type: f.file.type || '' }
    }
    return { ...base, content: await f.file.text() }
  }

  async function submit(e) {
    e.preventDefault()
    const usable = files.filter((f) => f.kind && f.alias.trim())
    if (!title.trim() || usable.length === 0) return
    setBusy(true)
    setFail(null)
    try {
      const submissions = await Promise.all(usable.map(async (f) => ({
        ...(await readPayload(f, f.alias.trim())),
        days_late: Number(f.daysLate) || 0,
      })))
      const out = await api.post('/checking/jobs', {
        created_by: getRole(),
        title: title.trim(),
        module: moduleId || null,
        questions,
        questions_file: paperFile ? await readPayload(paperFile, 'paper') : null,
        criteria,
        submissions,
      })
      setOpenJob(out)
      setBatchNote(null)
      setFiles([])
      setTitle('')
      setQuestions('')
      setPaperFile(null)
      setCriteria('')
      refreshJobs()
    } catch (err) {
      setFail(err.message || 'The checking could not be started.')
    } finally {
      setBusy(false)
    }
  }

  function onConfirmed(resp) {
    if (resp && resp.lesson) {
      const bits = [`Remembered: \u201C${resp.lesson.text}\u201D`]
      if (resp.adjusted_in_batch > 0) {
        bits.push(`It adjusted ${numWord(resp.adjusted_in_batch)} other report${resp.adjusted_in_batch === 1 ? '' : 's'} in this batch.`)
      }
      setBatchNote(bits.join(' '))
      refreshLessons()
    }
    if (openJob) openJobById(openJob.job_id)
    refreshJobs()
  }

  const inputCls =
    'block w-full rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500'

  return (
    <>
      <Panel title="Check work" kicker={kicker}>
        <p className="mb-3 text-sm text-slate-400">
          Questions and class work in. Suggested marks out. You confirm every mark.
        </p>
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Name — e.g. Maths test 1"
              className={inputCls}
            />
            <select
              value={moduleId}
              onChange={(e) => setModuleId(e.target.value)}
              className={inputCls}
            >
              <option value="">Course (not required)</option>
              {(Array.isArray(modules) ? modules : []).map((m) => (
                <option key={m.id} value={m.id}>{m.id} — {m.name}</option>
              ))}
            </select>
          </div>
          <textarea
            value={questions}
            onChange={(e) => setQuestions(e.target.value)}
            placeholder={'Questions (not required if printed on the sheets)\nQ1. … (5 marks)\nQ2. … (5 marks)'}
            rows={4}
            className={inputCls}
          />
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-xs text-slate-500">Or the question paper as a file:</span>
            <input
              type="file"
              accept=".txt,.md,.jpg,.jpeg,.png,.webp,.pdf"
              onChange={(e) => {
                const f = e.target.files && e.target.files[0]
                if (f) setPaperFile({ file: f, name: f.name, kind: kindOf(f.name) })
                e.target.value = ''
              }}
              aria-label="The question paper as a file"
              className="block cursor-pointer rounded-md border border-line bg-ink px-3 py-1.5 text-xs text-slate-300 file:mr-3 file:cursor-pointer file:rounded-md file:border file:border-line file:bg-panel2 file:px-3 file:py-1 file:text-xs file:font-medium file:text-slate-100"
            />
            {paperFile && (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                {paperFile.name}
                {paperFile.kind ? '' : ' — cannot be read'}
                <button
                  type="button"
                  onClick={() => setPaperFile(null)}
                  className="text-slate-500 transition hover:text-zt-rose"
                  aria-label="Remove the question paper file"
                >
                  <X size={14} />
                </button>
              </span>
            )}
          </div>
          <textarea
            value={criteria}
            onChange={(e) => setCriteria(e.target.value)}
            placeholder="Marking notes (not required)"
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
            <p className="mt-2 text-xs text-slate-500">
              Student work — files, photos of pages, or PDFs. Name each file after its student.
            </p>
            {files.length > 0 && (
              <ul className="mt-3 space-y-2">
                {files.map((f, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-slate-200">{f.name}</span>
                    <span className="text-xs text-slate-500">
                      {f.kind ? f.kind : 'cannot be checked'}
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
            Check it
          </ActionButton>
          {fail && <p className="text-sm text-zt-rose">{fail}</p>}
        </form>
      </Panel>

      <Panel title="Checking jobs" kicker={kicker}>
        {jobs.length === 0 ? (
          <p className="text-sm text-slate-500">Nothing checked yet.</p>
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
            {openJob.summary && openJob.summary.questions_note && (
              <p className="text-sm leading-relaxed text-zt-yellow">
                {openJob.summary.questions_note}
              </p>
            )}
            {batchNote && (
              <p className="text-sm leading-relaxed text-zt-teal">{batchNote}</p>
            )}
            {(openJob.reports || []).map((rep) => (
              <ReportCard
                key={rep.report_id}
                rep={rep}
                jobId={openJob.job_id}
                onConfirmed={onConfirmed}
              />
            ))}
            <p className="text-xs text-slate-500">Marks are suggestions until you confirm them.</p>
          </div>
        )}
      </Panel>

      <Panel title="Remembered corrections" kicker={kicker}>
        {lessons.length === 0 ? (
          <p className="text-sm text-slate-500">
            None yet. Corrections you give while confirming a mark land here.
          </p>
        ) : (
          <ul className="space-y-2">
            {lessons.map((l) => (
              <li key={l.id} className="rounded-[12px] bg-panel2 px-4 py-3">
                <p className="text-sm leading-relaxed text-slate-100">
                  &ldquo;{l.text}&rdquo;
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {l.module ? `For ${l.module} · ` : ''}
                  {LESSON_KIND_WORDS[l.kind] || 'a correction'} ·{' '}
                  {l.status === 'live' ? 'in use' : 'retired'}
                </p>
                {l.status === 'live' && (
                  <button
                    type="button"
                    onClick={() => retireLesson(l.id)}
                    className="mt-1.5 text-sm font-medium text-zt-cyan transition hover:text-slate-100"
                  >
                    Retire
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  )
}
