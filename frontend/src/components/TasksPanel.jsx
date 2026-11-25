import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { api, getRole } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel, PanelState } from './ui'

// Tasks (GET /tasks, POST /tasks, POST /tasks/{id}/transition). The backend
// owns the workflow; the allowed next steps below mirror its TASK_FLOW
// exactly, and any illegal move comes back as a plain error line. Plain
// words only: "Resolved pending verification" is never shown as "done" —
// it reads "Done — needs a check" until a human verifies it.

export const TASK_LABELS = {
  New: 'New',
  Triaged: 'Being sorted out',
  Planned: 'Planned',
  AwaitingApproval: 'Waiting for approval',
  InProgress: 'In progress',
  Blocked: 'Blocked',
  Escalated: 'Sent up for help',
  ResolvedPendingVerification: 'Done — needs a check',
  Resolved: 'Done & checked',
  Cancelled: 'Cancelled',
}

// Mirrors backend TASK_FLOW (app/main.py) — the backend still validates
// every move and its word is final.
const TASK_FLOW = {
  New: ['Triaged', 'Cancelled'],
  Triaged: ['Planned', 'Cancelled'],
  Planned: ['AwaitingApproval', 'InProgress', 'Cancelled'],
  AwaitingApproval: ['InProgress', 'Planned', 'Cancelled'],
  InProgress: ['Blocked', 'Escalated', 'ResolvedPendingVerification', 'Cancelled'],
  Blocked: ['InProgress', 'Escalated', 'Cancelled'],
  Escalated: ['InProgress', 'ResolvedPendingVerification', 'Cancelled'],
  ResolvedPendingVerification: ['Resolved', 'InProgress'],
  Resolved: [],
  Cancelled: [],
}

const NEXT_VERB = {
  Triaged: 'Start sorting',
  Planned: 'Plan it',
  AwaitingApproval: 'Ask for approval',
  InProgress: 'Start work',
  Blocked: 'Mark blocked',
  Escalated: 'Send up for help',
  ResolvedPendingVerification: 'Mark done',
  Resolved: 'Confirm checked',
  Cancelled: 'Cancel',
}

function statusTone(status) {
  if (status === 'Resolved') return 'border-zt-teal/40 bg-zt-teal/10 text-zt-teal'
  if (status === 'Blocked' || status === 'Escalated') return 'border-zt-rose/40 bg-zt-rose/10 text-zt-rose'
  if (status === 'AwaitingApproval' || status === 'ResolvedPendingVerification')
    return 'border-zt-yellow/40 bg-zt-yellow/10 text-zt-yellow'
  if (status === 'Cancelled') return 'border-line bg-panel2 text-slate-500'
  return 'border-zt-cyan/40 bg-zt-cyan/10 text-zt-cyan'
}

const OWNER_LABELS = {
  dean: 'Dean',
  assistant: "Dean's Assistant",
  teacher: 'Teacher',
  mentor: 'Mentor',
  student: 'Student',
  developer: 'Developer',
}

export default function TasksPanel({ title = 'Tasks', ownerFilter = null, kicker }) {
  const { data, error, loading, refresh } = useApi('/tasks')
  const all = Array.isArray(data) ? data : []
  const tasks = ownerFilter ? all.filter((t) => t.owner_role === ownerFilter) : all
  const [showAdd, setShowAdd] = useState(false)
  const open = tasks.filter((t) => !['Resolved', 'Cancelled'].includes(t.status)).length

  return (
    <Panel
      title={title}
      kicker={kicker}
      right={
        <>
          <span className="text-xs text-slate-500">
            {open} open · {tasks.length} total
          </span>
          <button
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-zt-teal transition hover:text-slate-100"
          >
            {showAdd ? <X size={13} /> : <Plus size={13} />} {showAdd ? 'Close' : 'New task'}
          </button>
          <button onClick={refresh} className="text-xs text-slate-400 transition hover:text-zt-teal">
            Refresh
          </button>
        </>
      }
    >
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        Work the agents and staff are doing. “Done — needs a check” only becomes “Done &amp;
        checked” after a person verifies it.
      </p>
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && tasks.length === 0}
        emptyText="No tasks right now."
        onRetry={refresh}
      />
      {showAdd && <NewTaskForm onDone={() => { setShowAdd(false); refresh() }} />}
      {tasks.length > 0 && (
        <ul className="divide-y divide-line">
          {tasks.map((t) => (
            <TaskRow key={t.id} t={t} onChanged={refresh} />
          ))}
        </ul>
      )}
    </Panel>
  )
}

