import { useState } from 'react'
import { Check } from 'lucide-react'
import { api, getRole, getStudentId } from '../api'
import { useApi } from '../hooks'

// Jobs (beta.30): the one list of everything a person's ZeroTape is
// carrying — grouped the only three ways a job can stand: it needs
// you, it is waiting, or it is done. One row per job: a plain
// title, who it is with, and a status in plain words. No machinery,
// no channels, no feature pages — the conversation on the home is
// the front door, and this list is its record. As job kinds grow,
// they arrive HERE, in these three groups; a kind that needed a
// page of its own would be a design failure (docs/JOB_SPINE.md:
// capability grows, interface shrinks). The rows are the spine's
// job envelopes; a meet is job-type #1, titled like any other job.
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

function JobRow({ m, j, first, myKey, refresh }) {
  const group = groupOf(m, j)
  const booked = m ? m.status === 'BOOKED' : j.status === 'BOOKED'
  const [flagOpen, setFlagOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  // Assigned work (fixing pass): the person it was given to can finish
  // it or flag a problem right here — both write the callback the
  // assigner's home hears.
  const myAssignment =
    !m && j.kind === 'task' && j.counterpart_key === myKey && j.status === 'WAITING'
  async function act(kind) {
    setBusy(true)
    setError(null)
    try {
      if (kind === 'done') await api.post(`/jobs/${j.id}/done`, {})
      else await api.post(`/jobs/${j.id}/problem`, { note })
      setFlagOpen(false)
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
      <span
        className={`mt-0.5 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${
          booked ? 'bg-zt-teal' : group === 'needs' ? 'bg-zt-rose' : 'bg-slate-500'
        }`}
        aria-hidden="true"
      >
        {booked ? (
          <Check size={12} strokeWidth={3.2} />
        ) : group === 'needs' ? (
          '!'
        ) : (
          <span className="block h-[7px] w-[7px] rounded-full bg-white/85" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] leading-[1.45] text-slate-200">{plainTitle(m, j)}</p>
        <p className="text-[13px] leading-[1.4] text-slate-400">{statusLine(m, j)}</p>
        {!m && j.next_line && (
          <p className="mt-0.5 text-[13px] leading-[1.45] text-slate-500">{j.next_line}</p>
        )}
        {myAssignment && !flagOpen && (
          <p className="mt-2 flex gap-2">
            <button
              onClick={() => act('done')}
              disabled={busy}
              className="rounded-md bg-zt-teal px-2.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
            >
              Mark it done
            </button>
            <button
              onClick={() => setFlagOpen(true)}
              disabled={busy}
              className="rounded-md border border-line bg-panel2 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:text-white disabled:opacity-60"
            >
              Flag a problem
            </button>
          </p>
        )}
        {myAssignment && flagOpen && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="What is blocking it? Your words go to the person who assigned it."
              className="min-w-[220px] flex-1 rounded-md border border-line bg-ink px-2.5 py-1.5 text-[13px] text-slate-100 outline-none"
            />
            <button
              onClick={() => act('problem')}
              disabled={busy}
              className="rounded-md bg-zt-yellow px-2.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
            >
              Send the flag
            </button>
            <button
              onClick={() => setFlagOpen(false)}
              className="text-xs font-medium text-slate-400 transition hover:text-slate-200"
            >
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
  const jobs = jobsQ.data?.jobs || q.data?.jobs || []
  const myKey = jobsQ.data?.identity?.key
  const meetsById = new Map((q.data?.all || []).map((m) => [m.id, m]))
  const rows = jobs.map((j) => ({ j, m: meetsById.get(j.link_id) || null }))
  const groups = [
    { key: 'needs', label: 'Needs you', rows: rows.filter((r) => groupOf(r.m, r.j) === 'needs') },
    { key: 'waiting', label: 'Waiting', rows: rows.filter((r) => groupOf(r.m, r.j) === 'waiting') },
    { key: 'done', label: 'Done', rows: rows.filter((r) => groupOf(r.m, r.j) === 'done') },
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
              {g.rows.map((r, i) => (
                <JobRow key={r.j.id} j={r.j} m={r.m} first={i === 0} myKey={myKey} refresh={jobsQ.refresh} />
              ))}
            </div>
          </div>
        ))
      )}
    </section>
  )
}
