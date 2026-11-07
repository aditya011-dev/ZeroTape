import { useApi } from '../hooks'
import { ChunkBar, PanelState } from '../components/ui'
import CoursesPanel from '../components/CoursesPanel'
import PageHead from '../components/PageHead'
import { useNav } from '../convo/nav'
import { moduleAlertSentence } from '../convo/sentences'

// Courses (beta.21): every course as a designed card — its health in
// words and colour, its size, and the door into its own page — over
// the course management the Dean's office already had (add a course,
// change its details), kept whole in the panel below.
export default function CoursesPage() {
  const { go } = useNav()
  const modulesQ = useApi('/modules')
  const modules = Array.isArray(modulesQ.data) ? modulesQ.data : []

  return (
    <div>
      <PageHead
        kicker="Courses and subjects"
        title="Every course, at a glance."
        intro="Each course has its own page: its health, who is waiting on whom, its open cases and what ZeroTape is watching there. Open one to see it in full."
      />
      <PanelState
        loading={modulesQ.loading}
        error={modulesQ.error}
        empty={!modulesQ.loading && !modulesQ.error && modules.length === 0}
        emptyText="No courses were returned."
        onRetry={modulesQ.refresh}
      />
      {modules.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {modules.map((m) => {
            const out = Math.round((m.fail_rate || 0) * 100)
            const limit = Math.round((m.threshold ?? 0.2) * 100)
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => go({ name: 'course', id: m.id })}
                className={`group rounded-2xl border p-6 text-left shadow-[0_20px_50px_-34px_rgba(0,0,0,0.95)] transition ${
                  m.alert
                    ? 'border-zt-rose/30 bg-[linear-gradient(180deg,rgba(255,92,122,0.07),#141418)] hover:border-zt-rose/50'
                    : 'border-line bg-[linear-gradient(180deg,#1A1A20,#141418)] hover:border-zt-teal/40'
                }`}
              >
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-display text-[30px] font-medium leading-none tracking-tight text-slate-50">
                    {m.id}
                  </span>
                  <span className="text-[15px] text-slate-300">{m.name}</span>
                  <span
                    className={`ml-auto inline-flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.12em] ${m.alert ? 'text-zt-rose' : 'text-zt-teal'}`}
                  >
                    <span className={`h-2 w-2 rounded-full ${m.alert ? 'bg-zt-rose' : 'bg-zt-teal'}`} aria-hidden="true" />
                    {m.alert ? 'Needs attention' : 'Calm'}
                  </span>
                </div>
                <p className="mt-3.5 text-[15px] leading-relaxed text-slate-300">
                  {m.alert
                    ? moduleAlertSentence(m)
                    : `${out} out of 100 students are failing — under the limit of ${limit} out of 100.`}
                </p>
                <div className="mt-4">
                  <ChunkBar pct={out} tone={m.alert ? 'rose' : 'lime'} tickPct={limit} mini />
                </div>
                <p className="mt-3.5 text-[13px] text-slate-500">
                  {m.students} students{m.cohort ? ` · cohort ${m.cohort}` : ''}
                  {m.teacher ? ` · taught by ${m.teacher}` : ''} ·{' '}
                  <span className="font-medium text-slate-300 underline decoration-zt-teal decoration-[1.5px] underline-offset-4 group-hover:text-zt-teal">
                    See the course in full
                  </span>
                </p>
              </button>
            )
          })}
        </div>
      )}
      <div className="mt-10">
        <CoursesPanel title="Manage courses and subjects" kicker="Courses" />
      </div>
    </div>
  )
}
