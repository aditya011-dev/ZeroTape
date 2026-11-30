import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { Panel } from '../components/ui'

// Connect D2L (2026-11-27, the D2L build; wired in beta.37 — it
// mounts in Department Setup and on the person's own page, "What
// ZeroTape does for you"; see docs/D2L.md). Each person connects
// their OWN D2L account:
// they sign in on D2L's own page, ZeroTape never sees their D2L
// password, and a sync can only ever bring across what D2L already
// lets that person see. Read-first: nothing here sends anything
// back to D2L.
export default function D2LConnect() {
  const [status, setStatus] = useState(null)
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      setStatus(await api.get('/d2l/status'))
    } catch (e) {
      setError(e.body?.detail || e.message)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function connect() {
    setBusy(true)
    setError('')
    try {
      const out = await api.get('/d2l/connect-url')
      if (out.authorize_url) {
        window.location.assign(out.authorize_url)
        return
      }
      setError(out.message || 'D2L is not connected yet.')
    } catch (e) {
      setError(e.body?.detail || e.message)
    } finally {
      setBusy(false)
    }
  }

  async function sync() {
    setBusy(true)
    setError('')
    setReport(null)
    try {
      setReport(await api.post('/d2l/sync'))
      load()
    } catch (e) {
      setError(e.body?.detail || e.message)
    } finally {
      setBusy(false)
    }
  }

  async function disconnect() {
    setBusy(true)
    setError('')
    setReport(null)
    try {
      await api.post('/d2l/disconnect')
      load()
    } catch (e) {
      setError(e.body?.detail || e.message)
    } finally {
      setBusy(false)
    }
  }

  if (!status && !error) {
    return (
      <Panel title="Connect D2L">
        <p className="px-5 pb-5 text-sm text-muted sm:px-6">Checking…</p>
      </Panel>
    )
  }

  const counts = status?.last_counts || {}
  const countBits = [
    counts.courses_linked != null ? `${counts.courses_linked} courses linked` : null,
    counts.deadlines_written != null ? `${counts.deadlines_written} deadlines brought across` : null,
    counts.submissions_saved != null ? `${counts.submissions_saved} submission files saved` : null,
    counts.marks_written != null ? `${counts.marks_written} marks brought across` : null,
  ].filter(Boolean)

  return (
    <Panel title="Connect D2L" kicker="Your courses, deadlines, submissions and marks, from D2L">
      <div className="space-y-3 px-5 pb-5 sm:px-6">
        {error && <p className="text-sm text-red-700">{error}</p>}

        {status && !status.configured && (
          <p className="text-sm leading-relaxed">{status.message}</p>
        )}

        {status?.configured && !status.connected && (
          <>
            <p className="text-sm leading-relaxed">
              Connect your own D2L account and ZeroTape can bring across
              your courses, their deadlines, the submissions and the
              marks — only what D2L already lets you see.
            </p>
            <p className="text-sm leading-relaxed text-muted">
              You sign in on D2L's own page. ZeroTape never sees your
              D2L password, and nothing is ever sent back to D2L.
            </p>
            <button
              type="button"
              onClick={connect}
              disabled={busy}
              className="min-h-[44px] rounded-full bg-ink px-5 text-sm font-medium text-white disabled:opacity-50"
            >
              Connect your D2L account
            </button>
          </>
        )}

        {status?.configured && status.connected && (
          <>
            <p className="text-sm leading-relaxed">
              Connected as <strong>{status.connected_as}</strong>.
            </p>
            {status.last_sync_at ? (
              <p className="text-sm leading-relaxed text-muted">
                Last sync: {new Date(status.last_sync_at).toLocaleString()}
                {countBits.length ? ` — ${countBits.join(', ')}.` : '.'}
              </p>
            ) : (
              <p className="text-sm leading-relaxed text-muted">
                Nothing has been brought across yet. Run the first sync
                when you are ready.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={sync}
                disabled={busy}
                className="min-h-[44px] rounded-full bg-ink px-5 text-sm font-medium text-white disabled:opacity-50"
              >
                {busy ? 'Working…' : 'Sync now'}
              </button>
              <button
                type="button"
                onClick={disconnect}
                disabled={busy}
                className="min-h-[44px] rounded-full border border-line bg-panel px-5 text-sm font-medium disabled:opacity-50"
              >
                Disconnect
              </button>
            </div>
          </>
        )}

        {report && (
          <div className="space-y-1 border-t border-line pt-3">
            {(report.lines || []).map((line, i) => (
              <p key={i} className="text-sm leading-relaxed">{line}</p>
            ))}
            {(report.skipped || []).map((line, i) => (
              <p key={`s${i}`} className="text-sm leading-relaxed text-muted">{line}</p>
            ))}
          </div>
        )}
      </div>
    </Panel>
  )
}
