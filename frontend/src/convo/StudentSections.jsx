import { useMemo, useState } from 'react'
import { ChevronDown, Eye, Scale } from 'lucide-react'
import { api } from '../api'
import { ActionButton, PanelState, StatusChip } from '../components/ui'
import { ReceiptModal } from '../components/ContractCard'
import { SectionHead } from './Watching'
import { plainAction, plainTrait, statusWord } from '../plain'

// The student's own record, as designed sections under their
// conversation. One transparency fetch feeds everything — exactly
// the data the backend holds for this student, nothing invented,
// and never another student's.
//
// beta.29 folded the six sections into three, by the student's own
// jobs: "Your deadlines" (the work and its weight), "Decisions
// about you" (each decision with its receipt and the question form
// inside the same card — the old separate Receipts and Appeal
// sections lived apart and asked the student to match them up by
// hand), and "What ZeroTape holds about you" (notes, the data held,
// and how work is checked — one honest page about the record).

const BAND_STYLES = {
  low: 'bg-zt-teal/10 text-zt-teal',
  moderate: 'bg-zt-cyan/10 text-zt-cyan',
  high: 'bg-zt-yellow/10 text-zt-yellow',
  critical: 'bg-zt-rose/10 text-zt-rose',
}

export const LOAD_LINES = {
  low: 'Your next two weeks look light.',
  moderate: 'Your next two weeks look manageable.',
  high: 'Your next two weeks look heavy.',
  critical: 'Your next two weeks look very heavy.',
}

export function daysLeft(due) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((Date.parse(due) - today.getTime()) / 86400000)
}

// A small subhead inside the merged "What ZeroTape holds" section —
// the three blocks keep their names, without three big titles.
function SubHead({ children }) {
  return <h3 className="mb-3 text-[16px] font-semibold text-slate-100">{children}</h3>
}

// ---------- 1 · Your deadlines ----------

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
    <section id="student-load" aria-label="Your deadlines" className="mb-12">
      <SectionHead kicker="Your next two weeks" title="Your deadlines" />
      <PanelState loading={loading} error={error} empty={!loading && !error && !data} onRetry={refresh} />
      {data && load && (
        <div className="ios-shadow overflow-hidden rounded-[14px] border border-line bg-panel">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-4">
            <p className="text-[15.5px] leading-relaxed text-slate-200">
              Your workload is{' '}
              <span className="font-semibold text-slate-50">{load.score} out of 100</span>.
              {LOAD_LINES[load.band] ? ` ${LOAD_LINES[load.band]}` : ''}
            </p>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-1 text-[12px] font-semibold ${BAND_STYLES[load.band] || BAND_STYLES.low}`}
            >
              {load.band} load
            </span>
            <p className="w-full text-[13px] leading-relaxed text-slate-500">
              Worked out from your deadlines, how much each piece of work is worth, and your grade
              trend. Nothing else about you is ever scored.
            </p>
          </div>

          <div id="student-deadlines" className="border-t border-line px-5">
            {deadlines.length === 0 ? (
              <p className="py-4 text-[15px] text-slate-400">
                No deadlines on record for you — new ones appear here as your teachers set them.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {deadlines.map((d) => {
                  const left = daysLeft(d.due_date)
                  return (
                    <li key={d.id} className="flex flex-wrap items-center gap-2 py-3">
                      <span className="rounded-md bg-panel2 px-2 py-0.5 text-[12px] font-semibold text-slate-300">{d.module}</span>
                      <span className="text-[15px] text-slate-100">{d.title}</span>
                      <span className="ml-auto flex items-center gap-2.5 text-[12.5px] text-slate-500">
                        <span>worth {d.weight_pct}% of the grade</span>
                        <span className={`font-semibold ${left < 0 ? 'text-zt-rose' : left <= 3 ? 'text-zt-yellow' : 'text-slate-200'}`}>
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

          <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-4">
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
          {note && <p className="px-5 pb-4 text-[13px] leading-relaxed text-slate-400">{note}</p>}
        </div>
      )}
    </section>
  )
}

// ---------- 2 · Decisions about you ----------

const DECIDED = ['COMMITTED', 'REJECTED', 'ESCALATED']

// The question form, living inside the decision's own card (the old
// Appeal section's logic, word for word): the words go to the
// Courtroom, and the outcome is written back into this same card.
function QuestionFold({ contractId, alias, onDone }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [fail, setFail] = useState(null)

  async function submit(e) {
    e.preventDefault()
    if (!reason.trim()) return
    setBusy(true)
    setFail(null)
    setResult(null)
    try {
      const out = await api.post(`/contracts/${contractId}/appeal`, { by: alias, reason: reason.trim() })
      setResult(out)
      setReason('')
      onDone?.()
    } catch (err) {
      setFail(err)
    } finally {
      setBusy(false)
    }
  }

  if (result) {
    return (
      <div className="mt-3 rounded-[10px] bg-zt-teal/10 px-4 py-3 text-[14.5px] leading-relaxed text-slate-200">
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
    )
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 text-[14px] font-medium text-zt-teal"
      >
        <Scale size={14} /> Question this decision
        <ChevronDown size={14} className={`transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <form onSubmit={submit} className="mt-3 space-y-3">
          <p className="max-w-[620px] text-[13.5px] leading-relaxed text-slate-400">
            Your words go to the Courtroom: a judge agent with fresh eyes re-reads the full
            record. If a decision is overturned, a learning note is written for the agent who
            suggested it — for information only; it never changes anything on its own.
          </p>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            placeholder="Why should this decision be reviewed? Plain words are fine."
            className="w-full rounded-[10px] border border-line bg-panel px-4 py-3 text-[15px] leading-relaxed text-slate-100 outline-none placeholder:text-slate-500 focus:border-zt-cyan/60"
          />
          <ActionButton busy={busy} className="py-2" tone="escalate">
            Send it to be looked at again
          </ActionButton>
          {fail && <p className="text-sm text-zt-rose">{fail.message}</p>}
        </form>
      )}
    </div>
  )
}

