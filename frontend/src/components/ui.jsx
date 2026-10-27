export function Panel({ title, sub, children, right, className = '' }) {
  return (
    <section className={`rounded-2xl border border-zt-line bg-zt-panel p-4 sm:p-5 ${className}`}>
      {(title || right) && (
        <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h2 className="text-sm font-semibold tracking-wide text-white">{title}</h2>}
            {sub && <p className="mt-0.5 text-xs text-zt-muted">{sub}</p>}
          </div>
          {right}
        </header>
      )}
      {children}
    </section>
  )
}

export function Loading({ label = 'Loading from backend…' }) {
  return (
    <div className="flex items-center gap-3 py-8 text-sm text-zt-muted" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-zt-line border-t-zt-cyan" />
      {label}
    </div>
  )
}

export function Empty({ children = 'Nothing here yet.' }) {
  return <div className="rounded-xl border border-dashed border-zt-line px-4 py-8 text-center text-sm text-zt-muted">{children}</div>
}

export function ErrorBox({ error, onRetry }) {
  if (error?.isDenied) {
    return (
      <div className="rounded-xl border border-zt-yellow/40 bg-zt-yellow/10 px-4 py-4 text-sm" role="alert">
        <p className="font-semibold text-zt-yellow">Access denied for this role (403)</p>
        <p className="mt-1 text-zt-muted">{error.message}</p>
        <p className="mt-1 text-zt-muted">Switch role in the top bar, or ask an admin — the backend enforces roles, not this page.</p>
        {onRetry && <RetryBtn onRetry={onRetry} />}
      </div>
    )
  }
  return (
    <div className="rounded-xl border border-zt-danger/40 bg-zt-danger/10 px-4 py-4 text-sm" role="alert">
      <p className="font-semibold text-zt-danger">{error?.isOffline ? 'Backend unreachable' : 'Something failed'}</p>
      <p className="mt-1 break-words text-zt-muted">{error?.message || 'Unknown error'}</p>
      {onRetry && <RetryBtn onRetry={onRetry} />}
    </div>
  )
}

function RetryBtn({ onRetry }) {
  return (
    <button onClick={onRetry} className="mt-3 rounded-lg border border-zt-line bg-zt-panel2 px-3 py-1.5 text-xs font-medium text-white hover:border-zt-cyan">
      Retry
    </button>
  )
}

/** Renders loading / error / empty / content for a useLoad result. */
export function States({ loading, error, isEmpty, emptyText, onRetry, children }) {
  if (loading) return <Loading />
  if (error) return <ErrorBox error={error} onRetry={onRetry} />
  if (isEmpty) return <Empty>{emptyText}</Empty>
  return children
}

const STATUS_STYLES = {
  COMMITTED: 'bg-zt-ok/15 text-zt-ok border-zt-ok/40',
  RESOLVED: 'bg-zt-ok/15 text-zt-ok border-zt-ok/40',
  REJECTED: 'bg-zt-danger/15 text-zt-danger border-zt-danger/40',
  ESCALATED: 'bg-zt-yellow/15 text-zt-yellow border-zt-yellow/40',
  VOTING: 'bg-zt-cyan/15 text-zt-cyan border-zt-cyan/40',
  PROPOSED: 'bg-zt-cyan/15 text-zt-cyan border-zt-cyan/40',
  OBJECTED: 'bg-zt-yellow/15 text-zt-yellow border-zt-yellow/40',
  COUNTERED: 'bg-zt-teal/15 text-zt-teal border-zt-teal/40',
}
export function StatusBadge({ status }) {
  const s = String(status || '—')
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLES[s.toUpperCase()] || 'border-zt-line bg-zt-panel2 text-zt-muted'}`}>
      {s}
    </span>
  )
}

export function Stat({ label, value, hint, accent = 'text-white' }) {
  return (
    <div className="rounded-xl border border-zt-line bg-zt-panel2 px-4 py-3">
      <p className="text-[11px] font-medium uppercase tracking-wider text-zt-muted">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${accent}`}>{value ?? '—'}</p>
      {hint && <p className="mt-0.5 text-xs text-zt-muted">{hint}</p>}
    </div>
  )
}

export function Bar({ value, max = 1, color = 'bg-zt-cyan' }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (Number(value) / max) * 100)) : 0
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-zt-line/60">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
    </div>
  )
}

export const btn =
  'rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50'
export const btnPrimary = `${btn} bg-zt-yellow text-zt-ink hover:brightness-110`
export const btnGhost = `${btn} border border-zt-line bg-zt-panel2 text-white hover:border-zt-cyan`
export const btnDanger = `${btn} border border-zt-danger/50 bg-zt-danger/10 text-zt-danger hover:bg-zt-danger/20`
export const input =
  'w-full rounded-lg border border-zt-line bg-zt-ink px-3 py-2 text-sm text-white placeholder:text-zt-muted/60 focus:border-zt-cyan focus:outline-none'
export const label = 'mb-1 block text-xs font-medium text-zt-muted'

export function fmtVal(v) {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(2)
  if (typeof v === 'boolean') return v ? 'yes' : 'no'
  return String(v)
}
