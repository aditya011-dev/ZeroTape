import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, LayoutGrid, ListChecks } from 'lucide-react'
import { ROLES, api, getRole, setStoredRole } from './api'
import RingMark from './landing/RingMark'
import Landing from './landing/Landing'
import Experience from './experience/Experience'
import { NavContext } from './convo/nav'
import { todayLine } from './convo/sentences'
import { StatusRow } from './convo/ShellBits'
import Home from './views/Home'
import DecisionsPage from './views/DecisionsPage'
import MailPage from './views/MailPage'
import CoursesPage from './views/CoursesPage'
import CoursePage from './views/CoursePage'
import MorePage from './views/MorePage'
import MoreMenu from './views/MoreMenu'
import EvidencePage from './views/EvidencePage'
import Controller from './views/Controller'
import Telemetry from './views/Telemetry'
import Challenges from './views/Challenges'
import RuleBook from './views/RuleBook'
import ReceiptChecker from './views/ReceiptChecker'
import DepartmentSetup from './views/DepartmentSetup'

// The front door is the default face of the app. From it you can step
// into the Experience (a separate scroll-world) or straight into the
// console below.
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

const ROLE_LABELS = {
  student: 'Student',
  teacher: 'Teacher',
  mentor: 'Mentor',
  assistant: "Dean's Assistant",
  dean: 'Dean',
  developer: 'Developer',
}

