import { useEffect, useRef, useState } from 'react'
import RingMark from '../landing/RingMark'
import { createWorld, defaultTargets } from './world'

// The Experience — a separate scroll-world, built the way NYC built
// theirs: ONE fixed living canvas behind everything, and the story
// told in tall scenes while the world itself changes state. Six fibre
// bundles braid down from a crown — the six agents. Scrolling dims,
// splits, crosses and re-lights them; the Auditor's bundle is lime.
//
// Text never sits in "slides": each scene's words pin over the world
// (sticky) and breathe with scroll position, while the organism behind
// them does the storytelling.

const REDUCED =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

const AGENT_NAMES = ['Dean', 'Mentor', 'Teacher', "Student", "Dean's Assistant", 'Auditor']
// Bundle indices: 0 Dean · 1 Mentor · 2 Teacher · 3 Student · 4 Assistant · 5 Auditor

const ss = (x, a, b) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const bell = (x, a, b) => ss(x, a, (a + b) / 2) * (1 - ss(x, (a + b) / 2, b))

// Map the continuous scroll focus (scene centres sit at i + 0.5) to the
// world's target state. Everything composes: ignitions persist, failures
// flare and heal inside their own scene, the finale keeps the resolved
// state.
function computeTargets(f) {
  const t = defaultTargets()
  // Scene 1 — the six agents ignite, one after another.
  for (let i = 0; i < 6; i++) {
    t.glow[i] = 0.5 + 0.6 * ss(f, 1.3 + i * 0.13, 1.72 + i * 0.13)
  }
  // Scene 2 — the slow slide: the Student bundle dims and splits away,
  // then is pulled back as ZeroTape spots it.
  const dip = bell(f, 2.25, 3.05)
  t.dim[3] *= 1 - 0.78 * dip
  t.split[3] += 0.85 * dip
  t.glow[3] -= 0.25 * dip
  // Scene 3 — the collision: Teacher and Student bundles cross, dim,
  // then re-braid.
  const cross = bell(f, 3.25, 4.05)
  t.cross[2] += 0.3 * cross
  t.cross[3] -= 0.3 * cross
  t.dim[2] *= 1 - 0.35 * cross
  t.dim[3] *= 1 - 0.35 * cross
  // Scene 4 — the failing module: the wide Teacher bundle sinks, returns.
  const mdip = bell(f, 4.25, 5.05)
  t.dim[2] *= 1 - 0.72 * mdip
  t.glow[2] -= 0.15 * mdip
  // Scene 5 — the unfair rule: the Dean bundle flickers; the Auditor
  // flares lime and the flicker dies. The Auditor stays slightly lit.
  t.flicker[0] = bell(f, 5.2, 5.75)
  t.glow[5] += 1.2 * ss(f, 5.45, 5.9) * (1 - ss(f, 5.95, 6.6)) + 0.2 * ss(f, 5.9, 6.4)
  // Scene 6 — the long wait: everything slows and dims (time freezing),
  // then a pulse and the light comes back.
  const calm = bell(f, 6.2, 6.95)
  for (let i = 0; i < 6; i++) t.dim[i] *= 1 - 0.5 * calm
  t.timeScale = 1 - 0.88 * calm
  const relight = ss(f, 6.75, 7.15)
  for (let i = 0; i < 6; i++) t.glow[i] += 0.2 * relight
  // Scene 7–8 — resolution: tight braid, brightest state, orbiting light.
  // Brightest, but capped: the finale must never blow out to white.
  const res = ss(f, 7.2, 7.8)
  for (let i = 0; i < 6; i++) t.glow[i] += 0.15 * res
  t.global = 0.9 + 0.1 * res
  t.orbitAmp = res
  t.core = 0.6 + 0.28 * res
  for (let i = 0; i < 6; i++) t.glow[i] = Math.min(t.glow[i], 1.2)
  return t
}

