import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ROLES, api, getRole, setStoredRole } from './api'
import RingMark from './landing/RingMark'
import Landing from './landing/Landing'
import Experience from './experience/Experience'
import { NavContext } from './convo/nav'
import { todayLine } from './convo/sentences'
import Home from './views/Home'
import DecisionsPage from './views/DecisionsPage'
import CoursesPage from './views/CoursesPage'
import CoursePage from './views/CoursePage'
import MorePage from './views/MorePage'
import EvidencePage from './views/EvidencePage'
import Controller from './views/Controller'
import Telemetry from './views/Telemetry'
import Challenges from './views/Challenges'
import RuleBook from './views/RuleBook'
import ReceiptChecker from './views/ReceiptChecker'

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

const MORE_LABELS = {
  dean: 'The university',
  assistant: 'Office tools',
  teacher: 'Teaching desk',
  mentor: 'Teaching desk',
}

// The console shell (beta.21): no sidebar. A slim top bar — the mark,
// the live dot, whose eyes you are looking through, and the way back
// to the website. Everything else lives in the conversation (each
// role's home) or in the pages it opens; on a page, one quiet row of
// doors leads between pages and back to the conversation.
function ConsoleApp({ onHome }) {
  const [role, setRole] = useState(getRole)
  const [route, setRoute] = useState({ name: 'home' })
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

  // View changes crossfade (motion language, 2026-11-07: fades only):
  // the stage fades the old view out, the swap happens, and the new
  // view fades in on its cv-page class. Under reduced motion the swap
  // is immediate.
  const [leaving, setLeaving] = useState(false)
  const leaveTimer = useRef(null)
  useEffect(() => () => clearTimeout(leaveTimer.current), [])
  const fadeSwap = useCallback((apply) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      apply()
      window.scrollTo(0, 0)
      return
    }
    setLeaving(true)
    clearTimeout(leaveTimer.current)
    leaveTimer.current = setTimeout(() => {
      apply()
      window.scrollTo(0, 0)
      setLeaving(false)
    }, 140)
  }, [])

  const go = useCallback(
    (r) => {
      if (r.name === route.name && r.id === route.id) {
        window.scrollTo(0, 0)
        return
      }
      fadeSwap(() => setRoute(r))
    },
    [fadeSwap, route],
  )
  const nav = useMemo(() => ({ route, go }), [route, go])

  function changeRole(r) {
    if (r === role) return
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
  const pageWidth = effective.name === 'home' ? 'max-w-[780px]' : wide ? 'max-w-[1440px]' : 'max-w-[1080px]'

  const pageLinks = [
    { name: 'decisions', label: 'Decisions' },
    { name: 'courses', label: 'Courses' },
    { name: 'rules', label: 'Rule book' },
    { name: 'challenges', label: 'Challenges' },
    { name: 'evidence', label: 'Check work' },
    { name: 'receipt-check', label: 'Check a receipt' },
    ...(MORE_LABELS[role] ? [{ name: 'more', label: MORE_LABELS[role] }] : []),
    { name: 'controller', label: 'Controller' },
    { name: 'stream', label: 'Live stream' },
  ]

  return (
    <NavContext.Provider value={nav}>
      <div className="min-h-screen bg-ink font-grotesk text-slate-200">
        <header className="sticky top-0 z-40 border-b border-line bg-ink/92 backdrop-blur">
          <div className="mx-auto flex w-full max-w-[1440px] items-center gap-3 px-4 py-3 sm:px-6">
            <button
              type="button"
              onClick={() => go({ name: 'home' })}
              className="flex items-center gap-2.5"
              aria-label="Back to your conversation"
            >
              <RingMark size={28} orbit={false} />
              <span className="text-[17px] font-bold tracking-tight text-slate-50">
                ZeroTape<span className="text-zt-teal">.</span>
              </span>
            </button>
            <span className="flex items-center gap-1.5 text-[11.5px] text-slate-500">
              <span className={`h-2 w-2 rounded-full ${dot}`} /> {dotText}
            </span>
            <span className="ml-auto hidden text-[13px] text-slate-500 md:block">
              <span className="font-medium text-slate-300">{ROLE_LABELS[role]}</span>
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
            <button
              onClick={onHome}
              className="shrink-0 text-[12.5px] font-medium text-slate-500 transition hover:text-zt-teal"
            >
              ← Website
            </button>
          </div>
          {effective.name !== 'home' && (
            <nav className="border-t border-line/70" aria-label="Pages">
              <div className="mx-auto flex w-full max-w-[1440px] gap-1 overflow-x-auto px-4 py-2 sm:px-6">
                <button
                  type="button"
                  onClick={() => go({ name: 'home' })}
                  className="shrink-0 rounded-full px-3 py-1.5 text-[12.5px] font-medium text-zt-teal transition hover:bg-zt-teal/10"
                >
                  ← Conversation
                </button>
                {pageLinks.map((l) => (
                  <button
                    key={l.name}
                    type="button"
                    onClick={() => go({ name: l.name })}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-[12.5px] font-medium transition ${
                      effective.name === l.name || (l.name === 'courses' && effective.name === 'course')
                        ? 'bg-panel2 text-slate-50'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </nav>
          )}
        </header>

        <main className="w-full px-4 pb-24 pt-2 sm:px-6">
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
            {effective.name === 'courses' && <CoursesPage />}
            {effective.name === 'course' && <CoursePage key={effective.id} courseId={effective.id} />}
            {effective.name === 'rules' && <RuleBook />}
            {effective.name === 'challenges' && <Challenges />}
            {effective.name === 'evidence' && <EvidencePage />}
            {effective.name === 'more' && (
              <MorePage health={health} healthError={healthError} refreshHealth={refreshHealth} />
            )}
            {effective.name === 'receipt-check' && <ReceiptChecker />}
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
      </div>
    </NavContext.Provider>
  )
}
