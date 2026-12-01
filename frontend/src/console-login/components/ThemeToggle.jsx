// Theme toggle — both SVGs live in the markup with explicit hex strokes,
// shown/hidden purely by [data-theme] on <html> (see ConsoleLogin.css).
// No JS innerHTML swap, no currentColor: moon #10160f on the light pill,
// sun #f8f4e7 on the dark pill, so the icon can never match the pill
// background or vanish after toggling. Verified in the prototype probe:
// moon next to "NIGHT" in light, sun next to "DAY" in dark.
export default function ThemeToggle({ theme, onToggle }) {
  const dark = theme === 'dark'
  return (
    <button
      className="theme-btn"
      type="button"
      onClick={onToggle}
      aria-label={dark ? 'Switch to Day theme' : 'Switch to Night theme'}
    >
      <svg className="icon-moon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
        <path d="M20 13.6 A8.4 8.4 0 1 1 10.4 4 A6.8 6.8 0 0 0 20 13.6 Z" fill="none" stroke="#10160f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <svg className="icon-sun" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
        <circle cx="12" cy="12" r="4.2" fill="none" stroke="#f8f4e7" strokeWidth="2.2" />
        <path d="M12 2.5 V5 M12 19 V21.5 M2.5 12 H5 M19 12 H21.5 M4.9 4.9 L6.7 6.7 M17.3 17.3 L19.1 19.1 M19.1 4.9 L17.3 6.7 M6.7 17.3 L4.9 19.1" fill="none" stroke="#f8f4e7" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      <span className="tt-label">{dark ? 'Day' : 'Night'}</span>
    </button>
  )
}
