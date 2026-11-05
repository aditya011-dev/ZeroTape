import { useCallback, useEffect, useState } from 'react'
import {
  BookOpen,
  Building2,
  Gauge,
  GraduationCap,
  Inbox,
  Radio,
  Scale,
  ScanLine,
  School,
} from 'lucide-react'
import { ROLES, api, getRole, setStoredRole } from './api'
import RingMark from './landing/RingMark'
import Landing from './landing/Landing'
import Experience from './experience/Experience'
import Controller from './views/Controller'
import Dean from './views/Dean'
import Assistant from './views/Assistant'
import Student from './views/Student'
import Teacher from './views/Teacher'
import Telemetry from './views/Telemetry'
import Challenges from './views/Challenges'
import RuleBook from './views/RuleBook'
import ReceiptChecker from './views/ReceiptChecker'

const VIEWS = [
  { id: 'controller', label: 'Controller', short: 'Control', icon: Gauge },
  { id: 'dean', label: 'Dean', short: 'Dean', icon: Building2 },
  { id: 'assistant', label: 'Assistant', short: 'Decide', icon: Inbox },
  { id: 'student', label: 'Student', short: 'Student', icon: GraduationCap },
  { id: 'teacher', label: 'Teacher · Mentor', short: 'Teach', icon: School },
  { id: 'telemetry', label: 'Live stream', short: 'Stream', icon: Radio },
]

// Second set of doors (beta.17): the human-loop pages. They sit under a
// divider in the sidebar and in a chip row on mobile, so the six main
// views stay exactly as they were.
const EXTRA_VIEWS = [
  { id: 'challenges', label: 'Challenges', short: 'Challenges', icon: Scale },
  { id: 'rulebook', label: 'Rule book', short: 'Rules', icon: BookOpen },
  { id: 'receipt-check', label: 'Check a receipt', short: 'Check', icon: ScanLine },
]

const ALL_VIEWS = [...VIEWS, ...EXTRA_VIEWS]

const ROLE_LABELS = {
  student: 'Student',
  teacher: 'Teacher',
  mentor: 'Mentor',
  assistant: "Dean's Assistant",
  dean: 'Dean',
  developer: 'Developer',
}

// The front door is the default face of the app. From it you can step
// into the Experience (a separate scroll-world) or straight into the
// working shell below — unchanged, exactly as it has always behaved
// (roles, views, health polling and all).
export default function App() {
  const [screen, setScreen] = useState('landing')
  if (screen === 'experience') {
    return (
      <Experience
        onEnter={() => setScreen('console')}
        onHome={() => setScreen('landing')}
      />
    )
  }
  if (screen === 'console') return <ConsoleApp onHome={() => setScreen('landing')} />
  return (
    <Landing
      onEnter={() => setScreen('console')}
      onExperience={() => setScreen('experience')}
    />
  )
}

