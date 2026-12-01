import { useEffect, useRef, useState } from 'react'
import SplitWords from './SplitWords'

// "The Machine" (#negotiation): five stage cards that light up in a
// self-playing loop (IntersectionObserver + timeouts, vanilla — no GSAP
// needed), plus the live mini-demo for Case 1,205.
//
// Demo rules, exactly as in the source: one stage at a time via
// "Next stage" (the button names the next stage), "Play all —
// 10 seconds" runs the whole case (2s a stage), "Start over" resets.
// Nothing auto-plays on scroll.
// At 0:00 PROPOSED the line reads "Student proposes 7 extra days for
// Data Structures" — Student, NOT Mentor.
const STAGES = [
  { name: 'Proposed', num: 'STAGE 01', accent: 'var(--blue)', text: 'Put on the table. With reasons.' },
  { name: 'Objected', num: 'STAGE 02', accent: 'var(--red)', text: 'Anyone can object. In writing.' },
  { name: 'Countered', num: 'STAGE 03', accent: 'var(--amber)', text: 'Reply. Amend. Or stand firm.' },
  { name: 'Voting', num: 'STAGE 04', accent: 'var(--violet)', text: 'All six vote in public. Referees can veto bias.' },
  { name: 'Sealed', num: 'STAGE 05', accent: 'var(--green)', text: 'Dean locks it in the log. No edits after.' },
]

const DEMO_LINES = [
  { name: 'Proposed', t: '0:00', text: 'Student proposes 7 extra days for Data Structures — reasons on the record.' },
  { name: 'Objected', t: '0:02', text: 'Auditor objects: check the same mercy was offered in Case 1,187.' },
  { name: 'Countered', t: '0:04', text: 'Mentor counters with the precedent. Objection answered, in writing.' },
  { name: 'Voting', t: '0:06', text: 'All six vote in public. Groq + Gemini watch for bias — veto only, never a vote.' },
  { name: 'Sealed', t: '0:08', text: 'Dean locks it in the log, SHA-256 chained to entry 1,204. No edits after.' },
]

const STAGE_MS = 2000

