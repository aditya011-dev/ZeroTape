import { getRole } from '../api'
import { useApi } from '../hooks'
import { PanelState } from '../components/ui'
import CoursesPanel from '../components/CoursesPanel'
import PageHead from '../components/PageHead'
import { useNav } from '../convo/nav'
import { Meter } from '../convo/ShellBits'

// Courses (beta.24, the approved shell): every course is its own
// TILE — who teaches it, who mentors it, its state as a number with
// its meter against the limit line, one summary line, and the facts
// as chips. All of it from the real record: /modules carries the
// teacher and mentor from the department setup; the waiting counts
// and the Dean-paused lines come from the real contracts and
// directives. A tap opens the course's own page. Course management
// (add a course, change its details) stays whole, below the tiles.
const OPEN = ['PROPOSED', 'OBJECTED', 'COUNTERED', 'VOTING', 'ESCALATED', 'ON_HOLD']

export default function CoursesPage() {
  const { go } = useNav()
  const role = getRole()
  const modulesQ = useApi('/modules')
  const contractsQ = useApi('/contracts')
  const directivesQ = useApi('/directives')
  const departmentsQ = useApi('/departments')
  const modules = Array.isArray(modulesQ.data) ? modulesQ.data : []
  const contracts = Array.isArray(contractsQ.data) ? contractsQ.data : []
  const directives = Array.isArray(directivesQ.data) ? directivesQ.data : []
  const deptName = (Array.isArray(departmentsQ.data) ? departmentsQ.data : [])[0]?.name

  const contractById = new Map(contracts.map((c) => [c.contract_id, c]))
  function tileFacts(m) {
    const open = contracts.filter(
      (c) => (c.params || {}).module === m.id && OPEN.includes(c.status),
    )
    const paused = directives.filter((d) => {
      const c = contractById.get(d.contract_id)
      return c && (c.params || {}).module === m.id && d.status === 'open' && !d.retired
    })
    return { openCount: open.length, paused }
  }

  return (
    <div>
      <PageHead title="Courses" note={deptName} />
      <PanelState
        loading={modulesQ.loading}
        error={modulesQ.error}
        empty={!modulesQ.loading && !modulesQ.error && modules.length === 0}
        emptyText="No courses were returned."
        onRetry={modulesQ.refresh}
      />
      {modules.length > 0 && (
        <div className="grid gap-3.5 sm:grid-cols-2">
          {modules.map((m, i) => {
            const out = Math.round((m.fail_rate || 0) * 100)
            const limit = Math.round((m.threshold ?? 0.2) * 100)
            const tone = m.alert ? 'rose' : out >= limit * 0.85 ? 'amber' : 'lime'
            const state =
              tone === 'rose' ? 'needs attention' : tone === 'amber' ? 'being watched' : 'keeping up'
            const summary =
              tone === 'rose'
                ? 'ZeroTape has stepped in, and help is being arranged.'
                : tone === 'amber'
                  ? 'Marks are close to the line — ZeroTape is watching.'
                  : 'Everyone is keeping up.'
            const { openCount, paused } = tileFacts(m)
            const pausedForYou = paused.some((d) => d.needs_approval_from === role)
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => go({ name: 'course', id: m.id })}
                className="sh-rise sh-press block w-full border-2 border-line bg-panel px-5 pb-[17px] pt-[19px] text-left shadow-[6px_6px_0_#0A0A0A]"
                style={{ '--d': `${0.05 + i * 0.08}s` }}
              >
                <span className="block font-display text-2xl font-semibold leading-[1.1] text-slate-50">
                  {m.id}
                </span>
                <span className="mt-[3px] block text-[13.5px] text-slate-500">{m.name}</span>
                {m.teacher && (
                  <span className="mt-[13px] block text-[13.5px] leading-[1.5] text-slate-400">
                    Taught by <span className="font-medium text-slate-100">{m.teacher}</span>
                  </span>
                )}
                {m.mentor && (
                  <span className="mt-0.5 block text-[12.5px] text-slate-500">
                    Mentor: {m.mentor}
                  </span>
                )}
                <span className="mt-[15px] block">
                  <span
                    className={`flex items-baseline gap-[5px] font-display text-[34px] font-medium leading-none ${
                      tone === 'rose' ? 'text-zt-rose' : tone === 'amber' ? 'text-zt-yellow' : 'text-zt-teal'
                    }`}
                  >
                    {out}
                    <span className="text-[15px] text-slate-500">/ 100</span>
                  </span>
                  <span
                    className={`mt-1.5 block text-[10.5px] font-medium uppercase tracking-[0.15em] ${
                      tone === 'rose' ? 'text-zt-rose' : tone === 'amber' ? 'text-zt-yellow' : 'text-zt-teal'
                    }`}
                  >
                    Below the line · {state}
                  </span>
                  <Meter pct={out} tone={tone} tickPct={limit} className="mt-2.5" />
                </span>
                <span className="mt-[13px] block text-sm leading-[1.55] text-slate-300">
                  {summary}
                </span>
                {paused.length > 0 && (
                  <span className="mt-[11px] flex items-baseline gap-2 text-[13px] font-medium leading-[1.5] text-zt-yellow">
                    <span className="relative -top-px h-[7px] w-[7px] shrink-0 rounded-full bg-zt-yellow" aria-hidden="true" />
                    {paused.length} case{paused.length === 1 ? '' : 's'} paused by the Dean
                    {pausedForYou ? ' — waiting on you.' : '.'}
                  </span>
                )}
                <span className="mt-3.5 flex flex-wrap gap-2">
                  <span className="rounded-full border border-line px-[11px] py-[5px] text-xs font-medium text-slate-400">
                    {m.students} students
                  </span>
                  {openCount > 0 ? (
                    <span className="rounded-full border border-zt-yellow/45 px-[11px] py-[5px] text-xs font-medium text-zt-yellow">
                      {openCount} waiting
                    </span>
                  ) : (
                    <span className="rounded-full border border-line px-[11px] py-[5px] text-xs font-medium text-slate-400">
                      Nothing waiting
                    </span>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      )}
      <p className="mt-[18px] max-w-[560px] text-[13.5px] leading-[1.6] text-slate-600">
        Tap a course to open it — its deadlines, its cases, and what ZeroTape is watching there.
      </p>
      <div className="mt-10">
        <CoursesPanel title="Manage courses and subjects" kicker="Courses" />
      </div>
    </div>
  )
}
