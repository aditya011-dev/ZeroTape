import { useApi } from '../hooks'
import { Panel, PanelState, fmtTs } from '../components/ui'
import { contractHeadline } from '../plain'

// Challenges: every time a person said a settled decision was wrong, and
// what the checker answered. The checker reads the whole record and
// either lets the decision stand or overturns it, in which case a person
// has the final say. Learning notes written from a challenge are memories
// for people to read — they never change how the helpers behave.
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
    </div>
  )
}
