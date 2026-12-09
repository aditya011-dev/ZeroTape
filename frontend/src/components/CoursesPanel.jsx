import { useState } from 'react'
import { PencilLine, Plus, X } from 'lucide-react'
import { api, getRole } from '../api'
import { useApi } from '../hooks'
import { ActionButton, ChunkBar, Panel, PanelState, fmtNum } from './ui'
import { countWords, shareWords } from '../convo/sentences'

// Courses & Subjects (GET/POST/PATCH /modules). The module id IS the course
// code. Staff roles (dean, assistant, teacher, mentor, developer) can add a
// course and edit its details; the code itself can never change and there
// is no delete — that is the API's own rule, mirrored here. Students get a
// read-only catalogue. Fail rate and student count are measured by the
// system, never typed in.

const EDITORS = ['dean', 'assistant', 'teacher', 'mentor', 'developer']

const inputCls =
  'w-full rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60'
const labelCls = 'mb-1 block text-[11px] uppercase tracking-wide text-slate-500'

export default function CoursesPanel({ title = 'Courses & subjects', kicker }) {
  const { data, error, loading, refresh } = useApi('/modules')
  const modules = Array.isArray(data) ? data : []
  const canEdit = EDITORS.includes(getRole())
  const [showAdd, setShowAdd] = useState(false)
  const asPct = (v) => (v <= 1 ? v * 100 : v)

  return (
    <Panel
      title={title}
      kicker={kicker}
      right={
        <>
          {canEdit && (
            <button
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-zt-teal transition hover:text-slate-100"
            >
              {showAdd ? <X size={13} /> : <Plus size={13} />} {showAdd ? 'Close' : 'Add a course'}
            </button>
          )}
          <button onClick={refresh} className="text-xs text-slate-400 transition hover:text-zt-teal">
            Refresh
          </button>
        </>
      }
    >
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        Every course the university runs. The bar shows how many students are failing; the white
        tick is the line where the university steps in.
        {canEdit
          ? ' You can add a course or fix its details — the course code itself never changes, and courses are never deleted.'
          : ' This is a read-only list for students.'}
      </p>
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && modules.length === 0}
        emptyText="No courses on record yet."
        onRetry={refresh}
      />
      {showAdd && canEdit && <AddCourseForm onDone={() => { setShowAdd(false); refresh() }} />}
      {modules.length > 0 && (
        <ul className="divide-y divide-line">
          {modules.map((m) => (
            <CourseRow key={m.id} m={m} canEdit={canEdit} asPct={asPct} onSaved={refresh} />
          ))}
        </ul>
      )}
    </Panel>
  )
}

function CourseRow({ m, canEdit, asPct, onSaved }) {
  const [editing, setEditing] = useState(false)
  const pct = asPct(m.fail_rate)
  const thr = asPct(m.threshold)
  // Counts in words, never a rate dressed up as "out of 100" (plain.py law):
  // the failing count is the real count of students under the pass mark.
  const below = Math.round((m.fail_rate || 0) * (m.students || 0))
  const helpLine = shareWords(m.threshold)
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline gap-x-2 text-xs">
        <span className="font-mono font-semibold text-zt-teal">{m.id}</span>
        <span className="text-base font-medium text-slate-100">{m.name}</span>
        <span className="text-slate-500">
          {[m.cohort, m.semester ? `semester ${m.semester}` : null, m.credits != null ? `${m.credits} credits` : null]
            .filter(Boolean)
            .join(' · ')}
        </span>
        <span className="ml-auto text-slate-400">
          <span className={`text-base font-semibold ${m.alert ? 'text-zt-rose' : 'text-slate-100'}`}>
            {countWords(below)} of {countWords(m.students)}
          </span>{' '}
          students failing
        </span>
        {canEdit && (
          <button
            onClick={() => setEditing((v) => !v)}
            className="inline-flex items-center gap-1 font-medium text-slate-400 transition hover:text-zt-teal"
          >
            <PencilLine size={12} /> {editing ? 'Close' : 'Edit'}
          </button>
        )}
      </div>
      <div
        className="mt-2"
        role="img"
        aria-label={`${m.name}: ${countWords(below)} of ${countWords(m.students)} students failing${helpLine ? `, help line at more than ${helpLine} of the class failing` : ''}`}
      >
        <ChunkBar pct={pct} tone={m.alert ? 'rose' : 'lime'} tickPct={thr} />
      </div>
      <p className="mt-1.5 text-[11px] text-slate-500">
        {m.alert ? (
          <span className="text-zt-rose">Past the help line — needs attention.</span>
        ) : (
          <>Help line: {helpLine ? `more than ${helpLine} of the class failing` : 'set for this course'}</>
        )}
        {(m.teacher || m.mentor) && (
          <>
            {' · '}
            {m.teacher && <>teacher: {m.teacher}</>}
            {m.teacher && m.mentor && ' · '}
            {m.mentor && <>mentor: {m.mentor}</>}
          </>
        )}
      </p>
      {m.description && <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{m.description}</p>}
      {editing && canEdit && <EditCourseForm m={m} onDone={() => { setEditing(false); onSaved() }} />}
    </li>
  )
}