function ConsoleApp({ onHome }) {
  const [role, setRole] = useState(getRole)
  const [view, setView] = useState('controller')
  const [health, setHealth] = useState(null)
  const [healthError, setHealthError] = useState(null)

  const refreshHealth = useCallback(async () => {
    try {
      const h = await api.get('/system/health')
      setHealth(h)
      setHealthError(null)
    } catch (e) {
      setHealthError(e)
    }
  }, [])

  useEffect(() => {
    refreshHealth()
    const t = setInterval(refreshHealth, 15000)
    return () => clearInterval(t)
  }, [refreshHealth, role])

  function changeRole(r) {
    setStoredRole(r)
    setRole(r)
  }

  const dot = healthError
    ? 'bg-red-500'
    : !health
      ? 'bg-slate-500'
      : health.controls?.paused || health.controls?.safe_mode
        ? 'bg-zt-yellow'
        : 'bg-zt-teal'
  const dotText = healthError
    ? 'cannot reach the system'
    : !health
      ? 'checking…'
      : health.controls?.paused
        ? 'system up · agents paused'
        : health.controls?.safe_mode
          ? 'system up · safe mode'
          : 'system live'

  return (
    <div className="min-h-screen bg-ink font-grotesk text-slate-200">
      {/* Sidebar (≥1024px) */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-line bg-panel lg:flex">
        <div className="border-b border-line px-5 py-4">
          <Wordmark />
          <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
            <span className={`h-2 w-2 rounded-full ${dot}`} /> {dotText}
          </p>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {VIEWS.map((v) => (
            <NavButton key={v.id} v={v} active={view === v.id} onClick={() => setView(v.id)} />
          ))}
          <div className="border-t border-line pt-3">
            <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-600">
              The human loop
            </p>
            {EXTRA_VIEWS.map((v) => (
              <NavButton key={v.id} v={v} active={view === v.id} onClick={() => setView(v.id)} />
            ))}
          </div>
        </nav>
        <div className="border-t border-line p-4">
          <RoleSwitcher role={role} onChange={changeRole} />
          <button
            onClick={onHome}
            className="mt-3 text-xs font-medium text-slate-500 transition hover:text-zt-teal"
          >
            ← Back to website
          </button>
        </div>
      </aside>

      {/* Mobile / tablet header */}
      <header className="sticky top-0 z-40 border-b border-line bg-panel/95 backdrop-blur lg:hidden">
        <div className="flex items-center gap-3 px-4 py-3">
          <Wordmark compact />
          <span className="ml-auto flex items-center gap-1.5 text-[11px] text-slate-500">
            <span className={`h-2 w-2 rounded-full ${dot}`} /> {dotText}
          </span>
          <button
            onClick={onHome}
            className="shrink-0 text-[11px] font-medium text-slate-500 transition hover:text-zt-teal"
          >
            ← Website
          </button>
        </div>
        <div className="border-t border-line px-4 py-2.5">
          <RoleSwitcher role={role} onChange={changeRole} compact />
        </div>
        <div className="flex gap-1.5 overflow-x-auto border-t border-line px-4 py-2">
          {EXTRA_VIEWS.map((v) => {
            const Icon = v.icon
            const active = view === v.id
            return (
              <button
                key={v.id}
                onClick={() => setView(v.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'border-zt-teal/50 bg-zt-teal/10 text-zt-teal'
                    : 'border-line bg-panel2 text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon size={13} /> {v.label}
              </button>
            )
          })}
        </div>
      </header>

      {/* Main */}
      <main className="w-full px-3 pb-24 pt-4 sm:px-5 lg:pb-10 lg:pl-[17rem] lg:pr-8">
        <div className="mx-auto w-full max-w-[1440px]">
          <p className="mb-1 hidden text-[11px] font-semibold uppercase tracking-[0.18em] text-zt-teal lg:block">
            ZeroTape console
          </p>
          <h1 className="mb-1 hidden text-[28px] font-semibold leading-tight tracking-tight text-slate-50 lg:block">
            {ALL_VIEWS.find((v) => v.id === view)?.label}
            <span className="ml-2.5 text-base font-normal text-slate-500">
              viewing as {ROLE_LABELS[role]}
            </span>
          </h1>
          <p className="mb-4 text-xs text-slate-500 lg:hidden">
            {ALL_VIEWS.find((v) => v.id === view)?.label} · viewing as {ROLE_LABELS[role]}
          </p>

          {/* key={role} forces every view to refetch under the new role */}
          <div key={role}>
            {view === 'controller' && (
              <Controller health={health} healthError={healthError} refreshHealth={refreshHealth} />
            )}
            {view === 'dean' && <Dean health={health} healthError={healthError} refreshHealth={refreshHealth} />}
            {view === 'assistant' && <Assistant />}
            {view === 'student' && <Student />}
            {view === 'teacher' && <Teacher />}
            {view === 'telemetry' && <Telemetry />}
            {view === 'challenges' && <Challenges />}
            {view === 'rulebook' && <RuleBook />}
            {view === 'receipt-check' && <ReceiptChecker />}
          </div>

          <footer className="mt-8 border-t border-line pt-3 pb-2 text-center text-[11px] leading-relaxed text-slate-600">
            Synthetic demo data · students are email-only by design · ZeroTape never calls or texts a student.
          </footer>
        </div>
      </main>

      {/* Bottom nav (mobile) */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-panel/97 backdrop-blur lg:hidden">
        <div className="grid grid-cols-6">
          {VIEWS.map((v) => {
            const Icon = v.icon
            const active = view === v.id
            return (
              <button
                key={v.id}
                onClick={() => setView(v.id)}
                className={`flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium transition ${
                  active ? 'text-zt-teal' : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                <Icon size={19} strokeWidth={active ? 2.4 : 2} />
                {v.short}
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}

function Wordmark({ compact = false }) {
  // The exact final 3C "Slide" mark — the same geometry as the front door
  // (RingMark), without the website-only orbiting triangle.
  return (
    <div className="flex items-center gap-2.5">
      <RingMark size={compact ? 26 : 30} orbit={false} />
      <span className={`font-bold tracking-tight text-slate-50 ${compact ? 'text-base' : 'text-lg'}`}>
        ZeroTape<span className="text-zt-teal">.</span>
      </span>
    </div>
  )
}

function NavButton({ v, active, onClick }) {
  const Icon = v.icon
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
        active
          ? 'bg-zt-teal/10 text-zt-teal'
          : 'text-slate-400 hover:bg-panel2 hover:text-slate-100'
      }`}
    >
      <Icon size={17} />
      {v.label}
    </button>
  )
}

function RoleSwitcher({ role, onChange, compact = false }) {
  return (
    <label className={`block ${compact ? '' : ''}`}>
      <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        Viewing as role
      </span>
      <select
        value={role}
        onChange={(e) => onChange(e.target.value)}
        className="w-full cursor-pointer rounded-md border border-line bg-panel2 px-2.5 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>
            {ROLE_LABELS[r]}
          </option>
        ))}
      </select>
      <span className="mt-1.5 block text-[11px] leading-relaxed text-slate-600">
        The system checks what each role is allowed to do — this switcher only changes whose
        eyes you are looking through.
      </span>
    </label>
  )
}
