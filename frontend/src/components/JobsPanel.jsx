import { useState } from 'react'
import { Check } from 'lucide-react'
import { api, getRole, getStudentId } from '../api'
import { useApi } from '../hooks'

// Jobs (beta.30, rebuilt beta.38): the one list of everything a
// person's ZeroTape is carrying — grouped the only three ways a job
// can stand: it needs you, it is waiting, or it is done. Two kinds of
// rows stand in the same groups: spine jobs (meetings, assignments —
// the envelope in agent_jobs) and the person's own tasks that do not
// ride the spine. What the page is NOT: a shared department board.
// Every row is the viewer's own work — theirs to do, or theirs they
// are waiting on — and the Dean's department-wide view lives in its
// own oversight section, read-only but for Remind.
//
// Every button says what it does before it is pressed (the quiet
// consequence line under the row) and proves it after (the row moves
// group, and the other person's home hears the callback). The holder
// works: Start / Mark done / I am stuck. Calling work off belongs to
// the person who asked for it. Nobody checks anybody's work — done
// is done because the holder says so (the jobs mechanism, beta.38).
const OPEN = ['WAITING', 'COUNTERED']

function otherOf(m) {
  return m.side === 'target' ? m.requester_name : m.target_name
}

function plainTitle(m, j) {
  if (!m) return j.title
  const kind = m.virtual ? 'Virtual meeting' : 'Meeting'
  if (m.module) {
    const role = m.side === 'target' ? m.requester_role : m.target_role
    return `${kind} — ${m.module} ${role}`
  }
  return `${kind} — ${otherOf(m)}`
}

function statusLine(m, j) {
  if (!m) return j.plain_status || 'Waiting'
  const other = otherOf(m)
  if (m.status === 'BOOKED') return `With ${other} · Booked — ${m.when_label}`
  if (m.status === 'WAITING')
    return m.needs_my_answer
      ? `With ${other} · Waiting for you`
      : `With ${other} · Waiting for their answer`
  if (m.status === 'COUNTERED')
    return `With ${other} · Another time offered — ${m.when_label} · Waiting for ${
      m.needs_my_answer ? 'you' : 'their answer'
    }`
  if (m.status === 'DECLINED') return `With ${other} · Said no — nothing is booked`
  return `With ${other} · Closed — nothing is booked`
}

function groupOf(m, j) {
  if (m) {
    if (m.needs_my_answer) return 'needs'
    return OPEN.includes(m.status) ? 'waiting' : 'done'
  }
  // Non-meet jobs carry the shared status language from the backend,
  // already relative to this viewer (fixing pass).
  if (j.plain_status === 'Needs you') return 'needs'
  if (['Done', 'Said no', 'Closed'].includes(j.plain_status)) return 'done'
  if (['BOOKED', 'DECLINED', 'CLOSED', 'DONE'].includes(j.status)) return 'done'
  return 'waiting'
}

function RowIcon({ group, done }) {
  return (
    <span
      className={`mt-0.5 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${
        done ? 'bg-zt-teal' : group === 'needs' ? 'bg-zt-rose' : 'bg-slate-500'
      }`}
      aria-hidden="true"
    >
      {done ? (
        <Check size={12} strokeWidth={3.2} />
      ) : group === 'needs' ? (
        '!'
      ) : (
        <span className="block h-[7px] w-[7px] rounded-full bg-white/85" />
      )}
    </span>
  )
}

const btnPrimary =
  'rounded-md bg-zt-teal px-2.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60'
const btnPlain =
  'rounded-md border border-line bg-panel2 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:text-white disabled:opacity-60'
const btnQuiet =
  'px-1 py-1.5 text-xs font-medium text-slate-400 transition hover:text-slate-200 disabled:opacity-60'

