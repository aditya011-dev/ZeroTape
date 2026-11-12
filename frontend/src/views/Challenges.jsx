import { useState } from 'react'
import { api, getRole } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel, PanelState, fmtTs } from '../components/ui'
import PageHead from '../components/PageHead'
import { contractHeadline } from '../plain'

const APPROVER_LABELS = { mentor: 'mentor', teacher: 'teacher', assistant: "Dean's Assistant" }

// Questioned decisions (beta.29 — one list, one name): every time a
// person pushed back on a decision, in one place. Two strengths of a
// person's authority live here: anyone can QUESTION a decision and a
// checker answers from the whole record (the decision stands, or it
// is overturned and a person has the final say) — and the Dean can
// stop one case outright and DIRECT it, which no checker sits over.
// Until beta.29 the two sat in separate panels with separate names;
// they are one record of pushback, so they share one list now,
// newest first. Learning notes written from a question are memories
// for people to read — they never change how the helpers behave.
//
// A direction is NOT a rule: it pauses one case, and later similar
// cases follow it until the Dean retires it or makes it a rule for
// everyone (which goes through the rule book as her own rule) — the
// Dean's retire / make-it-a-rule controls stay on her direction
// cards here, where they have always lived.
export default function Challenges() {
  const appealsQ = useApi('/appeals')
  const contractsQ = useApi('/contracts')
  const directivesQ = useApi('/directives')

  const appeals = Array.isArray(appealsQ.data) ? appealsQ.data : []
  const contracts = Array.isArray(contractsQ.data) ? contractsQ.data : []
  const byId = new Map(contracts.map((c) => [c.contract_id, c]))
  const allDirectives = Array.isArray(directivesQ.data) ? directivesQ.data : []
  const sources = allDirectives.filter((d) => d.kind === 'direct')
  const instances = allDirectives.filter((d) => d.kind === 'precedent')

  const items = [
    ...appeals.map((a) => ({ kind: 'question', at: a.created_at || '', appeal: a })),
    ...sources.map((d) => ({ kind: 'direction', at: d.created_at || '', directive: d })),
  ].sort((x, y) => String(y.at).localeCompare(String(x.at)))

  const loading = appealsQ.loading || directivesQ.loading
  const error = appealsQ.error || directivesQ.error

  return (
    <div>
      <PageHead
        title="Questioned decisions"
        intro="Every pushback on a decision — questions answered from the whole record, and the Dean's directions on cases she stopped. Newest first."
      />
      <Panel title="Questions and directions" kicker="The record">
        <p className="max-w-3xl text-sm leading-relaxed text-slate-300">
          When a person thinks a decision was wrong, they question it. A checker reads the whole
          record and answers: the decision stands, or it is overturned and goes to a person for
          the final say. The Dean needs no checker: she can stop one case outright and direct
          it — her word on a case is final. Every question, every direction and every answer is
          written down below.
        </p>
        <p className="mt-2 max-w-3xl text-xs leading-relaxed text-slate-500">
          Learning notes are memories for people to read. They never change how the helpers behave
          on their own.
        </p>

        <PanelState
          loading={loading}
          error={error}
          empty={!loading && !error && items.length === 0}
          emptyText="No questioned decisions yet."
          onRetry={() => {
            appealsQ.refresh()
            directivesQ.refresh()
          }}
        />

        {items.length > 0 && (
          <div className="mt-4 space-y-3">
            {items.map((item) =>
              item.kind === 'question' ? (
                <QuestionArticle
                  key={`q-${item.appeal.appeal_id || `${item.appeal.contract_id}-${item.appeal.created_at}`}`}
                  appeal={item.appeal}
                  contract={byId.get(item.appeal.contract_id)}
                />
              ) : (
                <DirectionArticle
                  key={`d-${item.directive.id}`}
                  directive={item.directive}
                  followed={instances.filter((i) => i.precedent_id === item.directive.id)}
                  onChanged={directivesQ.refresh}
                />
              ),
            )}
          </div>
        )}
      </Panel>
    </div>
  )
}

function QuestionArticle({ appeal, contract }) {
  const headline = contract ? contractHeadline(contract) : `Decision ${appeal.contract_id}`
  const outcome = appeal.outcome || appeal.status
  const overturned = outcome === 'overturned'
  return (
    <article className="rounded-[12px] bg-panel2 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-zt-cyan/10 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-zt-cyan">
          Questioned
        </span>
        <h3 className="min-w-0 text-[15px] font-semibold leading-snug text-slate-100">{headline}</h3>
        {overturned ? (
          <span className="inline-flex items-center rounded-full bg-zt-yellow/10 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-zt-yellow">
            Decision overturned
          </span>
        ) : (
          <span className="inline-flex items-center rounded-full bg-panel px-2.5 py-1 text-[11px] font-semibold tracking-wide text-slate-300">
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
        <div className="mt-3 border-l-[3px] border-zt-teal bg-zt-teal/5 px-3 py-2">
          <p className="text-sm leading-relaxed text-slate-200">
            <span className="font-medium text-zt-teal">What we learned: </span>
            {appeal.learning_note}
          </p>
        </div>
      )}
    </article>
  )
}

function directiveStatusWords(d) {
  if (d.status === 'open') return `Waiting for the ${APPROVER_LABELS[d.needs_approval_from] || d.needs_approval_from}'s answer`
  if (d.status === 'satisfied') return 'Answered — approved for the case'
  if (d.status === 'declined') return 'Answered — said no for the case'
  return d.status
}

function DirectionArticle({ directive: d, followed, onChanged }) {
  const isDean = getRole() === 'dean'
  const [busyId, setBusyId] = useState('')
  const [note, setNote] = useState(null)

  async function act(action) {
    setBusyId(action)
    try {
      const out = await api.post(`/directives/${d.id}/${action}`, {})
      if (action === 'promote') {
        const p = out.proposal || {}
        setNote(
          p.kind === 'limit'
            ? 'Done — this is now a rule for everyone, running in the rule book.'
            : "Done — saved as the Dean's standing guidance in the rule book, since it does not hold a number the helpers can check. Later cases no longer pause for it.",
        )
      } else {
        setNote('Retired — later cases will no longer follow this direction.')
      }
      onChanged?.()
    } catch (e) {
      setNote(e.message)
    } finally {
      setBusyId('')
    }
  }

  const caseHeadline = d.case
    ? contractHeadline({ action: d.case.action, params: d.case.params, status: d.previous_status })
    : `Decision ${d.contract_id}`

  return (
    <article className="rounded-[12px] bg-panel2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold leading-snug text-slate-100">
            <span className="rounded-full bg-zt-yellow/10 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-zt-yellow">
              The Dean directed
            </span>
            “{d.direction}”
          </p>
          <p className="mt-1.5 text-sm text-slate-400">
            On the case: {caseHeadline} · {fmtTs(d.created_at)}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-1.5">
          <span className="rounded-full bg-zt-yellow/10 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-zt-yellow">
            {directiveStatusWords(d)}
          </span>
          {d.retired ? (
            <span className="rounded-full bg-panel px-2.5 py-1 text-[11px] font-semibold tracking-wide text-slate-400">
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
      {note && <p className="mt-2 text-sm text-zt-teal">{note}</p>}
      {isDean && !d.retired && (
        <div className="mt-3 flex flex-wrap gap-2">
          <ActionButton busy={busyId === 'promote'} onClick={() => act('promote')}>
            Make it a rule for everyone
          </ActionButton>
          <ActionButton tone="danger" busy={busyId === 'retire'} onClick={() => act('retire')}>
            Retire this direction
          </ActionButton>
        </div>
      )}
    </article>
  )
}
