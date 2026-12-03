import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, Moon, Sun } from 'lucide-react'
import { ROLES, api, getRole, setStoredRole } from './api'
import RingMark from './landing/RingMark'
import Landing from './landing/Landing'
import { WEBSITE_URL } from './appUrl'
import Experience from './experience/Experience'
import { NavContext } from './convo/nav'
import Home, { Talk } from './views/Home'
import DecisionsPage from './views/DecisionsPage'
import MailPage from './views/MailPage'
import CoursesPage from './views/CoursesPage'
import CoursePage from './views/CoursePage'
import JobsPage from './views/JobsPage'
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

// The two front doors (beta.39): the website and the app are
// separate pages now, built from this one tree. This default export
// is the WEBSITE — the landing, with the Experience (a separate
// scroll-world) one step inside it. Every way in from here is a
// real link to the app's own address, opened in a new tab (the
// anchors live in Landing and Experience themselves). The app's
// entry (src/main-app.jsx) renders ConsoleRoot below — the
// sign-in and the console, with no website around them.
// The redesign is loaded lazily (beta.43): its stylesheet is
// written with bare element rules (footer, button) and a `.block`
// class that collide with the console's own elements and Tailwind
// utilities. While it was imported statically, that stylesheet rode
// into the APP bundle too — the console footer rendered as a black
// slab and bordered boxes appeared inside the course tiles and job
// rows. As a lazy chunk its CSS loads only when the website itself
// renders, which is the one place those rules belong.
const LandingRedesign = lazy(() => import('./landing-redesign/Landing'))

export default function App() {
  const [screen, setScreen] = useState('landing')
  if (screen === 'experience') {
    return <Experience onHome={() => setScreen('landing')} />
  }
  return (
    <Suspense
      fallback={<div style={{ minHeight: '100vh', backgroundColor: '#0b100b' }} />}
    >
      <LandingRedesign onExperience={() => setScreen('experience')} />
    </Suspense>
  )
}

