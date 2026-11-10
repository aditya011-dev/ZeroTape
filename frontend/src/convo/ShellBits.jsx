import { useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { ZTTurn } from './Thread'

// The app shell's shared pieces (beta.24, from the approved V4 mock):
// glanceable units, not paragraphs. A status row of numbers and
// meters; needs-you asked as one bold headline + tap answers, with
// the story folded behind a tap; the Dean's words as a designed
// quote moment. Fraunces appears here ONLY as data — the big
// numerals. Every title and label is Space Grotesk (the console's
// own font), per the typography law.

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

// A slim meter that fills to its value on arrival; the pale tick is
// the limit line where one exists.
export function Meter({ pct, tone = 'lime', tickPct = null, className = '' }) {
  const target = Math.min(100, Math.max(0, Number(pct) || 0))
  const [w, setW] = useState(0)
  useEffect(() => {
    const r = requestAnimationFrame(() => requestAnimationFrame(() => setW(target)))
    return () => cancelAnimationFrame(r)
  }, [target])
  return (
    <div className={`relative h-[6px] bg-[#E7E5E0] ${className}`} aria-hidden="true">
      <span
        className={`sh-meterfill absolute inset-y-0 left-0 ${TONE_FILL[tone] || TONE_FILL.lime}`}
        style={{ width: `${w}%` }}
      />
      {tickPct !== null && tickPct !== undefined && (
        <span
          className="absolute -top-[3px] h-3 w-[2px] bg-paper"
          style={{ left: `${Math.min(100, Math.max(0, tickPct))}%` }}
        />
      )}
    </div>
  )
}

// The live status row under the top bar: three facts, no sentences.
// cells: [{ value, of?, caption, tone, meter?: { pct, tickPct } }]
export function StatusRow({ cells }) {
  return (
    <div className="sh-rise border-b-2 border-line bg-[linear-gradient(90deg,rgba(220,38,38,0.05),rgba(217,119,6,0.045)_52%,rgba(22,163,74,0.05))]">
      <div className="mx-auto flex w-full max-w-[788px] px-4 sm:px-6">
        {cells.map((c, i) => (
          <div
            key={i}
            className={`min-w-0 flex-1 py-[13px] pr-[18px] ${i > 0 ? 'border-l border-line pl-[18px]' : ''}`}
          >
            <p
              className={`flex items-baseline gap-[5px] font-display text-[31px] font-medium leading-none ${TONE_TEXT[c.tone] || 'text-slate-100'}`}
            >
              <CountUp value={c.value} />
              {c.of !== undefined && <span className="text-[15px] text-slate-500">/ {c.of}</span>}
            </p>
            <p className="mt-1.5 truncate text-[10.5px] font-medium uppercase tracking-[0.15em] text-slate-500">
              {c.caption}
            </p>
            {c.meter && <Meter pct={c.meter.pct} tone={c.tone} tickPct={c.meter.tickPct} className="mt-2.5 max-w-[190px]" />}
          </div>
        ))}
      </div>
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
        className="mt-[11px] inline-flex items-center gap-1.5 py-0.5 text-[13.5px] font-medium text-slate-500 transition hover:text-slate-100"
      >
        {label}
        <ChevronDown
          size={13}
          className={`transition-transform duration-[250ms] ${open ? 'rotate-180' : ''}`}
        />
      </button>
      <div className={`sh-story ${open ? 'open' : ''}`}>
        <div>
          <div className="space-y-3 pt-3 text-[15px] leading-[1.6] text-slate-300 [&_p]:leading-[1.6]">
            {children}
          </div>
        </div>
      </div>
    </div>
  )
}

// A person's own words, as a designed quote moment (Direction C): a
// paper card with a hard border and offset shadow, the caption as a
// filled notice-yellow chip, the words big in Outfit — content, not
// chrome.
export function DeanQuote({ caption = "The Dean's words", children }) {
  return (
    <blockquote className="my-1 max-w-[580px] border-2 border-line bg-panel px-[18px] py-[15px] shadow-[5px_5px_0_#0A0A0A]">
      <p className="mb-2.5 inline-block border-2 border-line bg-[#FACC15] px-2 py-[3px] text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#0A0A0A]">
        {caption}
      </p>
      <p className="font-display text-[20px] font-semibold leading-[1.45] text-slate-100">
        “{children}”
      </p>
    </blockquote>
  )
}

// A needs-you ask in the shell's shape: ZeroTape's name with the rose
// tag, ONE bold headline, the tap answers, and the story folded away.
export function AskTurn({ headline, story = null, storyLabel = 'The story', children }) {
  return (
    <ZTTurn tag={{ text: 'Needs you', tone: 'rose' }}>
      <p className="max-w-[600px] text-[17px] font-semibold leading-[1.45] text-slate-50">
        {headline}
      </p>
      {children}
      {story && <StoryFold label={storyLabel}>{story}</StoryFold>}
    </ZTTurn>
  )
}

// The look-alike pair, shown not told: two notebook glyphs and an ≈.
export function PairViz() {
  const doc = (
    <span className="flex h-[54px] w-11 flex-col gap-[5px] border-2 border-line bg-panel px-2 py-2.5 shadow-[3px_3px_0_#0A0A0A]" aria-hidden="true">
      <span className="block h-[3px] bg-[#C9C5BB]" />
      <span className="block h-[3px] w-[70%] bg-[#C9C5BB]" />
      <span className="block h-[3px] w-[85%] bg-[#C9C5BB]" />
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