export function DecisionsAboutYouSection({ tQ, alias }) {
  const { data, error, loading, refresh } = tQ
  const [receiptFor, setReceiptFor] = useState(null)
  const actions = data?.actions_affecting_you || []
  const receiptById = useMemo(() => {
    const m = new Map()
    for (const r of data?.receipts || []) m.set(r.contract_id, r)
    return m
  }, [data])
  return (
    <section aria-label="Decisions about you" className="mb-12">
      <SectionHead kicker="The record" title="Decisions about you" />
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && !!data && actions.length === 0}
        emptyText="No decision has been made about you yet. When the agents decide something that affects you, it lands here with its receipt — and a paused decision will say so, in plain words."
        onRetry={refresh}
      />
      {data && actions.length > 0 && (
        <div className="space-y-3">
          {actions.map((a) => {
            const r = receiptById.get(a.contract_id)
            return (
              <article
                key={a.contract_id}
                className="ios-shadow rounded-[14px] border border-line bg-panel p-5"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <p className="text-[16px] font-medium text-slate-50">{plainAction(a)}</p>
                  <StatusChip status={a.status} />
                  {r && (
                    <button
                      onClick={() => setReceiptFor(a.contract_id)}
                      className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-panel2 px-3 py-1.5 text-[12.5px] font-medium text-slate-200 transition hover:text-zt-teal"
                    >
                      <Eye size={13} /> Full receipt (English / हिंदी)
                    </button>
                  )}
                </div>
                {a.status === 'ON_HOLD' && (
                  <p className="mt-2 text-[14.5px] leading-relaxed text-slate-300">
                    This decision is paused by the Dean while she looks at the case again. Nothing
                    moves until she has her answer.
                  </p>
                )}
                {r?.plain_language_receipt && (
                  <p className="mt-2.5 text-[15px] leading-relaxed text-slate-300">{r.plain_language_receipt}</p>
                )}
                {DECIDED.includes(a.status) && (
                  <QuestionFold contractId={a.contract_id} alias={alias} onDone={refresh} />
                )}
              </article>
            )
          })}
        </div>
      )}
      {receiptFor && <ReceiptModal contractId={receiptFor} onClose={() => setReceiptFor(null)} />}
    </section>
  )
}

// ---------- 3 · What ZeroTape holds about you ----------

