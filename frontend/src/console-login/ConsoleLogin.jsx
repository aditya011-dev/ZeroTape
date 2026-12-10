import { useEffect, useState } from 'react'
import './ConsoleLogin.css'
import logoUrl from './zerotape-logo.png'
import logoLightUrl from './zerotape-logo-light.png'
import SquareCursor from './components/SquareCursor'
import ThemeToggle from './components/ThemeToggle'
import Login from './components/Login'
import { setStoredRole } from '../api.js'

// ZeroTape console login + working console — React conversion of the
// exported prototype zerotape-console-prototype.html (current live version).
// Plain JS, React + Vite, no new npm dependencies, no TypeScript.
// Prototype only: synthetic demo data, in-memory, no backend, no real
// Google auth, no password, no API endpoints — do NOT wire this to
// src/api.js until Aditya contracts the real auth endpoints in
// docs/api-contract.md (Google sign-in + role keys, beta.34).
//
// Theme: Night/Day saved in localStorage under 'zerotape-theme' (theme
// only — nothing else is persisted). The <html data-theme> attribute is
// set in a pre-paint script — see README.md, "Wire it in" — so the page
// never flashes the wrong theme on load. The toggle flips it and adds a
// 0.45s .theme-anim cross-fade, removed after 520ms.

// beta.40 — the door's destination changed, nothing else. This login
// (screens, Google/email flow, seat picker) stays exactly as built,
// but ENTER now hands over to the glass console — ConsoleRoot in
// src/App.jsx, the console of record the owner approved (beta.36,
// carried through beta.39) — instead of the prototype console in
// src/console/, which stays in the tree, unmounted at this door.
// The picked seat is written to the glass console's own seat store
// (localStorage 'zt-role', see src/api.js), the door flag is set,
// and the page reloads: src/main-app.jsx then boots the console
// alone. The reload is deliberate — this login's stylesheet styles
// bare header/h1 elements, and the console's shell is built from
// the same elements, so the two pages can never share a document
// without deforming each other; each stands alone, as shipped.
// The Red-Team Auditor has no seat in the glass console either (it
// is an agent, never a seat), so its veto-view link lands on the
// Developer seat, where the referees and the audit record live.
const SEAT_IDS = {
  Dean: 'dean',
  Teacher: 'teacher',
  Mentor: 'mentor',
  Student: 'student',
  Assistant: 'assistant',
  Developer: 'developer',
  Auditor: 'developer',
}

const THEME_KEY = 'zerotape-theme'

function initialTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    // Private mode / no storage — fall through to the prototype default.
  }
  return 'light'
}

export default function ConsoleLogin() {
  const [theme, setTheme] = useState(initialTheme)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch {
      // Ignore storage failures; the theme still applies for this session.
    }
  }, [theme])

  function toggleTheme() {
    document.documentElement.classList.add('theme-anim')
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'))
    window.setTimeout(() => document.documentElement.classList.remove('theme-anim'), 520)
  }

  function enter(pickedRole) {
    const seatId = SEAT_IDS[pickedRole]
    try {
      if (seatId) setStoredRole(seatId)
      window.sessionStorage.setItem('zt-door', 'glass')
    } catch {
      // A blocked store just means the console opens on its own seat.
    }
    window.location.reload()
  }

  return (
    <>
      <SquareCursor />
      <header>
        <a className="brand" href="/" aria-label="Back to ZeroTape home">
          <img className="brand-logo logo-night" src={logoUrl} alt="" width="458" height="80" />
          <img className="brand-logo logo-day" src={logoLightUrl} alt="" width="458" height="80" />
        </a>
        <ThemeToggle theme={theme} onToggle={toggleTheme} />
      </header>

      <Login onEnter={enter} />
    </>
  )
}
