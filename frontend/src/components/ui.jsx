import { AlertTriangle, Ban, Loader2, RefreshCw, WifiOff } from 'lucide-react'

// Panel shell — the console's page language in the iOS console
// (beta.29, owner's verdict 2026-11-12): a white card with rounded
// corners, a hairline frame and the one soft shadow, a quiet
// small-caps section label over a semibold title. Pages use panels;
// the role homes (the conversation) mostly do not.
// (The `icon` prop is still accepted by every caller but not drawn.)
export function Panel({ title, kicker, right, children, className = '' }) {
  return (
    <section
      className={`ios-shadow rounded-[14px] border border-line bg-panel ${className}`}
    >
      <header className="px-5 pb-1 pt-5 sm:px-6 sm:pt-6">
        {kicker && (
          <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-slate-500">{kicker}</p>
        )}
        <div className="mt-1 flex flex-wrap items-end gap-2">
          <h2 className="text-[21px] font-semibold leading-tight tracking-[-0.01em] text-slate-50">{title}</h2>
          {right && <div className="ml-auto flex items-center gap-2 pb-0.5">{right}</div>}
        </div>
      </header>
      <div className="p-5 sm:p-6">{children}</div>
    </section>
  )
}

// Small-caps section label — iOS's grouped-list header voice, reused
// for sub-sections inside panels.
export function Kicker({ children, className = '' }) {
  return (
    <p className={`text-[12px] font-semibold uppercase tracking-[0.06em] text-slate-500 ${className}`}>
      {children}
    </p>
  )
}

// The console's one bar: a slim rounded track with a rounded fill in
// the state's colour, and an optional intervention tick. Every bar in
// the product — votes, fail rates, load, digest, trust, shield —
// renders through here so they all share the same language.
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
      className={`relative w-full rounded-full bg-slate-900 ${mini ? 'h-[6px]' : 'h-2'} ${className}`}
      aria-hidden="true"
    >
      <div
        className={`h-full rounded-full ${fillCls || TONE_FILL[tone] || TONE_FILL.lime}`}
        style={{ width: `${w}%` }}
      />
      {tickPct !== null && tickPct !== undefined && (
        <span
          className={`absolute w-[2px] rounded bg-slate-300 ${mini ? '-top-[2px] h-[10px]' : '-top-[3px] h-[14px]'}`}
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
    const tone = error.isDenied ? 'text-zt-yellow' : 'text-zt-rose'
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
            className="mt-3 inline-flex items-center gap-1.5 rounded-[10px] bg-panel2 px-3.5 py-2 text-[13px] font-medium text-slate-100 transition hover:brightness-[0.98]"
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

// State is a filled pill — the colour fills the pill and the word
// rides on it in white (the iOS console's badge voice, beta.29), so a
// state can never be missed or misread as decoration.
const STATUS_STYLES = {
  PROPOSED: 'bg-zt-cyan text-white',
  OBJECTED: 'bg-zt-yellow text-white',
  COUNTERED: 'bg-slate-400 text-white',
  VOTING: 'bg-zt-cyan text-white',
  COMMITTED: 'bg-zt-teal text-white',
  REJECTED: 'bg-zt-rose text-white',
  ESCALATED: 'bg-zt-rose text-white',
  ON_HOLD: 'bg-zt-yellow text-white',
  SHADOW: 'bg-slate-500 text-white',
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

export function StatusChip({ status, word }) {
  const cls = STATUS_STYLES[status] || 'bg-panel2 text-slate-200'
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide ${cls}`}>
      {word || STATUS_WORDS[status] || status}
    </span>
  )
}

const VOTE_WORDS = {
  approve: 'yes',
  reject: 'no',
  object: 'objected',
  abstain: 'sat this one out',
  veto: 'stopped it',
}

export function VoteChip({ agent, vote }) {
  const v = String(vote || '').toLowerCase()
  const cls =
    v === 'approve'
      ? 'text-zt-teal'
      : v === 'object' || v === 'reject' || v === 'veto'
        ? 'text-zt-rose'
        : 'text-slate-400'
  return (
    <span className={`inline-flex items-center gap-1 rounded-full bg-panel2 px-2.5 py-1 text-[11px] font-medium ${cls}`}>
      <span className="text-slate-400">{agent}:</span> {VOTE_WORDS[v] || vote}
    </span>
  )
}

export function ActionButton({ onClick, busy, children, tone = 'default', className = '', type }) {
  const tones = {
    default: 'bg-panel2 font-medium text-slate-100 hover:brightness-[0.98]',
    approve: 'bg-zt-teal font-semibold text-white hover:brightness-110',
    reject: 'bg-zt-rose font-semibold text-white hover:brightness-110',
    escalate: 'bg-zt-yellow font-semibold text-white hover:brightness-110',
    danger: 'bg-panel2 font-semibold text-zt-rose hover:bg-zt-rose/10',
  }
  return (
    <button
      onClick={onClick}
      type={type}
      disabled={busy}
      className={`sh-press inline-flex items-center justify-center gap-1.5 rounded-[10px] px-4 py-2.5 text-[14px] transition disabled:cursor-not-allowed disabled:opacity-50 ${tones[tone]} ${className}`}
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
