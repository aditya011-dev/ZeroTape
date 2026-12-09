import { Printer } from 'lucide-react'
import { useApi } from '../hooks'
import { ChunkBar, Panel, PanelState } from './ui'
import { countWords } from '../convo/sentences'

// The weekly digest — designed as a report card for a busy teacher, the
// easiest thing in the product to read (~20 seconds):
//   · plain-words headlines, no jargon, no tables of numbers
//   · one traffic-light colour per line (the console's semantic system):
//     lime = fine, amber = keep an eye on it, pinkish-red = act now
//   · simple bars, never raw dumps
// Every number is real: GET /learning/digest (appeals, feedback, lessons)
// plus GET /students/at-risk, GET /modules and GET /misconceptions,
// aggregated here in the browser. Nothing is invented or estimated.

function Dot({ tone }) {
  const cls = tone === 'rose' ? 'bg-zt-rose' : tone === 'amber' ? 'bg-zt-yellow' : 'bg-zt-teal'
  return <span className={`mt-2 h-3 w-3 shrink-0 rounded-full ${cls}`} aria-hidden="true" />
}

function Bar({ pct, tone }) {
  return <ChunkBar pct={pct} tone={tone === 'rose' ? 'rose' : tone === 'amber' ? 'amber' : 'lime'} />
}

