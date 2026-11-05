import { useEffect, useRef } from 'react'

// A portrait made of particles — the same language as the Experience's
// brain. The person's photo is sampled on a fine grid and every sample
// becomes one point of light in the photo's own colours, with only a
// whisper of the site's palette (ivory highlights, a breath of lime in
// the brightest spots) blended in, so the face stays recognisably
// itself. Move a pointer across it and the particles clear away from
// your hand, then spring home; leave it alone and it shimmers, gently.
//
// If the photo file isn't there yet, the same engine draws the person's
// initials as a particle monogram instead — so the card looks finished
// today, and a real photo dropped at the same path later simply
// becomes them, no code change needed.
//
// With `mono`, the photo renders in true black-and-white: brightness
// comes only from pixel luminance and every particle is a pure grey —
// no palette tint at all. The four people portraits use it (their
// photos are B&W cut-outs on black).
//
// Care, same as the hero canvas: DPR-aware (capped), ~4k particles,
// pauses off-screen and when the tab hides, and renders one still
// frame under prefers-reduced-motion.

const REDUCED =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

const IVORY = [244, 241, 230]
const LIME = [191, 255, 60]
const DEEP = [38, 56, 26] // deep green-ink for the darkest samples
const TARGET = 4200 // particle budget per portrait

function samplePhoto(img, cols, rows, mono = false) {
  // Cover-crop the photo to the canvas's aspect, then average each
  // grid cell. Faces sit a touch above centre, so the crop leans up.
  const aspect = cols / rows
  const iw = img.naturalWidth || img.width
  const ih = img.naturalHeight || img.height
  const srcAspect = iw / ih
  let sw = iw
  let sh = ih
  let sx = 0
  let sy = 0
  if (srcAspect > aspect) {
    sw = ih * aspect
    sx = (iw - sw) / 2
  } else {
    sh = iw / aspect
    sy = Math.max(0, (ih - sh) * 0.38)
  }
  // Sampling resolution grows with the grid so finer grids (the `target`
  // prop on the big developer portraits) get real detail, not upscaling.
  const S = Math.round(Math.max(176, Math.min(352, cols * 2.75)))
  const off = document.createElement('canvas')
  off.width = Math.round(S * aspect)
  off.height = S
  const octx = off.getContext('2d', { willReadFrequently: true })
  octx.drawImage(img, sx, sy, sw, sh, 0, 0, off.width, off.height)
  const data = octx.getImageData(0, 0, off.width, off.height).data
  const cellW = off.width / cols
  const cellH = off.height / rows
  const out = []
  for (let gy = 0; gy < rows; gy += 1) {
    for (let gx = 0; gx < cols; gx += 1) {
      let r = 0
      let g = 0
      let b = 0
      let n = 0
      const x0 = Math.floor(gx * cellW)
      const x1 = Math.max(x0 + 1, Math.floor((gx + 1) * cellW))
      const y0 = Math.floor(gy * cellH)
      const y1 = Math.max(y0 + 1, Math.floor((gy + 1) * cellH))
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          const i = (y * off.width + x) * 4
          r += data[i]
          g += data[i + 1]
          b += data[i + 2]
          n += 1
        }
      }
      r /= n
      g /= n
      b /= n
      const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
      if (mono) {
        // True monochrome: the grey IS the luminance, nothing else.
        r = g = b = lum * 255
      } else {
        // A whisper of the palette: brightest samples lean ivory (a few
        // toward lime), the deepest shadows lean green-ink. The photo's
        // own colours always lead.
        const hi = Math.max(0, (lum - 0.6) / 0.4)
        const lo = Math.max(0, (0.2 - lum) / 0.2)
        r += (IVORY[0] - r) * 0.13 * hi + (DEEP[0] - r) * 0.16 * lo
        g += (IVORY[1] - g) * 0.13 * hi + (DEEP[1] - g) * 0.16 * lo
        b += (IVORY[2] - b) * 0.13 * hi + (DEEP[2] - b) * 0.16 * lo
        if (lum > 0.86) {
          const k = 0.1 * ((lum - 0.86) / 0.14)
          r += (LIME[0] - r) * k
          g += (LIME[1] - g) * k
          b += (LIME[2] - b) * k
        }
      }
      out.push({
        nx: (gx + 0.5) / cols,
        ny: (gy + 0.5) / rows,
        r: Math.round(r),
        g: Math.round(g),
        b: Math.round(b),
        lum,
        a: 1,
      })
    }
  }
  return out
}

