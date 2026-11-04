import { AlertTriangle, Ban, Loader2, RefreshCw, WifiOff } from 'lucide-react'

// Panel shell with a title row and optional action slot.
export function Panel({ title, icon: Icon, right, children, className = '' }) {
  return (
    <section className={`rounded-xl border border-line bg-panel ${className}`}>
      <header className="flex items-center gap-2 border-b border-line px-4 py-3">
        {Icon && <Icon size={16} className="shrink-0 text-zt-cyan" />}
        <h2 className="text-sm font-semibold tracking-wide text-slate-100">{title}</h2>
        {right && <div className="ml-auto flex items-center gap-2">{right}</div>}
      </header>
      <div className="p-4">{children}</div>
    </section>
  )
}

// The four states every panel must handle: loading / error / denied / empty.
// Render `children` only when none of these apply.
export function PanelState({ loading, error, empty, emptyText = 'Nothing here yet.', onRetry }) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 py-6 text-sm text-slate-400">
        <Loader2 size={16} className="animate-spin text-zt-cyan" /> Loading from the backend…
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
  PROPOSED: 'border-sky-400/40 bg-sky-400/10 text-sky-300',
  OBJECTED: 'border-orange-400/40 bg-orange-400/10 text-orange-300',
  COUNTERED: 'border-violet-400/40 bg-violet-400/10 text-violet-300',
  VOTING: 'border-zt-cyan/40 bg-zt-cyan/10 text-zt-cyan',
  COMMITTED: 'border-zt-teal/40 bg-zt-teal/10 text-zt-teal',
  REJECTED: 'border-red-400/40 bg-red-400/10 text-red-300',
  ESCALATED: 'border-zt-yellow/40 bg-zt-yellow/10 text-zt-yellow',
  SHADOW: 'border-slate-400/40 bg-slate-400/10 text-slate-300',
}

export function StatusChip({ status }) {
  const cls = STATUS_STYLES[status] || 'border-line bg-panel2 text-slate-300'
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wide ${cls}`}>
      {status}
    </span>
  )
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
      <span className="text-slate-400">{agent}:</span> {vote}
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
      className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${tones[tone]} ${className}`}
    >
      {busy && <Loader2 size={13} className="animate-spin" />}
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
