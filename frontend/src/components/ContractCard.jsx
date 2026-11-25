import { useEffect, useRef, useState } from 'react'
import { AlertOctagon, ChevronDown, ChevronUp, FileCheck2, PauseCircle, X } from 'lucide-react'
import { StatusChip, VoteChip, fmtTs } from './ui'
import ReceiptBlock from './ReceiptBlock'
import ChallengeBox from './ChallengeBox'
import { chipWord, contractHeadline, journeySteps, plainPolicy, plainVeto, statusWord, voteSegments, votesSummary } from '../plain'
import { api, getRole } from '../api'

const APPROVER_LABELS = { mentor: 'mentor', teacher: 'teacher', assistant: "Dean's Assistant" }

// The Dean's direction on this card (beta.20): while a case is paused the
// banner says who paused it, her exact words, and whose answer it waits
// for. A case paused by precedent says so plainly — it is following the
// Dean's direction on an earlier, similar case. After the answer, a
// quieter line keeps the pause on the record.
function DirectiveBanner({ contract: c }) {
  const d = c.directive
  if (!d) return null
  const who = APPROVER_LABELS[d.needs_approval_from] || d.needs_approval_from
  if (c.status === 'ON_HOLD') {
    return (
      <div className="mt-3 rounded-lg border border-zt-yellow/40 bg-zt-yellow/5 px-3.5 py-3">
        <p className="flex items-start gap-2 text-sm font-semibold leading-relaxed text-zt-yellow">
          <PauseCircle size={15} className="mt-0.5 shrink-0" />
          {d.kind === 'precedent' && d.source ? (
            <span>
              Following the Dean&apos;s direction from {fmtTs(d.source.created_at)} on a similar
              case — this case needs the {who}&apos;s OK first.
            </span>
          ) : (
            <span>Paused by the Dean — waiting for the {who}&apos;s answer.</span>
          )}
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
          <span className="font-medium text-slate-400">Her direction: </span>“{d.direction}”
        </p>
      </div>
    )
  }
  if (d.status === 'satisfied') {
    return (
      <p className="mt-2 text-[13px] leading-relaxed text-slate-400">
        The Dean paused this case once; the {who} approved it for this case, so it rests as
        decided.
      </p>
    )
  }
  if (d.status === 'declined') {
    return (
      <p className="mt-2 text-[13px] leading-relaxed text-slate-400">
        The Dean paused this case and the {who} said no for this case, so it was turned down.
      </p>
    )
  }
  return null
}

// One plain line from the precedents the brain attaches to every decision:
// what happened the last time this same kind of ask came up. Informational
// only — it never changed the outcome, and the line must never pretend it
// did. Falls back to the backend's own note when no list is present.
function precedentLine(c) {
  const list = Array.isArray(c?.precedents) ? c.precedents : []
  if (list.length > 0) {
    const w = statusWord(list[0]?.status)
    if (w) {
      return `Last time this came up, it was ${w}.${
        list.length > 1 ? ` There have been ${list.length} earlier decisions like this one.` : ''
      }`
    }
  }
  const note = typeof c?.precedent_note === 'string' ? c.precedent_note : ''
  if (note && !/^no similar/i.test(note)) return note
  return null
}

// Vote bar: one chunky pill bar split by outcome — lime approved, amber
// objected, rose blocked (veto), grey still waiting. Segments are sized by
// the real counts from plain.js; the legend line under it says the numbers.
function VoteBar({ contract: c }) {
  const seg = voteSegments(c)
  if (seg.total === 0) return null
  const parts = [
    { n: seg.approved, cls: 'bg-zt-teal', label: 'approved' },
    { n: seg.objected, cls: 'bg-zt-yellow', label: 'objected' },
    { n: seg.vetoed, cls: 'bg-zt-rose', label: 'blocked' },
    { n: seg.waiting, cls: 'bg-slate-500', label: 'waiting' },
  ].filter((p) => p.n > 0)
  return (
    <div
      className="mt-3 flex h-3.5 w-full gap-[2px] overflow-hidden bg-[#E7E5E0]"
      role="img"
      aria-label={votesSummary(c) || 'Vote results'}
    >
      {parts.map((p) => (
        <div
          key={p.label}
          className={p.cls}
          style={{ flexGrow: p.n, flexBasis: 0 }}
          title={`${p.n} ${p.label}`}
        />
      ))}
    </div>
  )
}

