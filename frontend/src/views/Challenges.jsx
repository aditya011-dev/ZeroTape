import { useState } from 'react'
import { api, getRole } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel, PanelState, fmtTs } from '../components/ui'
import PageHead from '../components/PageHead'
import { contractHeadline } from '../plain'

const APPROVER_LABELS = { mentor: 'mentor', teacher: 'teacher', assistant: "Dean's Assistant" }

// Challenges: every time a person said a settled decision was wrong, and
// what the checker answered. The checker reads the whole record and
// either lets the decision stand or overturns it, in which case a person
// has the final say. Learning notes written from a challenge are memories
// for people to read — they never change how the helpers behave.
//
// Below the challenges sit the Dean's directions (beta.20): when the Dean
// stops a decision outright and directs that one case, no checker is
// involved at all. Each direction, the cases that followed it, and the
// Dean's retire / make-it-a-rule controls live in their own panel.
export default function Challenges() {
  const appealsQ = useApi('/appeals')
  const contractsQ = useApi('/contracts')

  const appeals = Array.isArray(appealsQ.data) ? appealsQ.data : []
  const shown = [...appeals].reverse()
  const contracts = Array.isArray(contractsQ.data) ? contractsQ.data : []
  const byId = new Map(contracts.map((c) => [c.contract_id, c]))

  const loading = appealsQ.loading
  const error = appealsQ.error

  return (
    <div className="space-y-5">
      <PageHead
        kicker="Challenges and directions"
        title="Questioned decisions, and the Dean's directions."
        intro="Two strengths of a person's authority: anyone can question a decision and a checker answers from the whole record — and the Dean can stop one case outright and direct it, which no checker sits over."
      />
      <Panel title="Challenges to decisions" kicker="Challenges">
        <p className="max-w-3xl text-sm leading-relaxed text-slate-300">
          When a person thinks a decision was wrong, they challenge it here. A checker reads the
          whole record and answers: the decision stands, or it is overturned and goes to a person
          for the final say. Every challenge and its answer is written down below.
        </p>
        <p className="mt-2 max-w-3xl text-xs leading-relaxed text-slate-500">
          Learning notes are memories for people to read. They never change how the helpers behave
          on their own.
        </p>

        <PanelState
          loading={loading}
          error={error}
          empty={!loading && !error && shown.length === 0}
          emptyText="No one has challenged a decision yet. When someone does, it will appear here."
          onRetry={appealsQ.refresh}
        />

        {shown.length > 0 && (
          <div className="mt-4 space-y-3">
            {shown.map((appeal) => {
              const contract = byId.get(appeal.contract_id)
              const headline = contract
                ? contractHeadline(contract)
                : `Decision ${appeal.contract_id}`
              const outcome = appeal.outcome || appeal.status
              const overturned = outcome === 'overturned'
              return (
                <article
                  key={appeal.appeal_id || `${appeal.contract_id}-${appeal.created_at}`}
                  className="rounded-lg border border-line bg-panel2 p-4"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="min-w-0 text-[15px] font-semibold leading-snug text-slate-100">
                      {headline}
                    </h3>
                    {overturned ? (
                      <span className="inline-flex items-center rounded-full border border-zt-yellow/40 bg-zt-yellow/10 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-zt-yellow">
                        Decision overturned
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full border border-line bg-panel px-2.5 py-1 text-[11px] font-semibold tracking-wide text-slate-300">
                        Decision stood
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    Challenged by {appeal.by} · {fmtTs(appeal.created_at)}
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                    <span className="font-medium text-slate-400">Why they challenged it: </span>
                    {appeal.reason}
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                    <span className="font-medium text-slate-400">What the checker said: </span>
                    {appeal.reasoning}
                  </p>
                  {appeal.learning_note && (
                    <div className="mt-3 border-l-2 border-zt-teal bg-zt-teal/5 px-3 py-2">
                      <p className="text-sm leading-relaxed text-slate-200">
                        <span className="font-medium text-zt-teal">What we learned: </span>
                        {appeal.learning_note}
                      </p>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </Panel>

      <DirectionsPanel />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Directions from cases — the Dean's standing instructions, one case at a
// time. A direction is NOT a rule: it pauses one case, and later similar
// cases follow it until the Dean retires it or makes it a rule for
// everyone (which goes through the rule book as her own rule).
// ---------------------------------------------------------------------------

function directiveStatusWords(d) {
  if (d.status === 'open') return `Waiting for the ${APPROVER_LABELS[d.needs_approval_from] || d.needs_approval_from}'s answer`
  if (d.status === 'satisfied') return 'Answered — approved for the case'
  if (d.status === 'declined') return 'Answered — said no for the case'
  return d.status
}

function DirectionsPanel() {
  const q = useApi('/directives')
  const all = Array.isArray(q.data) ? q.data : []
  const sources = all.filter((d) => d.kind === 'direct')
  const instances = all.filter((d) => d.kind === 'precedent')
  const isDean = getRole() === 'dean'
  const [busyId, setBusyId] = useState('')
  const [note, setNote] = useState({})

  async function act(d, action) {
    setBusyId(`${d.id}:${action}`)
    try {
      const out = await api.post(`/directives/${d.id}/${action}`, {})
      if (action === 'promote') {
        const p = out.proposal || {}
        setNote({
          [d.id]:
            p.kind === 'limit'
              ? 'Done — this is now a rule for everyone, running in the rule book.'
              : "Done — saved as the Dean's standing guidance in the rule book, since it does not hold a number the helpers can check. Later cases no longer pause for it.",
        })
      } else {
        setNote({ [d.id]: 'Retired — later cases will no longer follow this direction.' })
      }
      q.refresh()
    } catch (e) {
      setNote({ [d.id]: e.message })
    } finally {
      setBusyId('')
    }
  }

  return (
    <Panel
      title="Directions from cases"
      kicker="The Dean's own word"
      right={sources.length > 0 ? `${sources.length} direction${sources.length === 1 ? '' : 's'}` : undefined}
    >
      <p className="mb-4 text-sm leading-relaxed text-slate-400">
        When the Dean stops a decision and gives a direction, that one case is paused and the
        person she names answers for it. Later cases like it follow the same direction, until she
        retires it or makes it a rule for everyone. No checker sits over the Dean — her word on a
        case is final.
      </p>
      {q.loading && <PanelState>Loading the Dean&apos;s directions…</PanelState>}
      {q.error && <PanelState>Could not load the directions: {q.error}</PanelState>}
      {!q.loading && !q.error && sources.length === 0 && (
        <PanelState>No directions yet. When the Dean stops a decision and gives a direction, it will be listed here.</PanelState>
      )}
      <div className="space-y-3">
        {sources.map((d) => {
          const followed = instances.filter((i) => i.precedent_id === d.id)
          const caseHeadline = d.case
            ? contractHeadline({ action: d.case.action, params: d.case.params, status: d.previous_status })
            : `Decision ${d.contract_id}`
          return (
            <article key={d.id} className="rounded-lg border border-line bg-panel2 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold leading-snug text-slate-100">“{d.direction}”</p>
                  <p className="mt-1 text-sm text-slate-400">
                    On the case: {caseHeadline} · {fmtTs(d.created_at)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-1.5">
                  <span className="rounded-full border border-zt-yellow/40 bg-zt-yellow/10 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-zt-yellow">
                    {directiveStatusWords(d)}
                  </span>
                  {d.retired ? (
                    <span className="rounded-full border border-line bg-panel px-2.5 py-1 text-[11px] font-semibold tracking-wide text-slate-400">
                      Retired
                    </span>
                  ) : null}
                </div>
              </div>
              <p className="mt-2 text-[13px] leading-relaxed text-slate-400">
                {followed.length === 0
                  ? 'No later case has followed this direction yet.'
                  : `${followed.length} later case${followed.length === 1 ? '' : 's'} followed this direction:`}
              </p>
              {followed.length > 0 && (
                <ul className="mt-1.5 space-y-1">
                  {followed.map((f) => (
                    <li key={f.id} className="text-[13px] leading-relaxed text-slate-400">
                      ·{' '}
                      {f.case
                        ? contractHeadline({ action: f.case.action, params: f.case.params, status: f.previous_status })
                        : `Decision ${f.contract_id}`}{' '}
                      — {directiveStatusWords(f)}
                    </li>
                  ))}
                </ul>
              )}
              {note[d.id] && <p className="mt-2 text-sm text-zt-teal">{note[d.id]}</p>}
              {isDean && !d.retired && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <ActionButton busy={busyId === `${d.id}:promote`} onClick={() => act(d, 'promote')}>
                    Make it a rule for everyone
                  </ActionButton>
                  <ActionButton tone="danger" busy={busyId === `${d.id}:retire`} onClick={() => act(d, 'retire')}>
                    Retire this direction
                  </ActionButton>
                </div>
              )}
            </article>
          )
        })}
      </div>
    </Panel>
  )
}
