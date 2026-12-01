import { useEffect, useState } from 'react'
import './ConsoleLogin.css'
import logoUrl from './zerotape-logo.png'
import logoLightUrl from './zerotape-logo-light.png'
import SquareCursor from './components/SquareCursor'
import ThemeToggle from './components/ThemeToggle'
import Login from './components/Login'
import Console from '../console/Console.jsx'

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
  const [role, setRole] = useState(null) // null = on the login screen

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

  function signOut() {
    setRole(null)
    window.scrollTo(0, 0)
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

      {role === null ? (
        <Login onEnter={(pickedRole) => { setRole(pickedRole); window.scrollTo(0, 0) }} />
      ) : (
        <Console role={role} onSignOut={signOut} />
      )}
    </>
  )
}
