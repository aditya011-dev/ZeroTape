import { useCallback, useEffect, useRef, useState } from 'react'
import './landing.css'
import { loadMotion, prefersReducedMotion } from './lib/motion'
import TopBar from './components/TopBar'
import Hero from './components/Hero'
import Marquee from './components/Marquee'
import SceneBreak from './components/SceneBreak'
import PlainEnglish from './components/PlainEnglish'
import Machine from './components/Machine'
import Agents from './components/Agents'
import Proof from './components/Proof'
import HardLines from './components/HardLines'
import Faq from './components/Faq'
import ExperienceBand from './components/ExperienceBand'
import { Finale, Footer } from './components/Finale'

// ZeroTape landing redesign — React conversion of the exported static
// page (zerotape-landing-redesign.html, tape-cut removal build v38).
// Plain JS React (no TypeScript), Vite + Tailwind repo. Drop-in folder:
// frontend/src/landing-redesign/ (see README.md for the mapping).
//
// Night (dark) is the default theme when nothing is saved. The
// pre-paint script in frontend/index.html (see README.md) reads the
// saved theme before first paint; this component also sets it on
// mount as a fallback. Theme is saved in localStorage under
// 'zerotape-theme' (values 'dark' / 'light') — the SAME key the
// console login uses — so a Night landing opens a Night login (and
// vice versa). Theme only is persisted; OS colour scheme is never
// consulted.
//
// Motion: GSAP + ScrollTrigger + Lenis are optional enhancements loaded
// via lib/motion.js (dynamic import, try/catch). If they fail to load,
// every section still renders in its final state and all interactive
// features (demo, proof chain, tabs, FAQ, marquees) keep working —
// they are vanilla React. prefers-reduced-motion disables motion.
const SPY_IDS = ['plain', 'negotiation', 'agents', 'proof', 'lines', 'faq']

const THEME_KEY = 'zerotape-theme'

function initialTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    // Private mode / no storage — fall through to the landing default.
  }
  return 'dark' // Night is the default when nothing is saved
}

