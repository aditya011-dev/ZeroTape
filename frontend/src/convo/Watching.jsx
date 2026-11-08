import {
  Activity,
  ArrowRight,
  CalendarX,
  Copy,
  GraduationCap,
  HelpCircle,
  Layers,
  Receipt,
  Scale,
  TrendingDown,
} from 'lucide-react'
import { useNav } from './nav'

// The quiet breadth strip (beta.21): everything ZeroTape watches, in
// words, with a soft live pulse — so the home never reads as "just
// deadlines and failing students". This list describes what the system
// does; it is not data.
const WATCHES = [
  { icon: GraduationCap, label: 'Students failing', line: 'a subject where too many are falling behind' },
  { icon: TrendingDown, label: 'Marks going down', line: 'a student’s marks slipping week after week' },
  { icon: Layers, label: 'Too much work', line: 'too much landing on one student in one week' },
  { icon: CalendarX, label: 'Dates clashing', line: 'tests and deadlines piling onto the same days' },
  { icon: HelpCircle, label: 'Class mistakes', line: 'the question the whole class keeps getting wrong' },
  { icon: Copy, label: 'Copied-looking work', line: 'two pieces of work that look too alike — a person decides' },
  { icon: Scale, label: 'Fairness checks', line: 'every decision is checked for unfair reasons' },
  { icon: Receipt, label: 'Proof receipts', line: 'every decision gets a receipt you can check' },
  { icon: Activity, label: 'System health', line: 'ZeroTape tests its own brain and shows the marks' },
]

export function WatchingStrip() {
  return (
    <section aria-label="What ZeroTape is watching">
      <p className="flex items-center gap-2.5 text-[11.5px] font-semibold uppercase tracking-[0.18em] text-slate-500">
        <span className="cv-pulse-dot h-2 w-2 rounded-full bg-zt-teal" aria-hidden="true" />
        ZeroTape is watching
      </p>
      <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
        {WATCHES.map((w) => {
          const Icon = w.icon
          return (
            <div key={w.label}>
              <p className="flex items-center gap-2 text-[14.5px] font-semibold text-slate-100">
                <Icon size={15} className="shrink-0 text-zt-cyan" />
                {w.label}
              </p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-slate-500">{w.line}</p>
            </div>
          )
        })}
      </div>
    </section>
  )
}

// A section heading inside a sheet — a small-caps kicker over a
// Space Grotesk title, with a hairline (beta.24 typography law:
// titles are product sans; Fraunces is data only). Sections, not
// panels: these are the sheet's chapters.
export function SectionHead({ kicker, title, tone = 'text-zt-teal' }) {
  return (
    <div className="mb-6">
      <p className={`text-[11.5px] font-semibold uppercase tracking-[0.18em] ${tone}`}>{kicker}</p>
      <h2 className="mt-1.5 text-[24px] font-semibold leading-tight tracking-[-0.01em] text-slate-50">
        {title}
      </h2>
      <div className="mt-4 h-px bg-line" aria-hidden="true" />
    </div>
  )
}

// The doors out of the conversation: quiet rows, one per page, each
// with a plain line about what is behind it.
export function PageLinks({ items }) {
  const { go } = useNav()
  return (
    <section aria-label="Pages">
      <SectionHead kicker="Open a page" title="Everything else lives here." />
      <ul className="divide-y divide-line/70">
        {items.map((it) => (
          <li key={it.label}>
            <button
              type="button"
              onClick={() => go(it.route)}
              className="group flex w-full items-baseline gap-3 py-3.5 text-left"
            >
              <span className="text-[16.5px] font-medium text-slate-100 transition group-hover:text-zt-teal">
                {it.label}
              </span>
              <span className="min-w-0 flex-1 text-[13.5px] leading-relaxed text-slate-500">
                {it.line}
              </span>
              <ArrowRight
                size={15}
                className="shrink-0 translate-y-[2px] text-slate-600 transition group-hover:text-zt-teal"
              />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
