import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, LayoutGrid, ListChecks, Moon, Sun } from 'lucide-react'
import { ROLES, api, getRole, setStoredRole } from './api'
import Glass from './components/Glass'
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
import TasksPage from './views/TasksPage'
import DoesForYou from './views/DoesForYou'
import MoreMenu from './views/MoreMenu'
import EvidencePage from './views/EvidencePage'
import Controller from './views/Controller'
import Telemetry from './views/Telemetry'
import Challenges from './views/Challenges'
import RuleBook from './views/RuleBook'
import ReceiptChecker from './views/ReceiptChecker'
import DepartmentSetup from './views/DepartmentSetup'
import {
  ConsentScreen,
  HeldScreen,
  KeyEntryScreen,
  SignInScreen,
  authCall,
  signOut,
} from './views/AuthScreens'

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
  if (screen === 'console') return <ConsoleGate onHome={() => setScreen('landing')} />
  return (
    <Landing
      onEnter={() => setScreen('console')}
      onExperience={() => setScreen('experience')}
    />
  )
}

// The way in (beta.34): when sign-in is switched on for this copy,
// the console stands behind it — sign in, then a key (asked for, or
// handed over), then the one consent question — and the person who
// comes through is who the console is for. When sign-in is off, or
// the server cannot be reached to ask, the console opens exactly as
// it always has.
function ConsoleGate({ onHome }) {
  const [gate, setGate] = useState({ phase: 'loading' })

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const status = await authCall('/auth/status')
        if (!live) return
        if (status.auth !== 'on') return setGate({ phase: 'console', me: null })
        if (!status.signed_in) return setGate({ phase: 'signin', status })
        const me = await authCall('/auth/me')
        if (!live) return
        if (me.hold) return setGate({ phase: 'held', me })
        if (!me.roles || me.roles.length === 0) return setGate({ phase: 'key', me })
        const consent = await authCall('/auth/consent')
        if (!live) return
        if (!consent.asked) return setGate({ phase: 'consent', me })
        return setGate({ phase: 'console', me })
      } catch {
        if (live) setGate({ phase: 'console', me: null })
      }
    })()
    return () => {
      live = false
    }
  }, [])

  if (gate.phase === 'loading') {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-ink font-grotesk text-slate-400">
        <p className="text-[15px]">Opening ZeroTape…</p>
      </div>
    )
  }
  if (gate.phase === 'signin') return <SignInScreen status={gate.status} />
  if (gate.phase === 'held') return <HeldScreen me={gate.me} />
  if (gate.phase === 'key') return <KeyEntryScreen me={gate.me} />
  if (gate.phase === 'consent') return <ConsentScreen me={gate.me} />
  return <ConsoleApp onHome={onHome} authMe={gate.me} />
}

const ROLE_LABELS = {
  student: 'Student',
  teacher: 'Teacher',
  mentor: 'Mentor',
  assistant: "Dean's Assistant",
  dean: 'Dean',
  developer: 'Developer',
}

