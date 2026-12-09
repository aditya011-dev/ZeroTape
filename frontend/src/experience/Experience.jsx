import { useEffect, useRef, useState } from 'react'
import RingMark from '../landing/RingMark'
import { APP_URL } from '../appUrl'
import { createWorld, defaultTargets } from './world'
import { proceduralBrain, loadBrainFromURL } from './brain-source'

// The Experience — a deep rebuild to our own top standard.
// ONE fixed WebGL world behind a continuous scroll: a real
// brain of glowing contour lines (loaded mesh when available,
// procedural otherwise) with six agent cores living on its surface.
// The brain unravels into six thick braided ropes — one per agent,
// each core riding inside its rope — while the text builds and swaps
// word by word and a film-style HUD tracks every agent's status.
//
// Beat map (f = continuous scroll focus, beat i centred at i + 0.5;
// on-screen numbers are 1-based, so index i displays as i + 1):
//   0 brain hero · 1 the six agents · 2 watching · 3–4 the grade slide
//   5–6 the collision · 7–8 the failing module · 9–10 the unfair rule
//   11–12 the long wait · 13 nothing slips · 14 the letter (Z finale)
//   15 the guide · 16 see it live

const REDUCED =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Swap-in point for the real anatomical mesh: drop a licensed OBJ at
// public/models/brain.obj (or pass ?brain=<url>) and it replaces the
// procedural brain at runtime — no other code changes.
const BRAIN_OBJ_URL = '/models/brain.obj'

const AGENTS = ['Dean', 'Mentor', 'Teacher', 'Student', "Dean's Assistant", 'Auditor']
// indices: 0 Dean · 1 Mentor · 2 Teacher · 3 Student · 4 Assistant · 5 Auditor

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const ss = (x, a, b) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const bell = (x, a, b) => ss(x, a, (a + b) / 2) * (1 - ss(x, (a + b) / 2, b))

/* ------------------------------ beats -------------------------------- */
// Phrase = lines; line = { s: 'grot' | 'serif', w: [[text, isAccent]] }.
// Accent words render in Fraunces italic (the emotional phrase, our style).
const G = (words) => ({ s: 'grot', w: words.map((t) => (Array.isArray(t) ? t : [t, false])) })
const S = (words) => ({ s: 'serif', w: words.map((t) => [t, false]) })
const A = (t) => [t, true] // accent word

const BEATS = [
  {
    group: 'THE BEGINNING',
    label: 'Your semester',
    kicker: 'ZeroTape · For every student, teacher and Dean',
    align: 'center',
    phrases: [[G(['This', 'is']), S(['your', 'semester.'])]],
  },
  {
    group: 'THE SIX AGENTS',
    label: 'The six agents',
    phrases: [
      [G(['These', 'are', A('six'), A('agents,')])],
      [S(['watching', 'over', 'it.'])],
    ],
  },
  {
    group: 'THE SIX AGENTS',
    label: 'The six agents',
    phrases: [
      [G(['All', 'six', 'are', A('watching.')])],
      [S(['All', 'the', 'time.'])],
    ],
  },
  {
    group: 'THE GRADE SLIDE',
    label: 'The grade slide',
    phrases: [
      [G(['A', 'grade', 'starts', 'to']), G([A('slide.')])],
      [S(['Week', 'after', 'week.'])],
    ],
  },
  {
    group: 'THE GRADE SLIDE',
    label: 'The grade slide',
    phrases: [
      [G([A('Nobody'), 'notices.'])],
      [G(['Except', 'the']), S(['Student', 'agent.'])],
    ],
  },
  {
    group: 'THE COLLISION',
    label: 'The collision',
    phrases: [
      [G(['Two', 'deadlines', 'land'])],
      [G(['on', 'the', A('same'), A('day.')])],
    ],
  },
  {
    group: 'THE COLLISION',
    label: 'The collision',
    phrases: [
      [G(['The', 'clash', 'is', 'spotted'])],
      [G([A('before'), 'it', 'happens.'])],
    ],
  },
  {
    group: 'THE FAILING MODULE',
    label: 'The failing module',
    phrases: [
      [G(['A', 'whole', 'module'])],
      [G(['starts', A('failing.')])],
    ],
  },
  {
    group: 'THE FAILING MODULE',
    label: 'The failing module',
    phrases: [
      [G(['The', 'pattern', 'is', A('caught'), '—'])],
      [S(['not', 'the', 'student.'])],
    ],
  },
  {
    group: 'THE UNFAIR RULE',
    label: 'The unfair rule',
    phrases: [
      [G(['An', 'unfair', 'rule', A('sneaks')])],
      [G(['into', 'a', 'decision.'])],
    ],
  },
  {
    group: 'THE UNFAIR RULE',
    label: 'The unfair rule',
    phrases: [
      [G(['The', A('Auditor'), 'stops', 'it.'])],
      [S(['Every', 'time.'])],
    ],
  },
  {
    group: 'THE LONG WAIT',
    label: 'The long wait',
    phrases: [
      [G(['A', 'signature', 'takes'])],
      [G([A('three'), A('days.')])],
    ],
  },
  {
    group: 'THE LONG WAIT',
    label: 'The long wait',
    phrases: [
      [G(['ZeroTape', 'takes', A('minutes.')])],
      [S(['With', 'proof.'])],
    ],
  },
  {
    group: 'NOTHING SLIPS',
    label: 'Nothing slips',
    phrases: [[G([A('Nothing'), 'slips.'])]],
  },
  {
    group: 'THE LETTER',
    label: 'The letter',
    phrases: [
      [G(['One', 'letter.'])],
      [G([A('ZeroTape.')])],
    ],
  },
  {
    group: 'THE GUIDE',
    label: 'The guide',
    guide: true,
    phrases: [[G(['Know', 'your', 'way']), G([A('inside.')])]],
  },
  {
    group: 'SEE IT LIVE',
    label: 'See it live',
    align: 'center',
    phrases: [[G(['See', 'it', 'run', 'on', 'a']), G([A('real'), 'brain.'])]],
    cta: true,
  },
]
const BEAT_COUNT = BEATS.length

