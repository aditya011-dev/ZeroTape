// Top bar: brand, de-boxed nav, theme toggle, Enter CTA.
//
// Nav: six plain-text links, each with its own accent colour (yellow,
// blue, violet, green, red, teal). Coloured underline on hover; only
// the scrollspy-active link gets a filled pill in its accent colour
// (.active, set by Landing.jsx). Nav hides below 1080px (landing.css).
// After the six sits a seventh entry, Experience (amber — the gold
// world's colour): a door, not a section. It carries no data-spy, so
// the scrollspy never lights it, and its click swaps screens via
// onExperience instead of scrolling (restored in beta.42 — the
// redesign originally shipped with no Experience entry at all).
// Theme toggle: Night (dark) is the default. The label names the
// DESTINATION theme — sun + "Day" while in Night, moon + "Night"
// while in Day. Session only: no localStorage anywhere.
const NAV_LINKS = [
  { id: 'plain', label: 'Why ZeroTape', accent: 'var(--yellow)' },
  { id: 'negotiation', label: 'The Machine', accent: 'var(--blue)' },
  { id: 'agents', label: 'Meet The Table', accent: 'var(--violet)' },
  { id: 'proof', label: 'Don’t Trust, Verify', accent: 'var(--green)' },
  { id: 'lines', label: 'What We Refuse', accent: 'var(--red)' },
  { id: 'faq', label: 'FAQ', accent: 'var(--teal)' },
]

export default function TopBar({ theme, onToggleTheme, activeId, scrolled, onExperience }) {
  const isDark = theme === 'dark'
  return (
    <header className={`topbar${scrolled ? ' scrolled' : ''}`} id="topbar">
      <a className="brand" href="#top" aria-label="ZeroTape home">
        <span className="brand-mark" aria-hidden="true">
          {/* The original mark: the 3C Slide Broken Ring — segment paths
              verbatim from the official identity asset (logo.svg, same
              geometry as landing/RingMark.jsx). Main segments ride
              currentColor (.brand-mark sets color: var(--ink), which
              flips ink by day / paper by night); the proud accent
              segment is .mark-accent in landing.css — signature green
              by day, identity lime by night. */}
          <svg viewBox="0 0 240 240" focusable="false">
            <path
              d="M 117.53 220.97 A 101.0 101.0 0 0 1 21.34 98.40 Q 22.79 92.58 28.43 94.62 L 53.03 103.52 Q 58.68 105.56 57.58 111.46 A 63.0 63.0 0 0 0 113.46 182.66 Q 119.45 183.00 120.09 188.96 L 122.88 214.97 Q 123.52 220.94 117.53 220.97 Z"
              fill="currentColor"
            />
            <path
              d="M 27.84 78.67 A 101.0 101.0 0 0 1 154.29 25.00 Q 159.87 27.20 157.11 32.53 L 145.08 55.76 Q 142.32 61.09 136.62 59.23 A 63.0 63.0 0 0 0 64.74 89.74 Q 62.12 95.13 56.37 93.41 L 31.30 85.93 Q 25.55 84.22 27.84 78.67 Z"
              fill="currentColor"
            />
            <path
              className="mark-accent"
              d="M 170.28 32.40 A 101.0 101.0 0 0 1 200.82 59.42 Q 205.89 66.85 198.52 72.02 L 182.06 83.57 Q 174.70 88.74 169.69 81.27 A 63.0 63.0 0 0 0 152.39 65.96 Q 144.36 61.90 148.60 53.96 L 158.05 36.22 Q 162.28 28.28 170.28 32.40 Z"
              transform="translate(0.33 -0.37) rotate(1.5 174.33 58.59)"
            />
            <path
              d="M 210.11 74.39 A 101.0 101.0 0 0 1 135.20 219.85 Q 129.24 220.58 129.12 214.58 L 128.61 188.42 Q 128.50 182.42 134.39 181.33 A 63.0 63.0 0 0 0 178.29 96.10 Q 175.75 90.67 180.71 87.28 L 202.30 72.51 Q 207.25 69.12 210.11 74.39 Z"
              fill="currentColor"
            />
          </svg>
        </span>
        <span className="brand-name">
          ZeroTape<em>.</em>
        </span>
        <span className="brand-tag" aria-hidden="true">
          Autonomous University OS
        </span>
      </a>
      <nav className="topnav" aria-label="Sections">
        {NAV_LINKS.map((link) => (
          <a
            key={link.id}
            className={`navlink${activeId === link.id ? ' active' : ''}`}
            href={`#${link.id}`}
            data-spy={link.id}
            style={{ '--nav-ac': link.accent }}
            aria-current={activeId === link.id ? 'true' : undefined}
          >
            {link.label}
          </a>
        ))}
        <a
          className="navlink"
          href="#experience"
          style={{ '--nav-ac': 'var(--amber)' }}
          onClick={(e) => {
            e.preventDefault()
            if (onExperience) onExperience()
          }}
        >
          Experience&nbsp;↗
        </a>
      </nav>
      <div className="top-actions">
        <button
          className={`theme-toggle${isDark ? ' show-sun' : ''}`}
          id="theme-toggle"
          type="button"
          aria-label={isDark ? 'Switch to Day theme' : 'Switch to Night theme'}
          title={isDark ? 'Switch to Day' : 'Switch to Night'}
          onClick={onToggleTheme}
        >
          <svg className="tt-sun" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="4.2" />
            <path d="M12 2.5 V5 M12 19 V21.5 M2.5 12 H5 M19 12 H21.5 M4.9 4.9 L6.7 6.7 M17.3 17.3 L19.1 19.1 M19.1 4.9 L17.3 6.7 M6.7 17.3 L4.9 19.1" />
          </svg>
          <svg className="tt-moon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 14.5 A8.5 8.5 0 1 1 9.5 4 A7 7 0 0 0 20 14.5 Z" />
          </svg>
          <span className="tt-label">{isDark ? 'Day' : 'Night'}</span>
        </button>
        <a className="btn btn-green magnetic top-cta" href="/app/">
          <span className="cta-full">Enter the console</span>
          <span className="cta-short">Enter</span>{' '}
          <span className="cta-arrow" aria-hidden="true">
            →
          </span>
        </a>
      </div>
    </header>
  )
}