const SCENES = [
  {
    kicker: 'ZeroTape — Six agents · One ring',
    title: (
      <>
        This is your{' '}
        <em className="font-display font-light italic text-signal" style={{ fontSize: '1.06em' }}>
          semester.
        </em>
      </>
    ),
    align: 'center',
  },
  {
    kicker: '01 · The watchers',
    title: (
      <>
        These are{' '}
        <em className="font-display font-light italic text-signal" style={{ fontSize: '1.06em' }}>
          six agents
        </em>
        , watching.
      </>
    ),
    body: 'Six minds, six jobs. They watch every grade, deadline and decision — so nothing waits on one person\u2019s inbox.',
    align: 'left',
    legend: true,
  },
  {
    kicker: '02 · The slow slide',
    title: (
      <>
        A grade slides for a{' '}
        <em className="font-display font-light italic text-signal" style={{ fontSize: '1.06em' }}>
          week
        </em>
        . Nobody notices.
      </>
    ),
    body: 'ZeroTape spots it in week one, while the slip is still small enough to fix.',
    align: 'right',
  },
  {
    kicker: '03 · The collision',
    title: (
      <>
        Two deadlines land on the{' '}
        <em className="font-display font-light italic text-signal" style={{ fontSize: '1.06em' }}>
          same day
        </em>
        .
      </>
    ),
    body: 'Spotted before the clash — one moves, fairly.',
    align: 'left',
  },
  {
    kicker: '04 · The failing module',
    title: (
      <>
        A whole module starts{' '}
        <em className="font-display font-light italic text-signal" style={{ fontSize: '1.06em' }}>
          failing
        </em>
        .
      </>
    ),
    body: 'The pattern is caught, not the student.',
    align: 'right',
    drop: true,
  },
  {
    kicker: '05 · The unfair rule',
    title: (
      <>
        An unfair rule sneaks into a{' '}
        <em className="font-display font-light italic text-signal" style={{ fontSize: '1.06em' }}>
          decision
        </em>
        .
      </>
    ),
    body: 'The fairness guard stops it. Every time.',
    align: 'left',
  },
  {
    kicker: '06 · The long wait',
    title: (
      <>
        A decision waits{' '}
        <em className="font-display font-light italic text-signal" style={{ fontSize: '1.06em' }}>
          three days
        </em>{' '}
        for one signature.
      </>
    ),
    body: 'With ZeroTape: minutes, with proof.',
    align: 'right',
    drop: true,
  },
  {
    kicker: '07 · The promise',
    title: (
      <>
        Nothing{' '}
        <em className="font-display font-light italic text-signal" style={{ fontSize: '1.06em' }}>
          slips
        </em>
        .
      </>
    ),
    body: 'Every problem seen early, every decision fair, every step written down — proof anyone can check.',
    align: 'center',
  },
  {
    kicker: '08 · See it live',
    title: (
      <>
        See it run on a{' '}
        <em className="font-display font-light italic text-signal" style={{ fontSize: '1.06em' }}>
          real
        </em>{' '}
        brain.
      </>
    ),
    body: 'This world is a picture. The console is the thing itself — live decisions, live proof.',
    align: 'center',
    cta: true,
  },
]

const SCENE_COUNT = SCENES.length

