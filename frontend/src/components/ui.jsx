import { AlertTriangle, Ban, Loader2, RefreshCw, WifiOff } from 'lucide-react'

// Panel shell — the conversation console's page language (beta.21): a
// small-caps lime kicker over a Fraunces headline, a tinted raised
// surface, hairline rule, generous whitespace. Pages use panels; the
// role homes (the conversation) do not.
// (The `icon` prop is still accepted by every caller but no longer drawn.)
export function Panel({ title, kicker, right, children, className = '' }) {
  return (
    <section
      className={`rounded-2xl border border-line bg-[linear-gradient(180deg,#15151A,#101013)] shadow-[0_24px_60px_-40px_rgba(0,0,0,0.9)] ${className}`}
    >
      <header className="border-b border-line/70 px-5 pb-4 pt-5 sm:px-7 sm:pt-6">
        {kicker && (
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zt-teal">{kicker}</p>
        )}
        <div className="mt-1.5 flex flex-wrap items-end gap-2">
          <h2 className="font-display text-[23px] font-medium leading-tight tracking-tight text-slate-50">{title}</h2>
          {right && <div className="ml-auto flex items-center gap-2 pb-0.5">{right}</div>}
        </div>
      </header>
      <div className="p-5 sm:p-7">{children}</div>
    </section>
  )
}

// Small-caps lime section label — the front door's kicker voice, reused
// for sub-sections inside panels.
export function Kicker({ children, className = '' }) {
  return (
    <p className={`text-[11px] font-semibold uppercase tracking-[0.18em] text-zt-teal ${className}`}>
      {children}
    </p>
  )
}

// The console's one bar. Chunky by design (beta.16): 14px tall, fully
// rounded pill ends, semantic colour, optional intervention tick. Every
// bar in the product — votes, fail rates, load, digest, trust, shield —
// renders through here so they all share the same girth and language.
export const TONE_FILL = {
  lime: 'bg-zt-teal',
  amber: 'bg-zt-yellow',
  rose: 'bg-zt-rose',
  blue: 'bg-zt-cyan',
  slate: 'bg-slate-600',
}

export function ChunkBar({ pct, tone = 'lime', fillCls, tickPct = null, mini = false, className = '' }) {
  const w = Math.min(100, Math.max(0, Number(pct) || 0))
  return (
    <div
      className={`relative w-full rounded-full bg-ink ${mini ? 'h-3' : 'h-3.5'} ${className}`}
      aria-hidden="true"
    >
      <div
        className={`h-full rounded-full ${fillCls || TONE_FILL[tone] || TONE_FILL.lime}`}
        style={{ width: `${w}%` }}
      />
      {tickPct !== null && tickPct !== undefined && (
        <span
          className={`absolute w-[3px] rounded bg-slate-100/90 ${mini ? '-top-[2px] h-4' : '-top-[3px] h-5'}`}
          style={{ left: `calc(${Math.min(100, Math.max(0, tickPct))}% - 1px)` }}
        />
      )}
    </div>
  )
}

// The four states every panel must handle: loading / error / denied / empty.
// Render `children` only when none of these apply.
export function PanelState({ loading, error, empty, emptyText = 'Nothing here yet.', onRetry }) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 py-6 text-sm text-slate-400">
        <Loader2 size={16} className="animate-pulse text-zt-cyan" /> Loading…
      </div>
    )
  }
  if (error) {
    const Icon = error.isOffline ? WifiOff : error.isDenied ? Ban : AlertTriangle
    const tone = error.isDenied ? 'text-zt-yellow' : 'text-red-400'
    return (
      <div className="py-4">
        <div className={`flex items-start gap-2 text-sm ${tone}`}>
          <Icon size={16} className="mt-0.5 shrink-0" />
          <p className="leading-relaxed">
            {error.isDenied
              ? `This role can't see this panel. ${error.message}`
              : error.message}
          </p>
        </div>
        {onRetry && (
          <button
            onClick={onRetry}
            className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-line bg-panel2 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-zt-cyan/50 hover:text-zt-cyan"
          >
            <RefreshCw size={13} /> Retry
          </button>
        )}
      </div>
    )
  }
  if (empty) {
    return <p className="py-4 text-sm text-slate-500">{emptyText}</p>
  }
  return null
}

