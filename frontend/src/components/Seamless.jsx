import { useState } from 'react'
import {
  Activity,
  CalendarX,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  GraduationCap,
  HelpCircle,
  Layers,
  Receipt,
  Scale,
  ShieldCheck,
  TrendingDown,
} from 'lucide-react'
import { useApi } from '../hooks'
import { PanelState, fmtTs } from './ui'
import { kindWord } from '../plain'

// Seamless building blocks for the real-user views: one plain status line,
// a plain "what is happening" feed, a strip that shows the full breadth of
// what ZeroTape watches, and a plain list of everything it can do. The aim
// is that a person understands the whole page in one look — all of the
// detail and clutter stays in the developer view.

// One big line that answers "is everything fine, and does anything need
// me?" Open incidents come from the real /incidents list. While loading,
// or if the list cannot be reached, this renders nothing at all so the
// line never blocks the page.
export function StatusLine({ needs = 0 }) {
  const { data, error, loading } = useApi('/incidents')
  if (loading || error) return null
  const items = Array.isArray(data) ? data : data?.incidents || data?.items || []
  const open = items.filter((i) => i.status !== 'resolved')
  const firstOpen = open[0]

  const lines = []
  if (needs > 0) {
    lines.push(
      <p key="needs" className="text-2xl font-semibold leading-snug text-zt-rose">
        {needs} thing{needs === 1 ? '' : 's'} need{needs === 1 ? 's' : ''} you.
      </p>,
    )
  } else if (!firstOpen) {
    lines.push(
      <p key="ok" className="flex items-center gap-2.5 text-2xl font-semibold leading-snug text-zt-teal">
        <CheckCircle2 size={26} className="shrink-0" />
        Everything is on track.
      </p>,
    )
  }
  if (firstOpen) {
    const message = String(firstOpen.message || 'something is wrong')
    lines.push(
      <p key="incident" className="text-2xl font-semibold leading-snug text-zt-rose">
        There is a system problem: {message.charAt(0).toUpperCase() + message.slice(1)}
      </p>,
    )
  }
  if (lines.length === 0) return null
  return <div className="space-y-2">{lines}</div>
}

const KIND_TONES = {
  commit: 'border-zt-teal/40 bg-zt-teal/10 text-zt-teal',
  reject: 'border-zt-rose/40 bg-zt-rose/10 text-zt-rose',
  escalate: 'border-zt-rose/40 bg-zt-rose/10 text-zt-rose',
  incident: 'border-zt-rose/40 bg-zt-rose/10 text-zt-rose',
  proposal: 'border-zt-cyan/40 bg-zt-cyan/10 text-zt-cyan',
  objection: 'border-zt-yellow/40 bg-zt-yellow/10 text-zt-yellow',
  counter: 'border-zt-yellow/40 bg-zt-yellow/10 text-zt-yellow',
  vote: 'border-zt-yellow/40 bg-zt-yellow/10 text-zt-yellow',
}

// The newest things that happened, in plain words. The backend sends the
// recent list oldest first, so it is turned around here and cut to the
// limit. Each row is the kind as a small coloured chip, the sentence
// itself, then who did it and when, small and quiet.
export function WhatsHappening({ limit = 6 }) {
  const { data, error, loading, refresh } = useApi('/telemetry/recent?limit=40')
  const items = Array.isArray(data) ? data : data?.items || data?.events || []
  const shown = [...items].reverse().slice(0, limit)

  return (
    <div>
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && shown.length === 0}
        emptyText="Nothing has happened yet."
        onRetry={refresh}
      />
      {shown.length > 0 && (
        <ul className="divide-y divide-line">
          {shown.map((item, i) => (
            <li key={item.id || `${item.ts || ''}-${i}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2.5 first:pt-0 last:pb-0">
              <span
                className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                  KIND_TONES[item.kind] || 'border-line bg-panel2 text-slate-400'
                }`}
              >
                {kindWord(item.kind)}
              </span>
              <span className="min-w-0 flex-1 text-sm leading-relaxed text-slate-200">{item.text}</span>
              <span className="shrink-0 text-[11px] text-slate-500">
                {item.agent} · {fmtTs(item.ts)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

const WATCHES = [
  { icon: GraduationCap, label: 'Students failing', line: 'a subject where too many are falling behind' },
  { icon: TrendingDown, label: 'Marks going down', line: "a student's marks slipping week after week" },
  { icon: Layers, label: 'Too much work', line: 'too much landing on one student in one week' },
  { icon: CalendarX, label: 'Dates clashing', line: 'tests and deadlines piling onto the same days' },
  { icon: HelpCircle, label: 'Class mistakes', line: 'the question the whole class keeps getting wrong' },
  { icon: Copy, label: 'Copied-looking work', line: 'two pieces of work that look too alike — a person decides' },
  { icon: Scale, label: 'Fairness checks', line: 'every decision is checked for unfair reasons' },
  { icon: Receipt, label: 'Proof receipts', line: 'every decision gets a receipt you can check' },
  { icon: Activity, label: 'System health', line: 'ZeroTape tests its own brain and shows the marks' },
]

// The breadth strip: everything ZeroTape watches for you, at a glance, so
// the product never reads as "just deadlines and failing students". This
// is a fixed list — it describes what the system does, it is not data.
export function WatchesStrip() {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
      {WATCHES.map((w) => {
        const Icon = w.icon
        return (
          <div key={w.label} className="rounded-lg border border-line bg-panel2 px-3.5 py-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Icon size={16} className="shrink-0 text-zt-cyan" />
              {w.label}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">{w.line}</p>
          </div>
        )
      })}
    </div>
  )
}

const CAN_DO = [
  'It watches the university every day and spots small problems early.',
  'Six helpers decide together — they talk, disagree and vote, and no helper can decide alone.',
  'A checker helper can stop any idea that is unfair.',
  'It books help sessions for students who are falling behind.',
  'It gives a student more time when the rules allow.',
  'It makes short five-minute lessons for the topic a class keeps missing — a teacher says yes before students see them.',
  'Every decision gets a receipt with a scan code, in English and in Hindi, that anyone can check.',
  'Students only ever get email — never a phone call or a phone message.',
  'It can test a change on a copy first and show who gets hurt before anyone does it for real.',
  'A person always has the last word.',
]

// Everything ZeroTape can do, in plain lines, folded away until a person
// opens it — plus an honest note about what it cannot do yet.
export function CanDoPanel() {
  const [open, setOpen] = useState(false)
  return (
    <section className="rounded-xl border border-line bg-panel">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-5 py-4 text-left sm:px-6"
      >
        <span className="flex items-center gap-2 text-base font-semibold text-slate-50">
          <ShieldCheck size={17} className="text-zt-teal" />
          What ZeroTape can do
        </span>
        <span className="ml-auto text-slate-400">
          {open ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
        </span>
      </button>
      {open && (
        <div className="border-t border-line px-5 pb-5 pt-4 sm:px-6 sm:pb-6">
          <ul className="space-y-2">
            {CAN_DO.map((line) => (
              <li key={line} className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-300">
                <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-zt-teal" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 rounded-lg border border-zt-yellow/30 bg-zt-yellow/5 px-3.5 py-2.5 text-xs leading-relaxed text-slate-300">
            <span className="font-semibold text-zt-yellow">Not yet:</span> it cannot send real
            emails, it is not live on the internet, and it cannot phone teachers — those come in
            later parts. It never gives final marks and never punishes a student.
          </p>
        </div>
      )}
    </section>
  )
}