// Notes and warnings on your record (beta.22, Part E): written by your
// teachers and mentors in their own words, always visible to you here.
// A warning never changes a mark by itself — this block only shows
// the words, exactly as they were recorded.
export function NotesSection({ tQ, bare = false }) {
  const { data } = tQ
  const notes = data?.notes_on_record || []
  if (!data) return null
  return (
    <div>
      {bare ? (
        <SubHead>Notes and warnings, in their own words</SubHead>
      ) : (
        <SectionHead
          kicker="On your record"
          title="Notes and warnings, in their own words."
          tone="text-zt-yellow"
        />
      )}
      {notes.length === 0 ? (
        <p className="max-w-[640px] text-[15px] leading-relaxed text-slate-300">
          Nothing is recorded on your record — no notes, no warnings. If a teacher or your mentor
          ever writes one, it will appear here, word for word.
        </p>
      ) : (
        <ul className="max-w-[760px] space-y-2.5">
          {notes.map((n) => (
            <li key={n.id} className="rounded-[12px] bg-panel2 px-4 py-3">
              <p className="text-[12.5px] font-semibold uppercase tracking-[0.06em] text-zt-yellow">
                {n.kind}
                {n.module ? ` · ${n.module}` : ''} · recorded by {n.by_name}
              </p>
              <p className="mt-1 text-[15px] leading-relaxed text-slate-100">“{n.text}”</p>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3.5 max-w-[640px] text-[13.5px] leading-relaxed text-slate-500">
        {data.notes_words ||
          'A warning never changes a mark by itself. If one of these looks wrong, you can question it from this page.'}
      </p>
    </div>
  )
}

export function HoldsSection({ tQ, bare = false }) {
  const { data } = tQ
  if (!data) return null
  return (
    <div>
      {bare ? (
        <SubHead>What is held — and what is never used</SubHead>
      ) : (
        <SectionHead kicker="Your record" title="What ZeroTape holds about you — and what it never uses." />
      )}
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
    </div>
  )
}

export function EvidenceExplainerSection({ bare = false }) {
  return (
    <div>
      {bare ? (
        <SubHead>How your work is checked</SubHead>
      ) : (
        <SectionHead kicker="Your work & evidence" title="How your work is checked." />
      )}
      <p className="max-w-[640px] text-[15px] leading-[1.7] text-slate-300">
        When your teacher checks class work for similarity, they submit it to the Evidence Engine
        themselves — <span className="text-slate-100">students never upload anything here</span>.
        The engine reports how similar the work looks, one check at a time — never a single
        “copying percentage” and never a verdict; a teacher reads it and decides, often with a
        short viva (a brief talk) where you explain your own work. Every decision that affects
        you lands under <span className="text-slate-100">Decisions about you</span> above, and you
        can question it right in its card.
      </p>
    </div>
  )
}

// The three blocks under one head: notes and warnings, the data held
// (and never used), and how work is checked.
// Checked work (beta.44): the student's own CONFIRMED marks only.
// A suggestion is the teacher's working note and is never shown to a
// student — this section appears only once a teacher has confirmed
// a mark, and only ever the student's own.
function CheckedWorkSection({ tQ, bare = false }) {
  const rows = tQ?.data?.checked_work || []
  if (!rows.length) return null
  const inner = (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <p key={i} className="text-sm leading-relaxed text-slate-300">
          {r.assessment}
          {r.module ? ` (${r.module})` : ''} — your teacher confirmed your mark:{' '}
          <span className="font-medium text-slate-100">{r.final_mark}</span>
        </p>
      ))}
      <p className="text-xs leading-relaxed text-slate-500">
        Marks appear here only after your teacher has checked the work and confirmed the
        mark themselves.
      </p>
    </div>
  )
  if (bare) return inner
  return (
    <section aria-label="Your checked work">
      <SectionHead kicker="Your record" title="Your checked work" />
      {inner}
    </section>
  )
}

export function WhatZeroTapeHoldsSection({ tQ }) {
  const { data } = tQ
  if (!data) return null
  return (
    <section aria-label="What ZeroTape holds about you" className="mb-12">
      <SectionHead kicker="Your record" title="What ZeroTape holds about you" />
      <div className="space-y-10">
        <NotesSection tQ={tQ} bare />
        <CheckedWorkSection tQ={tQ} bare />
        <HoldsSection tQ={tQ} bare />
        <EvidenceExplainerSection bare />
      </div>
    </section>
  )
}
