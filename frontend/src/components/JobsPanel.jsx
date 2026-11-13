import { Check } from 'lucide-react'
import { getRole, getStudentId } from '../api'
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
  if (!m) return j.status.charAt(0) + j.status.slice(1).toLowerCase()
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
  return ['BOOKED', 'DECLINED', 'CLOSED'].includes(j.status) ? 'done' : 'waiting'
}

function JobRow({ m, j, first }) {
  const group = groupOf(m, j)
  const booked = m ? m.status === 'BOOKED' : j.status === 'BOOKED'
  return (
    <div
      className={`flex items-center gap-3 px-[14px] py-[11px] ${first ? '' : 'border-t border-line'}`}
    >
      <span
        className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${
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
      </div>
    </div>
  )
}

export default function JobsPanel() {
  const role = getRole()
  const path = role === 'student' ? `/meets?student=${getStudentId() || ''}` : '/meets'
  const q = useApi(path)
  const jobs = q.data?.jobs || []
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
                <JobRow key={r.j.id} j={r.j} m={r.m} first={i === 0} />
              ))}
            </div>
          </div>
        ))
      )}
    </section>
  )
}