function sampleMonogram(initials, accent, cols, rows) {
  const W = cols * 5
  const H = rows * 5
  const off = document.createElement('canvas')
  off.width = W
  off.height = H
  const octx = off.getContext('2d', { willReadFrequently: true })
  octx.clearRect(0, 0, W, H)
  octx.fillStyle = '#fff'
  octx.textAlign = 'center'
  octx.textBaseline = 'middle'
  const px = Math.min(H * 0.58, (W * 0.86) / Math.max(1, initials.length * 0.62))
  octx.font = `600 ${px}px Fraunces, Georgia, serif`
  octx.fillText(initials, W / 2, H / 2 + H * 0.03)
  const data = octx.getImageData(0, 0, W, H).data
  const cellW = W / cols
  const cellH = H / rows
  const out = []
  let seed = 7
  const rnd = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let gy = 0; gy < rows; gy += 1) {
    for (let gx = 0; gx < cols; gx += 1) {
      let aSum = 0
      let n = 0
      const x0 = Math.floor(gx * cellW)
      const x1 = Math.max(x0 + 1, Math.floor((gx + 1) * cellW))
      const y0 = Math.floor(gy * cellH)
      const y1 = Math.max(y0 + 1, Math.floor((gy + 1) * cellH))
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          aSum += data[(y * W + x) * 4 + 3]
          n += 1
        }
      }
      const cover = aSum / (n * 255)
      if (cover < 0.16) continue
      // Ivory letters; lime washes in from the bottom by `accent`, and
      // a scattered few particles burn brighter, like the brain's cores.
      const ny = (gy + 0.5) / rows
      let k = accent * Math.max(0, (ny - 0.35) / 0.65) * 0.55
      if (rnd() < 0.1) k = Math.min(1, k + 0.45)
      out.push({
        nx: (gx + 0.5) / cols,
        ny,
        r: Math.round(IVORY[0] + (LIME[0] - IVORY[0]) * k),
        g: Math.round(IVORY[1] + (LIME[1] - IVORY[1]) * k),
        b: Math.round(IVORY[2] + (LIME[2] - IVORY[2]) * k),
        lum: 0.45 + cover * 0.5,
        a: 0.35 + cover * 0.65,
      })
    }
  }
  return out
}

