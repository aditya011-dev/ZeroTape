import { useEffect, useRef, useState } from 'react'

// Hero: headline, particle-network canvas, public-notice card that signs
// itself in, hero case line, count-up facts.
//
// The closing "ZERO TAPE." is a STATIC highlight only (the .tape span):
// no animation, no tap-to-cut, no auto-cut — the tape-cut interaction
// was removed in the source build and must not reappear.
const HEADLINE_LINES = [
  'Universities',
  'don’t fail',
  'students',
  'on purpose.',
  'They fail them',
  'with paperwork.',
  'ZeroTape cuts',
]

const NOTICE_STEPS = [
  'Proposed by Mentor',
  'Checked by Auditor',
  'Argued in public',
  'Voted by all six',
  'Agreed + done',
]

const META = [
  { value: 6, label: 'agents at the table' },
  { value: 5, label: 'stages, all public' },
  { value: 'SHA-256', label: 'hash-chained record' },
  { value: 0, label: 'decisions off the record' },
]

const HUB_COLORS = ['#ffd21f', '#ff5c39', '#00a651', '#2f6bff', '#e2482a', '#7b61ff']
const BURST_COLORS = ['#b7e32c', '#2b5ce6', '#d2381c', '#ed8a0a', '#6847dd', '#009444']

