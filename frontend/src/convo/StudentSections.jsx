import { useMemo, useState } from 'react'
import { Eye, Scale } from 'lucide-react'
import { api } from '../api'
import { ActionButton, PanelState, StatusChip } from '../components/ui'
import { ReceiptModal } from '../components/ContractCard'
import { SectionHead } from './Watching'
import { plainAction, plainTrait, statusWord } from '../plain'

// The student's own record, as designed sections under their
// conversation (beta.21). The logic is the old Student view's, kept
// whole: one transparency fetch feeds the load, the deadlines, the
// receipts and the appeal form — exactly the data the backend holds
// for this student, nothing invented, and never another student's.

const BAND_STYLES = {
  low: 'border-zt-teal/40 bg-zt-teal/10 text-zt-teal',
  moderate: 'border-zt-cyan/40 bg-zt-cyan/10 text-zt-cyan',
  high: 'border-zt-yellow/40 bg-zt-yellow/10 text-zt-yellow',
  critical: 'border-zt-rose/40 bg-zt-rose/10 text-zt-rose',
}

const BAND_FILL = {
  low: 'bg-zt-teal',
  moderate: 'bg-zt-cyan',
  high: 'bg-zt-yellow',
  critical: 'bg-zt-rose',
}

export const LOAD_LINES = {
  low: 'Your next two weeks look light.',
  moderate: 'Your next two weeks look manageable.',
  high: 'Your next two weeks look heavy.',
  critical: 'Your next two weeks look very heavy.',
}

function LoadMeter({ score, band }) {
  const pct = Math.min(100, Math.max(0, Number(score) || 0))
  return (
    <div>
      <div className="relative pt-1.5">
        <div className="h-3.5 w-full overflow-hidden rounded-full bg-panel2">
          <div className={`h-full rounded-full ${BAND_FILL[band] || BAND_FILL.low}`} style={{ width: `${pct}%` }} />
        </div>
        <span
          className="absolute top-0 h-5 w-5 -translate-x-1/2 rounded-full border-2 border-slate-100 bg-panel shadow"
          style={{ left: `${pct}%` }}
          aria-hidden="true"
        />
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] text-slate-500">
        <span>0 · light</span>
        <span>100 · very heavy</span>
      </div>
    </div>
  )
}

export function daysLeft(due) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((Date.parse(due) - today.getTime()) / 86400000)
}