// The guide beat's plain-words tour of the inside (name — six-word job).
// Hierarchy: Dean at the top, then Mentor ≥ Teacher, then Student;
// the Dean's Assistant is the Dean's-office role, outside the chain;
// the System Controller is the machine's own role.
const GUIDE_ROWS = [
  ['Dean', 'sees what needs deciding'],
  ["Dean's Assistant", 'runs the daily queue'],
  ['Mentor', 'watches over their students'],
  ['Teacher', 'uploads work, tracks classes'],
  ['Student', 'sees only their own story'],
  ['System Controller', 'watches the whole machine'],
]

/* ------------------------- world choreography ------------------------ */
function computeTargets(f) {
  const t = defaultTargets()
  t.unravel = ss(f, 0.55, 2.05)
  let base = 0.55 + 0.27 * ss(f, 2.0, 2.45)
  for (let i = 0; i < 6; i++) t.glow[i] = base
  t.glow[5] += 0.14 // the Auditor is always the brightest rope
  // Beat 1 — the agents ignite one by one as they are named.
  for (let i = 0; i < 6; i++) t.glow[i] += 0.38 * bell(f, 1.06 + i * 0.13, 1.52 + i * 0.13)
  // Beats 3–4 — the grade slide: the Student rope sinks, then is caught.
  const slideDown = ss(f, 3.08, 3.62)
  const slideUp = ss(f, 4.32, 4.85)
  const slide = slideDown - slideUp
  t.dim[3] *= 1 - 0.8 * slide
  t.split[3] += 0.5 * slide
  t.glow[3] += 0.55 * bell(f, 4.3, 5.0)
  t.coreGlow[3] *= 1 - 0.55 * slide
  t.coreFlare[3] = bell(f, 4.28, 4.95)
  // Beats 5–6 — the collision: Teacher + Student cross, dim, re-braid.
  const crossAmt = ss(f, 5.08, 5.55) - ss(f, 6.02, 6.5)
  t.cross[2] = 0.3 * crossAmt
  t.cross[3] = -0.3 * crossAmt
  const crossDim = 1 - 0.3 * bell(f, 5.1, 5.95)
  t.dim[2] *= crossDim
  t.dim[3] *= crossDim
  t.glow[2] += 0.3 * bell(f, 6.05, 6.6)
  t.glow[3] += 0.3 * bell(f, 6.05, 6.6)
  t.coreFlare[2] = bell(f, 6.05, 6.6)
  t.coreFlare[3] = bell(f, 6.05, 6.6)
  // Beats 7–8 — the failing module: the wide Teacher rope fades down.
  const mod = ss(f, 7.05, 7.6) - ss(f, 8.28, 8.8)
  t.dim[2] *= 1 - 0.85 * mod
  t.fade[2] = 1 - 0.55 * mod
  t.glow[2] += 0.5 * bell(f, 8.28, 8.95)
  t.coreFlare[2] = Math.max(t.coreFlare[2], bell(f, 8.26, 8.9))
  // Beats 9–10 — the unfair rule: the Dean rope flickers; the Auditor
  // flares lime and the flicker dies.
  t.flicker[0] = ss(f, 9.05, 9.32) - ss(f, 10.02, 10.32)
  t.dim[0] *= 1 - 0.3 * (ss(f, 9.05, 9.4) - ss(f, 10.05, 10.4))
  t.glow[5] += 1.25 * bell(f, 10.06, 10.8)
  t.coreFlare[5] = bell(f, 10.04, 10.85)
  t.coreFlare[0] = 0.5 * bell(f, 10.2, 10.7)
  // Beats 11–12 — the long wait: the world freezes and dims, then a
  // spark relights everything at once.
  const wait = ss(f, 11.02, 11.5) - ss(f, 12.08, 12.45)
  t.timeScale = 1 - 0.92 * wait
  t.global = 0.92 * (1 - 0.42 * wait)
  const relight = bell(f, 12.08, 12.95)
  for (let i = 0; i < 6; i++) {
    t.glow[i] += 0.34 * relight
    t.coreFlare[i] = Math.max(t.coreFlare[i], 0.35 * relight)
    t.coreGlow[i] *= 1 - 0.35 * wait
  }
  // Beat 13 — resolution: tight, bright braid.
  const res = ss(f, 12.95, 13.55)
  t.tight = res
  t.orbitAmp = ss(f, 13.0, 13.7)
  for (let i = 0; i < 6; i++) t.glow[i] += (1.0 - t.glow[i]) * res
  // Beat 14 — the letter: the braid loosens and every fibre streams
  // into a giant Z, drawn stroke by stroke (top bar → diagonal →
  // bottom bar) as the beat scrolls; ribbons fade as it takes over.
  const zIn = ss(f, 13.6, 14.3)
  const zOut = ss(f, 15.7, 16.4)
  t.zForm = zIn * (1 - zOut)
  t.zDraw = ss(f, 13.72, 14.78)
  t.tight = res * (1 - t.zForm)
  t.orbitAmp = ss(f, 13.0, 13.7) * (1 - zIn)
  // Beat 15 — the guide: the letter softens into a dim backdrop.
  t.zGlow = 1.15 - 0.82 * ss(f, 14.7, 15.4)
  // Beat 16 — the CTA holds the resolved state.
  if (f > 15.6) t.global = 0.95
  for (let i = 0; i < 6; i++) t.glow[i] = Math.min(t.glow[i], 1.45)
  return t
}