// The app shell (beta.24, the owner's approved V4 design): a fixed
// frame that never scrolls as a page. A slim top bar — the rotating
// ring, the wordmark, the live dot, whose eyes you are looking
// through, the role switcher. Under it, on the home only, the live
// status row (real numbers, reported by the home itself). ONE scroll
// region. Pinned at the bottom: the composer (on the home — the
// thread portals it into the dock) and the tab bar — ZeroTape ·
// Decisions (badged with the role's real needs-you count) · Courses ·
// More. Every page opens as a sheet inside the frame, with its own
// "← ZeroTape" head, and the tab bar never leaves.
function ConsoleApp({ onHome }) {
  const [role, setRole] = useState(getRole)
  const [route, setRoute] = useState({ name: 'home' })
  const [health, setHealth] = useState(null)
  const [healthError, setHealthError] = useState(null)
  // Shell state the homes report into: the Decisions badge count and
  // the status row's cells. The shell renders; the homes know.
  const [needs, setNeeds] = useState(0)
  const [statusCells, setStatusCellsState] = useState(null)
  const [dockEl, setDockEl] = useState(null)

  const reportNeeds = useCallback((n) => setNeeds(n), [])
  const setStatusCells = useCallback((cells) => setStatusCellsState(cells), [])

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

  // One scroll region, and each view keeps its own scroll place:
  // leaving a page saves where you were, coming back restores it
  // (the conversation most of all).
  const scrollRef = useRef(null)
  const savedScroll = useRef({})
  const routeKey = `${role}:${route.name}:${route.id || ''}`
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = savedScroll.current[routeKey] ?? 0
  }, [routeKey])

  // View changes crossfade (motion language: fades): the stage fades
  // the old view out, the swap happens, and the new view fades in on
  // its cv-page class. Under reduced motion the swap is immediate.
  const [leaving, setLeaving] = useState(false)
  const leaveTimer = useRef(null)
  useEffect(() => () => clearTimeout(leaveTimer.current), [])
  const fadeSwap = useCallback((apply) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      apply()
      return
    }
    setLeaving(true)
    clearTimeout(leaveTimer.current)
    leaveTimer.current = setTimeout(() => {
      apply()
      setLeaving(false)
    }, 140)
  }, [])

  const go = useCallback(
    (r) => {
      if (r.name === route.name && r.id === route.id) {
        scrollRef.current?.scrollTo({ top: 0 })
        return
      }
      if (scrollRef.current) savedScroll.current[routeKey] = scrollRef.current.scrollTop
      fadeSwap(() => setRoute(r))
    },
    [fadeSwap, route, routeKey],
  )
  const nav = useMemo(
    () => ({ route, go, needs, reportNeeds, setStatusCells, dockEl }),
    [route, go, needs, reportNeeds, setStatusCells, dockEl],
  )

  function changeRole(r) {
    if (r === role) return
    setNeeds(0)
    setStatusCellsState(null)
    fadeSwap(() => {
      setStoredRole(r)
      setRole(r)
      setRoute({ name: 'home' })
    })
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

  // The Developer has no conversation home — their home is the
  // Controller, the one surface where the full detail lives.
  const effective = role === 'developer' && route.name === 'home' ? { name: 'controller' } : route
  const wide = effective.name === 'controller' || effective.name === 'stream'
  const pageWidth = effective.name === 'home' ? 'max-w-[788px]' : wide ? 'max-w-[1440px]' : 'max-w-[1080px]'
  const activeTab =
    effective.name === 'home'
      ? 'home'
      : effective.name === 'decisions'
        ? 'decisions'
        : effective.name === 'courses' || effective.name === 'course'
          ? 'courses'
          : 'more'

  const tabs = [
    { key: 'home', label: 'ZeroTape', target: { name: 'home' } },
    { key: 'decisions', label: 'Decisions', target: { name: 'decisions' }, Icon: ListChecks, badge: needs },
    { key: 'courses', label: 'Courses', target: { name: 'courses' }, Icon: BookOpen },
    { key: 'more', label: 'More', target: { name: 'more' }, Icon: LayoutGrid },
  ]

  return (
    <NavContext.Provider value={nav}>
      <div className="zt-app flex h-[100dvh] flex-col overflow-hidden bg-ink font-grotesk text-slate-200">
        <header className="z-40 shrink-0 border-b-2 border-line bg-panel">
          <div className="mx-auto flex h-14 w-full max-w-[1440px] items-center gap-3 px-4 sm:px-6">
            <button
              type="button"
              onClick={() => go({ name: 'home' })}
              className="flex items-center gap-2.5"
              aria-label="Back to your conversation"
            >
              <span className="relative flex items-center justify-center" aria-hidden="true">
                <span className="cv-glow pointer-events-none absolute -inset-2.5 bg-zt-teal/15 blur-[5px]" />
                <RingMark size={23} spin className="relative" />
              </span>
              <span className="font-display text-[20px] font-bold tracking-[-0.01em] text-slate-50">
                ZeroTape<span className="text-[#FF4030]">.</span>
              </span>
            </button>
            <span className="flex items-center gap-1.5 text-[11.5px] text-slate-500">
              <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
              <span className="hidden sm:inline">{dotText}</span>
            </span>
            <span className="ml-auto hidden text-[13.5px] text-slate-500 md:block">
              <span className="font-medium text-slate-100">{ROLE_LABELS[role]}</span>
              {'  ·  '}
              {todayLine()}
            </span>
            <label className="ml-auto md:ml-0">
              <span className="sr-only">Viewing as role</span>
              <select
                value={role}
                onChange={(e) => changeRole(e.target.value)}
                title="The system checks what each role is allowed to do — this only changes whose eyes you are looking through."
                className="cursor-pointer rounded-full border border-line bg-panel2 px-3 py-1.5 text-[13px] text-slate-100 outline-none focus:border-zt-cyan/60"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </header>

        {effective.name === 'home' && statusCells && <StatusRow cells={statusCells} />}

        <main
          ref={scrollRef}
          className={`w-full flex-1 overflow-y-auto px-4 sm:px-6 ${effective.name === 'home' ? 'pb-10 pt-5' : 'pb-24 pt-4'}`}
        >
          {/* key={role} forces every view to refetch under the new role;
              the stage fades the old view out before a swap, and the
              keyed page fades the new view in. */}
          <div
            key={role}
            className={`cv-stage mx-auto w-full ${pageWidth} ${leaving ? 'cv-stage-out' : ''}`}
          >
            <div key={`${effective.name}:${effective.id || ''}`} className="cv-page">
            {effective.name === 'home' && <Home />}
            {effective.name === 'decisions' && <DecisionsPage />}
            {effective.name === 'mail' && <MailPage />}
            {effective.name === 'courses' && <CoursesPage />}
            {effective.name === 'course' && <CoursePage key={effective.id} courseId={effective.id} />}
            {effective.name === 'rules' && <RuleBook />}
            {effective.name === 'challenges' && <Challenges />}
            {effective.name === 'evidence' && <EvidencePage />}
            {effective.name === 'more' && <MoreMenu onHome={onHome} onSwitchRole={changeRole} />}
            {effective.name === 'desk' && (
              <MorePage health={health} healthError={healthError} refreshHealth={refreshHealth} />
            )}
            {effective.name === 'receipt-check' && <ReceiptChecker />}
            {effective.name === 'setup' && <DepartmentSetup />}
            {effective.name === 'controller' && (
              <Controller health={health} healthError={healthError} refreshHealth={refreshHealth} />
            )}
            {effective.name === 'stream' && <Telemetry />}

            <footer className="mt-14 border-t border-line pt-4 text-center text-[11px] leading-relaxed text-slate-600">
              Synthetic demo data · students get mail and texts — ZeroTape never calls a student.
            </footer>
            </div>
          </div>
        </main>

        {/* The dock: the composer (home only — the thread portals into
            it) pinned over the tab bar. */}
        <div className="z-40 shrink-0 border-t-2 border-line bg-panel">
          {effective.name === 'home' && (
            <div ref={setDockEl} className="mx-auto w-full max-w-[788px] px-4 sm:px-6" />
          )}
          <nav aria-label="App" className="flex px-2.5 py-1.5">
            {tabs.map((t) => {
              const active = activeTab === t.key
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => go(t.target)}
                  aria-current={active ? 'page' : undefined}
                  className={`sh-press relative flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 px-0 py-1.5 ${
                    active ? 'bg-panel2 font-semibold text-zt-teal' : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {t.key === 'home' ? (
                    <RingMark size={22} spin />
                  ) : (
                    <t.Icon size={23} strokeWidth={1.7} />
                  )}
                  <span className="text-[11px] font-medium tracking-[0.02em]">{t.label}</span>
                  {t.badge > 0 && (
                    <span className="absolute left-[calc(50%+3px)] top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-zt-rose px-[5px] text-[10.5px] font-bold text-ink">
                      {t.badge}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>
        </div>
      </div>
    </NavContext.Provider>
  )
}