// Notes and warnings on your record (beta.22, Part E): written by your
// teachers and mentors in their own words, always visible to you here.
// A warning never changes a mark by itself — this section only shows
// the words, exactly as they were recorded.
export function NotesSection({ tQ }) {
  const { data } = tQ
  const notes = data?.notes_on_record || []
  if (!data) return null
  return (
    <section aria-label="Notes on your record">
      <SectionHead
        kicker="On your record"
        title="Notes and warnings, in their own words."
        tone="text-zt-yellow"
      />
      {notes.length === 0 ? (
        <p className="max-w-[640px] text-[15.5px] leading-relaxed text-slate-300">
          Nothing is recorded on your record — no notes, no warnings. If a teacher or your mentor
          ever writes one, it will appear here, word for word.
        </p>
      ) : (
        <ul className="max-w-[760px] space-y-3">
          {notes.map((n) => (
            <li key={n.id} className="rounded-lg border border-line bg-panel2 px-4 py-3">
              <p className="text-[13px] font-semibold uppercase tracking-[0.12em] text-zt-yellow">
                {n.kind}
                {n.module ? ` · ${n.module}` : ''} · recorded by {n.by_name}
              </p>
              <p className="mt-1 text-[15.5px] leading-relaxed text-slate-100">“{n.text}”</p>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 max-w-[640px] text-[14px] leading-relaxed text-slate-500">
        {data.notes_words ||
          'A warning never changes a mark by itself. If one of these looks wrong, you can appeal from this page.'}
      </p>
    </section>
  )
}

export function LoadSection({ sid, tQ }) {
  const { data, error, loading, refresh } = tQ
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)

  async function toggleOptOut() {
    setBusy(true)
    setNote(null)
    try {
      const out = await api.post(`/students/${sid}/opt-out`, { on: !data.opt_out.analytics_opt_out })
      setNote(
        out.analytics_opt_out
          ? 'Done: the workload score and the at-risk list now skip you. Your own deadlines, receipts and appeals still work.'
          : 'You are counted again: the workload score covers you once more.',
      )
      refresh()
    } catch (e) {
      setNote(e.message)
    } finally {
      setBusy(false)
    }
  }

  const load = data?.load
  const deadlines = data?.deadlines || []
  return (
    <section id="student-load" aria-label="Your next two weeks">
      <SectionHead kicker="Your next two weeks" title="How heavy things look, and what is due." />
      <PanelState loading={loading} error={error} empty={!loading && !error && !data} onRetry={refresh} />
      {data && load && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-4">
            <p className="font-display text-[76px] font-medium leading-none tracking-tight text-slate-50">
              {load.score}
            </p>
            <div>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${BAND_STYLES[load.band] || BAND_STYLES.low}`}
              >
                {load.band} load
              </span>
              <p className="mt-1.5 text-[13px] text-slate-400">{load.explain}</p>
              {LOAD_LINES[load.band] && (
                <p className="mt-1 text-[15px] font-medium text-slate-100">{LOAD_LINES[load.band]}</p>
              )}
            </div>
          </div>
          <LoadMeter score={load.score} band={load.band} />
          <p className="max-w-[620px] text-[13px] leading-relaxed text-slate-500">
            Your workload score is worked out in the open — {load.formula}. It uses only your
            deadlines, how much each piece of work is worth, and your grade trend. Nothing else
            about you is ever scored.
          </p>

          <div id="student-deadlines">
            {deadlines.length === 0 ? (
              <p className="text-[15px] text-slate-400">
                No deadlines on record for you — new ones appear here as your teachers set them.
              </p>
            ) : (
              <ul className="divide-y divide-line/60">
                {deadlines.map((d) => {
                  const left = daysLeft(d.due_date)
                  return (
                    <li key={d.id} className="flex flex-wrap items-center gap-2 py-3">
                      <span className="rounded bg-panel2 px-2 py-0.5 font-mono text-[11px] text-zt-cyan">{d.module}</span>
                      <span className="text-[15px] text-slate-100">{d.title}</span>
                      <span className="ml-auto flex items-center gap-2.5 text-[12.5px] text-slate-500">
                        <span>worth {d.weight_pct}% of the grade</span>
                        <span className={`font-semibold ${left < 0 ? 'text-red-300' : left <= 3 ? 'text-zt-yellow' : 'text-slate-200'}`}>
                          {left < 0 ? `${-left} days overdue` : left === 0 ? 'due today' : `${left} days left`}
                        </span>
                        <span>{d.due_date}</span>
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-line/60 pt-4">
            <p className="text-[13px] text-slate-400">
              Counted in non-essential checks:{' '}
              <span className={data.opt_out.analytics_opt_out ? 'text-zt-yellow' : 'text-zt-teal'}>
                {data.opt_out.analytics_opt_out ? 'no — you asked not to be' : 'yes'}
              </span>
            </p>
            <ActionButton onClick={toggleOptOut} busy={busy} className="ml-auto">
              {data.opt_out.analytics_opt_out ? 'Count me again' : 'Stop counting me'}
            </ActionButton>
          </div>
          {note && <p className="text-[13px] leading-relaxed text-slate-400">{note}</p>}
        </div>
      )}
    </section>
  )
}

export function ReceiptsSection({ tQ }) {
  const { data, error, loading, refresh } = tQ
  const [receiptFor, setReceiptFor] = useState(null)
  const receipts = data?.receipts || []
  return (
    <section aria-label="Your receipts">
      <SectionHead kicker="My receipts" title="Proof of every decision that affected you." />
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && !!data && receipts.length === 0}
        emptyText="No decision has affected you yet, so there are no receipts. When the agents decide something about you, its receipt lands here."
        onRetry={refresh}
      />
      {data && receipts.length > 0 && (
        <div className="space-y-3">
          {receipts.map((r) => (
            <article
              key={r.contract_id}
              className="rounded-2xl border border-line bg-[linear-gradient(180deg,#1A1A20,#141418)] p-5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-zt-cyan">{r.contract_id}</span>
                <StatusChip status={r.status} />
                <button
                  onClick={() => setReceiptFor(r.contract_id)}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-line bg-ink px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-zt-teal/50 hover:text-zt-teal"
                >
                  <Eye size={13} /> Full receipt (English / हिंदी)
                </button>
              </div>
              {r.plain_language_receipt && (
                <p className="mt-2.5 text-[15px] leading-relaxed text-slate-300">{r.plain_language_receipt}</p>
              )}
            </article>
          ))}
        </div>
      )}
      {receiptFor && <ReceiptModal contractId={receiptFor} onClose={() => setReceiptFor(null)} />}
    </section>
  )
}

const DECIDED = ['COMMITTED', 'REJECTED', 'ESCALATED']

export function AppealSection({ tQ, alias }) {
  const { data, error, loading, refresh } = tQ
  const options = useMemo(
    () => (data?.actions_affecting_you || []).filter((a) => DECIDED.includes(a.status)),
    [data],
  )
  const [cid, setCid] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [fail, setFail] = useState(null)
  const selected = cid || options[0]?.contract_id || ''

  async function submit(e) {
    e.preventDefault()
    if (!selected || !reason.trim()) return
    setBusy(true)
    setFail(null)
    setResult(null)
    try {
      const out = await api.post(`/contracts/${selected}/appeal`, { by: alias, reason: reason.trim() })
      setResult(out)
      setReason('')
      refresh()
    } catch (err) {
      setFail(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Appeal a decision">
      <SectionHead kicker="Appeal a decision" title="If a decision about you looks wrong, say so." />
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && !!data && options.length === 0}
        emptyText="Nothing to appeal yet. When a finished decision affects you, you can ask for it to be looked at again here."
        onRetry={refresh}
      />
      {data && options.length > 0 && (
        <>
          <p className="mb-4 max-w-[620px] text-[14px] leading-relaxed text-slate-400">
            Appeals go to the Courtroom: a judge agent with fresh eyes re-reads the full record.
            If a decision is overturned, a learning note is written for the agent who suggested
            it — for information only; it never changes anything on its own.
          </p>
          <form onSubmit={submit} className="max-w-[620px] space-y-3">
            <select
              value={selected}
              onChange={(e) => setCid(e.target.value)}
              className="w-full cursor-pointer rounded-xl border border-line bg-panel2 px-3 py-2.5 text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
            >
              {options.map((a) => (
                <option key={a.contract_id} value={a.contract_id}>
                  {plainAction(a)} · {statusWord(a.status)}
                </option>
              ))}
            </select>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder="Why should this decision be reviewed? Plain words are fine."
              className="w-full rounded-xl border border-line bg-panel px-4 py-3 text-[15px] leading-relaxed text-slate-100 outline-none placeholder:text-slate-500 focus:border-zt-cyan/60"
            />
            <ActionButton busy={busy} className="py-2" tone="escalate">
              <Scale size={13} /> Submit appeal
            </ActionButton>
          </form>
          {fail && <p className="mt-3 text-sm text-red-400">{fail.message}</p>}
          {result && (
            <div className="mt-4 max-w-[620px] rounded-xl border border-zt-teal/30 bg-zt-teal/5 px-4 py-3 text-[15px] leading-relaxed text-slate-200">
              <p>
                Courtroom outcome:{' '}
                <span className="font-semibold uppercase text-zt-teal">{result.courtroom_review.outcome}</span>
                {' · '}this decision is now <span className="font-medium">{statusWord(result.status)}</span>
              </p>
              <p className="mt-1 text-slate-300">{result.courtroom_review.reasoning}</p>
              {result.learning_note && (
                <p className="mt-1 text-xs text-slate-500">Learning note recorded for the proposing agent (informational only).</p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}

export function HoldsSection({ tQ }) {
  const { data } = tQ
  if (!data) return null
  return (
    <section aria-label="What ZeroTape holds about you">
      <SectionHead kicker="Your record" title="What ZeroTape holds about you — and what it never uses." />
      <div className="grid gap-8 text-[14px] leading-relaxed sm:grid-cols-2">
        <div>
          <p className="mb-2 font-semibold uppercase tracking-wide text-slate-500">Data held about you</p>
          <ul className="list-inside list-disc space-y-1 text-slate-300">
            {(data.data_held || []).map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
          <p className="mt-3 text-slate-400">
            Used for you: {(data.data_used_for_you || []).join(' · ')}.
          </p>
        </div>
        <div>
          <p className="mb-2 font-semibold uppercase tracking-wide text-slate-500">Never used</p>
          <div className="flex flex-wrap gap-1.5">
            {(data.never_used || []).map((n) => (
              <span key={n} className="rounded-full bg-panel2 px-2.5 py-1 text-[12px] text-slate-300">
                {plainTrait(n)}
              </span>
            ))}
          </div>
          <p className="mt-3 text-slate-400">{data.contact_rule}</p>
        </div>
      </div>
    </section>
  )
}

export function EvidenceExplainerSection() {
  return (
    <section aria-label="Your work and the Evidence Engine">
      <SectionHead kicker="Your work & evidence" title="How your work is checked." />
      <p className="max-w-[640px] text-[15.5px] leading-[1.7] text-slate-300">
        When your teacher checks class work for similarity, they submit it to the Evidence Engine
        themselves — <span className="text-slate-100">students never upload anything here</span>.
        The engine reports how similar the work looks, one check at a time — never a single
        “copying percentage” and never a verdict; a teacher reads it and decides, often with a
        short viva (a brief talk) where you explain your own work. Every decision that affects
        you lands under <span className="text-slate-100">My receipts</span> above, and you can
        appeal it from this page.
      </p>
    </section>
  )
}
