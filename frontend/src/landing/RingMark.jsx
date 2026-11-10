// The ZeroTape mark — the final "Slide" geometry, taken verbatim from
// the official vector asset (~/workspace/zerotape-design/identity/final/
// logo.svg): a ring of segments with ONE accent segment sitting
// slightly proud at the upper right.
//
// Colours (Direction C, owner's verdict 2026-11-09): ink arcs with a
// signature-green segment on the website and in the app. Inside the
// Experience the accent segment goes gold, to belong to that world
// (accent="gold").
//
// Motion (owner's order, 2026-11-08): there is NO orbiting triangle
// any more — not here, not anywhere. Where the mark is alive, the
// RING ITSELF rotates slowly (one lap ≈ 32 s, linear, via the
// .zt-ring-spin class in index.css). Under prefers-reduced-motion the
// ring simply rests. Pass spin={false} for a still mark (print-like
// contexts, dense lists).

export const RING_ACCENTS = {
  green: '#16A34A',
  gold: '#B8860B',
}

// Official segment paths (viewBox 0 0 240 240, centre 120/120,
// outer radius 101, inner radius 63).
const SEGMENTS = [
  {
    fill: '#0A0A0A',
    d: 'M 117.53 220.97 A 101.0 101.0 0 0 1 21.34 98.40 Q 22.79 92.58 28.43 94.62 L 53.03 103.52 Q 58.68 105.56 57.58 111.46 A 63.0 63.0 0 0 0 113.46 182.66 Q 119.45 183.00 120.09 188.96 L 122.88 214.97 Q 123.52 220.94 117.53 220.97 Z',
  },
  {
    fill: '#0A0A0A',
    d: 'M 27.84 78.67 A 101.0 101.0 0 0 1 154.29 25.00 Q 159.87 27.20 157.11 32.53 L 145.08 55.76 Q 142.32 61.09 136.62 59.23 A 63.0 63.0 0 0 0 64.74 89.74 Q 62.12 95.13 56.37 93.41 L 31.30 85.93 Q 25.55 84.22 27.84 78.67 Z',
  },
  {
    fill: 'ACCENT',
    transform: 'translate(0.33 -0.37) rotate(1.5 174.33 58.59)',
    d: 'M 170.28 32.40 A 101.0 101.0 0 0 1 200.82 59.42 Q 205.89 66.85 198.52 72.02 L 182.06 83.57 Q 174.70 88.74 169.69 81.27 A 63.0 63.0 0 0 0 152.39 65.96 Q 144.36 61.90 148.60 53.96 L 158.05 36.22 Q 162.28 28.28 170.28 32.40 Z',
  },
  {
    fill: '#0A0A0A',
    d: 'M 210.11 74.39 A 101.0 101.0 0 0 1 135.20 219.85 Q 129.24 220.58 129.12 214.58 L 128.61 188.42 Q 128.50 182.42 134.39 181.33 A 63.0 63.0 0 0 0 178.29 96.10 Q 175.75 90.67 180.71 87.28 L 202.30 72.51 Q 207.25 69.12 210.11 74.39 Z',
  },
]

export default function RingMark({ size = 320, spin = false, className = '', accent = 'green' }) {
  const accentFill = RING_ACCENTS[accent] || RING_ACCENTS.green
  return (
    <svg
      viewBox="0 0 240 240"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label="ZeroTape logo — a ring of ink segments, one of them coloured"
    >
      <g className={spin ? 'zt-ring-spin' : undefined}>
        {SEGMENTS.map((s) => (
          <path
            key={s.d.slice(0, 24)}
            d={s.d}
            fill={s.fill === 'ACCENT' ? accentFill : s.fill}
            transform={s.transform}
          />
        ))}
      </g>
    </svg>
  )
}