function EditCourseForm({ m, onDone }) {
  const [f, setF] = useState({
    name: m.name || '',
    cohort: m.cohort || '',
    threshold: m.threshold ?? 0.2,
    credits: m.credits ?? '',
    semester: m.semester || '',
    teacher: m.teacher || '',
    mentor: m.mentor || '',
    description: m.description || '',
  })
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState(null)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setFail(null)
    try {
      const body = {
        name: f.name.trim(),
        cohort: f.cohort.trim() || null,
        threshold: Number(f.threshold),
        credits: f.credits === '' ? null : Number(f.credits),
        semester: f.semester.trim() || null,
        teacher: f.teacher.trim() || null,
        mentor: f.mentor.trim() || null,
        description: f.description.trim() || null,
      }
      await api.patch(`/modules/${encodeURIComponent(m.id)}`, body)
      onDone()
    } catch (err) {
      setFail(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} className="mt-3 space-y-2.5 rounded-lg border border-line bg-panel2 p-3">
      <p className="text-xs text-slate-400">
        Course code <span className="font-mono font-semibold text-zt-teal">{m.id}</span> — the code
        never changes. How many students are failing, and how many are enrolled, are measured by
        the system — they can&apos;t be typed in.
      </p>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <label className="block">
          <span className={labelCls}>Course name</span>
          <input value={f.name} onChange={set('name')} className={inputCls} required />
        </label>
        <label className="block">
          <span className={labelCls}>Cohort</span>
          <input value={f.cohort} onChange={set('cohort')} placeholder="BSc-2027" className={inputCls} />
        </label>
        <label className="block">
          <span className={labelCls}>Semester</span>
          <input value={f.semester} onChange={set('semester')} placeholder="3" className={inputCls} />
        </label>
        <label className="block">
          <span className={labelCls}>Credits</span>
          <input type="number" min="0" step="0.5" value={f.credits} onChange={set('credits')} className={inputCls} />
        </label>
        <label className="block">
          <span className={labelCls}>Teacher</span>
          <input value={f.teacher} onChange={set('teacher')} placeholder="teacher-1" className={inputCls} />
        </label>
        <label className="block">
          <span className={labelCls}>Mentor</span>
          <input value={f.mentor} onChange={set('mentor')} placeholder="mentor-1" className={inputCls} />
        </label>
        <label className="block sm:col-span-2">
          <span className={labelCls}>Help line — the share of the class failing that triggers help (0.2 means one in five)</span>
          <input type="number" min="0" max="1" step="0.05" value={f.threshold} onChange={set('threshold')} className={inputCls} />
        </label>
        <label className="block sm:col-span-2">
          <span className={labelCls}>Description</span>
          <textarea value={f.description} onChange={set('description')} rows={2} className={inputCls} />
        </label>
      </div>
      {fail && <p className="text-sm text-zt-rose">{fail.message}</p>}
      <div className="flex items-center gap-2">
        <ActionButton busy={busy} tone="approve" className="py-2">
          Save changes
        </ActionButton>
        <span className="text-[11px] text-slate-500">Saving writes the change into the permanent record.</span>
      </div>
    </form>
  )
}

function AddCourseForm({ onDone }) {
  const [f, setF] = useState({
    code: '',
    name: '',
    cohort: '',
    threshold: 0.2,
    credits: '',
    semester: '',
    teacher: '',
    mentor: '',
    description: '',
  })
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState(null)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setFail(null)
    try {
      const body = {
        code: f.code.trim(),
        name: f.name.trim(),
        threshold: Number(f.threshold),
      }
      if (f.cohort.trim()) body.cohort = f.cohort.trim()
      if (f.credits !== '') body.credits = Number(f.credits)
      if (f.semester.trim()) body.semester = f.semester.trim()
      if (f.teacher.trim()) body.teacher = f.teacher.trim()
      if (f.mentor.trim()) body.mentor = f.mentor.trim()
      if (f.description.trim()) body.description = f.description.trim()
      await api.post('/modules', body)
      onDone()
    } catch (err) {
      setFail(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} className="mb-4 space-y-2.5 rounded-lg border border-zt-teal/30 bg-zt-teal/5 p-3">
      <p className="text-xs leading-relaxed text-slate-400">
        The <span className="text-slate-200">course code is permanent</span> — pick it carefully.
        It is stored in capitals, must be unique, and can never be edited or deleted later.
      </p>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <label className="block">
          <span className={labelCls}>Course code *</span>
          <input value={f.code} onChange={set('code')} placeholder="26CSE0104" className={`${inputCls} font-mono`} required />
        </label>
        <label className="block">
          <span className={labelCls}>Course name *</span>
          <input value={f.name} onChange={set('name')} placeholder="Source Code Management" className={inputCls} required />
        </label>
        <label className="block">
          <span className={labelCls}>Cohort</span>
          <input value={f.cohort} onChange={set('cohort')} placeholder="BSc-2027" className={inputCls} />
        </label>
        <label className="block">
          <span className={labelCls}>Semester</span>
          <input value={f.semester} onChange={set('semester')} placeholder="3" className={inputCls} />
        </label>
        <label className="block">
          <span className={labelCls}>Credits</span>
          <input type="number" min="0" step="0.5" value={f.credits} onChange={set('credits')} className={inputCls} />
        </label>
        <label className="block">
          <span className={labelCls}>Help line (0 to 1 — 0.2 means one in five)</span>
          <input type="number" min="0" max="1" step="0.05" value={f.threshold} onChange={set('threshold')} className={inputCls} />
        </label>
        <label className="block">
          <span className={labelCls}>Teacher</span>
          <input value={f.teacher} onChange={set('teacher')} placeholder="teacher-1" className={inputCls} />
        </label>
        <label className="block">
          <span className={labelCls}>Mentor</span>
          <input value={f.mentor} onChange={set('mentor')} placeholder="mentor-1" className={inputCls} />
        </label>
        <label className="block sm:col-span-2">
          <span className={labelCls}>Description</span>
          <textarea value={f.description} onChange={set('description')} rows={2} className={inputCls} />
        </label>
      </div>
      {fail && <p className="text-sm text-zt-rose">{fail.message}</p>}
      <ActionButton busy={busy} tone="approve" className="py-2">
        <Plus size={13} /> Add course
      </ActionButton>
    </form>
  )
}