export default function Hero({ theme }) {
  const isDark = theme === 'dark'
  const heroRef = useRef(null)
  const canvasRef = useRef(null)
  const titleRef = useRef(null)
  const hashRef = useRef(null)
  const [signed, setSigned] = useState(0)
  const [stampShown, setStampShown] = useState(false)
  const [poppedLine, setPoppedLine] = useState(-1)
  const [counts, setCounts] = useState(META.map((m) => (typeof m.value === 'number' ? 0 : m.value)))

  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  // Headline auto-fit: "Universities" is the widest line — shrink the
  // font until no line clips, whatever font actually loaded.
  useEffect(() => {
    const h1 = titleRef.current
    if (!h1) return undefined
    const fit = () => {
      h1.style.fontSize = ''
      const lines = h1.querySelectorAll('.line')
      let scale = 1
      lines.forEach((line) => {
        const span = line.firstElementChild
        if (!span) return
        const avail = line.clientWidth
        if (!avail) return
        const prevMax = span.style.maxWidth
        span.style.maxWidth = 'none'
        const w = span.scrollWidth
        span.style.maxWidth = prevMax
        if (w > avail) scale = Math.min(scale, avail / w)
      })
      if (scale < 1) {
        const cur = parseFloat(window.getComputedStyle(h1).fontSize)
        h1.style.fontSize = `${(cur * scale * 0.995).toFixed(1)}px`
      }
    }
    fit()
    window.addEventListener('load', fit)
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit)
    let rzT
    const onResize = () => {
      window.clearTimeout(rzT)
      rzT = window.setTimeout(fit, 120)
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('load', fit)
      window.removeEventListener('resize', onResize)
      window.clearTimeout(rzT)
    }
  }, [])

  // Notice signing sequence: ticks land one by one, then the stamp.
  useEffect(() => {
    const timers = []
    NOTICE_STEPS.forEach((_, i) => {
      timers.push(
        window.setTimeout(() => setSigned(i + 1), reduced ? 0 : 500 + i * 340),
      )
    })
    timers.push(
      window.setTimeout(
        () => setStampShown(true),
        reduced ? 0 : 500 + NOTICE_STEPS.length * 340 + 150,
      ),
    )
    return () => timers.forEach((t) => window.clearTimeout(t))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Hero meta numbers count up once (numeric values only).
  useEffect(() => {
    if (reduced) {
      setCounts(META.map((m) => m.value))
      return undefined
    }
    const start = window.setTimeout(() => {
      const t0 = performance.now()
      const dur = 1100
      const tick = (now) => {
        const p = Math.min(1, (now - t0) / dur)
        const eased = 1 - (1 - p) * (1 - p)
        setCounts(META.map((m) => (typeof m.value === 'number' ? Math.round(m.value * eased) : m.value)))
        if (p < 1) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    }, 900)
    return () => window.clearTimeout(start)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Proof-hash scramble: every 6s the hero hash scrambles, then settles
  // back to the real value (set by Proof.jsx once the chain verifies).
  useEffect(() => {
    if (reduced) return undefined
    const hex = 'abcdef0123456789'
    const iv = window.setInterval(() => {
      const el = hashRef.current
      if (!el) return
      const target = el.textContent
      const t0 = Date.now()
      const inner = window.setInterval(() => {
        const p = (Date.now() - t0) / 550
        if (p >= 1) {
          el.textContent = target
          window.clearInterval(inner)
          return
        }
        let out = ''
        for (let i = 0; i < target.length; i++) {
          const c = target[i]
          out += i / target.length < p || c === '…' || c === ' ' ? c : hex[Math.floor(Math.random() * 16)]
        }
        el.textContent = out
      }, 40)
    }, 6000)
    return () => window.clearInterval(iv)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Particle network (six-agent mesh) on the hero canvas.
  useEffect(() => {
    const canvas = canvasRef.current
    const hero = heroRef.current
    if (!canvas || !hero) return undefined
    const ctx = canvas.getContext('2d')
    const DPR = Math.min(window.devicePixelRatio || 1, 1.5)
    let W = 0
    let H = 0
    let nodes = []
    let raf = 0
    let running = false
    const mouse = { x: -9999, y: -9999 }
    const dark = () => document.documentElement.getAttribute('data-theme') === 'dark'

    const seed = () => {
      const count = Math.round(Math.min(90, Math.max(34, W / 16)))
      nodes = []
      for (let i = 0; i < count; i++) {
        nodes.push({
          x: Math.random() * W,
          y: Math.random() * H,
          vx: (Math.random() - 0.5) * 0.35,
          vy: (Math.random() - 0.5) * 0.35,
          r: Math.random() * 1.8 + 0.7,
          hub: i < 6,
        })
      }
    }
    const draw = () => {
      ctx.clearRect(0, 0, W, H)
      const linkDist = 130
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i]
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j]
          const dx = a.x - b.x
          const dy = a.y - b.y
          const d2 = dx * dx + dy * dy
          if (d2 < linkDist * linkDist) {
            const alpha = (1 - Math.sqrt(d2) / linkDist) * 0.28
            ctx.strokeStyle = dark()
              ? `rgba(242,240,231,${alpha})`
              : `rgba(18,18,15,${alpha})`
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(b.x, b.y)
            ctx.stroke()
          }
        }
        const mdx = a.x - mouse.x
        const mdy = a.y - mouse.y
        const md = Math.sqrt(mdx * mdx + mdy * mdy)
        if (md < 170) {
          ctx.strokeStyle = `rgba(12,163,77,${(1 - md / 170) * 0.55})`
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(mouse.x, mouse.y)
          ctx.stroke()
        }
      }
      nodes.forEach((n, k) => {
        ctx.beginPath()
        ctx.arc(n.x, n.y, n.hub ? 4.2 : n.r, 0, Math.PI * 2)
        ctx.fillStyle = n.hub
          ? HUB_COLORS[k % HUB_COLORS.length]
          : dark()
            ? 'rgba(242,240,231,0.5)'
            : 'rgba(18,18,15,0.4)'
        ctx.fill()
        if (n.hub) {
          ctx.beginPath()
          ctx.arc(n.x, n.y, 9, 0, Math.PI * 2)
          ctx.strokeStyle = HUB_COLORS[k % HUB_COLORS.length]
          ctx.globalAlpha = 0.35
          ctx.stroke()
          ctx.globalAlpha = 1
        }
      })
    }
    const step = () => {
      nodes.forEach((n) => {
        n.x += n.vx
        n.y += n.vy
        if (n.x < 0 || n.x > W) n.vx *= -1
        if (n.y < 0 || n.y > H) n.vy *= -1
      })
      draw()
      if (running) raf = requestAnimationFrame(step)
    }
    const start = () => {
      if (!running && !reduced) {
        running = true
        raf = requestAnimationFrame(step)
      }
    }
    const stop = () => {
      running = false
      if (raf) cancelAnimationFrame(raf)
    }
    const resize = () => {
      const r = hero.getBoundingClientRect()
      W = r.width
      H = r.height
      canvas.width = W * DPR
      canvas.height = H * DPR
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0)
      seed()
      if (reduced) draw()
    }
    const onPointerMove = (e) => {
      const r = canvas.getBoundingClientRect()
      mouse.x = e.clientX - r.left
      mouse.y = e.clientY - r.top
      hero.style.setProperty('--mx', `${(mouse.x / Math.max(1, r.width)) * 100}%`)
      hero.style.setProperty('--my', `${(mouse.y / Math.max(1, r.height)) * 100}%`)
    }
    const onPointerLeave = () => {
      mouse.x = -9999
      mouse.y = -9999
    }
    hero.addEventListener('pointermove', onPointerMove)
    hero.addEventListener('pointerleave', onPointerLeave)
    window.__ztHeroDraw = draw // theme toggle redraws the static frame
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) start()
        else stop()
      },
      { threshold: 0.02 },
    )
    io.observe(hero)
    window.addEventListener('resize', resize)
    resize()
    if (reduced) draw()
    return () => {
      stop()
      io.disconnect()
      window.removeEventListener('resize', resize)
      hero.removeEventListener('pointermove', onPointerMove)
      hero.removeEventListener('pointerleave', onPointerLeave)
      if (window.__ztHeroDraw === draw) delete window.__ztHeroDraw
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Redraw the canvas colours when the theme flips.
  useEffect(() => {
    if (window.__ztHeroDraw) window.__ztHeroDraw()
  }, [isDark])

  // Hero click burst (Web Animations API — no GSAP needed).
  const onHeroPointerDown = (e) => {
    if (reduced) return
    if (e.target.closest('a, button')) return
    const hero = heroRef.current
    if (!hero || !hero.animate) return
    const r = hero.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    const ring = document.createElement('span')
    ring.className = 'burst-ring'
    ring.style.left = `${x}px`
    ring.style.top = `${y}px`
    hero.appendChild(ring)
    ring.animate(
      [
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
        { transform: 'translate(-50%,-50%) scale(7)', opacity: 0 },
      ],
      { duration: 700, easing: 'cubic-bezier(0.22,1,0.36,1)' },
    ).onfinish = () => ring.remove()
    for (let i = 0; i < 16; i++) {
      const d = document.createElement('span')
      d.className = 'burst-dot'
      d.style.left = `${x}px`
      d.style.top = `${y}px`
      d.style.background = BURST_COLORS[i % BURST_COLORS.length]
      hero.appendChild(d)
      const ang = (Math.PI * 2 * i) / 16 + Math.random() * 0.5
      const dist = 60 + Math.random() * 120
      d.animate(
        [
          { transform: 'translate(0,0) scale(1)', opacity: 1 },
          {
            transform: `translate(${Math.cos(ang) * dist}px, ${Math.sin(ang) * dist - 24}px) scale(0.2)`,
            opacity: 0,
          },
        ],
        { duration: 650 + Math.random() * 400, easing: 'cubic-bezier(0.22,1,0.36,1)' },
      ).onfinish = () => d.remove()
    }
  }

  const pokeLine = (i) => {
    setPoppedLine(i)
    window.setTimeout(() => setPoppedLine((p) => (p === i ? -1 : p)), 600)
  }

  return (
    <section className="hero" ref={heroRef} onPointerDown={onHeroPointerDown}>
      <canvas id="hero-canvas" aria-hidden="true" ref={canvasRef}></canvas>
      <span className="float-shape s1" aria-hidden="true"></span>
      <span className="float-shape s2" aria-hidden="true"></span>
      <span className="float-shape s3" aria-hidden="true"></span>
      <div className="spin-badge" aria-hidden="true">
        <span className="disc"></span>
        <svg className="ring" viewBox="0 0 120 120">
          <defs>
            <path id="badge-circle" d="M60,60 m-45,0 a45,45 0 1,1 90,0 a45,45 0 1,1 -90,0" />
          </defs>
          <text>
            <textPath href="#badge-circle">Six agents · One table · No back rooms ·&nbsp;</textPath>
          </text>
        </svg>
        <span className="core">✦</span>
      </div>
      <div className="wrap">
        <div className="hero-grid">
          <div>
            <span className="kicker" id="hero-kicker">
              ZeroTape — The Autonomous University OS
            </span>
            <h1
              className="mega"
              id="hero-title"
              ref={titleRef}
              aria-label="Universities don't fail students on purpose. They fail them with paperwork. ZeroTape cuts it to zero tape."
            >
              {HEADLINE_LINES.map((line, i) => (
                <span className="line" key={line}>
                  <span
                    className={poppedLine === i ? 'word-pop' : ''}
                    onClick={() => pokeLine(i)}
                  >
                    {line}
                  </span>
                </span>
              ))}
              <span className="line">
                <span
                  className={poppedLine === HEADLINE_LINES.length ? 'word-pop' : ''}
                  onClick={() => pokeLine(HEADLINE_LINES.length)}
                >
                  it to <span className="tape">zero tape.</span>
                </span>
              </span>
            </h1>
            <p className="hero-sub" id="hero-sub">
              Six AI agents argue every decision out in the open, vote on it, and seal the result.
              <br />
              <strong>No one can quietly rewrite it later.</strong>
            </p>
            <div className="plain-box" role="note" aria-label="ZeroTape in one line">
              <b>In one line</b>
              <p>
                No lost emails, no corridor decisions, no “who approved this?” — every decision is
                argued in public, voted on, and locked into the record with proof.
              </p>
            </div>
            <div className="hero-case" role="note" aria-label="A real case on the record">
              <span className="hc-tag">On the record</span>
              <p>
                <strong>Case 1,205:</strong> 7 extra days for a Data Structures deadline — argued
                in public, voted by all six, sealed forever.
              </p>
              <span className="hc-sealed">Sealed ✓</span>
            </div>
            <div className="hero-ctas" id="hero-ctas">
              <a className="btn btn-green magnetic" href="/app/" target="_blank" rel="noopener">
                Enter the console&nbsp;→
              </a>
              <a className="btn btn-ghost magnetic" href="#negotiation">
                Watch a decision happen&nbsp;↓
              </a>
            </div>
            <div className="hero-meta" aria-label="Facts">
              {META.map((m, i) => (
                <span key={m.label}>
                  <b>{counts[i]}</b> {m.label}
                </span>
              ))}
            </div>
          </div>

          <article className="notice" id="notice-card" aria-label="Sample public notice">
            <div
              className="stamp"
              id="notice-stamp"
              style={{ opacity: stampShown ? 1 : 0 }}
            >
              Agreed
            </div>
            <div className="notice-head">
              <span>Public notice</span>
              <span className="case">Case 1,205</span>
            </div>
            <h2>7 extra days — Data Structures deadline.</h2>
            <ul className="notice-steps" id="notice-steps">
              {NOTICE_STEPS.map((step, i) => (
                <li key={step} className={signed > i ? 'done' : ''}>
                  <span className="tick">
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M2.5 8.5 L6.2 12 L13.5 3.5" />
                    </svg>
                  </span>
                  {step}
                  <span className="signed">Signed</span>
                </li>
              ))}
            </ul>
            <div className="proofbar">
              <span>PROOF CHAIN</span>
              <span>·</span>
              <span>entry 1,204</span>
              <span>·</span>
              <span id="proof-hash" ref={hashRef}>
                a91f…c204
              </span>
              <span>·</span>
              <span className="sealed">sealed</span>
            </div>
          </article>
        </div>

        <div className="scroll-hint" aria-hidden="true">
          <span className="arrow" id="scroll-arrow">
            ↓
          </span>
          <span>Scroll ↓</span>
        </div>
      </div>
    </section>
  )
}