export default function Experience({ onEnter, onHome }) {
  const canvasRef = useRef(null)
  const worldRef = useRef(null)
  const textRefs = useRef([])
  const legendRefs = useRef([])
  const hintRef = useRef(null)
  const scrimRef = useRef(null)
  const [sceneIdx, setSceneIdx] = useState(0)
  const sceneIdxRef = useRef(0)
  const prevF = useRef(0)

  useEffect(() => {
    window.scrollTo(0, 0)
    const world = createWorld(canvasRef.current, { reduced: REDUCED })
    worldRef.current = world

    let raf = 0
    const update = () => {
      raf = requestAnimationFrame(update)
      const vh = window.innerHeight
      const sceneH = 1.3 * vh
      const f = (window.scrollY + vh / 2) / sceneH
      world.setTargets(computeTargets(f))

      // Scene 6's relight moment fires a spark down the fibres.
      if (prevF.current < 6.72 && f >= 6.72) world.fireSpark()
      prevF.current = f

      // Finale scrim: a soft dark pool behind the words in scenes 7–8,
      // so the brightest world state can never wash the text out.
      if (scrimRef.current) {
        scrimRef.current.style.opacity = (0.92 * ss(f, 6.55, 7.25)).toFixed(3)
      }
      // Pin-and-breathe text: opacity/position from distance to centre.
      for (let i = 0; i < SCENE_COUNT; i++) {
        const el = textRefs.current[i]
        if (!el) continue
        const d = f - (i + 0.5)
        const o = Math.min(1, Math.max(0, 1.3 - Math.abs(d) * 1.45))
        // Scenes flagged `drop` ride ~10vh lower, clear of the crown.
        const dropPx = SCENES[i].drop ? vh * 0.1 : 0
        el.style.opacity = o.toFixed(3)
        el.style.transform = `translateY(${(d * -30 + dropPx).toFixed(1)}px)`
        el.style.pointerEvents = SCENES[i].cta && o > 0.55 ? 'auto' : 'none'
        if (i === 0 && hintRef.current) hintRef.current.style.opacity = o.toFixed(3)
      }
      // Scene 1 legend lights name by name, mirroring the bundles.
      for (let i = 0; i < 6; i++) {
        const el = legendRefs.current[i]
        if (el) el.style.opacity = (0.22 + 0.78 * ss(f, 1.3 + i * 0.13, 1.72 + i * 0.13)).toFixed(3)
      }
      const idx = Math.min(SCENE_COUNT - 1, Math.max(0, Math.round(f - 0.5)))
      if (idx !== sceneIdxRef.current) {
        sceneIdxRef.current = idx
        setSceneIdx(idx)
      }
    }
    raf = requestAnimationFrame(update)
    return () => {
      cancelAnimationFrame(raf)
      world.destroy()
      worldRef.current = null
    }
  }, [])

  return (
    <div className="relative bg-void font-sans text-paper antialiased selection:bg-signal selection:text-void">
      {/* The world — one fixed canvas behind everything. */}
      <canvas ref={canvasRef} className="fixed inset-0 z-0 block" aria-hidden="true" />
      {/* Atmosphere: vignette + crown glow, above the canvas, below words. */}
      <div
        className="pointer-events-none fixed inset-0 z-[1]"
        style={{
          background:
            'radial-gradient(ellipse 105% 80% at 50% 42%, transparent 52%, rgba(6,6,8,0.62) 100%), linear-gradient(to bottom, rgba(12,12,14,0.25), transparent 18%, transparent 82%, rgba(12,12,14,0.45))',
        }}
      />
      {/* Finale scrim — opacity is driven by scroll (scenes 7–8). */}
      <div
        ref={scrimRef}
        className="pointer-events-none fixed inset-0 z-[2]"
        style={{
          opacity: 0,
          background:
            'radial-gradient(ellipse 74% 60% at 50% 50%, rgba(5,5,7,0.80) 0%, rgba(5,5,7,0.50) 52%, transparent 76%)',
        }}
      />

      {/* Chrome — the persistent frame. */}
      <header className="fixed inset-x-0 top-0 z-50">
        <div className="mx-auto flex w-full max-w-[1500px] items-center justify-between px-6 py-4 sm:px-10 lg:px-[5vw]">
          <button
            onClick={onHome}
            className="flex items-center gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal"
            aria-label="Back to the front door"
          >
            <RingMark size={30} orbit={false} />
            <span className="text-[17px] font-semibold tracking-tight">
              ZeroTape<span className="text-signal">.</span>
            </span>
          </button>
          <button
            onClick={onEnter}
            className="rounded-full bg-signal px-5 py-2.5 text-sm font-semibold text-void transition hover:bg-[#cfff66] focus:outline-none focus-visible:ring-2 focus-visible:ring-signal"
          >
            Enter the console →
          </button>
        </div>
      </header>
      {/* Scene counter — hidden during the hero scene so the bottom
          corners belong to the hero hints alone. */}
      <div
        className="pointer-events-none fixed bottom-6 right-6 z-50 font-mono text-[11px] tracking-[0.3em] text-paper/50 transition-opacity duration-700 sm:right-10 lg:right-[5vw]"
        style={{ opacity: sceneIdx === 0 ? 0 : 1 }}
        aria-hidden={sceneIdx === 0}
      >
        {String(sceneIdx + 1).padStart(2, '0')} / {String(SCENE_COUNT).padStart(2, '0')}
      </div>
      {/* Scenes — tall scroll fields, words pinned over the world. */}
      <main className="relative z-10">
        {SCENES.map((scene, i) => (
          <section key={scene.kicker} className="relative h-[130svh]">
            <div className="sticky top-0 flex h-[100svh] items-center overflow-hidden px-6 sm:px-10 lg:px-[5vw]">
              <div
                ref={(el) => {
                  textRefs.current[i] = el
                }}
                className={`w-full will-change-transform [text-shadow:0_2px_26px_rgba(5,5,7,0.65)] ${
                  scene.align === 'center'
                    ? 'mx-auto max-w-4xl text-center'
                    : scene.align === 'right'
                      ? 'ml-auto max-w-2xl pr-1 lg:mr-[4vw]'
                      : 'max-w-2xl lg:ml-[4vw]'
                }`}
                style={{ opacity: 0 }}
              >
                <p
                  className={`font-mono text-[11px] font-medium uppercase tracking-[0.28em] text-paper/50 ${
                    scene.align === 'center' ? '' : ''
                  }`}
                >
                  <span
                    className={`mr-3 inline-block h-px w-8 translate-y-[-3px] bg-signal ${
                      scene.align === 'center' ? 'hidden' : ''
                    }`}
                  />
                  {scene.kicker}
                </p>
                <h2 className="mt-6 font-grotesk text-[clamp(2.9rem,7.6vw,7rem)] font-semibold leading-[0.98] tracking-[-0.03em]">
                  {scene.title}
                </h2>
                {scene.body && (
                  <p
                    className={`mt-7 text-lg leading-relaxed text-paper/70 sm:text-xl ${
                      scene.align === 'center' ? 'mx-auto max-w-[46ch]' : 'max-w-[44ch]'
                    }`}
                  >
                    {scene.body}
                  </p>
                )}
                {scene.legend && (
                  <ul className="mt-10 flex flex-wrap gap-x-6 gap-y-2.5 font-mono text-[11px] uppercase tracking-[0.22em]">
                    {AGENT_NAMES.map((name, j) => (
                      <li
                        key={name}
                        ref={(el) => {
                          legendRefs.current[j] = el
                        }}
                        className={j === 5 ? 'text-signal' : 'text-paper/85'}
                        style={{ opacity: 0.22 }}
                      >
                        {name}
                      </li>
                    ))}
                  </ul>
                )}
                {scene.cta && (
                  <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
                    <button
                      onClick={onEnter}
                      className="rounded-full bg-signal px-7 py-3.5 text-base font-semibold text-void transition hover:bg-[#cfff66] focus:outline-none focus-visible:ring-2 focus-visible:ring-signal focus-visible:ring-offset-2 focus-visible:ring-offset-void"
                    >
                      Enter the console →
                    </button>
                    <button
                      onClick={onHome}
                      className="rounded-full border border-paper/25 bg-void/30 px-7 py-3.5 text-base font-medium text-paper backdrop-blur-[2px] transition hover:border-paper/60 hover:bg-paper/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-paper/60"
                    >
                      ← Back to the front door
                    </button>
                  </div>
                )}
              </div>
              {i === 0 && (
                <div
                  ref={hintRef}
                  className="pointer-events-none absolute inset-x-6 bottom-[13vh] flex items-end justify-between sm:inset-x-10 lg:inset-x-[5vw]"
                  style={{ opacity: 0 }}
                >
                  <p className="font-mono text-[11px] tracking-[0.08em] text-paper/45">
                    Scroll to begin. Click anywhere to light it up.
                  </p>
                  <p className="hidden font-mono text-[11px] uppercase tracking-[0.24em] text-paper/45 sm:block">
                    See the five ways ↓
                  </p>
                </div>
              )}
            </div>
          </section>
        ))}
      </main>
    </div>
  )
}