const STEP_DOT = {
  done: 'border-zt-teal bg-zt-teal',
  current: 'border-zt-cyan bg-zt-cyan/40',
  todo: 'border-line bg-transparent',
}
const STEP_DOT_FINAL = {
  done: 'border-zt-teal bg-zt-teal',
  blocked: 'border-zt-rose bg-zt-rose',
  human: 'border-zt-yellow bg-zt-yellow',
}

// Journey stepper: Asked → Discussed → Voted → Done / Blocked / Sent to a
// human. Dots + tiny labels, wraps on a phone screen.
function JourneyStepper({ contract: c }) {
  const steps = journeySteps(c)
  return (
    <ol className="mt-3 flex flex-wrap items-center gap-y-1.5" aria-label="How far this request has got">
      {steps.map((s, i) => {
        const isFinal = i === steps.length - 1
        const dotCls =
          isFinal && s.state === 'done' ? STEP_DOT_FINAL[s.tone] || STEP_DOT.done : STEP_DOT[s.state]
        const prevDone = i > 0 && steps[i - 1].state === 'done'
        return (
          <li key={s.label} className="flex items-center">
            {i > 0 && (
              <span className={`mx-1.5 text-xs font-bold ${prevDone ? 'text-zt-teal' : 'text-slate-600'}`} aria-hidden="true">
                →
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <span className={`h-3 w-3 shrink-0 rounded-full border-2 ${dotCls}`} />
              <span className={`text-[11px] font-medium ${s.state === 'todo' ? 'text-slate-500' : 'text-slate-300'}`}>
                {s.label}
              </span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function subjectOf(c) {
  const p = c.params || {}
  const bits = []
  if (p.module) bits.push(p.module)
  if (p.student) bits.push(`student ${p.student}`)
  if (p.tas !== undefined) bits.push(`${p.tas} teaching assistant${p.tas === 1 ? '' : 's'}`)
  if (p.weeks !== undefined) bits.push(`${p.weeks} weeks`)
  if (p.days !== undefined) bits.push(`${p.days} days`)
  if (p.topic) bits.push(p.topic)
  return bits.join(' · ')
}

// The prepared fresh version of a caught proposal (fixing pass):
// a REAL object the backend prepared with the personal information
// left out. Only the proposer's own seat (or the Dean) may send it;
// sending runs the full usual negotiation again. After the send the
// box says what actually happened to the fresh proposal.
const PROPOSER_ROLES = {
  Dean: ['dean'], Mentor: ['teacher', 'mentor'], Student: ['student'],
  Assistant: ['assistant'], Developer: ['developer'],
}
function ReworkBox({ contract: c }) {
  const role = getRole()
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null)
  const [error, setError] = useState(null)
  const maySend = role === 'dean' || (PROPOSER_ROLES[c.proposer] || []).includes(role)
  if (!maySend) return null
  if (done) {
    return <p className="mt-2 text-sm font-medium leading-relaxed text-zt-teal">{done}</p>
  }
  async function send() {
    setBusy(true)
    setError(null)
    try {
      const out = await api.post(`/contracts/${c.contract_id}/rework`, {})
      setDone(
        out?.plain?.chip === 'Approved'
          ? 'Sent — and the fresh proposal was approved. It rests in the Decisions list with its own receipt.'
          : `Sent — the fresh proposal is now a case of its own: ${out?.plain?.line1 || 'see the Decisions list'}.`,
      )
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-2.5">
      <button
        onClick={send}
        disabled={busy}
        className="inline-flex items-center gap-1.5 rounded-md bg-zt-teal px-3 py-2 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
      >
        {busy ? 'Sending…' : 'Send the fixed proposal'}
      </button>
      <span className="ml-2.5 text-xs leading-relaxed text-slate-400">
        {c.plain.rework.note}
      </span>
      {error && <p className="mt-1.5 text-xs font-medium text-zt-rose">{error}</p>}
    </div>
  )
}

// Shared contract card, plain-language first (v2.0.0-beta.2): the top of the
// card says what was asked and what happened, in a few simple words. All the
// raw negotiation detail — contract id, raw action, individual votes and
// objection text — lives behind the "Details" toggle and in the Receipt.
// Developer surfaces (Controller / Telemetry) keep the full raw view.
export function ContractCard({ contract: c, onOpenReceipt, footer = null, challenge = true }) {
  const [detailsOpen, setDetailsOpen] = useState(false)
  const objections = c.objections || []
  const votes = c.votes || {}
  const vetoes = objections.filter((o) => o.hard_veto)
  const concerns = objections.filter((o) => !o.hard_veto)
  const summary = votesSummary(c)
  const subject = subjectOf(c)
  const settled = c.status === 'COMMITTED' || c.status === 'REJECTED'
  // A paused case was decided and carries its receipt — it is shown too.
  const decided = settled || c.status === 'ON_HOLD'
  const appealable = settled || c.status === 'ESCALATED'
  const precedent = precedentLine(c)
  return (
    <article className="rounded-[14px] border border-line bg-panel p-5 ios-shadow sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 text-[17px] font-semibold leading-snug text-slate-50">{contractHeadline(c)}</h3>
        <StatusChip status={c.status} word={chipWord(c)} />
      </div>
      <p className="mt-0.5 text-xs text-slate-500">
        asked by <span className="text-slate-300">{c.proposer}</span>
      </p>

      <JourneyStepper contract={c} />

      <DirectiveBanner contract={c} />

      {vetoes.length > 0 && (
        <div className="mt-3 rounded-[10px] border border-zt-yellow/40 bg-zt-yellow/5 px-3.5 py-3">
          {c.plain?.fixing ? (
            <>
              <p className="text-sm font-semibold leading-relaxed text-slate-100">
                {c.plain.fixing.headline}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-slate-300">
                {c.plain.fixing.happened}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-slate-300">
                {c.plain.fixing.next}
              </p>
            </>
          ) : (
            <p className="text-sm leading-relaxed text-slate-200">{plainVeto(vetoes[0])}</p>
          )}
          {c.plain?.rework && <ReworkBox contract={c} />}
        </div>
      )}

      {c.rationale && (
        <p className="mt-2 text-sm leading-relaxed text-slate-300">
          <span className="font-medium text-slate-400">Reason given: </span>
          {c.rationale}
        </p>
      )}

      {precedent && (
        <p className="mt-2 text-[13px] leading-relaxed text-slate-400">
          <span className="font-medium text-slate-300">Before: </span>
          {precedent}
        </p>
      )}

      <VoteBar contract={c} />
      {summary && <p className="mt-2 text-[13px] font-medium leading-relaxed text-slate-300">{summary}</p>}
      {!summary && voteSegments(c).total > 0 && (
        <p className="mt-2 text-[13px] font-medium leading-relaxed text-slate-400">
          Agents: no votes cast — nobody could settle this, so it went to a human.
        </p>
      )}

      {concerns.length > 0 && (
        <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
          {concerns.length} concern{concerns.length === 1 ? '' : 's'} raised by the agents — see Details.
        </p>
      )}

      {Array.isArray(c.policy_citations) && c.policy_citations.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {c.policy_citations.map((pc, i) => (
            <span key={i} className="rounded bg-ink px-2 py-0.5 text-[10px] text-slate-400">
              Rule: {plainPolicy(pc)}
            </span>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {onOpenReceipt && !settled && (
          <button
            onClick={() => onOpenReceipt(c.contract_id)}
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-ink px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-zt-teal/50 hover:text-zt-teal"
          >
            <FileCheck2 size={13} /> Receipt
          </button>
        )}
        <button
          onClick={() => setDetailsOpen((v) => !v)}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-slate-400 transition hover:text-slate-200"
          aria-expanded={detailsOpen}
        >
          {detailsOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />} Details
        </button>
        {footer}
      </div>

      {detailsOpen && (
        <div className="cv-fade-quick mt-3 space-y-3 border-t border-line/60 pt-3">
          <p className="text-[12px] leading-relaxed text-slate-500">
            {subject && <>{subject} · </>}
            {Array.isArray(c.affected_agents) && c.affected_agents.length > 0 && (
              <>looked at by {c.affected_agents.join(', ')}</>
            )}
          </p>

          {objections.length > 0 && (
            <ul className="space-y-1.5">
              {objections.map((o, i) => (
                <li
                  key={i}
                  className={`flex items-start gap-2 rounded-md border px-2.5 py-1.5 text-xs leading-relaxed ${
                    o.hard_veto
                      ? 'border-zt-yellow/40 bg-zt-yellow/5 text-slate-200'
                      : 'border-orange-400/30 bg-orange-400/5 text-slate-300'
                  }`}
                >
                  <span>
                    <span className="font-semibold">{o.by}</span>: {o.reason}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {Object.keys(votes).length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(votes).map(([agent, vote]) => (
                <VoteChip key={agent} agent={agent} vote={vote} />
              ))}
            </div>
          )}
        </div>
      )}

      {decided && (
        <div className="mt-4 border-t border-line/60 pt-3.5">
          <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-zt-teal">
            Receipt — proof of this decision
          </p>
          <ReceiptBlock contractId={c.contract_id} compact />
        </div>
      )}

      {appealable && challenge && (
        <div className="mt-4 border-t border-line/60 pt-3.5">
          <ChallengeBox contract={c} />
        </div>
      )}
    </article>
  )
}

// Receipt modal: a focused overlay around the same ReceiptBlock the
// settled contract cards show inline (QR + short hash + EN/हिंदी toggle).
// Used where a card can't carry the receipt inline — the Assistant queue
// and the Student receipts list.
export function ReceiptModal({ contractId, onClose }) {
  // The modal fades in on the console's fade, and fades out before it
  // unmounts (fades only — the motion language, 2026-11-07).
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef(null)
  useEffect(() => () => clearTimeout(closeTimer.current), [])
  function requestClose() {
    if (closing) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onClose()
      return
    }
    setClosing(true)
    closeTimer.current = setTimeout(onClose, 150)
  }
  return (
    <div
      className={`fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4 ${
        closing ? 'opacity-0 transition-opacity duration-150 ease-out' : 'cv-fade-quick'
      }`}
      onClick={requestClose}
    >
      <div
        className="ios-sheet-in ios-shadow-lg zt-scroll max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-t-[20px] border border-line bg-panel sm:rounded-[20px]"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sticky top-0 flex items-center gap-2 border-b border-line bg-panel px-5 py-4">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-zt-teal">Receipt</p>
            <h2 className="mt-0.5 text-lg font-semibold leading-tight text-slate-50">
              Proof of this decision
            </h2>
          </div>
          <button
            onClick={requestClose}
            className="ml-auto rounded-md p-1.5 text-slate-400 transition hover:bg-panel2 hover:text-slate-100"
            aria-label="Close receipt"
          >
            <X size={18} />
          </button>
        </header>
        <div className="p-5 sm:p-6">
          <ReceiptBlock contractId={contractId} />
        </div>
      </div>
    </div>
  )
}
