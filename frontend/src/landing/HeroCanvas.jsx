import { useEffect, useRef } from 'react'

// The hero's living backdrop: six faint strands of light — one per agent —
// drifting slowly across the dark. The strands are quadratic curves; each
// particle rides its strand, wobbling gently. The cursor is a light
// source: particles near it brighten and lean with its movement, the way
// a visitor "wakes" the swarm by moving (the NYC brain pattern, kept
// quiet and premium — sparse, slow, rationed lime).
//
// Care: DPR-aware (capped at 2), ~300 particles maximum, pauses when the
// tab is hidden or the hero scrolls away, and renders one still frame
// under prefers-reduced-motion.

const STRANDS = 6
const AUDITOR_STRAND = 3 // the fairness guard's strand is the lime one
const IVORY = '244, 241, 230'
const LIME = '191, 255, 60'
const CURSOR_RADIUS = 170

function strandCurve(i, w, h) {
  // Six diagonal sweeps, fanned from upper-left to lower-right.
  const f = i / (STRANDS - 1) // 0..1
  return {
    x0: -0.06 * w,
    y0: (0.04 + 0.2 * f) * h,
    x1: (0.34 + 0.3 * f) * w,
    y1: (0.62 - 0.34 * f) * h,
    x2: 1.06 * w,
    y2: (0.96 - 0.24 * f) * h,
  }
}

function bezier(c, t) {
  const u = 1 - t
  return [
    u * u * c.x0 + 2 * u * t * c.x1 + t * t * c.x2,
    u * u * c.y0 + 2 * u * t * c.y1 + t * t * c.y2,
  ]
}

function bezierTangent(c, t) {
  return [
    2 * (1 - t) * (c.x1 - c.x0) + 2 * t * (c.x2 - c.x1),
    2 * (1 - t) * (c.y1 - c.y0) + 2 * t * (c.y2 - c.y1),
  ]
}

export default function HeroCanvas({ className = '' }) {
  const ref = useRef(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let w = 0
    let h = 0
    let curves = []
    let particles = []
    let raf = 0
    let running = false
    let onScreen = true
    let last = performance.now()
    const mouse = { x: -9999, y: -9999, vx: 0, vy: 0, lastMove: 0 }

    function seed() {
      const target = Math.max(90, Math.min(300, Math.floor((w * h) / 6200)))
      const per = Math.floor(target / STRANDS)
      particles = []
      for (let s = 0; s < STRANDS; s += 1) {
        for (let i = 0; i < per; i += 1) {
          particles.push({
            s,
            t: Math.random(),
            off: (Math.random() - 0.5) * 46,
            speed: 0.005 + Math.random() * 0.008, // strand crossings take minutes, not seconds
            r: 0.7 + Math.random() * 1.15,
            a: 0.16 + Math.random() * 0.34,
            wob: 0.4 + Math.random() * 0.9,
            phase: Math.random() * Math.PI * 2,
          })
        }
      }
    }

    function resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      w = canvas.clientWidth
      h = canvas.clientHeight
      if (!w || !h) return
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      curves = Array.from({ length: STRANDS }, (_, i) => strandCurve(i, w, h))
      if (particles.length === 0) seed()
    }

    function draw(now, dt) {
      ctx.clearRect(0, 0, w, h)
      const time = now / 1000
      for (const p of particles) {
        const c = curves[p.s]
        if (!c) continue
        if (dt > 0) {
          p.t += p.speed * dt
          if (p.t > 1.03) p.t -= 1.06
        }
        const [bx, by] = bezier(c, p.t)
        const [tx, ty] = bezierTangent(c, p.t)
        const len = Math.hypot(tx, ty) || 1
        const nx = -ty / len
        const ny = tx / len
        const wobble = Math.sin(time * p.wob + p.phase) * 4
        let x = bx + nx * (p.off + wobble)
        let y = by + ny * (p.off + wobble)
        let alpha = p.a

        // Cursor: nearby particles brighten and lean with its motion.
        const dx = x - mouse.x
        const dy = y - mouse.y
        const d2 = dx * dx + dy * dy
        if (d2 < CURSOR_RADIUS * CURSOR_RADIUS) {
          const d = Math.sqrt(d2) || 1
          const fall = 1 - d / CURSOR_RADIUS
          alpha = Math.min(0.92, alpha * (1 + fall * 1.9))
          const push = fall * 9
          x += (dx / d) * push * 0.4 + mouse.vx * fall * 0.55
          y += (dy / d) * push * 0.4 + mouse.vy * fall * 0.55
        }

        ctx.beginPath()
        ctx.arc(x, y, p.r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${p.s === AUDITOR_STRAND ? LIME : IVORY}, ${alpha.toFixed(3)})`
        ctx.fill()
      }
    }

    function loop(now) {
      if (!running) return
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (onScreen && !document.hidden) draw(now, dt)
      raf = requestAnimationFrame(loop)
    }

    function start() {
      if (running || reduced) return
      running = true
      last = performance.now()
      raf = requestAnimationFrame(loop)
    }

    function stop() {
      running = false
      cancelAnimationFrame(raf)
    }

    function onMouseMove(e) {
      const rect = canvas.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      const now = performance.now()
      const dt = Math.max(1, now - (mouse.lastMove || now)) / 16.7
      if (mouse.lastMove) {
        mouse.vx = mouse.vx * 0.6 + ((x - mouse.x) / dt) * 0.4
        mouse.vy = mouse.vy * 0.6 + ((y - mouse.y) / dt) * 0.4
      }
      mouse.x = x
      mouse.y = y
      mouse.lastMove = now
    }

    function onMouseLeave() {
      mouse.x = -9999
      mouse.y = -9999
      mouse.vx = 0
      mouse.vy = 0
    }

    resize()
    if (reduced) {
      draw(performance.now(), 0) // one still frame, no loop
    } else {
      start()
      window.addEventListener('mousemove', onMouseMove, { passive: true })
      document.documentElement.addEventListener('mouseleave', onMouseLeave)
    }

    const ro = new ResizeObserver(() => {
      resize()
      if (reduced) draw(performance.now(), 0)
    })
    ro.observe(canvas)
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting
    })
    io.observe(canvas)

    return () => {
      stop()
      ro.disconnect()
      io.disconnect()
      window.removeEventListener('mousemove', onMouseMove)
      document.documentElement.removeEventListener('mouseleave', onMouseLeave)
    }
  }, [])

  return <canvas ref={ref} className={className} aria-hidden="true" />
}
