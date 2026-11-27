import { useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { ZTTurn } from './Thread'

// The app shell's shared pieces, in the iOS console's language
// (beta.29): glanceable units, not paragraphs. The status summary is
// one white widget card — three numbers with hairline dividers and a
// slim rounded meter; needs-you is asked as a white card: a coloured
// status line, ONE semibold headline, the tap answers, and the story
// folded behind a tap; a person's own words sit in a quiet card of
// their own. All type is the system stack; numerals are data in the
// same voice, only bigger.

export const TONE_TEXT = {
  rose: 'text-zt-rose',
  amber: 'text-zt-yellow',
  lime: 'text-zt-teal',
  blue: 'text-zt-cyan',
}
export const TONE_FILL = {
  rose: 'bg-zt-rose',
  amber: 'bg-zt-yellow',
  lime: 'bg-zt-teal',
  blue: 'bg-zt-cyan',
}

// A numeral that counts up once when it appears (and glides when its
// value changes). Instant under reduced motion.
export function CountUp({ value }) {
  const [shown, setShown] = useState(0)
  const prev = useRef(0)
  useEffect(() => {
    const to = Number(value) || 0
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      prev.current = to
      setShown(to)
      return undefined
    }
    const from = prev.current
    if (from === to) {
      setShown(to)
      return undefined
    }
    let raf = 0
    const t0 = performance.now()
    const dur = 850
    const step = (t) => {
      const p = Math.min((t - t0) / dur, 1)
      const e = 1 - Math.pow(1 - p, 3)
      setShown(Math.round(from + (to - from) * e))
      if (p < 1) raf = requestAnimationFrame(step)
      else prev.current = to
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value])
  return <>{shown}</>
}

// A slim rounded meter that fills to its value on arrival; the dark
// tick is the limit line where one exists.
export function Meter({ pct, tone = 'lime', tickPct = null, className = '' }) {
  const target = Math.min(100, Math.max(0, Number(pct) || 0))
  const [w, setW] = useState(0)
  useEffect(() => {
    const r = requestAnimationFrame(() => requestAnimationFrame(() => setW(target)))
    return () => cancelAnimationFrame(r)
  }, [target])
  return (
    <div className={`relative h-[5px] rounded-full bg-slate-900 ${className}`} aria-hidden="true">
      <span
        className={`sh-meterfill absolute inset-y-0 left-0 rounded-full ${TONE_FILL[tone] || TONE_FILL.lime}`}
        style={{ width: `${w}%` }}
      />
      {tickPct !== null && tickPct !== undefined && (
        <span
          className="absolute -top-[3px] h-[11px] w-[2px] rounded bg-slate-300"
          style={{ left: `${Math.min(100, Math.max(0, tickPct))}%` }}
        />
      )}
    </div>
  )
}

// The live status summary: one white widget card under the top bar —
// three facts, no sentences. With `inGlass` (beta.29 polish round)
// the same row rides inside a Liquid Glass surface instead: the card
// chrome (fill, border, shadow) comes from the glass, and the row
// carries the concrete width the glass library sizes itself from.
// cells: [{ value, of?, caption, tone, meter?: { pct, tickPct } }]
export function StatusRow({ cells, inGlass = false }) {
  return (
    <div
      className={
        inGlass
          ? 'flex min-w-0 flex-1 px-1 py-[14px]'
          : 'ios-shadow sh-rise flex rounded-[14px] border border-line bg-panel px-1 py-[14px]'
      }
      aria-label="The short picture"
    >
      {cells.map((c, i) => (
        <div
          key={i}
          className={`min-w-0 flex-1 px-[14px] ${i > 0 ? 'border-l border-line' : ''}`}
        >
          <p
            className={`flex items-baseline gap-[3px] text-[26px] font-semibold leading-none tracking-[-0.02em] ${TONE_TEXT[c.tone] || 'text-slate-50'}`}
          >
            <CountUp value={c.value} />
            {c.of !== undefined && (
              <span className="text-[14px] font-medium text-slate-600">/ {c.of}</span>
            )}
          </p>
          <p className="mt-[5px] truncate text-[12px] leading-[1.35] text-slate-500">
            {c.caption}
          </p>
          {c.meter && <Meter pct={c.meter.pct} tone={c.tone} tickPct={c.meter.tickPct} className="mt-2" />}
        </div>
      ))}
    </div>
  )
}

// The story, folded behind a tap — expands in place, in the shell's
// grid-rows motion.
export function StoryFold({ label = 'The story', children }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="mt-[11px] inline-flex items-center gap-1.5 py-0.5 text-[14px] font-medium text-zt-teal transition hover:brightness-110"
      >
        {label}
        <ChevronDown
          size={13}
          className={`transition-transform duration-[250ms] ${open ? 'rotate-180' : ''}`}
        />
      </button>
      <div className={`sh-story ${open ? 'open' : ''}`}>
        <div>
          <div className="space-y-3 pt-3 text-[15px] leading-[1.6] text-slate-200 [&_p]:leading-[1.6]">
            {children}
          </div>
        </div>
      </div>
    </div>
  )
}

// A person's own words, as a quiet quote card: a soft gray fill, the
// caption as a small coloured status word, the words themselves in
// the system voice at reading size.
export function DeanQuote({ caption = "The Dean's words", children }) {
  return (
    <blockquote className="my-1 max-w-[580px] rounded-[12px] bg-panel2 px-4 py-[13px]">
      <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-zt-yellow">
        {caption}
      </p>
      <p className="text-[16.5px] font-medium leading-[1.5] text-slate-100">
        “{children}”
      </p>
    </blockquote>
  )
}

// A needs-you ask, as an iOS card: ZeroTape's name with the rose
// "needs you" tag, ONE semibold headline, the tap answers, and the
// story folded away — the whole ask on one white card.
export function AskTurn({ headline, story = null, storyLabel = 'The story', children }) {
  return (
    <div className="ios-shadow rounded-[14px] border border-line bg-panel px-4 py-4 sm:px-5">
      <ZTTurn tag={{ text: 'Needs you', tone: 'rose' }} bare>
        <p className="max-w-[600px] text-[17px] font-semibold leading-[1.35] tracking-[-0.01em] text-slate-50">
          {headline}
        </p>
        {children}
        {story && <StoryFold label={storyLabel}>{story}</StoryFold>}
      </ZTTurn>
    </div>
  )
}

// The look-alike pair, shown not told: two notebook glyphs and an ≈.
export function PairViz() {
  const doc = (
    <span className="flex h-[54px] w-11 flex-col gap-[5px] rounded-[8px] border border-line bg-panel2 px-2 py-2.5" aria-hidden="true">
      <span className="block h-[3px] rounded bg-slate-700" />
      <span className="block h-[3px] w-[70%] rounded bg-slate-700" />
      <span className="block h-[3px] w-[85%] rounded bg-slate-700" />
    </span>
  )
  return (
    <div className="mt-[13px] flex items-center gap-2.5" aria-hidden="true">
      {doc}
      <span className="text-[15px] font-semibold text-zt-cyan">≈</span>
      {doc}
      <span className="ml-1 text-[12.5px] leading-[1.45] text-slate-500">
        Two notebooks,
        <br />
        side by side.
      </span>
    </div>
  )
}
