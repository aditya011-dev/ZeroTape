import { useState } from 'react'
import { ClipboardList, Eye, Send } from 'lucide-react'
import { api, getRole } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel, PanelState, fmtTs } from './ui'
import EvidenceReport from './EvidenceReport'

// The evidence queue + per-job detail, moved out of the old Teacher view
// unchanged (beta.21 extraction). The detail reads the job's REPORT
// endpoint (the only per-job read the backend has) and the disposition
// posts the backend's { reviewer, disposition, note } contract.

function jobHeadline(j) {
  // The list serializer sends the real counts (pairs_checked / pairs_flagged,
  // computed at creation). Rows stored before the counts existed have no
  // pairs_checked (null) — the headline then only says what is known, and a
  // flagged legacy row still says a pair crossed the line.
  const flagged = j.pairs_flagged || 0
  const checked = j.pairs_checked
  if (flagged > 0)
    return checked
      ? `${checked} pair(s) checked — ${flagged} crossed the line, look closely.`
      : `${flagged} pair(s) crossed the line — look closely.`
  if (checked) return `${checked} pair(s) checked — none crossed the line.`
  return 'Nothing looked alike — nothing to decide.'
}

const JOB_STATUS_CHIP = {
  open: 'border-zt-yellow/40 bg-zt-yellow/10 text-zt-yellow',
  decided: 'border-zt-teal/40 bg-zt-teal/10 text-zt-teal',
}

export default function EvidenceQueuePanel() {
  const { data, error, loading, refresh } = useApi('/evidence/jobs')
  const [openId, setOpenId] = useState(null)
  const jobs = Array.isArray(data) ? [...data].reverse() : []
  return (
    <Panel
      title="Work turned in — and what you decided"
      kicker="Check work"
      right={
        <button onClick={refresh} className="text-xs text-slate-400 transition hover:text-zt-cyan">
          Refresh
        </button>
      }
    >
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        Similarity evidence, never a verdict. Each check below compares work with several
        separate methods — the numbers are always shown one by one, never mixed into a single
        “copying score”. Nothing here calls anyone a cheat: you read the evidence and decide.
      </p>
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && jobs.length === 0}
        emptyText="No work to check yet. When you send two pieces of work in above, the check appears here."
        onRetry={refresh}
      />
      {jobs.length > 0 && (
        <div className="space-y-2.5">
          {jobs.map((j) => {
            const isOpen = openId === j.job_id
            const decided = j.status === 'decided' || !!j.disposition
            return (
              <article key={j.job_id} className="rounded-lg border border-line bg-panel2">
                <button
                  onClick={() => setOpenId(isOpen ? null : j.job_id)}
                  className="flex w-full flex-wrap items-center gap-2 px-3 py-2.5 text-left"
                >
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${JOB_STATUS_CHIP[decided ? 'decided' : 'open']}`}
                  >
                    {decided ? 'You decided' : 'Waiting for you'}
                  </span>
                  <span className="font-mono text-xs text-zt-cyan">{j.job_id}</span>
                  <span
                    className={`text-xs ${(j.pairs_flagged || 0) > 0 ? 'font-medium text-zt-rose' : 'text-slate-400'}`}
                  >
                    {jobHeadline(j)}
                  </span>
                  <span className="ml-auto flex items-center gap-2 text-[11px] text-slate-500">
                    {fmtTs(j.created_at)}
                    <Eye size={13} className="text-slate-400" />
                    {isOpen ? 'Hide detail' : 'Open detail'}
                  </span>
                </button>
                {isOpen && (
                  <div className="border-t border-line/60 px-3 py-3">
                    <EvidenceDetail job={j} onDecided={refresh} />
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}
    </Panel>
  )
}

function EvidenceDetail({ job, onDecided }) {
  // The detail IS the job's report: GET /evidence/jobs/{id}/report is the
  // only per-job read the backend has (there is no GET /evidence/jobs/{id}
  // — asking for it 404s). The report carries the pairs detail, the
  // methods, the inventory and any decision already recorded, and the
  // shared EvidenceReport renderer knows that exact shape.
  const detailQ = useApi(`/evidence/jobs/${job.job_id}/report`)
  const [form, setForm] = useState({ disposition: '', reason: '' })
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const d = detailQ.data
  // The list row already knows whether a decision was recorded; the report
  // confirms it. Either source is enough to hide the form.
  const recorded = d?.disposition || job.disposition

  async function decide(e) {
    e.preventDefault()
    const decision = form.disposition.trim()
    if (!decision) {
      // A light guard: an empty decision would only bounce back as a
      // validation error — say what to do instead, in plain words.
      setFeedback({ ok: false, text: 'Write your decision first — even a few words — then save it.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      // The backend contract is { reviewer, disposition, note }, and it
      // answers { job_id, disposition } (there is no status field), so the
      // saved line is built from the disposition it returns.
      const out = await api.post(`/evidence/jobs/${job.job_id}/disposition`, {
        reviewer: getRole(),
        disposition: decision,
        note: form.reason.trim(),
      })
      const saved = out.disposition?.disposition || decision
      setFeedback({ ok: true, text: `Decision saved: ${saved}. It is now written into the record.` })
      detailQ.refresh()
      onDecided()
    } catch (err) {
      setFeedback({ ok: false, text: err.message })
    } finally {
      setBusy(false)
    }
  }

  const inputCls =
    'w-full rounded-md border border-line bg-ink px-2.5 py-1.5 text-sm text-slate-100 outline-none focus:border-zt-cyan/60'

  return (
    <div>
      <PanelState loading={detailQ.loading && !d} error={detailQ.error} onRetry={detailQ.refresh} />
      {!d && !detailQ.loading && !detailQ.error && (job.pairs || 0) === 0 && (
        <p className="text-sm text-slate-400">No pairs in this check — nothing looked alike.</p>
      )}
      {d && <EvidenceReport report={d} />}
      {!recorded && (
        <form onSubmit={decide} className="mt-3 space-y-2 border-t border-line/60 pt-3">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <ClipboardList size={13} className="text-zt-cyan" /> Your decision — you decide, not the computer
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              required
              value={form.disposition}
              onChange={(e) => setForm({ ...form, disposition: e.target.value })}
              placeholder="Your call — e.g. talk to both students, ask for a short spoken check, or no action"
              className={inputCls}
            />
            <input
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder="Why (optional)"
              className={inputCls}
            />
          </div>
          <ActionButton type="submit" busy={busy}>
            <Send size={13} /> Save my decision
          </ActionButton>
          <p className="text-[11px] text-slate-500">
            This records your call — nothing is decided automatically.
          </p>
        </form>
      )}
      {feedback && (
        <p className={`mt-2 text-xs leading-relaxed ${feedback.ok ? 'text-zt-teal' : 'text-zt-rose'}`}>
          {feedback.text}
        </p>
      )}
    </div>
  )
}
// ---------------- feedback ----------------