export default function Landing({ onExperience }) {
  const [theme, setTheme] = useState(initialTheme)
  const [activeId, setActiveId] = useState(null)
  const [scrolled, setScrolled] = useState(false)
  const progressRef = useRef(null)
  const cursorDotRef = useRef(null)
  const cursorRingRef = useRef(null)
  const reduced = prefersReducedMotion()

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'))
  }, [])

  // Theme is the only source of truth: data-theme on <html>.
  // Every change is also written to localStorage under the same
  // 'zerotape-theme' key the console login reads, so the theme
  // carries over from landing to login (and back).
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch {
      // Ignore storage failures; the theme still applies for this session.
    }
  }, [theme])

  // Scroll progress (thin green line) + top-bar shadow state.
  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement
      const max = h.scrollHeight - h.clientHeight
      const p = max > 0 ? (h.scrollTop || document.body.scrollTop) / max : 0
      if (progressRef.current) progressRef.current.style.transform = `scaleX(${p})`
      setScrolled((prev) => {
        const next = (h.scrollTop || document.body.scrollTop) > 8
        return prev === next ? prev : next
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Nav scrollspy: IntersectionObserver band across the middle of the
  // viewport decides which section owns the screen; clicking a link
  // lights it immediately. Scroll-position fallback if no IO.
  useEffect(() => {
    const links = Array.from(document.querySelectorAll('.topnav .navlink[data-spy]'))
    if (!links.length) return undefined
    let current = null
    const setActive = (id) => {
      if (id === current) return
      current = id
      setActiveId(id)
    }
    const onClick = (e) => setActive(e.currentTarget.getAttribute('data-spy'))
    links.forEach((l) => l.addEventListener('click', onClick))
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(
        (entries) => {
          entries.forEach((en) => {
            if (en.isIntersecting) setActive(en.target.id)
          })
        },
        { rootMargin: '-38% 0px -55% 0px', threshold: 0 },
      )
      SPY_IDS.map((id) => document.getElementById(id))
        .filter(Boolean)
        .forEach((s) => io.observe(s))
      return () => {
        io.disconnect()
        links.forEach((l) => l.removeEventListener('click', onClick))
      }
    }
    let ticking = false
    const onScroll = () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(() => {
        ticking = false
        const mid = window.scrollY + window.innerHeight * 0.45
        let id = null
        SPY_IDS.map((i) => document.getElementById(i))
          .filter(Boolean)
          .forEach((s) => {
            if (s.offsetTop <= mid) id = s.id
          })
        setActive(id)
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => {
      window.removeEventListener('scroll', onScroll)
      links.forEach((l) => l.removeEventListener('click', onClick))
    }
  }, [])

  // Scene transitions: sections wipe in once as they enter view.
  useEffect(() => {
    if (reduced) return undefined
    document.documentElement.classList.add('has-scene-js')
    const els = document.querySelectorAll('[data-scene], .scene-break')
    if (!('IntersectionObserver' in window)) {
      els.forEach((e) => e.classList.add('scene-in', 'inview'))
      return undefined
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) {
            en.target.classList.add('scene-in', 'inview')
            io.unobserve(en.target)
          }
        })
      },
      { threshold: 0.12, rootMargin: '0px 0px -8% 0px' },
    )
    els.forEach((e) => io.observe(e))
    return () => {
      io.disconnect()
      document.documentElement.classList.remove('has-scene-js')
    }
  }, [reduced])

  // Custom cursor: instant dot, lagging ring (fine pointer only).
  // Vanilla rAF — no GSAP needed, so it works even if the CDN/npm
  // motion libraries fail. The source gated this on GSAP; the
  // behaviour is identical, the dependency is not.
  useEffect(() => {
    if (reduced) return undefined
    if (!window.matchMedia('(pointer: fine)').matches) return undefined
    const dot = cursorDotRef.current
    const ring = cursorRingRef.current
    if (!dot || !ring) return undefined
    let cx = -100
    let cy = -100
    let rx = -100
    let ry = -100
    let shown = false
    let raf = 0
    const onMove = (e) => {
      cx = e.clientX
      cy = e.clientY
      if (!shown) {
        rx = cx
        ry = cy
        shown = true
        dot.style.opacity = '1'
        ring.style.opacity = '1'
      }
    }
    const onLeave = () => {
      shown = false
      dot.style.opacity = '0'
      ring.style.opacity = '0'
    }
    const loop = () => {
      rx += (cx - rx) * 0.16
      ry += (cy - ry) * 0.16
      dot.style.transform = `translate(${cx - 4}px,${cy - 4}px)`
      const half = ring.classList.contains('big') ? 32 : 19
      ring.style.transform = `translate(${rx - half}px,${ry - half}px)`
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    window.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('pointerleave', onLeave)
    const hoverEls = document.querySelectorAll('a, button, .agent, .scenario-tab, .stage-card')
    const onEnter = () => ring.classList.add('big')
    const onOut = () => ring.classList.remove('big')
    hoverEls.forEach((el) => {
      el.addEventListener('pointerenter', onEnter)
      el.addEventListener('pointerleave', onOut)
    })
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerleave', onLeave)
      hoverEls.forEach((el) => {
        el.removeEventListener('pointerenter', onEnter)
        el.removeEventListener('pointerleave', onOut)
      })
    }
  }, [reduced])

  // GSAP + ScrollTrigger + Lenis (optional): hero intro, section
  // reveals, magnetic buttons, scroll-velocity skew, finale scrub.
  // Everything is guarded — if loadMotion() resolves with nulls, this
  // effect does nothing and the page is already in its final state.
  // NOTE: the source's GSAP pin on #negotiation is intentionally NOT
  // reproduced here — pinning a React-owned section can fight the
  // stage cards (Machine.jsx). The self-playing stage-card loop is
  // gone in the source too (v41): cards rest all-lit, popping only
  // on hover/focus. Flagged in README.md.
  useEffect(() => {
    let lenis = null
    let ctx = null
    let cancelled = false
    loadMotion().then(({ gsap, ScrollTrigger, Lenis }) => {
      if (cancelled || !gsap || !ScrollTrigger) return
      try {
        // beta.43: everything GSAP creates lives in one context,
        // reverted by the cleanup below. Without it, a re-run of
        // this effect (StrictMode's double effect in dev, a
        // remount) recorded the from-tweens' displaced state as
        // their END state — the section headings came to rest 44px
        // low, striking through their ledes, and nothing ever
        // cleared them. (The body below keeps its original
        // indentation inside the context call.)
        ctx = gsap.context(() => {
        if (Lenis) {
          lenis = new Lenis({ duration: 1.15, smoothWheel: true })
          lenis.on('scroll', ScrollTrigger.update)
          gsap.ticker.add((time) => lenis.raf(time * 1000))
          gsap.ticker.lagSmoothing(0)
        }
        // Anchor links through Lenis when present.
        const anchors = document.querySelectorAll('a[href^="#"]')
        const onAnchor = (e) => {
          const a = e.currentTarget
          const id = a.getAttribute('href')
          if (!id || id.length < 2) return
          const target = document.querySelector(id)
          if (!target) return
          e.preventDefault()
          if (lenis) lenis.scrollTo(target, { offset: -70 })
          else target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' })
        }
        anchors.forEach((a) => a.addEventListener('click', onAnchor))

        // Hero intro.
        const intro = gsap.timeline({ defaults: { ease: 'power4.out' } })
        intro
          .from('#hero-kicker', { y: 24, opacity: 0, duration: 0.5 })
          .from('#hero-title .line > span', { yPercent: 115, duration: 0.9, stagger: 0.075, ease: 'power4.out' }, '-=0.2')
          .from('#hero-sub', { y: 26, opacity: 0, duration: 0.6 }, '-=0.25')
          .from('#hero-ctas', { y: 26, opacity: 0, duration: 0.6 }, '-=0.42')
          .from('.hero-meta', { opacity: 0, duration: 0.6 }, '-=0.35')
          .from('#notice-card', { y: 60, opacity: 0, rotate: 1.5, duration: 0.8, ease: 'power3.out' }, '-=0.75')
          .from('.scroll-hint', { opacity: 0, duration: 0.5 }, '-=0.3')
        gsap.to('#scroll-arrow', { y: 7, repeat: -1, yoyo: true, duration: 0.7, ease: 'sine.inOut' })

        // Section headings + generic reveals.
        document.querySelectorAll('.split-words').forEach((h) => {
          gsap.from(h.querySelectorAll('.word'), {
            y: 44,
            opacity: 0,
            filter: 'blur(10px)',
            duration: 0.75,
            stagger: 0.05,
            ease: 'power3.out',
            // beta.43: hand the words back to their natural resting
            // place when the reveal lands — no inline transform may
            // survive it (the stuck-at-44px defect).
            clearProps: 'transform,opacity,filter',
            scrollTrigger: { trigger: h, start: 'top 82%', once: true },
          })
        })
        gsap.utils.toArray('[data-reveal]').forEach((el, i) => {
          gsap.from(el, {
            y: 38,
            opacity: 0,
            duration: 0.85,
            ease: 'power3.out',
            delay: (i % 3) * 0.07,
            clearProps: 'transform,opacity',
            scrollTrigger: { trigger: el, start: 'top 88%', once: true },
          })
        })
        gsap.to('#hero-canvas', {
          yPercent: 14,
          ease: 'none',
          scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true },
        })
        gsap.utils.toArray('.sec-tag, .sec-lede').forEach((el) => {
          gsap.from(el, {
            y: 18,
            opacity: 0,
            duration: 0.6,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            scrollTrigger: { trigger: el, start: 'top 88%', once: true },
          })
        })
        document.querySelectorAll('.agent').forEach((card, i) => {
          gsap.from(card, {
            y: 56,
            opacity: 0,
            duration: 0.65,
            delay: (i % 3) * 0.08,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
            scrollTrigger: { trigger: card, start: 'top 88%' },
          })
        })
        gsap.from('.referee-strip', {
          y: 40,
          opacity: 0,
          duration: 0.6,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.referee-strip', start: 'top 90%' },
        })
        gsap.from('.reveal-row', {
          x: -34,
          opacity: 0,
          duration: 0.55,
          stagger: 0.09,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.lines-list', start: 'top 82%' },
        })
        gsap.fromTo(
          '.finale-type',
          { yPercent: 18, opacity: 0.3 },
          {
            yPercent: 0,
            opacity: 1,
            ease: 'none',
            scrollTrigger: { trigger: '#enter', start: 'top 96%', end: 'top 38%', scrub: true },
          },
        )
        // Stage-card staggered entrance (one-time; clearProps hands
        // back to the resting all-lit .on state — no loop after).
        gsap.from('.stage-card', {
          y: 48,
          opacity: 0,
          duration: 0.7,
          stagger: 0.13,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '#neg-grid', start: 'top 88%', once: true },
        })
        gsap.from('.neg-outcomes .chip-out', {
          y: 24,
          opacity: 0,
          stagger: 0.1,
          duration: 0.5,
          ease: 'power2.out',
          scrollTrigger: { trigger: '#negotiation', start: 'top 40%' },
        })

        // Magnetic buttons (fine pointer only).
        if (window.matchMedia('(pointer: fine)').matches) {
          document.querySelectorAll('.magnetic').forEach((el) => {
            el.addEventListener('pointermove', (e) => {
              const r = el.getBoundingClientRect()
              gsap.to(el, {
                x: (e.clientX - r.left - r.width / 2) * 0.28,
                y: (e.clientY - r.top - r.height / 2) * 0.34,
                duration: 0.3,
                ease: 'power2.out',
              })
            })
            el.addEventListener('pointerleave', () => {
              gsap.to(el, { x: 0, y: 0, duration: 0.55, ease: 'elastic.out(1, 0.4)' })
            })
          })
        }

        // Scroll velocity: skew the grids, speed the marquees.
        const skewEls = document.querySelectorAll(
          '.steps3, .vs-grid, .aud-switch, .agents-grid, .lines-list, .chain',
        )
        if (skewEls.length) {
          const proxy = { skew: 0 }
          const skewSetter = gsap.quickSetter(skewEls, 'skewY', 'deg')
          const clampSkew = gsap.utils.clamp(-5, 5)
          let mt
          ScrollTrigger.create({
            start: 0,
            end: 'max',
            onUpdate: (self) => {
              const v = self.getVelocity()
              const skew = clampSkew(v / -260)
              if (Math.abs(skew) > Math.abs(proxy.skew)) {
                proxy.skew = skew
                gsap.to(proxy, {
                  skew: 0,
                  duration: 0.9,
                  ease: 'power3',
                  overwrite: true,
                  onUpdate: () => skewSetter(proxy.skew),
                })
              }
              const speed = gsap.utils.clamp(1, 6, 1 + Math.abs(v) / 900)
              if (window.__ztSetMqBoost) window.__ztSetMqBoost(speed)
              window.clearTimeout(mt)
              mt = window.setTimeout(() => {
                if (window.__ztSetMqBoost) window.__ztSetMqBoost(1)
              }, 160)
            },
          })
        }
        })
      } catch {
        // Any GSAP failure leaves the static page untouched.
      }
    })
    return () => {
      cancelled = true
      if (ctx) ctx.revert()
      if (lenis) lenis.destroy()
    }
  }, [reduced])

  return (
    <>
      <div id="chain-progress" aria-hidden="true" ref={progressRef}></div>
      <div className="grain" aria-hidden="true"></div>
      <div className="cursor-dot" id="cursor-dot" aria-hidden="true" ref={cursorDotRef}></div>
      <div className="cursor-ring" id="cursor-ring" aria-hidden="true" ref={cursorRingRef}></div>
      <div id="flash" aria-hidden="true"></div>

      <TopBar
        theme={theme}
        onToggleTheme={toggleTheme}
        activeId={activeId}
        scrolled={scrolled}
        onExperience={onExperience}
      />

      <main id="top">
        <Hero theme={theme} />
        <Marquee variant={1} id="marquee-track" />
        <SceneBreak label="01 · Why ZeroTape" />
        <PlainEnglish />
        <SceneBreak label="02 · The Machine" />
        <Machine />
        <SceneBreak label="03 · Meet The Table" />
        <Agents />
        <SceneBreak label="04 · Don’t Trust, Verify" />
        <Proof />
        <SceneBreak label="05 · What We Refuse" />
        <HardLines />
        <SceneBreak label="06 · Straight Answers" />
        <Faq />
        <ExperienceBand onExperience={onExperience} />
        <Marquee variant={2} id="marquee-track-2" />
        <Finale />
      </main>
      <Footer />
    </>
  )
}