function TaskRow({ t, onChanged }) {
  const [busy, setBusy] = useState('')
  const [fail, setFail] = useState(null)
  const next = TASK_FLOW[t.status] || []

  async function move(to) {
    setBusy(to)
    setFail(null)
    try {
      await api.post(`/tasks/${t.id}/transition`, { to, by: getRole() })
      onChanged()
    } catch (e) {
      setFail(e.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <li className="py-3.5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold ${statusTone(t.status)}`}
        >
          {TASK_LABELS[t.status] || t.status}
        </span>
        <span className="min-w-0 text-[15px] font-medium text-slate-100">{t.title}</span>
        <span className="ml-auto flex items-center gap-2 text-[11px] text-slate-500">
          {t.priority === 'high' && <span className="font-semibold text-zt-yellow">high priority</span>}
          <span>
            owner: <span className="text-slate-300">{OWNER_LABELS[t.owner_role] || t.owner_role}</span>
          </span>
        </span>
      </div>
      {t.type === 'assignment' && t.data?.assigned_by_name && (
        <p className="mt-1 text-[12.5px] leading-relaxed text-slate-500">
          Assigned by {t.data.assigned_by_name}
          {t.data.module ? ` · for ${t.data.module}` : ''}
          {t.data.due_words ? ` · due ${t.data.due_words}` : ''} — when it is done, they hear it
          from their own ZeroTape.
        </p>
      )}
      {next.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {next.map((to) => (
            <button
              key={to}
              onClick={() => move(to)}
              disabled={busy === to}
              className="rounded-md border border-line bg-ink px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-zt-teal/50 hover:text-zt-teal disabled:opacity-50"
            >
              {busy === to ? 'Saving…' : NEXT_VERB[to] || TASK_LABELS[to] || to}
            </button>
          ))}
        </div>
      )}
      {fail && <p className="mt-2 text-xs text-zt-rose">{fail}</p>}
    </li>
  )
}

const inputCls =
  'w-full rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60'
const labelCls = 'mb-1 block text-[11px] uppercase tracking-wide text-slate-500'

function NewTaskForm({ onDone }) {
  const [title, setTitle] = useState('')
  const [owner, setOwner] = useState(getRole())
  const [priority, setPriority] = useState('normal')
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState(null)

  async function save(e) {
    e.preventDefault()
    if (!title.trim()) return
    setBusy(true)
    setFail(null)
    try {
      await api.post('/tasks', { title: title.trim(), type: 'admin', owner_role: owner, priority })
      onDone()
    } catch (err) {
      setFail(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} className="mb-3 space-y-2.5 rounded-lg border border-zt-teal/30 bg-zt-teal/5 p-3">
      <label className="block">
        <span className={labelCls}>What needs doing?</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} required />
      </label>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <label className="block">
          <span className={labelCls}>Whose job is it?</span>
          <select value={owner} onChange={(e) => setOwner(e.target.value)} className={inputCls}>
            {Object.entries(OWNER_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={labelCls}>Priority</span>
          <select value={priority} onChange={(e) => setPriority(e.target.value)} className={inputCls}>
            <option value="normal">normal</option>
            <option value="high">high</option>
            <option value="low">low</option>
          </select>
        </label>
      </div>
      {fail && <p className="text-sm text-zt-rose">{fail.message}</p>}
      <ActionButton busy={busy} tone="approve" className="py-2">
        <Plus size={13} /> Add task
      </ActionButton>
    </form>
  )
}