// The app's root: the console gate, standing on its own page. Its
// one way back — the More menu's "Back to the website" — leaves the
// app for the website's own address, the way it always read.
export function ConsoleRoot() {
  return (
    <ConsoleGate
      onHome={() => {
        window.location.href = WEBSITE_URL
      }}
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
      <div className="zt-app flex min-h-[100dvh] items-center justify-center font-grotesk text-slate-400">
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
// the owner's chosen iOS language, recomposed in beta.36 to the
// approved glass mock element for element): a fixed frame that
// never scrolls as a page. A slim glass top bar — the rotating
// ring, the wordmark, the seat switch, a quiet dark-mode icon —
// and under it the ONE navigation pill with four stops (Home ·
// Decisions · Courses · Jobs, no badges). The homes are the calm
// composition only (greeting with the person's name, one status
// sentence, the needs-you cards, the What's happening feed); the
// conversation is its own view, reached from the composer or a
// card, with Home as the way back. ONE scroll region. Pinned at
// the bottom: the composer pill — on the home it is the shell's
// own (typing there opens the conversation with the words sent);
// on the conversation view the thread portals its composer into
// the dock. Every page opens as a sheet inside the frame, with its
// own "‹ ZeroTape" head, and the navigation pill never leaves.
function ConsoleApp({ onHome, authMe = null }) {
  // With sign-in on, the seat is the signed-in person's own part —
  // the session decides, and the demo seat switch is not offered.
  const [role, setRole] = useState(() => (authMe?.active_role ? authMe.active_role : getRole()))
  const [route, setRoute] = useState({ name: 'home' })
  const [health, setHealth] = useState(null)
  const [healthError, setHealthError] = useState(null)
  // Shell state the homes report into: the needs count (kept for
  // the record; the pill carries no badge since beta.36).
  const [needs, setNeeds] = useState(0)
  const [dockEl, setDockEl] = useState(null)

  const reportNeeds = useCallback((n) => setNeeds(n), [])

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
      // footer spacing — the footer rests a clear gap above the
      // dock, never within touch of it. beta.35: the spacing is
      // 60px, the approved glass mock's clearance standard, so the
      // last line of any page rests a full clear space above the
      // whole dock (chips and conversation bar alike).
      const h = Math.ceil(el.getBoundingClientRect().height) + 60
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
  // beta.36 — the conversation moved off the home into its own
  // view. startTalk(text) is how anything opens it: the home
  // composer's send (with the typed words, sent as the first
  // message there), a card action that opens a conversation, or a
  // plain tap-through (no text). The seed is consumed once by the
  // conversation view and cleared.
  const [talkSeed, setTalkSeed] = useState(null)
  const startTalk = useCallback(
    (text) => {
      if (text) setTalkSeed({ text, nonce: Date.now() })
      go({ name: 'talk' })
    },
    [go],
  )
  const clearTalkSeed = useCallback(() => setTalkSeed(null), [])
  const nav = useMemo(
    () => ({ route, go, needs, reportNeeds, dockEl, dark, talkSeed, startTalk, clearTalkSeed }),
    [route, go, needs, reportNeeds, dockEl, dark, talkSeed, startTalk, clearTalkSeed],
  )

  // The home composer's own draft (beta.36): the pill on the home
  // is the shell's, not the thread's — sending moves to the
  // conversation view with the words as the first message.
  const [homeDraft, setHomeDraft] = useState('')
  const submitHomeDraft = useCallback(
    (e) => {
      e.preventDefault()
      const text = homeDraft.trim()
      if (!text) return
      setHomeDraft('')
      startTalk(text)
    },
    [homeDraft, startTalk],
  )

  function changeRole(r) {
    if (r === role) return
    setNeeds(0)
    fadeSwap(() => {
      setStoredRole(r)
      setRole(r)
      setRoute({ name: 'home' })
    })
  }

  // The Developer has no conversation home — their home is the
  // Controller, the one surface where the full detail lives.
  const effective = role === 'developer' && route.name === 'home' ? { name: 'controller' } : route
  const wide = effective.name === 'controller' || effective.name === 'stream'
  const pageWidth =
    effective.name === 'home'
      ? 'max-w-[920px]'
      : effective.name === 'talk'
        ? 'max-w-[788px]'
        : wide
          ? 'max-w-[1440px]'
          : 'max-w-[1080px]'
  const activeTab =
    effective.name === 'home' || effective.name === 'talk'
      ? 'home'
      : effective.name === 'decisions'
        ? 'decisions'
        : effective.name === 'courses' || effective.name === 'course'
          ? 'courses'
          : effective.name === 'tasks'
            ? 'jobs'
            : ''

  // The one navigation pill (beta.35, the approved glass mock):
  // exactly four stops — Home, Decisions, Courses, Jobs. Everything
  // else (mail, rules, setup, the record's other doors) lives one
  // tap further, at the bottom of the Jobs page. beta.36: no badge
  // on any stop — the mock's pill is clean.
  const tabs = [
    { key: 'home', label: 'Home', target: { name: 'home' } },
    { key: 'decisions', label: 'Decisions', target: { name: 'decisions' } },
    { key: 'courses', label: 'Courses', target: { name: 'courses' } },
    { key: 'jobs', label: 'Jobs', target: { name: 'tasks' } },
  ]

  // The top bar's row (beta.36, the approved mock element for
  // element): the ring and "ZeroTape" on the left, the seat switch
  // on the right, and one quiet dark-mode icon at the far right —
  // nothing else. No live word, no date: the mock's bar is calm.
  const topRow = (
    <>
      <button
        type="button"
        onClick={() => go({ name: 'home' })}
        className="flex items-center gap-2"
        aria-label="Back to your home"
      >
        <RingMark size={30} spin />
        <span className="text-[19px] font-bold tracking-[-0.02em] text-slate-50">ZeroTape</span>
      </button>
      <span className="flex-1" />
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
        <span className="seatswitch">
          <select
            value={role}
            onChange={(e) => changeRole(e.target.value)}
            aria-label="Viewing as role"
            title="The system checks what each role is allowed to do — this only changes whose eyes you are looking through."
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </span>
      )}
      <button
        type="button"
        onClick={toggleDark}
        aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
        title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
        className="sh-press flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full text-slate-100 transition-colors hover:bg-panel2"
      >
        {dark ? <Sun size={17} /> : <Moon size={17} />}
      </button>
    </>
  )

  // The navigation pill's stops. The active stop carries the lime
  // tint — the brand accent's second of three spends (the ring's
  // segment is the first, the status line's dot the third).
  const tabButtons = tabs.map((t) => {
    const active = activeTab === t.key
    return (
      <button
        key={t.key}
        type="button"
        onClick={() => go(t.target)}
        aria-current={active ? 'page' : undefined}
        className={`zt-navbtn sh-press relative ${active ? 'active' : ''}`}
      >
        {t.label}
      </button>
    )
  })

  return (
    <NavContext.Provider value={nav}>
      <div
        className={`zt-app relative flex h-[100dvh] flex-col overflow-hidden bg-ink font-grotesk text-slate-200 ${dark ? 'zt-dark' : ''}`}
      >
        {/* The top bar (beta.36): the approved mock's bar — the
            ring, the wordmark, the seat switch, the dark-mode icon,
            inside the same centred 920px column as the home. Pure
            CSS glass (the mock's own recipe), so what ships is
            exactly what was approved. Under it, the one navigation
            pill: four stops, centred, no badges. The status strip
            is gone from the shell — the status sentence now lives
            on the home itself, as the mock has it. */}
        <header className="relative z-40 shrink-0 px-3 pt-3 sm:px-5">
          <div className="glass-bar mx-auto flex max-w-[920px] items-center gap-2.5 rounded-[18px] py-3 pl-5 pr-3.5">
            {topRow}
          </div>
          <nav
            aria-label="App"
            className="glass-bar mx-auto mt-5 flex w-fit max-w-[calc(100vw-24px)] gap-0.5 rounded-full p-[5px]"
          >
            {tabButtons}
          </nav>
        </header>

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
            {effective.name === 'talk' && <Talk />}
            {effective.name === 'decisions' && <DecisionsPage />}
            {effective.name === 'mail' && <MailPage />}
            {effective.name === 'courses' && <CoursesPage />}
            {effective.name === 'course' && <CoursePage key={effective.id} courseId={effective.id} />}
            {effective.name === 'rules' && <RuleBook />}
            {effective.name === 'challenges' && <Challenges />}
            {effective.name === 'evidence' && <EvidencePage />}
            {effective.name === 'more' && <MoreMenu onHome={onHome} />}
            {effective.name === 'tasks' && <JobsPage />}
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

        {/* The floating chrome (beta.35): only the conversation
            dock remains at the bottom (home only — the thread
            portals into it, chips and all); the navigation pill
            moved up into the frame's flow under the top bar. The
            wrapper lets pointer events pass through everywhere
            except on the chrome itself. beta.29.1: the scroll
            region's bottom padding is this wrapper's measured
            height PLUS footer spacing (see chromeRef above), and
            the frosted backdrop behind the dock appears only while
            scrolled up. */}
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
            className="absolute inset-0 z-0 bg-panel/85 backdrop-blur-2xl backdrop-saturate-150 transition-opacity duration-200"
            style={{ opacity: awayFromBottom ? 1 : 0 }}
          />
          {(effective.name === 'home' || effective.name === 'talk') && (
            <div className="relative z-10 mx-auto w-full max-w-[920px] px-4 pb-3 sm:px-6">
              {effective.name === 'talk' ? (
                <div ref={setDockEl} className="pointer-events-auto" />
              ) : (
                /* The home's composer (beta.36, the approved mock):
                   one glass pill, the mock's own words in the
                   placeholder, the dark round send button with the
                   white arrow. No starter chips, no sentence under
                   it — sending moves to the conversation view with
                   the words as the first message. */
                <div className="glass-composer pointer-events-auto flex h-[64px] items-center pl-7 pr-2">
                  <form onSubmit={submitHomeDraft} className="flex w-full items-center gap-2">
                    <label htmlFor="zt-home-composer" className="sr-only">
                      Ask ZeroTape, or give it a job
                    </label>
                    <input
                      id="zt-home-composer"
                      value={homeDraft}
                      onChange={(e) => setHomeDraft(e.target.value)}
                      placeholder="Ask ZeroTape, or give it a job..."
                      className="min-w-0 flex-1 bg-transparent text-[16px] text-slate-50 outline-none placeholder:text-slate-500"
                    />
                    <button
                      type="submit"
                      aria-label="Send"
                      className="zt-userbubble sh-press flex h-12 w-12 shrink-0 items-center justify-center rounded-full"
                    >
                      <ArrowUp size={19} strokeWidth={2.2} />
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </NavContext.Provider>
  )
}