// Discrete core pulses at story moments (crossing detection in rAF).
const PULSES = [
  ...[0, 1, 2, 3, 4, 5].map((i) => [1.12 + i * 0.13, (w) => w.pulseCore(i)]),
  [4.38, (w) => w.pulseCore(3)],
  [6.18, (w) => { w.pulseCore(2); w.pulseCore(3) }],
  [8.36, (w) => w.pulseCore(2)],
  [10.14, (w) => w.pulseCore(5)],
  [10.36, (w) => w.pulseCore(0)],
  [12.16, (w) => { w.fireSpark(); [0, 1, 2, 3, 4, 5].forEach((i) => setTimeout(() => w.pulseCore(i), i * 70)) }],
  // the letter is drawn: the six cores pulse in turn at their anchors
  [14.62, (w) => { [0, 1, 2, 3, 4, 5].forEach((i) => setTimeout(() => w.pulseCore(i), i * 80)) }],
]

/* ------------------------------- HUD --------------------------------- */
function statusFor(i, f) {
  const W = (text, tone = 'ok') => ({ text, tone })
  switch (i) {
    case 0: // Dean
      if (f < 9.05) return W('Watching')
      if (f < 10.05) return W('Shaky', 'dim')
      if (f < 11.02) return W('Watching')
      if (f < 12.08) return W('Waiting', 'dim')
      if (f < 12.95) return W('Signed')
      return W('Watching')
    case 2: // Teacher
      if (f < 5.08) return W('Watching')
      if (f < 6.02) return W('Clashing', 'dim')
      if (f < 7.05) return W('Moved it')
      if (f < 8.28) return W('Fading', 'dim')
      if (f < 8.95) return W('On it')
      return W('Watching')
    case 3: // Student
      if (f < 3.08) return W('Watching')
      if (f < 4.32) return W('Slipping', 'dim')
      if (f < 5.08) return W('On it')
      if (f < 6.02) return W('Clashing', 'dim')
      if (f < 7.05) return W('Moved it')
      return W('Watching')
    case 4: // Dean's Assistant
      if (f < 11.02) return W('Watching')
      if (f < 12.08) return W('Chasing it')
      if (f < 12.95) return W('Done in minutes')
      return W('Watching')
    case 5: // Auditor
      if (f < 10.04) return W('Watching')
      if (f < 10.9) return W('Stopped it', 'hot')
      return W('Watching')
    default:
      return W('Watching')
  }
}
function hotAgent(f) {
  if (f > 10.04 && f < 10.85) return 5
  if (f > 8.26 && f < 8.9) return 2
  if (f > 6.05 && f < 6.6) return 2
  if (f > 4.28 && f < 4.95) return 3
  return -1
}

