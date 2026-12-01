import { useEffect, useRef, useState } from 'react'
import { SEATS } from '../data'
import AuditorLink from '../../console/components/AuditorLink.jsx'

// Split-screen login, ported from the prototype.
// Steps (all in-memory, no backend, no password):
//   auth -> seat            (Continue with Google)
//   auth -> link -> seat    (email link; link step is a demo inbox stand-in)
//   seat -> loading -> console   ("Enter the console", 850-1150ms)
//   seat -> error -> loading -> console (demo unreachable preview)
// Tab order: Google -> email -> email button -> seats -> Enter.
// Validation error (exact prototype copy):
//   "That doesn’t look like a university email — check it and try again."
// No "Try as" demo-seat chips — those were removed. The seat picker is the
// normal radio list for Dean / Teacher / Mentor / Student / Assistant /
// Developer. Mentor = Teacher equivalent.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function Login({ onEnter }) {
  const [step, setStep] = useState('auth') // auth | seat | link | loading | error
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [role, setRole] = useState('Dean')
  const [account, setAccount] = useState({ name: 'Google account', via: 'Signed in with Google', initial: 'G' })
  const [resendLeft, setResendLeft] = useState(0)
  const [resendNote, setResendNote] = useState(false)
  const [entering, setEntering] = useState(false)
  const timerRef = useRef(null)
  const openTimerRef = useRef(null)

  useEffect(() => () => {
    if (timerRef.current) window.clearInterval(timerRef.current)
    if (openTimerRef.current) window.clearTimeout(openTimerRef.current)
  }, [])

  function showSeat(name, via) {
    setAccount({ name, via, initial: (name.charAt(0) || 'U').toUpperCase() })
    setStep('seat')
  }

  function startResendCountdown() {
    let left = 30
    setResendLeft(left)
    if (timerRef.current) window.clearInterval(timerRef.current)
    timerRef.current = window.setInterval(() => {
      left -= 1
      if (left <= 0) {
        window.clearInterval(timerRef.current)
        timerRef.current = null
        setResendLeft(0)
      } else {
        setResendLeft(left)
      }
    }, 1000)
  }

  function submitEmail(e) {
    e.preventDefault()
    const v = email.trim()
    if (!EMAIL_RE.test(v)) {
      setError('That doesn’t look like a university email — check it and try again.')
      return
    }
    setError('')
    setResendNote(false)
    setStep('link')
    startResendCountdown()
  }

  function startOpenConsole(delay = 1150) {
    setEntering(true)
    // Button spinner first (220ms), then the skeleton loading step.
    window.setTimeout(() => setStep('loading'), 220)
    openTimerRef.current = window.setTimeout(() => {
      setEntering(false)
      onEnter(role)
    }, delay)
  }

  return (
    <div className="layout" id="loginLayout">
      <main className="form-side">
        <div className="form-wrap">
          {step === 'auth' && (
            <div key="auth" className="step-in">
              <p className="kicker">Console access</p>
              <h1>Sign in</h1>
              <p className="sub">Use your university account. No password — Google or an email link gets you in.</p>
              <button className="btn btn-google" type="button" onClick={() => showSeat('Google account', 'Signed in with Google')}>
                <svg className="glogo" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.3h6.5a5.6 5.6 0 0 1-2.4 3.7v3h3.9c2.3-2.1 3.6-5.3 3.6-8.8z" /><path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.9-3c-1.1.7-2.5 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9H1.3v3.1A12 12 0 0 0 12 24z" /><path fill="#FBBC05" d="M5.4 14.4A7.2 7.2 0 0 1 5 12c0-.8.1-1.6.4-2.4V6.5H1.3a12 12 0 0 0 0 11l4.1-3.1z" /><path fill="#EA4335" d="M12 4.7c1.8 0 3 .8 3.7 1.4l3.3-3.2A11.9 11.9 0 0 0 12 0 12 12 0 0 0 1.3 6.5l4.1 3.1C6.3 6.8 8.9 4.7 12 4.7z" /></svg>
                Continue with Google
              </button>
              <div className="divider">or</div>
              <form onSubmit={submitEmail} noValidate>
                <div className="field">
                  <label className="flabel" htmlFor="emailInput">University email</label>
                  <input
                    id="emailInput"
                    type="email"
                    autoComplete="email"
                    placeholder="you@university.edu"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                {error && <div className="error show" role="alert">{error}</div>}
                <button className="btn btn-primary mt" type="submit">Email me a sign-in link</button>
              </form>
              <p className="fine">Students are email-only — if the link doesn’t arrive, check spam, then ask your teacher to resend it.</p>
            </div>
          )}

          {step === 'seat' && (
            <div key="seat" className="step-in">
              <p className="kicker">One more step</p>
              <h1>Pick your seat</h1>
              <p className="sub">Your seat decides what the console shows you.</p>
              <div className="acct">
                <div className="av">{account.initial}</div>
                <div className="who"><b>{account.name}</b><span>{account.via}</span></div>
                <button className="link-btn" type="button" onClick={() => setStep('auth')}>Not you?</button>
              </div>
              <div className="seats" role="radiogroup" aria-label="Seat">
                {SEATS.map((s) => (
                  <button
                    key={s.role}
                    type="button"
                    className={`seat${role === s.role ? ' sel' : ''}`}
                    data-role={s.role}
                    role="radio"
                    aria-checked={role === s.role}
                    onClick={() => setRole(s.role)}
                  >
                    <span className="dot" />
                    {s.role}
                    <span className="hint">{s.hint}</span>
                  </button>
                ))}
              </div>
              <button className="btn btn-primary" type="button" onClick={() => startOpenConsole()} disabled={entering}>
                {entering ? (<><span className="spinner sm" aria-hidden="true" /> Opening your console…</>) : 'Enter the console'}
              </button>
              <p style={{ margin: '12px 0 0' }}>
                <button className="link-btn" type="button" onClick={() => setStep('error')}>Demo: preview the console-unreachable error</button>
              </p>
              <AuditorLink onEnter={onEnter} />
            </div>
          )}

          {step === 'loading' && (
            <div key="loading" className="step-in">
              <p className="kicker">One moment</p>
              <h1>Opening your console…</h1>
              <div className="loading-row" role="status" aria-live="polite"><span className="spinner" aria-hidden="true" /><b>Opening your console…</b></div>
              <p className="sub" style={{ marginTop: 12 }}>Loading your seat, your cases and the audit log.</p>
              <div className="skl" aria-hidden="true"><div className="skl-bar w40" /><div className="skl-bar w70" /><div className="skl-bar w55" style={{ marginBottom: 0 }} /><div className="skl-row"><div className="skl-box" /><div className="skl-box" /><div className="skl-box" /></div></div>
            </div>
          )}

          {step === 'error' && (
            <div key="error" className="step-in">
              <span className="demo-label">Demo error state — simulated for this prototype</span>
              <div className="error-mark" aria-hidden="true">!</div>
              <p className="kicker" style={{ color: 'var(--urgent)' }}>Something went wrong</p>
              <h1>Console isn’t reachable right now, try again</h1>
              <p className="sub">Your sign-in and seat are saved — nothing is lost. Check your connection, then retry. If it keeps failing, tell the Dean’s office.</p>
              <button className="btn btn-primary" type="button" onClick={() => { setStep('loading'); openTimerRef.current = window.setTimeout(() => onEnter(role), 850) }}>Try again</button>
              <p style={{ margin: '12px 0 0' }}><button className="link-btn" type="button" onClick={() => setStep('seat')}>Back to seat picker</button></p>
            </div>
          )}

          {step === 'link' && (
            <div key="link" className="step-in">
              <div className="done-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 6 H21 V18 H3 Z M3 7 L12 13 L21 7" /></svg></div>
              <p className="kicker">Link sent</p>
              <h1>Check your inbox</h1>
              <p className="sub">We emailed a sign-in link to <b>{email.trim()}</b>. Open it on this device — no password needed. In this demo the inbox below stands in for your real one.</p>
              <div className="mailbox" role="group" aria-label="Demo inbox">
                <div className="m-sub">ZeroTape — your sign-in link</div>
                <div className="m-body">Hi, tap below to finish signing in to the ZeroTape console. This link works once and expires in 15 minutes.</div>
                <a className="m-link" href="#" onClick={(e) => { e.preventDefault(); showSeat(email.trim(), 'Signed in via email link') }}>Sign in to ZeroTape →</a>
              </div>
              <p className="sent-line" role="status">Link sent — check your inbox and spam.</p>
              <div className="step-btns">
                <button className="step-btn ghost" type="button" id="resendBtn" disabled={resendLeft > 0} onClick={() => { setResendNote(true); startResendCountdown() }}>
                  {resendLeft > 0 ? `Resend in ${resendLeft}s` : 'Resend the link'}
                </button>
                <button className="link-btn" type="button" onClick={() => { if (timerRef.current) window.clearInterval(timerRef.current); setStep('auth') }}>Use a different email</button>
              </div>
              {resendNote && <div className="notice show" role="status">Link resent — check your inbox and spam again.</div>}
            </div>
          )}

          <p className="trust-line">Students are email-only. No auto grades. No misconduct verdicts.</p>
        </div>
      </main>

      <aside className="art-side">
        <div className="art-top">University decisions, without the paperwork</div>
        <div className="art-intro">
          <div className="art-rule" aria-hidden="true" />
          <h2 className="art-headline"><span className="hl"><span className="dim">Universities don’t fail </span></span><span className="hl"><span className="dim">students on purpose. </span></span><span className="hl"><span className="dim">They fail them with </span></span><span className="hl"><span className="dim">paperwork. </span>ZeroTape </span><span className="hl">cuts it to <span className="cut">zero tape.</span></span></h2>
          <p className="art-line">Six AI agents — Dean, Student, Mentor, Assistant, Red-Team Auditor, Developer — negotiate every decision as a contract.</p>
          <p className="art-line">Every decision is sealed into a SHA-256 audit log. Groq and Gemini act as veto-only referees. Don’t trust, verify.</p>
        </div>
        <div className="art-bot"><span>Chitkara University</span></div>
      </aside>
    </div>
  )
}
