import { useEffect, useRef } from 'react'

// The ZeroTape mark — the final "Slide" geometry, taken verbatim from
// the official vector asset (~/workspace/zerotape-design/identity/final/
// logo.svg, pixel-measured from the approved render): a ring of
// warm-paper segments with ONE lime segment sitting slightly proud at
// the upper right. On the website the owner asked for a small RED
// TRIANGLE that keeps travelling around the ring — that orbit lives
// here (red accent, beta.13: #FF4030 with a matching glow). The
// triangle rides a circle just outside the ring, tip pointing
// along its direction of travel, one lap every ~8 seconds.
//
// Motion care: pauses while the tab is hidden or the mark is off-screen,
// and under prefers-reduced-motion the triangle simply rests at the
// upper right (beside the lime segment) with no loop at all.

// Official segment paths (viewBox 0 0 240 240, centre 120/120,
// outer radius 101, inner radius 63).
const SEGMENTS = [
  {
    fill: '#F4F1E6',
    d: 'M 117.53 220.97 A 101.0 101.0 0 0 1 21.34 98.40 Q 22.79 92.58 28.43 94.62 L 53.03 103.52 Q 58.68 105.56 57.58 111.46 A 63.0 63.0 0 0 0 113.46 182.66 Q 119.45 183.00 120.09 188.96 L 122.88 214.97 Q 123.52 220.94 117.53 220.97 Z',
  },
  {
    fill: '#F4F1E6',
    d: 'M 27.84 78.67 A 101.0 101.0 0 0 1 154.29 25.00 Q 159.87 27.20 157.11 32.53 L 145.08 55.76 Q 142.32 61.09 136.62 59.23 A 63.0 63.0 0 0 0 64.74 89.74 Q 62.12 95.13 56.37 93.41 L 31.30 85.93 Q 25.55 84.22 27.84 78.67 Z',
  },
  {
    fill: '#BFFF3C',
    transform: 'translate(0.33 -0.37) rotate(1.5 174.33 58.59)',
    d: 'M 170.28 32.40 A 101.0 101.0 0 0 1 200.82 59.42 Q 205.89 66.85 198.52 72.02 L 182.06 83.57 Q 174.70 88.74 169.69 81.27 A 63.0 63.0 0 0 0 152.39 65.96 Q 144.36 61.90 148.60 53.96 L 158.05 36.22 Q 162.28 28.28 170.28 32.40 Z',
  },
  {
    fill: '#F4F1E6',
    d: 'M 210.11 74.39 A 101.0 101.0 0 0 1 135.20 219.85 Q 129.24 220.58 129.12 214.58 L 128.61 188.42 Q 128.50 182.42 134.39 181.33 A 63.0 63.0 0 0 0 178.29 96.10 Q 175.75 90.67 180.71 87.28 L 202.30 72.51 Q 207.25 69.12 210.11 74.39 Z',
  },
]

const CX = 120
const CY = 120
const R_ORBIT = 116 // just outside the ring's outer radius (101)
const LAP_MS = 8000
const REST_ANGLE = 322 // upper right, beside the lime segment

function polar(r, deg) {
  const a = (deg * Math.PI) / 180
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)]
}

function triangleTransform(deg) {
  const [x, y] = polar(R_ORBIT, deg)
  return `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${(deg + 90).toFixed(2)})`
}

export default function RingMark({ size = 320, orbit = true, className = '' }) {
  const triRef = useRef(null)
  const svgRef = useRef(null)

  useEffect(() => {
    const tri = triRef.current
    const svg = svgRef.current
    if (!tri || !svg) return undefined
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!orbit || reduced) {
      tri.setAttribute('transform', triangleTransform(REST_ANGLE))
      return undefined
    }
    let raf = 0
    let angle = REST_ANGLE
    let last = performance.now()
    let onScreen = true
    const tick = (now) => {
      const dt = now - last
      last = now
      if (onScreen && !document.hidden) {
        angle = (angle + (dt / LAP_MS) * 360) % 360
        tri.setAttribute('transform', triangleTransform(angle))
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting
      last = performance.now()
    })
    io.observe(svg)
    return () => {
      cancelAnimationFrame(raf)
      io.disconnect()
    }
  }, [orbit])

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 240 240"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label="ZeroTape logo — a ring of segments, one of them lime"
    >
      {SEGMENTS.map((s) => (
        <path key={s.d.slice(0, 24)} d={s.d} fill={s.fill} transform={s.transform} />
      ))}
      {orbit && (
        <g
          ref={triRef}
          transform={triangleTransform(REST_ANGLE)}
          style={{ filter: 'drop-shadow(0 0 4.5px rgba(255,64,48,0.85))' }}
        >
          <polygon points="7.2,0 -4.8,-4.6 -4.8,4.6" fill="#FF4030" />
        </g>
      )}
    </svg>
  )
}
