import { useEffect, useRef } from 'react'

// Marquee band, JS-driven (requestAnimationFrame with delta time).
// The source page's CSS-only bands could stall, so the ticker owns the
// transform and never pauses on hover. The CSS keyframes stay in
// landing.css purely as the no-JS fallback. Decorative (aria-hidden);
// per the source it keeps moving even under prefers-reduced-motion.
// window.__ztSetMqBoost (set by Landing's scroll-velocity handler)
// speeds the bands up while scrolling fast, back to 1x at rest.
const BAND_1 = [
  'Proposed',
  'Objected',
  'Countered',
  'Voting',
  'Committed',
  'Sealed forever',
  'No back rooms',
  'Argued in public',
]

// Second (reverse, outline) band. The source's first item here used
// tape-cut wording — removed per the conversion brief (no such wording
// anywhere in the React files); "Zero tape" keeps the rhythm and
// matches the hero headline.
const BAND_2 = ['Zero tape', 'No back rooms', 'Sealed forever', 'Argued in public', 'On the record']

function BandContent({ words, firstFill }) {
  return (
    <>
      {words.map((word, i) => (
        <span key={i}>
          <b className={`mw${firstFill && i === 1 ? ' fill' : word === 'Committed' ? ' alt' : ''}`}>
            {word}
          </b>{' '}
          <i className="sep">✦</i>{' '}
        </span>
      ))}
      &nbsp;
    </>
  )
}

export default function Marquee({ variant = 1, id }) {
  const trackRef = useRef(null)
  const dir = variant === 2 ? 1 : -1
  const dur = variant === 2 ? 20000 : 22000

  useEffect(() => {
    const el = trackRef.current
    if (!el) return
    let half = 0
    let x = 0
    let boost = 1
    window.__ztSetMqBoost = (m) => {
      boost = Math.max(1, Math.min(6, m || 1))
    }
    const measure = () => {
      const nextHalf = el.scrollWidth / 2
      if (nextHalf > 0) {
        const ratio = half ? nextHalf / half : 0
        half = nextHalf
        x = ratio ? x * ratio : dir === 1 ? -half : 0
      }
    }
    measure()
    if (dir === 1 && half) x = -half
    el.style.animation = 'none' // ticker owns the transform from here on
    el.style.transform = `translate3d(${x}px, 0, 0)`
    let last = null
    let raf = 0
    const frame = (ts) => {
      if (last === null) last = ts
      const dt = Math.min(50, ts - last) // clamp tab-switch jumps
      last = ts
      if (!half) {
        measure()
      } else {
        x += dir * (half / dur) * dt * boost
        if (dir < 0) {
          if (x <= -half) x += half
        } else if (x >= 0) {
          x -= half
        }
        el.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    const onLoad = () => measure()
    window.addEventListener('load', onLoad)
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure)
    let rzT
    const onResize = () => {
      window.clearTimeout(rzT)
      rzT = window.setTimeout(measure, 150)
    }
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('load', onLoad)
      window.removeEventListener('resize', onResize)
      window.clearTimeout(rzT)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const words = variant === 2 ? BAND_2 : BAND_1
  return (
    <div className={`marquee${variant === 2 ? ' marquee-2' : ''}`} aria-hidden="true">
      <div className="marquee-track" id={id} ref={trackRef}>
        <span>
          <BandContent words={words} firstFill={variant === 2} />
        </span>
        <span>
          <BandContent words={words} firstFill={variant === 2} />
        </span>
      </div>
    </div>
  )
}