const STATUS_STYLES = {
  PROPOSED: 'border-zt-cyan/40 bg-zt-cyan/10 text-zt-cyan',
  OBJECTED: 'border-orange-400/40 bg-orange-400/10 text-orange-300',
  COUNTERED: 'border-slate-300/40 bg-slate-300/10 text-slate-100',
  VOTING: 'border-zt-cyan/50 bg-zt-cyan/10 text-zt-cyan',
  COMMITTED: 'border-zt-teal/40 bg-zt-teal/10 text-zt-teal',
  REJECTED: 'border-zt-rose/40 bg-zt-rose/10 text-zt-rose',
  ESCALATED: 'border-zt-rose/40 bg-zt-rose/10 text-zt-rose',
  ON_HOLD: 'border-zt-yellow/40 bg-zt-yellow/10 text-zt-yellow',
  SHADOW: 'border-slate-400/40 bg-slate-400/10 text-slate-300',
}

const STATUS_WORDS = {
  PROPOSED: 'Proposed',
  OBJECTED: 'Being discussed',
  COUNTERED: 'Being discussed',
  VOTING: 'Voting',
  COMMITTED: 'Approved',
  REJECTED: 'Turned down',
  ESCALATED: 'Sent to a human',
  ON_HOLD: 'Paused by the Dean',
  SHADOW: 'Test only',
}

export function StatusChip({ status }) {
  const cls = STATUS_STYLES[status] || 'border-line bg-panel2 text-slate-300'
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide ${cls}`}>
      {STATUS_WORDS[status] || status}
    </span>
  )
}

const VOTE_WORDS = {
  approve: 'yes',
  reject: 'no',
  object: 'objected',
  abstain: 'sat this one out',
  veto: 'blocked it',
}

export function VoteChip({ agent, vote }) {
  const v = String(vote || '').toLowerCase()
  const cls =
    v === 'approve'
      ? 'border-zt-teal/40 text-zt-teal'
      : v === 'object' || v === 'reject' || v === 'veto'
        ? 'border-red-400/40 text-red-300'
        : 'border-line text-slate-400'
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border bg-panel2 px-2 py-0.5 text-[11px] ${cls}`}>
      <span className="text-slate-400">{agent}:</span> {VOTE_WORDS[v] || vote}
    </span>
  )
}

export function ActionButton({ onClick, busy, children, tone = 'default', className = '' }) {
  const tones = {
    default: 'border-line bg-panel2 text-slate-200 hover:border-zt-cyan/50 hover:text-zt-cyan',
    approve: 'border-zt-teal/50 bg-zt-teal/10 text-zt-teal hover:bg-zt-teal/20',
    reject: 'border-red-400/50 bg-red-400/10 text-red-300 hover:bg-red-400/20',
    escalate: 'border-zt-yellow/50 bg-zt-yellow/10 text-zt-yellow hover:bg-zt-yellow/20',
    danger: 'border-red-400/50 bg-panel2 text-red-300 hover:bg-red-400/10',
  }
  return (
    <button
      onClick={onClick}
      disabled={busy}
      className={`inline-flex items-center justify-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${tones[tone]} ${className}`}
    >
      {busy && <Loader2 size={13} className="animate-pulse" />}
      {children}
    </button>
  )
}

export function fmtTs(ts) {
  if (!ts) return '—'
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ts
  }
}

export function fmtNum(v, digits = 0) {
  if (v === null || v === undefined) return '—'
  return Number(v).toLocaleString(undefined, { maximumFractionDigits: digits })
}