// The app shell (beta.24's approved frame, re-dressed in beta.29 in
// the owner's chosen iOS language): a fixed frame that never scrolls
// as a page. A translucent top bar — the rotating ring, the wordmark,
// the live dot, whose eyes you are looking through, the role pill.
// Under it, on the home only, the status summary card (real numbers,
// reported by the home itself). ONE scroll region. Pinned at the
// bottom: the composer (on the home — the thread portals it into the
// dock) and the translucent tab bar — ZeroTape · Decisions (badged
// with the role's real needs-you count) · Courses · More. Every page
// opens as a sheet inside the frame, with its own "‹ ZeroTape" head,
// and the tab bar never leaves.
function ConsoleApp({ onHome, authMe = null }) {
  // With sign-in on, the seat is the signed-in person's own part —
  // the session decides, and the demo seat switch is not offered.
  const [role, setRole] = useState(() => (authMe?.active_role ? authMe.active_role : getRole()))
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

  // Dark mode (beta.29 polish round, owner's order: "add a dark mode
  // button somewhere"): the console's own toggle, in its top bar.
  // The choice persists in this browser (zt-theme); before any
  // toggle, the console follows the system. Flipping adds .zt-dark
  // to the console root alone, which swaps the colour variables in
  // index.css — the website is a different root and can never flip.
  const [dark, setDark] = useState(() => {
    try {
      const saved = window.localStorage.getItem('zt-theme')
      if (saved === 'dark') return true
      if (saved === 'light') return false
    } catch {
      // A blocked store just means the system decides.
    }
    return Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches)
  })
  const toggleDark = useCallback(() => {
    setDark((d) => {
      try {
        window.localStorage.setItem('zt-theme', d ? 'light' : 'dark')
      } catch {
        // The flip still applies for this session.
      }
      return !d
    })
  }, [])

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

  // beta.29.1 — dock geometry and the owner's scroll-state chrome.
  // (1) The scroll region reserves the dock's MEASURED height: the
  // floating chrome (chips + composer + footnote + tab pill) is
  // observed, and the bottom padding follows it — chips wrapping to
  // two lines grows the dock and the padding grows with it, so the
  // last turn and the footer always rest fully ABOVE the glass.
  // (2) Scroll-state: kept scrolled to the bottom, the dock is
  // exactly its plain glass self; scrolled up into history, a
  // translucent blur backdrop fades in behind the whole dock zone
  // (the owner's words: "keep it as is while kept scrolled to
  // bottom and then while we scroll up it makes a translucent
  // blurry background"), and fades out again at the bottom.
  const chromeRef = useRef(null)
  const [dockPad, setDockPad] = useState(246)
  const [awayFromBottom, setAwayFromBottom] = useState(false)
  useEffect(() => {
    const el = chromeRef.current
    if (!el) return undefined
    const measure = () => {
      // beta.33: the clearance is the measured chrome height PLUS
      // footer spacing (28px) — the footer rests a clear gap above
      // the dock, never within touch of it.
      const h = Math.ceil(el.getBoundingClientRect().height) + 28
      setDockPad((prev) => (Math.abs(prev - h) > 1 ? h : prev))
    }
    measure()
    let ro
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure)
      ro.observe(el)
    }
    // Re-measure whenever the chrome can have changed shape: a view
    // change mounts or unmounts the composer, a resize reflows the
    // chips, and late webfonts change line heights. A stale measure
    // is what let content sit under the dock at rest.
    window.addEventListener('resize', measure)
    if (document.fonts?.ready) {
      document.fonts.ready.then(measure).catch(() => {})
    }
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [routeKey])
  const noteScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight
    setAwayFromBottom(dist > 24)
  }, [])
  useEffect(() => {
    const t = requestAnimationFrame(noteScroll)
    return () => cancelAnimationFrame(t)
  }, [routeKey, noteScroll])

  // beta.33 — the scroll state must follow the CONTENT, not just
  // the scroll events: when a page's data arrives the content grows
  // taller without any scroll happening, and the state computed at
  // route time goes stale (a barely-taller page then shows its
  // footer over the dock with the backdrop off). Watching the stage
  // re-runs the check whenever the content changes height, so the
  // footer fade and the backdrop always match the real geometry.
  const stageRef = useRef(null)
  useEffect(() => {
    const stage = stageRef.current
    if (!stage || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(noteScroll)
    ro.observe(stage)
    return () => ro.disconnect()
  }, [routeKey, noteScroll])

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
    () => ({ route, go, needs, reportNeeds, setStatusCells, dockEl, dark }),
    [route, go, needs, reportNeeds, setStatusCells, dockEl, dark],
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

  // The top-bar word for user roles is only ever "System live"
  // (beta.29 law): paused and safe-mode are Developer-view states and
  // are named there. An unreachable backend is still said honestly.
  const isDeveloper = role === 'developer'
  const dot = healthError
    ? 'bg-zt-rose'
    : !health
      ? 'bg-slate-600'
      : isDeveloper && (health.controls?.paused || health.controls?.safe_mode)
        ? 'bg-zt-yellow'
        : 'bg-zt-teal'
  const dotText = healthError
    ? 'cannot reach the system'
    : !health
      ? 'checking…'
      : !isDeveloper
        ? 'System live'
        : health.controls?.paused
          ? 'system up · agents paused'
          : health.controls?.safe_mode
            ? 'system up · safe mode'
            : 'System live'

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

  // The top bar's row, shared by the glass bar and its fallback.
  const topRow = (
    <>
      <button
        type="button"
        onClick={() => go({ name: 'home' })}
        className="flex items-center gap-2"
        aria-label="Back to your conversation"
      >
        <RingMark size={27} spin />
        <span className="text-[17px] font-semibold tracking-[-0.01em] text-slate-50">
          ZeroTape
        </span>
      </button>
      <span className="flex items-center gap-1.5 text-[13px] text-slate-500">
        <span className={`h-[7px] w-[7px] shrink-0 rounded-full ${dot}`} />
        <span className="hidden sm:inline">{dotText}</span>
      </span>
      <span className="ml-auto hidden text-[13.5px] text-slate-500 md:block">
        <span className="font-medium text-slate-100">{ROLE_LABELS[role]}</span>
        {'  ·  '}
        {todayLine()}
      </span>
      <button
        type="button"
        onClick={toggleDark}
        aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
        title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
        className="sh-press ml-auto flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-panel2 text-slate-100 md:ml-0"
      >
        {dark ? <Sun size={17} /> : <Moon size={17} />}
      </button>
      {authMe ? (
        <span className="flex items-center gap-2.5">
          <span className="hidden max-w-[180px] truncate text-[13.5px] text-slate-400 sm:block">
            {authMe.user?.name}
          </span>
          <button
            type="button"
            onClick={signOut}
            className="sh-press rounded-full bg-panel2 px-3.5 py-[6px] text-[13.5px] font-medium text-slate-100"
          >
            Sign out
          </button>
        </span>
      ) : (
        <label>
          <span className="sr-only">Viewing as role</span>
          <select
            value={role}
            onChange={(e) => changeRole(e.target.value)}
            title="The system checks what each role is allowed to do — this only changes whose eyes you are looking through."
            className="cursor-pointer appearance-none rounded-full bg-panel2 py-[6px] pl-3 pr-6 text-[14px] font-medium text-slate-100 outline-none"
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  )

  // The tab bar's buttons, shared by the glass pill and its fallback.
  const tabButtons = tabs.map((t) => {
    const active = activeTab === t.key
    return (
      <button
        key={t.key}
        type="button"
        onClick={() => go(t.target)}
        aria-current={active ? 'page' : undefined}
        className={`sh-press relative flex min-h-[52px] flex-1 flex-col items-center justify-center gap-[3px] px-0 py-1 ${
          active ? 'font-semibold text-zt-teal' : 'text-slate-500 hover:text-slate-300'
        }`}
      >
        {t.key === 'home' ? (
          <RingMark size={23} spin />
        ) : (
          <t.Icon size={23} strokeWidth={1.6} />
        )}
        <span className="text-[10.5px] font-medium tracking-[0.01em]">{t.label}</span>
        {t.badge > 0 && (
          <span
            key={t.badge}
            className="ios-pop absolute left-[calc(50%+4px)] top-0 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-zt-rose px-[5px] text-[11px] font-semibold text-white"
          >
            {t.badge}
          </span>
        )}
      </button>
    )
  })

  return (
    <NavContext.Provider value={nav}>
      <div
        className={`zt-app relative flex h-[100dvh] flex-col overflow-hidden bg-ink font-grotesk text-slate-200 ${dark ? 'zt-dark' : ''}`}
      >
        {/* The top bar floats as a Liquid Glass capsule (polish
            round); if the glass library ever fails, the same row
            renders on the console's translucent blur bar instead. */}
        <header className="relative z-40 shrink-0 px-2 pt-2">
          <div className="relative h-[52px]">
            <Glass
              dark={dark}
              cornerRadius={26}
              fallback={
                <div className="zt-topbar-size mx-auto flex items-center gap-2.5 rounded-[26px] border border-line bg-panel/85 px-4 backdrop-blur-xl sm:px-6">
                  {topRow}
                </div>
              }
            >
              <div className="zt-topbar-size flex items-center gap-2.5 px-4 sm:px-6">{topRow}</div>
            </Glass>
          </div>
        </header>

        {effective.name === 'home' && statusCells && (
          <div className="relative z-30 mx-auto w-full max-w-[788px] shrink-0 px-4 pt-3 sm:px-6">
            {/* The status widget, tested on glass (polish round): the
                row's content rides inside the glass; if readability
                ever suffers, the fallback is the plain card. */}
            <div className="relative h-[104px]">
              <Glass
                dark={dark}
                cornerRadius={14}
                fallback={<StatusRow cells={statusCells} />}
              >
                <StatusRow cells={statusCells} inGlass />
              </Glass>
            </div>
          </div>
        )}

        <main
          ref={scrollRef}
          onScroll={noteScroll}
          style={{ paddingBottom: dockPad }}
          className="w-full flex-1 overflow-y-auto px-4 pt-4 sm:px-6"
        >
          {/* key={role} forces every view to refetch under the new role;
              the stage fades the old view out before a swap, and the
              keyed page fades the new view in. */}
          <div
            key={role}
            ref={stageRef}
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
            {effective.name === 'more' && <MoreMenu onHome={onHome} />}
            {effective.name === 'tasks' && <TasksPage />}
            {effective.name === 'does' && <DoesForYou />}
            {effective.name === 'receipt-check' && <ReceiptChecker />}
            {effective.name === 'setup' && <DepartmentSetup />}
            {effective.name === 'controller' && (
              <Controller health={health} healthError={healthError} refreshHealth={refreshHealth} />
            )}
            {effective.name === 'stream' && <Telemetry />}

            {/* beta.33 — the footer only shows when the reader is
                at the bottom, where it rests a clear gap above the
                dock. Scrolled up, it fades out instead of sliding
                under the dock as a half-clipped line: on a page
                barely taller than the screen it used to peek into
                the dock band, legible above the frosted edge. */}
            <footer
              style={{ opacity: awayFromBottom ? 0 : 1 }}
              className="mt-14 border-t border-line pt-4 text-center text-[11px] leading-relaxed text-slate-600 transition-opacity duration-200"
            >
              Synthetic demo data · students get mail and texts — ZeroTape never calls a student.
            </footer>
            </div>
          </div>
        </main>

        {/* The floating chrome (polish round): the composer dock
            (home only — the thread portals into it, chips and all)
            and the tab bar float over the scroll region, iOS 26
            style — the tab bar is a Liquid Glass pill, and content
            glides beneath both. The wrapper lets pointer events pass
            through everywhere except on the chrome itself. beta.29.1:
            the scroll region's bottom padding is this wrapper's
            measured height PLUS footer spacing (see chromeRef above),
            and the frosted backdrop behind the dock appears only while scrolled up. */}
        <div ref={chromeRef} className="pointer-events-none absolute inset-x-0 bottom-0 z-40">
          {/* The scroll-up backdrop (beta.29.1, hardened beta.33):
              present only while the reader is up in history — content
              passing beneath the dock reads as soft frosted blur,
              never as sharp doubled text. At the bottom it fades away
              completely and the dock is its plain glass self. The
              tint is the panel token, so light and dark each get
              their own. beta.33: the tint is near-opaque (85%) rather
              than 55% — on the owner's machine the blur alone did
              not mask the text passing beneath, and the footer line
              read straight through the tab bar onto the Decisions
              button. A mask must hide text even where the blur
              fails; the fade law itself is unchanged. */}
          <div
            aria-hidden="true"
            className="absolute inset-0 z-0 border-t border-line/50 bg-panel/85 backdrop-blur-2xl backdrop-saturate-150 transition-opacity duration-200"
            style={{ opacity: awayFromBottom ? 1 : 0 }}
          />
          {effective.name === 'home' && (
            <div
              ref={setDockEl}
              className="pointer-events-auto relative z-10 mx-auto w-full max-w-[788px] px-4 sm:px-6"
            />
          )}
          <div className="relative z-10 mt-1 h-[76px]">
            <div className="pointer-events-auto absolute inset-0">
              <Glass
                dark={dark}
                cornerRadius={38}
                padding="6px"
                fallback={
                  <nav
                    aria-label="App"
                    className="zt-tabbar-size mx-auto flex rounded-full border border-line bg-panel/85 px-1.5 py-1.5 backdrop-blur-xl"
                  >
                    {tabButtons}
                  </nav>
                }
              >
                <nav aria-label="App" className="zt-tabbar-size flex">
                  {tabButtons}
                </nav>
              </Glass>
            </div>
          </div>
        </div>
      </div>
    </NavContext.Provider>
  )
}