export default function ParticlePortrait({
  src,
  initials = '',
  accent = 0.4,
  mono = false,
  target = TARGET,
  className = '',
  label = '',
}) {
  const ref = useRef(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    let dead = false
    let raf = 0
    let running = false
    let onScreen = true
    let w = 0
    let h = 0
    let particles = []
    let cols = 0
    let rows = 0
    let sampler = null // (cols, rows) => particle defs
    let fontsReady = false
    const pointer = { x: -9999, y: -9999, on: false, burst: 0 }

    function gridFor() {
      const aspect = w / h || 1
      const c = Math.max(30, Math.round(Math.sqrt(target * aspect)))
      const r = Math.max(24, Math.round(target / c))
      return [c, r]
    }

    function build() {
      if (!sampler || !w || !h) return
      const [c, r] = gridFor()
      cols = c
      rows = r
      const defs = sampler(c, r)
      particles = defs.map((d, i) => ({
        ...d,
        x: d.nx * w,
        y: d.ny * h,
        vx: 0,
        vy: 0,
        phase: (i * 2.399963) % (Math.PI * 2), // golden-angle phases
        rad: 0,
      }))
      sizeParticles()
    }

    function sizeParticles() {
      if (!w || !cols) return
      const cell = w / cols
      for (const p of particles) {
        p.rad = Math.max(0.55, cell * (0.3 + p.lum * 0.34))
      }
    }

    function resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const nw = canvas.clientWidth
      const nh = canvas.clientHeight
      if (!nw || !nh) return
      const aspectChanged =
        w > 0 && Math.abs(nw / nh - w / h) > 0.02
      w = nw
      h = nh
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (!particles.length || aspectChanged) build()
      else {
        for (const p of particles) {
          p.x = p.nx * w
          p.y = p.ny * h
        }
        sizeParticles()
      }
      if (REDUCED) draw(performance.now())
    }

    function draw(now) {
      ctx.clearRect(0, 0, w, h)
      const time = now / 1000
      // Hover clearing stays a SMALL local hole (~1/6 of the card
      // wide) — owner verdict 2026-11-05: the old 0.24 radius ate
      // half the face. Force is bumped a touch so the small circle
      // still clears crisply inside its tighter radius.
      const repelR = Math.max(24, w * 0.085) * (1 + pointer.burst * 0.8)
      const repelF = 19 + pointer.burst * 30
      pointer.burst *= 0.9
      for (const p of particles) {
        const hx = p.nx * w + Math.sin(time * 0.85 + p.phase) * 0.7
        const hy = p.ny * h + Math.cos(time * 0.7 + p.phase * 1.31) * 0.7
        let ax = (hx - p.x) * 0.075
        let ay = (hy - p.y) * 0.075
        if (pointer.on) {
          const dx = p.x - pointer.x
          const dy = p.y - pointer.y
          const d2 = dx * dx + dy * dy
          if (d2 < repelR * repelR && d2 > 0.01) {
            const d = Math.sqrt(d2)
            const fall = 1 - d / repelR
            const f = fall * fall * repelF
            ax += (dx / d) * f
            ay += (dy / d) * f
          }
        }
        p.vx = (p.vx + ax) * 0.84
        p.vy = (p.vy + ay) * 0.84
        p.x += p.vx
        p.y += p.vy
        const speed = Math.min(1, (Math.abs(p.vx) + Math.abs(p.vy)) / 9)
        const alpha = p.a * (0.82 + speed * 0.3)
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.rad * (1 + speed * 0.25), 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${p.r}, ${p.g}, ${p.b}, ${alpha.toFixed(3)})`
        ctx.fill()
      }
    }

    function loop(now) {
      if (!running) return
      if (onScreen && !document.hidden) draw(now)
      raf = requestAnimationFrame(loop)
    }

    function start() {
      if (running || REDUCED || !particles.length) return
      running = true
      raf = requestAnimationFrame(loop)
    }

    function stop() {
      running = false
      cancelAnimationFrame(raf)
    }

    function toLocal(e) {
      const rect = canvas.getBoundingClientRect()
      pointer.x = e.clientX - rect.left
      pointer.y = e.clientY - rect.top
    }

    function onMove(e) {
      toLocal(e)
      pointer.on = true
    }
    function onDown(e) {
      toLocal(e)
      pointer.on = true
      pointer.burst = 1
    }
    function onLeave() {
      pointer.on = false
      pointer.x = -9999
      pointer.y = -9999
    }

    // Decide the source: photo if it loads, monogram if it doesn't.
    const img = new Image()
    img.onload = () => {
      if (dead) return
      sampler = (c, r) => samplePhoto(img, c, r, mono)
      particles = []
      resize()
      start()
    }
    img.onerror = () => {
      if (dead) return
      sampler = (c, r) => sampleMonogram(initials, accent, c, r)
      particles = []
      resize()
      start()
      // Once Fraunces arrives, redraw the letters in the real voice.
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => {
          if (dead || fontsReady) return
          fontsReady = true
          particles = []
          resize()
          if (REDUCED) draw(performance.now())
        })
      }
    }
    img.src = src

    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting
    })
    io.observe(canvas)
    if (!REDUCED) {
      canvas.addEventListener('pointermove', onMove, { passive: true })
      canvas.addEventListener('pointerdown', onDown, { passive: true })
      canvas.addEventListener('pointerleave', onLeave)
    }

    return () => {
      dead = true
      stop()
      ro.disconnect()
      io.disconnect()
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointerleave', onLeave)
    }
  }, [src, initials, accent, mono, target])

  return (
    <canvas
      ref={ref}
      className={className}
      style={{ touchAction: 'pan-y' }}
      role="img"
      aria-label={label}
    />
  )
}
