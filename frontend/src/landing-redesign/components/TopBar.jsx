// Top bar: brand, de-boxed nav, theme toggle, Enter CTA.
//
// Nav: six plain-text links, each with its own accent colour (yellow,
// blue, violet, green, red, teal). Coloured underline on hover; only
// the scrollspy-active link gets a filled pill in its accent colour
// (.active, set by Landing.jsx). Nav hides below 1080px (landing.css).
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

export default function TopBar({ theme, onToggleTheme, activeId, scrolled }) {
  const isDark = theme === 'dark'
  return (
    <header className={`topbar${scrolled ? ' scrolled' : ''}`} id="topbar">
      <a className="brand" href="#top" aria-label="ZeroTape home">
        <span className="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 36 36" focusable="false">
            <circle cx="18" cy="18" r="13" fill="none" stroke="currentColor" strokeWidth="3.4" />
            <path
              d="M18 5 A13 13 0 0 1 29.8 12.5"
              fill="none"
              stroke="var(--green)"
              strokeWidth="3.4"
              strokeLinecap="round"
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
        <a className="btn btn-green magnetic top-cta" href="/app/" target="_blank" rel="noopener">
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