function SpineJobRow({ m, j, first, myKey, refresh }) {
  const group = groupOf(m, j)
  const booked = m ? m.status === 'BOOKED' : j.status === 'BOOKED'
  const [stuckOpen, setStuckOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  // Assigned work: the person it was given to works it right here —
  // Start, Mark done, I am stuck (the stuck words travel to the
  // person who assigned it, as their callback). The envelope's state
  // and the task's own state both ride the row (beta.38).
  const myAssignment =
    !m && j.kind === 'task' && j.counterpart_key === myKey && j.status === 'WAITING'
  const taskStuck = myAssignment && j.task_stuck
  const canStart = myAssignment && (j.task_status === 'Open' || taskStuck)
  const canStuck = myAssignment && !taskStuck
  async function act(kind) {
    setBusy(true)
    setError(null)
    try {
      if (kind === 'start') await api.post(`/tasks/${j.link_id}/start`, {})
      else if (kind === 'done') await api.post(`/jobs/${j.id}/done`, {})
      else await api.post(`/tasks/${j.link_id}/stuck`, { reason: note })
      setStuckOpen(false)
      refresh?.()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div
      className={`flex items-start gap-3 px-[14px] py-[11px] ${first ? '' : 'border-t border-line'}`}
    >
      <RowIcon group={group} done={booked} />
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] leading-[1.45] text-slate-200">{plainTitle(m, j)}</p>
        <p className="text-[13px] leading-[1.4] text-slate-400">{statusLine(m, j)}</p>
        {!m && j.next_line && !taskStuck && (
          <p className="mt-0.5 text-[13px] leading-[1.45] text-slate-500">{j.next_line}</p>
        )}
        {taskStuck && (
          <p className="mt-0.5 text-[13px] leading-[1.45] text-slate-400">
            You marked this stuck
            {j.task_stuck.reason ? ` — “${j.task_stuck.reason}”` : ''}. Start it again when
            the way is clear; starting clears the stuck mark.
          </p>
        )}
        {myAssignment && !stuckOpen && (
          <p className="mt-2 flex flex-wrap gap-2">
            {canStart && (
              <button onClick={() => act('start')} disabled={busy} className={btnPlain}>
                Start
              </button>
            )}
            <button onClick={() => act('done')} disabled={busy} className={btnPrimary}>
              Mark done
            </button>
            {canStuck && (
              <button onClick={() => setStuckOpen(true)} disabled={busy} className={btnPlain}>
                I am stuck
              </button>
            )}
          </p>
        )}
        {myAssignment && stuckOpen && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="What is blocking it? Your words go to the person who assigned it."
              className="min-w-[220px] flex-1 rounded-md border border-line bg-ink px-2.5 py-1.5 text-[13px] text-slate-100 outline-none"
            />
            <button onClick={() => act('stuck')} disabled={busy} className={btnPrimary}>
              Send the reason
            </button>
            <button onClick={() => setStuckOpen(false)} className={btnQuiet}>
              Never mind
            </button>
          </div>
        )}
        {error && <p className="mt-1.5 text-xs font-medium text-zt-rose">{error}</p>}
      </div>
    </div>
  )
}

function OwnTaskRow({ t, first, refresh }) {
  const [stuckOpen, setStuckOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const done = t.status === 'Done'
  async function act(kind) {
    setBusy(true)
    setError(null)
    try {
      if (kind === 'stuck') await api.post(`/tasks/${t.id}/stuck`, { reason: note })
      else await api.post(`/tasks/${t.id}/${kind}`, {})
      setStuckOpen(false)
      refresh?.()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const statusBits = [
    t.side === 'owner' ? 'With you' : `With ${t.owner_name}`,
    t.status === 'InProgress' ? 'In progress' : null,
    t.stuck ? 'Stuck' : null,
    t.due_words ? `Due ${t.due_words}` : null,
  ].filter(Boolean)
  return (
    <div
      className={`flex items-start gap-3 px-[14px] py-[11px] ${first ? '' : 'border-t border-line'}`}
    >
      <RowIcon group={t.group} done={done} />
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] leading-[1.45] text-slate-200">{t.title}</p>
        <p className="text-[13px] leading-[1.4] text-slate-400">
          {statusBits.join(' · ')}
          {t.urgent && (
            <span className="font-semibold text-zt-yellow">
              {' '}
              · {t.urgent_reason === 'due soon' ? 'Due soon' : 'Waiting a long time'}
            </span>
          )}
        </p>
        {t.consequence && (
          <p className="mt-0.5 text-[13px] leading-[1.45] text-slate-500">{t.consequence}</p>
        )}
        {t.actions?.length > 0 && !stuckOpen && (
          <p className="mt-2 flex flex-wrap gap-2">
            {t.actions.includes('start') && (
              <button onClick={() => act('start')} disabled={busy} className={btnPlain}>
                Start
              </button>
            )}
            {t.actions.includes('done') && (
              <button onClick={() => act('done')} disabled={busy} className={btnPrimary}>
                Mark done
              </button>
            )}
            {t.actions.includes('stuck') && (
              <button onClick={() => setStuckOpen(true)} disabled={busy} className={btnPlain}>
                I am stuck
              </button>
            )}
            {t.actions.includes('cancel') && (
              <button onClick={() => act('cancel')} disabled={busy} className={btnQuiet}>
                Cancel
              </button>
            )}
          </p>
        )}
        {stuckOpen && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                t.asker_name
                  ? `What is blocking it? Your words go to ${t.asker_name}.`
                  : 'What is blocking it, in one short line?'
              }
              className="min-w-[220px] flex-1 rounded-md border border-line bg-ink px-2.5 py-1.5 text-[13px] text-slate-100 outline-none"
            />
            <button onClick={() => act('stuck')} disabled={busy} className={btnPrimary}>
              Send the reason
            </button>
            <button onClick={() => setStuckOpen(false)} className={btnQuiet}>
              Never mind
            </button>
          </div>
        )}
        {error && <p className="mt-1.5 text-xs font-medium text-zt-rose">{error}</p>}
      </div>
    </div>
  )
}