/* ---------------------------- text windows --------------------------- */
function blockOpacity(f, b) {
  const inn = b === 0 ? 1 : ss(f, b + 0.03, b + 0.22)
  const out = b === BEAT_COUNT - 1 ? 1 : 1 - ss(f, b + 0.88, b + 1.04)
  return Math.min(inn, out)
}
function wordStyle(f, b, p, j, phraseCount) {
  const inStart = b + 0.1 + p * 0.44 + j * 0.016
  const inP = ss(f, inStart, inStart + 0.12)
  let outP = 0
  if (phraseCount === 2 && p === 0) {
    const outStart = b + 0.5 + j * 0.01
    outP = ss(f, outStart, outStart + 0.1)
  }
  if (REDUCED) {
    const on = f >= inStart && (phraseCount !== 2 || p !== 0 || f < b + 0.52)
    return { opacity: on ? 1 : 0, filter: 'none', transform: 'none' }
  }
  const o = inP * (1 - outP)
  const blur = (1 - inP) * 9 + outP * 9
  return {
    opacity: o,
    filter: blur > 0.06 ? `blur(${blur.toFixed(1)}px)` : 'none',
    transform: `translateY(${((1 - inP) * 16 - outP * 12).toFixed(1)}px)`,
  }
}

/* ------------------------------ component ---------------------------- */
export default function Experience({ onHome }) {
  const canvasRef = useRef(null)
  const worldRef = useRef(null)
  const blockRefs = useRef([])
  const guideRowRefs = useRef([])
  const wordRefs = useRef(BEATS.map((b) => b.phrases.map(() => [])))
  const hintRef = useRef(null)
  const hudRef = useRef(null)
  const agentListRef = useRef(null)
  const railRef = useRef(null)
  const scrimRef = useRef(null)
  const heroScrimRef = useRef(null)
  const ctaRef = useRef(null)
  const prevF = useRef(0)
  const sigRef = useRef('')
  const [hud, setHud] = useState(() => ({
    beat: 0,
    hot: -1,
    statuses: AGENTS.map((_, i) => statusFor(i, 0)),
  }))

  useEffect(() => {
    window.scrollTo(0, 0)
    const world = createWorld(canvasRef.current, {
      reduced: REDUCED,
      brainData: proceduralBrain(),
    })
    worldRef.current = world
    window.__ztWorld = world
    // Swap in the real mesh the moment one is available.
    const url = new URLSearchParams(window.location.search).get('brain') || BRAIN_OBJ_URL
    loadBrainFromURL(url)
      .then((data) => {
        if (worldRef.current) worldRef.current.setBrainData(data)
      })
      .catch(() => {
        /* no mesh yet — the procedural brain carries the show */
      })

    let raf = 0
    const update = () => {
      raf = requestAnimationFrame(update)
      const vh = window.innerHeight
      const beatH = 1.2 * vh
      const f = (window.scrollY + vh / 2) / beatH
      world.setTargets(computeTargets(f))

      if (Math.abs(f - prevF.current) < 1.5) {
        for (const [th, fn] of PULSES) {
          if (prevF.current < th && f >= th) fn(world)
        }
      }
      prevF.current = f

      // beats: block drift + per-word kinetic styles
      for (let b = 0; b < BEAT_COUNT; b++) {
        const block = blockRefs.current[b]
        if (!block) continue
        const bo = blockOpacity(f, b)
        block.style.opacity = bo.toFixed(3)
        block.style.transform = `translateY(${((f - (b + 0.5)) * -26).toFixed(1)}px)`
        block.style.visibility = bo <= 0.003 ? 'hidden' : 'visible'
        const phrases = BEATS[b].phrases
        for (let p = 0; p < phrases.length; p++) {
          const spans = wordRefs.current[b][p]
          for (let j = 0; j < spans.length; j++) {
            const el = spans[j]
            if (!el) continue
            const st = wordStyle(f, b, p, j, phrases.length)
            el.style.opacity = st.opacity.toFixed ? st.opacity.toFixed(3) : st.opacity
            el.style.filter = st.filter
            el.style.transform = st.transform
          }
        }
        if (BEATS[b].guide) {
          for (let ri = 0; ri < GUIDE_ROWS.length; ri++) {
            const row = guideRowRefs.current[ri]
            if (!row) continue
            const rowIn = ss(f, b + 0.12 + ri * 0.05, b + 0.28 + ri * 0.05)
            row.style.opacity = (rowIn * bo).toFixed(3)
            row.style.transform = `translateY(${((1 - rowIn) * 12).toFixed(1)}px)`
          }
        }
      }
      if (hintRef.current) {
        hintRef.current.style.opacity = (blockOpacity(f, 0) * (1 - ss(f, 0.4, 0.65))).toFixed(3)
      }
      if (scrimRef.current) {
        scrimRef.current.style.opacity = (0.92 * ss(f, 15.55, 16.1)).toFixed(3)
      }
      if (heroScrimRef.current) {
        // Hero scrim: at beat 0 the centred words sit directly on the
        // brightest part of the brain — dense scanlines and a glowing
        // core cross "your semester." and the kicker. This soft cream
        // wash sits behind the words only (same pattern as the CTA
        // scrim below), full at the hero and gone by beat 1, when the
        // text moves left and the brain gets the right side to itself.
        heroScrimRef.current.style.opacity = (0.88 * (1 - ss(f, 0.3, 0.85))).toFixed(3)
      }
      if (ctaRef.current) {
        ctaRef.current.style.pointerEvents = blockOpacity(f, BEAT_COUNT - 1) > 0.5 ? 'auto' : 'none'
      }
      const hudO = ss(f, 1.55, 2.05) * (1 - ss(f, 15.7, 16.15))
      if (hudRef.current) hudRef.current.style.opacity = hudO.toFixed(3)
      if (railRef.current) railRef.current.style.opacity = hudO.toFixed(3)
      if (agentListRef.current) {
        // The guide beat's rows ARE this list in bigger type — while
        // the guide is on screen the list steps aside entirely, so
        // the two can never collide (the pill below stays usable).
        agentListRef.current.style.opacity = (hudO * (1 - ss(f, 14.95, 15.3))).toFixed(3)
      }

      const beat = clamp(Math.floor(f), 0, BEAT_COUNT - 1)
      const statuses = AGENTS.map((_, i) => statusFor(i, f))
      const hot = hotAgent(f)
      const sig = `${beat}|${hot}|${statuses.map((s) => s.text).join('|')}`
      if (sig !== sigRef.current) {
        sigRef.current = sig
        setHud({ beat, hot, statuses })
      }
    }
    raf = requestAnimationFrame(update)
    return () => {
      cancelAnimationFrame(raf)
      world.destroy()
      worldRef.current = null
    }
  }, [])

  const scrollToBeat = (idx) => {
    const target = clamp(idx, 0, BEAT_COUNT - 1)
    window.scrollTo({ top: target * 1.2 * window.innerHeight, behavior: 'smooth' })
  }

  const displayBeat = hud.beat + 1 // on-screen numbering is 1-based

  return (
    <div
      className="relative font-sans antialiased selection:bg-[#C9A227] selection:text-[#241B0E]"
      style={{ backgroundColor: '#F5E9CB', color: '#241B0E' }}
    >
      <style>{`
        @keyframes exp-grain {
          0%,100% { transform: translate(0,0); }
          20% { transform: translate(-3%,2%); }
          40% { transform: translate(2%,-3%); }
          60% { transform: translate(-2%,-2%); }
          80% { transform: translate(3%,3%); }
        }
      `}</style>

      {/* The world — one fixed canvas behind everything. */}
      <canvas ref={canvasRef} className="fixed inset-0 z-0 block" aria-hidden="true" />

      {/* Atmosphere overlays: vignette + film grain. */}
      <div
        className="pointer-events-none fixed inset-0 z-[1]"
        style={{
          background:
            'radial-gradient(ellipse 108% 84% at 56% 44%, transparent 54%, rgba(146,110,40,0.35) 100%), linear-gradient(to bottom, rgba(253,248,232,0.35), transparent 16%, transparent 84%, rgba(146,110,40,0.30))',
        }}
      />
      <div
        className="pointer-events-none fixed inset-[-60px] z-[2] opacity-[0.05] mix-blend-overlay"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`,
          animation: REDUCED ? 'none' : 'exp-grain 0.9s steps(4) infinite',
        }}
      />
      {/* CTA scrim — a dark pool behind the final words. */}
      <div
        ref={scrimRef}
        className="pointer-events-none fixed inset-0 z-[3]"
        style={{
          opacity: 0,
          background:
            'radial-gradient(ellipse 76% 62% at 50% 50%, rgba(253,248,232,0.88) 0%, rgba(253,248,232,0.55) 52%, transparent 78%)',
        }}
      />
      {/* Hero scrim — a soft cream wash behind the opening words only.
          Same cream as the page (#F5E9CB), centred where the centred
          hero text sits (50% 46%), so the brain's bright strands and
          cores stop crossing the words. The brain stays bright at the
          edges, and the wash is fully gone by beat 1. */}
      <div
        ref={heroScrimRef}
        className="pointer-events-none fixed inset-0 z-[3]"
        style={{
          opacity: 0.88,
          background:
            'radial-gradient(ellipse 72% 58% at 50% 46%, rgba(245,233,203,0.94) 0%, rgba(245,233,203,0.72) 48%, rgba(245,233,203,0.28) 68%, transparent 82%)',
        }}
      />

      {/* Header — unchanged chrome. */}
      <header className="fixed inset-x-0 top-0 z-50">
        <div className="mx-auto flex w-full max-w-[1500px] items-center justify-between px-6 py-4 sm:px-10 lg:px-[5vw]">
          <button
            onClick={onHome}
            className="flex items-center gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
            aria-label="Back to website"
          >
            <RingMark size={30} spin accent="gold" />
            <span className="text-[17px] font-semibold tracking-tight text-paper">
              ZeroTape<span className="text-signal">.</span>
            </span>
          </button>
          <a
            href={APP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full bg-[#C9A227] px-5 py-2.5 text-sm font-semibold text-[#241B0E] transition hover:bg-[#DDB84A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
          >
            Enter the console →
          </a>
        </div>
      </header>

      {/* Fixed text layer — every beat's words live here, driven by f. */}
      <div className="pointer-events-none fixed inset-0 z-20">
        {BEATS.map((beat, b) => (
          <div
            key={beat.group + b}
            ref={(el) => { blockRefs.current[b] = el }}
            className="absolute inset-0 flex items-center"
            style={{ opacity: 0, visibility: 'hidden' }}
          >
            <div
              className={
                beat.align === 'center'
                  ? 'mx-auto w-full max-w-5xl px-6 text-center'
                  : 'w-full pl-[6vw] pr-6 lg:pl-[9vw]'
              }
              // the guide's six rows run tall — lift the block so the
              // last rows clear the agents HUD at bottom-left
              style={{ paddingBottom: beat.guide ? '17vh' : '7vh' }}
            >
              <p
                className="font-mono text-[11px] font-medium uppercase tracking-[0.3em]"
                style={{ color: 'rgba(36,27,14,0.55)' }}
              >
                <span
                  className={`mr-3 inline-block h-px w-8 translate-y-[-3px] bg-[#A87B14] ${beat.align === 'center' ? 'hidden' : ''}`}
                />
                {b === 0 ? beat.kicker : `${String(b + 1).padStart(2, '0')} / ${beat.group}`}
              </p>
              <div
                className="relative mt-6 font-grot font-semibold"
                style={{
                  fontSize: b === 0 ? 'clamp(3rem, 7.6vw, 7.2rem)' : 'clamp(2.4rem, 5.4vw, 5.4rem)',
                  lineHeight: 1.02,
                  letterSpacing: '-0.025em',
                  minHeight: '2.1em',
                  textShadow: '0 2px 30px rgba(250,244,224,0.9)',
                }}
              >
                {beat.phrases.map((phrase, p) => (
                  <div
                    key={p}
                    className={p === 0 ? 'relative' : 'absolute inset-0'}
                    aria-hidden={p !== 0}
                  >
                    {phrase.map((line, li) => (
                      <div key={li}>
                        {line.w.map(([text, accent], wi) => {
                          const flatIdx =
                            phrase.slice(0, li).reduce((n, l) => n + l.w.length, 0) + wi
                          const serif = line.s === 'serif' || accent
                          return (
                            <span
                              key={wi}
                              ref={(el) => {
                                if (el) wordRefs.current[b][p][flatIdx] = el
                              }}
                              className={
                                serif
                                  ? 'font-serifd font-light italic'
                                  : undefined
                              }
                              style={{
                                display: 'inline-block',
                                opacity: 0,
                                marginRight: '0.24em',
                                fontSize: serif ? '1.05em' : undefined,
                              }}
                            >
                              {text}
                            </span>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
              {beat.guide && (
                <div className="mt-9 w-full max-w-xl">
                  {GUIDE_ROWS.map(([name, job], ri) => (
                    <div
                      key={name}
                      ref={(el) => { guideRowRefs.current[ri] = el }}
                      className="flex items-baseline gap-3 py-[7px] text-[15px] leading-none"
                      style={{ opacity: 0 }}
                    >
                      <span
                        className="inline-block h-[7px] w-[7px] shrink-0 translate-y-[-1px] rounded-full"
                        style={{ backgroundColor: '#A87B14', boxShadow: '0 0 7px rgba(168,123,20,0.55)' }}
                      />
                      <span
                        className="w-44 shrink-0 font-grot font-medium"
                        style={{ color: 'rgba(36,27,14,0.92)' }}
                      >
                        {name}
                      </span>
                      <span style={{ color: 'rgba(36,27,14,0.55)' }}>{job}</span>
                    </div>
                  ))}
                </div>
              )}
              {beat.cta && (
                <div
                  ref={ctaRef}
                  className="pointer-events-none mt-10 flex flex-wrap items-center justify-center gap-4"
                >
                  <a
                    href={APP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full bg-[#C9A227] px-7 py-3.5 text-base font-semibold text-[#241B0E] transition hover:bg-[#DDB84A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
                  >
                    Enter the console →
                  </a>
                  <button
                    onClick={onHome}
                    className="rounded-full border px-7 py-3.5 text-base font-medium backdrop-blur-[2px] transition focus:outline-none"
                    style={{ borderColor: 'rgba(36,27,14,0.3)', color: '#241B0E', backgroundColor: 'rgba(255,252,240,0.4)' }}
                  >
                    ← Back to website
                  </button>
                </div>
              )}
              {beat.cta && (
                <p
                  className="mt-12 font-mono text-[9.5px] tracking-[0.04em]"
                  style={{ color: 'rgba(36,27,14,0.34)' }}
                >
                  Brain model: Science Museum Group · CC0
                </p>
              )}
            </div>
          </div>
        ))}

        {/* Hero hints */}
        <div
          ref={hintRef}
          className="absolute inset-x-6 bottom-[6vh] flex items-end justify-between sm:inset-x-10 lg:inset-x-[5vw]"
          style={{ opacity: 0 }}
        >
          <p className="font-mono text-[11px] tracking-[0.08em]" style={{ color: 'rgba(36,27,14,0.5)' }}>
            Scroll to begin. Click anywhere to light it up.
          </p>
          <p
            className="hidden max-w-[44ch] text-center font-mono text-[9.5px] leading-relaxed tracking-[0.04em] lg:block"
            style={{ color: 'rgba(36,27,14,0.34)' }}
          >
            Brain model: Science Museum Group · CC0
          </p>
          <p
            className="hidden font-mono text-[11px] uppercase tracking-[0.24em] sm:block"
            style={{ color: 'rgba(36,27,14,0.5)' }}
          >
            See the five ways ↓
          </p>
        </div>
      </div>

      {/* HUD — the agents list (bottom-left) + progress pill. */}
      <div
        ref={hudRef}
        className="pointer-events-none fixed bottom-[5vh] left-[6vw] z-30 lg:left-[9vw]"
        style={{ opacity: 0 }}
      >
        {/* The agents list proper — faded out on its own while the
            guide beat is up (see agentListRef in the rAF loop). */}
        <div ref={agentListRef}>
        <p
          className="font-mono text-[10px] uppercase tracking-[0.3em]"
          style={{ color: 'rgba(36,27,14,0.55)' }}
        >
          <span className="mr-3 inline-block h-px w-6 translate-y-[-3px] bg-[#A87B14]" />
          Your six agents
        </p>
        <ul className="mt-4 space-y-[7px]">
          {AGENTS.map((name, i) => {
            const st = hud.statuses[i]
            const isHot = hud.hot === i || st.tone === 'hot'
            return (
              <li
                key={name}
                className="flex items-baseline gap-3 text-[13px] leading-none transition-all duration-500"
                style={isHot ? { textShadow: '0 0 18px rgba(154,110,15,0.40)' } : undefined}
              >
                <span
                  className="inline-block h-[7px] w-[7px] translate-y-[-1px] rounded-full"
                  style={
                    st.tone === 'dim'
                      ? { border: '1px solid rgba(36,27,14,0.4)' }
                      : {
                          backgroundColor: '#A87B14',
                          boxShadow: isHot
                            ? '0 0 12px 2px rgba(168,123,20,0.8)'
                            : '0 0 7px rgba(168,123,20,0.55)',
                        }
                  }
                />
                <span className="w-6 font-mono text-[11px]" style={{ color: 'rgba(36,27,14,0.4)' }}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span
                  className="w-[7.6rem] font-medium"
                  style={{ color: isHot ? '#A87B14' : 'rgba(36,27,14,0.88)' }}
                >
                  {name}
                </span>
                <span style={{ color: isHot ? '#A87B14' : 'rgba(36,27,14,0.48)' }}>{st.text}</span>
              </li>
            )
          })}
        </ul>
        <p
          className="mt-4 max-w-[30ch] text-[11px] leading-relaxed"
          style={{ color: 'rgba(36,27,14,0.38)' }}
        >
          The five failures are real. These stories are how ZeroTape answers them.
        </p>
        </div>
        {/* progress pill */}
        <div className="mt-5 flex items-center gap-3">
          <button
            onClick={() => scrollToBeat(hud.beat - 1)}
            className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-full border text-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
            style={{ borderColor: 'rgba(36,27,14,0.3)', color: '#241B0E' }}
            aria-label="Previous beat"
          >
            ↑
          </button>
          <span className="font-mono text-[11px] tracking-[0.14em]" style={{ color: 'rgba(36,27,14,0.65)' }}>
            {String(displayBeat).padStart(2, '0')} / {BEAT_COUNT} · {BEATS[hud.beat].label}
          </span>
          <button
            onClick={() => scrollToBeat(hud.beat + 1)}
            className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-full border text-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227]"
            style={{ borderColor: 'rgba(36,27,14,0.3)', color: '#241B0E' }}
            aria-label="Next beat"
          >
            ↓
          </button>
        </div>
      </div>

      {/* Right rail — big beat counter, tick rail, vertical beat label. */}
      <div
        ref={railRef}
        className="pointer-events-none fixed right-[4vw] top-[29%] z-30 hidden text-right sm:block"
        style={{ opacity: 0 }}
      >
        <p className="font-grot text-[32px] font-medium leading-none">
          {String(displayBeat).padStart(2, '0')}
          <span className="ml-1.5 text-[13px]" style={{ color: 'rgba(36,27,14,0.45)' }}>
            / {BEAT_COUNT}
          </span>
        </p>
        <div className="mt-5 flex flex-col items-end gap-[6px]">
          {BEATS.map((beat, i) => (
            <span
              key={i}
              className="block h-px transition-all duration-500"
              style={{
                width: i === hud.beat ? 26 : 12,
                backgroundColor: i === hud.beat ? '#A87B14' : 'rgba(36,27,14,0.25)',
              }}
            />
          ))}
        </div>
        <p
          className="ml-auto mt-6 max-w-[14ch] text-[10px] uppercase leading-[1.9] tracking-[0.3em]"
          style={{ color: 'rgba(36,27,14,0.6)' }}
        >
          {BEATS[hud.beat].group}
        </p>
      </div>

      {/* Scroll field — the height IS the story's timeline. */}
      <main className="relative z-10" style={{ height: `${BEAT_COUNT * 120}svh` }} aria-label="The ZeroTape experience — scroll story">
        <span className="sr-only">
          Six agents watch over a semester. The brain unravels into six ropes as five failures are
          caught: a grade slide, a deadline collision, a failing module, an unfair rule and a long
          wait. Nothing slips. The fibres then form the letter Z, a guide names every role inside,
          and the story ends with an invitation to see it run live.
        </span>
      </main>
    </div>
  )
}