export default function Machine() {
  const [lit, setLit] = useState(-1) // stage-card loop: -1 = none lit
  const [current, setCurrent] = useState(-1) // demo: -1 = not started
  const [playing, setPlaying] = useState(false)
  const [lines, setLines] = useState([])
  const [status, setStatus] = useState('Ready')
  const [sealed, setSealed] = useState(false)
  const sectionRef = useRef(null)
  const timersRef = useRef([])
  const stateRef = useRef({ current, playing })
  stateRef.current = { current, playing }

  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  // Stage-card loop: light the cards one by one while the section is
  // on screen; hold the full row, reset, play again. Reduced motion
  // (or no IntersectionObserver) gets the static all-lit state.
  useEffect(() => {
    const section = sectionRef.current
    if (!section) return undefined
    if (reduced || !('IntersectionObserver' in window)) {
      setLit(STAGES.length - 1)
      return undefined
    }
    let litCount = 0
    let timer = null
    let running = false
    const advance = () => {
      litCount += 1
      if (litCount > STAGES.length) {
        litCount = 0
        setLit(-1)
        timer = window.setTimeout(advance, 550)
        return
      }
      setLit(litCount - 1)
      timer = window.setTimeout(advance, litCount === STAGES.length ? 2100 : 1000)
    }
    const startLoop = () => {
      if (running) return
      running = true
      litCount = 0
      setLit(-1)
      timer = window.setTimeout(advance, 500)
    }
    const stopLoop = () => {
      running = false
      if (timer) {
        window.clearTimeout(timer)
        timer = null
      }
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) startLoop()
        else stopLoop()
      },
      { threshold: 0.18 },
    )
    io.observe(section)
    const onVisibility = () => {
      if (document.hidden) {
        stopLoop()
        return
      }
      const r = section.getBoundingClientRect()
      if (r.top < window.innerHeight && r.bottom > 0) startLoop()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stopLoop()
      io.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id))
    timersRef.current = []
  }

  const showStage = (i) => {
    setCurrent(i)
    setLines((prev) => [...prev, DEMO_LINES[i]])
    setStatus(`${DEMO_LINES[i].name} · ${i + 1} of 5`)
  }

  const finish = () => {
    setPlaying(false)
    setStatus('Sealed — case closed')
    setSealed(true)
  }

  const reset = () => {
    clearTimers()
    setPlaying(false)
    setCurrent(-1)
    setLines([])
    setStatus('Ready')
    setSealed(false)
  }

  const stepNext = () => {
    const { current: cur, playing: pl } = stateRef.current
    if (pl || cur >= DEMO_LINES.length - 1) return
    const next = cur + 1
    showStage(next)
    if (next >= DEMO_LINES.length - 1) finish()
  }

  const playAll = () => {
    reset()
    if (reduced) {
      DEMO_LINES.forEach((_, i) => showStage(i))
      finish()
      return
    }
    setPlaying(true)
    setStatus('Proposed · 1 of 5')
    DEMO_LINES.forEach((_, i) => {
      timersRef.current.push(window.setTimeout(() => showStage(i), i * STAGE_MS))
    })
    timersRef.current.push(window.setTimeout(finish, DEMO_LINES.length * STAGE_MS))
  }

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && stateRef.current.playing) {
        clearTimers()
        setPlaying(false)
        setStatus('Paused')
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearTimers()
      document.removeEventListener('visibilitychange', onVisibility)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const finished = current >= DEMO_LINES.length - 1
  const pct = lit < 0 ? 0 : ((lit + 1) / STAGES.length) * 100

  return (
    <section id="negotiation" data-scene ref={sectionRef}>
      <div className="wrap section-pad" id="neg-pin">
        <div className="sec-head">
          <span className="sec-tag green">How a decision happens</span>
          <SplitWords text="No corridor decisions." />
          <p className="sec-lede">
            Every decision runs through the same five steps, in the open — nothing is settled
            off-stage or after the fact.
            <br />
            <strong>Scroll to watch one move.</strong>
          </p>
        </div>

        <div className="neg-stage">
          <div className="neg-track" aria-hidden="true">
            <div className="neg-fill" id="neg-fill" style={{ width: `${pct}%` }}></div>
            <div
              className="neg-dot"
              id="neg-dot"
              style={{
                left: `${pct}%`,
                transform: `translate(-50%,-50%) scale(${lit < 0 ? 0 : 1})`,
              }}
            ></div>
          </div>
          <div className="neg-grid" id="neg-grid">
            {STAGES.map((s, i) => (
              <article
                key={s.name}
                className={`stage-card${lit >= 0 && i <= lit ? ' on' : ''}${i === lit ? ' now' : ''}`}
                data-stage={i}
                style={{ '--ac': s.accent }}
              >
                <span className="num">{s.num}</span>
                <h3>{s.name}</h3>
                <p>{s.text}</p>
              </article>
            ))}
          </div>
          <div className="neg-outcomes" aria-label="Possible outcomes">
            <span className="lbl">Ends one of three ways</span>
            <span className="chip-out win">Committed</span>
            <span className="chip-out no">Rejected</span>
            <span className="chip-out esc">Escalated to a human</span>
          </div>
        </div>

        <div className="live-demo" id="live-demo">
          <div className="demo-head">
            <div>
              <span className="demo-kicker">Live mini-demo</span>
              <h3 className="demo-title">Watch Case 1,205 move: Proposed → Sealed</h3>
              <p className="demo-case">
                The case: <strong>7 extra days — Data Structures deadline.</strong> One sample
                case, the same five stages as above — step through it one stage at a time, or
                play the whole run.
              </p>
            </div>
            <span className={`demo-status${sealed ? ' sealed' : ''}`} id="demo-status">
              {status}
            </span>
          </div>
          <div className="demo-progress" aria-hidden="true">
            <div
              className="demo-progress-fill"
              id="demo-fill"
              style={{ width: `${current < 0 ? 0 : ((current + 1) / DEMO_LINES.length) * 100}%` }}
            ></div>
          </div>
          <ol className="demo-steps" id="demo-steps">
            {DEMO_LINES.map((s, i) => (
              <li
                key={s.name}
                data-dstep={i}
                style={{ '--ac': STAGES[i].accent }}
                className={`${i < current || (finished && sealed) ? 'done' : ''}${i === current && !finished ? ' now' : ''}`}
              >
                <span className="demo-step-no">Stage 0{i + 1}</span>
                <span className="demo-step-name">{s.name}</span>
              </li>
            ))}
          </ol>
          <div className="demo-log" id="demo-log" aria-live="polite" aria-label="Mini-demo record">
            {lines.length === 0 && (
              <p className="demo-log-empty" id="demo-log-empty">
                Press Next stage — each step lands with its own line from the record.
              </p>
            )}
            {lines.map((line, i) => (
              <div className="demo-line" key={`${line.name}-${i}`}>
                <span className="demo-t">{line.t}</span>
                <span className="demo-s">{line.name}</span>
                <span className="demo-x">{line.text}</span>
              </div>
            ))}
          </div>
          <div className="demo-controls">
            <button
              className="btn btn-green demo-btn"
              id="demo-next"
              type="button"
              disabled={playing || finished}
              onClick={stepNext}
            >
              {finished ? 'Sealed ✓ — case closed' : `Next stage → ${DEMO_LINES[current + 1].name}`}
            </button>
            <button
              className="btn btn-ghost demo-btn"
              id="demo-play"
              type="button"
              disabled={playing}
              onClick={playAll}
            >
              {playing ? 'Playing…' : current >= 0 ? '↻ Replay all' : '▶\u00a0 Play all — 10 seconds'}
            </button>
            <button
              className="btn btn-ghost demo-btn"
              id="demo-reset"
              type="button"
              disabled={playing || current < 0}
              onClick={reset}
            >
              ↻&nbsp; Start over
            </button>
            <span className="demo-note">
              Sample case, real format — the same public record as the proof chain below.
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}