export default function JobsPanel() {
  const role = getRole()
  const path = role === 'student' ? `/meets?student=${getStudentId() || ''}` : '/meets'
  const q = useApi(path)
  const jobsQ = useApi(role === 'student' ? `/jobs?student=${getStudentId() || ''}` : '/jobs')
  const tasksQ = useApi('/jobs/tasks')
  const jobs = jobsQ.data?.jobs || q.data?.jobs || []
  const myKey = jobsQ.data?.identity?.key
  const meetsById = new Map((q.data?.all || []).map((m) => [m.id, m]))
  const spineRows = jobs.map((j) => {
    const m = meetsById.get(j.link_id) || null
    return { spine: true, j, m, group: groupOf(m, j), at: j.created_at || '' }
  })
  const taskRows = (tasksQ.data?.tasks || []).map((t) => ({
    spine: false,
    t,
    group: t.group,
    at: t.created_at || '',
  }))
  const rows = [...spineRows, ...taskRows].sort((a, b) => a.at.localeCompare(b.at))
  const refresh = () => {
    jobsQ.refresh()
    tasksQ.refresh()
    q.refresh()
  }
  const groups = [
    { key: 'needs', label: 'Needs you', rows: rows.filter((r) => r.group === 'needs') },
    { key: 'waiting', label: 'Waiting', rows: rows.filter((r) => r.group === 'waiting') },
    { key: 'done', label: 'Done', rows: rows.filter((r) => r.group === 'done') },
  ].filter((g) => g.rows.length > 0)

  return (
    <section aria-label="Jobs" className="mt-10">
      <h2 className="mb-[7px] ml-5 text-[13px] font-semibold uppercase tracking-[0.035em] text-slate-500">
        Jobs
      </h2>
      {q.loading && !q.data ? (
        <p className="px-5 text-[14.5px] leading-relaxed text-slate-400">Reading your jobs…</p>
      ) : rows.length === 0 ? (
        <p className="px-5 text-[14.5px] leading-relaxed text-slate-400">
          No jobs yet. Give ZeroTape a job in the conversation on your home — it carries the job
          from there and reports back.
        </p>
      ) : (
        groups.map((g) => (
          <div key={g.key} className="mb-6 last:mb-0">
            <h3 className="mb-[7px] ml-5 text-[12.5px] font-semibold uppercase tracking-[0.035em] text-slate-400">
              {g.label}
            </h3>
            <div className="ios-shadow overflow-hidden rounded-[14px] border border-line bg-panel">
              {g.rows.map((r, i) =>
                r.spine ? (
                  <SpineJobRow
                    key={r.j.id}
                    j={r.j}
                    m={r.m}
                    first={i === 0}
                    myKey={myKey}
                    refresh={refresh}
                  />
                ) : (
                  <OwnTaskRow key={r.t.id} t={r.t} first={i === 0} refresh={refresh} />
                ),
              )}
            </div>
          </div>
        ))
      )}
    </section>
  )
}