export default function DigestPanel({ kicker }) {
  const digestQ = useApi('/learning/digest')
  const riskQ = useApi('/students/at-risk')
  const modulesQ = useApi('/modules')
  const miscQ = useApi('/misconceptions')

  const loading = digestQ.loading || riskQ.loading || modulesQ.loading || miscQ.loading
  const error = digestQ.error || riskQ.error || modulesQ.error || miscQ.error
  const refresh = () => {
    digestQ.refresh()
    riskQ.refresh()
    modulesQ.refresh()
    miscQ.refresh()
  }

  const digest = digestQ.data
  const atRisk = riskQ.data?.at_risk || []
  const modules = Array.isArray(modulesQ.data) ? modulesQ.data : []
  const clusters = miscQ.data?.clusters || []

  // Students slipping, grouped by course — the headline a teacher wants.
  const slippingByModule = {}
  for (const s of atRisk) {
    for (const mod of s.modules || []) {
      slippingByModule[mod] = (slippingByModule[mod] || 0) + 1
    }
  }
  const moduleById = Object.fromEntries(modules.map((m) => [m.id, m]))
  const slippingRows = Object.entries(slippingByModule).sort((a, b) => b[1] - a[1])

  const lessons = digest?.misconception_lessons || {}
  const appeals = digest?.appeals || {}
  const feedback = digest?.feedback_gate || {}
  const maxCluster = Math.max(1, ...clusters.map((c) => c.size || 0))

  return (
    <Panel
      title="Your week at a glance"
      kicker={kicker}
      className="digest-print"
      right={
        <>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 transition hover:text-zt-teal"
          >
            <Printer size={13} /> Print
          </button>
          <button onClick={refresh} className="text-xs text-slate-400 transition hover:text-zt-teal">
            Refresh
          </button>
        </>
      }
    >
      <PanelState loading={loading} error={error} onRetry={refresh} />
      {!loading && !error && digest && (
        <div className="space-y-5">
          {/* Headline */}
          {atRisk.length > 0 ? (
            <p className="flex items-start gap-2.5 text-xl font-semibold leading-snug text-slate-50">
              <Dot tone="rose" />
              <span>
                {atRisk.length} student{atRisk.length === 1 ? ' is' : 's are'} slipping this week —{' '}
                {atRisk.map((s) => s.alias).join(', ')}. A short check-in now beats a rescue later.
              </span>
            </p>
          ) : (
            <p className="flex items-start gap-2.5 text-xl font-semibold leading-snug text-slate-50">
              <Dot tone="lime" />
              <span>Nobody is slipping this week. Every student&apos;s workload and grades look steady.</span>
            </p>
          )}

          {/* Slipping by course */}
          {slippingRows.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Where they are slipping
              </h3>
              <ul className="space-y-3">
                {slippingRows.map(([code, n]) => {
                  const m = moduleById[code]
                  const failPct = m ? Math.round((m.fail_rate <= 1 ? m.fail_rate * 100 : m.fail_rate)) : null
                  // Counts in words, never a rate dressed as "out of 100".
                  const failBelow = m && m.students != null
                    ? Math.round((m.fail_rate <= 1 ? m.fail_rate : m.fail_rate / 100) * m.students)
                    : null
                  return (
                    <li key={code}>
                      <p className="flex flex-wrap items-baseline gap-x-2 text-[15px] text-slate-200">
                        <span className="font-mono font-semibold text-zt-teal">{code}</span>
                        <span>
                          {n} student{n === 1 ? '' : 's'} slipping
                          {failBelow !== null && <> · {countWords(failBelow)} of {countWords(m.students)} students in the class are failing overall</>}
                        </span>
                      </p>
                      <div className="mt-1.5">
                        <Bar pct={failPct ?? 0} tone={m?.alert ? 'rose' : 'amber'} />
                      </div>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {/* Shared mistakes */}
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              What the class keeps getting wrong
            </h3>
            {clusters.length === 0 ? (
              <p className="flex items-start gap-2.5 text-sm text-slate-300">
                <Dot tone="lime" />
                <span>No shared mistakes right now — students are not tripping over the same question.</span>
              </p>
            ) : (
              <ul className="space-y-3">
                {clusters.slice(0, 3).map((c) => (
                  <li key={c.cluster_id}>
                    <p className="flex flex-wrap items-baseline gap-x-2 text-[15px] text-slate-200">
                      <span className="font-mono font-semibold text-zt-teal">{c.module}</span>
                      <span>
                        {c.size} student{c.size === 1 ? '' : 's'} missed the same question — {c.topic}
                      </span>
                    </p>
                    <div className="mt-1.5">
                      <Bar pct={((c.size || 0) / maxCluster) * 100} tone="amber" />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {lessons.pending_drafts > 0 && (
              <p className="mt-3 flex items-start gap-2.5 text-sm text-slate-300">
                <Dot tone="amber" />
                <span>
                  {lessons.pending_drafts} short lesson{lessons.pending_drafts === 1 ? '' : 's'} drafted
                  and waiting for your OK in this conversation — nothing reaches students until you approve it.
                </span>
              </p>
            )}
            {lessons.approved > 0 && (
              <p className="mt-2 flex items-start gap-2.5 text-sm text-slate-300">
                <Dot tone="lime" />
                <span>{lessons.approved} short lesson{lessons.approved === 1 ? '' : 's'} approved so far.</span>
              </p>
            )}
          </div>

          {/* Appeals + feedback */}
          <div className="grid gap-3 sm:grid-cols-2">
            <p className="flex items-start gap-2.5 rounded-lg bg-panel2 px-3 py-2.5 text-sm leading-relaxed text-slate-300">
              <Dot tone={appeals.total > 0 && appeals.overturned > 0 ? 'amber' : 'lime'} />
              <span>
                {appeals.total === 0
                  ? 'No appeals — no student has challenged a decision.'
                  : `${appeals.overturned} of ${appeals.total} appeals changed the original decision.`}
              </span>
            </p>
            <p className="flex items-start gap-2.5 rounded-lg bg-panel2 px-3 py-2.5 text-sm leading-relaxed text-slate-300">
              <Dot tone={feedback.unreviewed > 0 ? 'amber' : 'lime'} />
              <span>
                {feedback.unreviewed > 0
                  ? `${feedback.unreviewed} feedback note${feedback.unreviewed === 1 ? '' : 's'} waiting for a human read. Unread feedback changes nothing.`
                  : 'Feedback is all read — nothing is waiting.'}
              </span>
            </p>
          </div>

          <p className="border-t border-line/60 pt-3 text-[11px] leading-relaxed text-slate-600">
            {digest.note} Learning notes are reviewed by people and never change how the agents
            behave on their own.
          </p>
        </div>
      )}
    </Panel>
  )
}
