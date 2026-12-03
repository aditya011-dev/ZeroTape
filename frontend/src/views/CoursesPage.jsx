import { useState } from 'react'
import { getRole, getStudentId, setStudentId } from '../api'
import { useApi } from '../hooks'
import { PanelState } from '../components/ui'
import CoursesPanel from '../components/CoursesPanel'
import PageHead from '../components/PageHead'
import { useNav } from '../convo/nav'
import { Meter } from '../convo/ShellBits'
import { countWords } from '../convo/sentences'

// Courses (beta.24, the approved shell): every course is its own
// TILE — who teaches it, who mentors it, its state in words (the
// real count of students under the pass mark, never a rate dressed
// as a score out of 100 — beta.43) with its meter against the limit
// line, one summary line, and the facts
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
      {role === 'student' && <StudentSeatPicker />}

      <PanelState
        loading={modulesQ.loading}
        error={modulesQ.error}
        empty={!modulesQ.loading && !modulesQ.error && modules.length === 0}
        emptyText="No courses yet."
        onRetry={modulesQ.refresh}
      />
      {modules.length > 0 && (
        <div className="grid gap-3.5 sm:grid-cols-2">
          {modules.map((m, i) => {
            const out = Math.round((m.fail_rate || 0) * 100)
            const limit = Math.round((m.threshold ?? 0.2) * 100)
            const tone = m.alert ? 'rose' : out >= limit * 0.85 ? 'amber' : 'lime'
            const state =
              tone === 'rose' ? 'Needs attention' : tone === 'amber' ? 'Being watched' : 'Keeping up'
            // The count in words, from the real record (beta.43):
            // the tile used to print the fail RATE as a big number
            // over "/ 100" — a share dressed as a score. What stands
            // here now is how many students, of how many, are under
            // the pass mark — the home headline's voice (beta.37).
            const total = m.students || 0
            const below = Math.round((m.fail_rate || 0) * total)
            const countLine = total
              ? `${countWords(below)} of ${countWords(total)} students are under the pass mark`
              : null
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
                className="sh-rise sh-press block w-full rounded-[14px] border border-line bg-panel px-5 pb-[17px] pt-[19px] text-left ios-shadow"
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
                  {countLine && (
                    <span
                      className={`block font-display text-[21px] font-medium leading-[1.25] ${
                        tone === 'rose' ? 'text-zt-rose' : tone === 'amber' ? 'text-zt-yellow' : 'text-zt-teal'
                      }`}
                    >
                      {countLine.charAt(0).toUpperCase() + countLine.slice(1)}.
                    </span>
                  )}
                  <span
                    className={`mt-1.5 block text-[10.5px] font-medium uppercase tracking-[0.15em] ${
                      tone === 'rose' ? 'text-zt-rose' : tone === 'amber' ? 'text-zt-yellow' : 'text-zt-teal'
                    }`}
                  >
                    {state}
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
        Tap a course to open it.
      </p>
      <div className="mt-10">
        <CoursesPanel title="Manage courses and subjects" kicker="Courses" />
      </div>
    </div>
  )
}

// The student's own seat (beta.36): the "I am" row used to sit on
// the home, where the approved mock does not have it — identity
// lives in the top bar's seat control, and the student's own
// record line lives here, on the page that scopes what they see.
// The choice is the same stored one the home reads.
function StudentSeatPicker() {
  const studentsQ = useApi('/students')
  const students = Array.isArray(studentsQ.data) ? studentsQ.data : []
  const [chosen, setChosen] = useState(getStudentId())
  if (students.length === 0) return null
  const sid = chosen || students[0]?.id || ''
  return (
    <div className="mb-8 flex flex-wrap items-center gap-3 text-[13.5px] text-slate-400">
      <label htmlFor="student-i-am">I am</label>
      <select
        id="student-i-am"
        value={sid}
        onChange={(e) => {
          setChosen(e.target.value)
          setStudentId(e.target.value)
        }}
        className="cursor-pointer appearance-none rounded-full bg-panel2 py-[7px] pl-3.5 pr-6 text-[14px] font-medium text-slate-100 outline-none"
      >
        {students.map((s) => (
          <option key={s.id} value={s.id}>
            {s.alias} ({s.roll_no || s.id}) · {s.cohort}
          </option>
        ))}
      </select>
      <span className="text-slate-500">You can only read your own record.</span>
    </div>
  )
}
