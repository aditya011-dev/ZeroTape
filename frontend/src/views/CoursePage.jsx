import { useMemo, useState } from 'react'
import { ChunkBar, PanelState, StatusChip } from '../components/ui'
import { ContractCard, ReceiptModal } from '../components/ContractCard'
import PageHead from '../components/PageHead'
import { useNav } from '../convo/nav'
import { QuietLink } from '../convo/Thread'
import { SectionHead } from '../convo/Watching'
import { contractHeadline } from '../plain'

// One course, in full (beta.21) — the designed page that replaces the
// old "full picture" document. Hero stat moments first (how many are
// failing, how many students, where the limit sits), the health in
// sentences, who is waiting on whom, the open cases with their full
// cards, and what ZeroTape watches in this course. Every number and
// name comes from the modules, contracts, directives, misconceptions
// and at-risk responses — nothing is composed from anything else.
import { useApi } from '../hooks'

const APPROVER_LABELS = { mentor: 'The mentor', teacher: 'The teacher', assistant: "The Dean's Assistant" }
const OPEN = ['PROPOSED', 'OBJECTED', 'COUNTERED', 'VOTING', 'ESCALATED', 'ON_HOLD']

const COURSE_WATCHES = [
  ['Failing marks', 'who is below the line, and who is sliding towards it.'],
  ['Work that looks alike', 'shown to a person, never decided by the system.'],
  ['Weeks with too much work', 'when deadlines pile up on the same students.'],
  ['Deadlines that clash', 'across courses, before they land.'],
  ['The question the whole class keeps getting wrong', 'so it can be taught again, properly.'],
]

export default function CoursePage({ courseId }) {
  const { go } = useNav()
  const modulesQ = useApi('/modules')
  const contractsQ = useApi('/contracts')
  const directivesQ = useApi('/directives')
  const miscQ = useApi('/misconceptions')
  const riskQ = useApi('/students/at-risk')
  const [receiptFor, setReceiptFor] = useState(null)

  const modules = Array.isArray(modulesQ.data) ? modulesQ.data : []
  const m = modules.find((x) => x.id === courseId)
  const contracts = useMemo(
    () => (Array.isArray(contractsQ.data) ? contractsQ.data : []).filter((c) => (c.params || {}).module === courseId),
    [contractsQ.data, courseId],
  )
  const directives = Array.isArray(directivesQ.data) ? directivesQ.data : []
  const byContract = useMemo(() => new Map(contracts.map((c) => [c.contract_id, c])), [contracts])
  const openDirectives = directives.filter(
    (d) => byContract.has(d.contract_id) && d.status === 'open' && !d.retired,
  )
  const openCases = contracts.filter((c) => OPEN.includes(c.status))
  const settled = [...contracts]
    .filter((c) => c.status === 'COMMITTED' || c.status === 'REJECTED')
    .reverse()
    .slice(0, 4)
  const escalated = contracts.filter((c) => c.status === 'ESCALATED')
  const clusters = (miscQ.data?.clusters || []).filter((c) => c.module === courseId)
  const atRiskHere = (riskQ.data?.at_risk || []).filter((s) => (s.modules || []).includes(courseId))

  const loading = modulesQ.loading
  const out = m ? Math.round((m.fail_rate || 0) * 100) : 0
  const limit = m ? Math.round((m.threshold ?? 0.2) * 100) : 0

  return (
    <div>
      <PageHead
        kicker="One course, in full"
        title={m ? `${m.id} — ${m.name}.` : `${courseId}.`}
        intro={
          m
            ? m.alert
              ? 'This course needs attention. Here is the whole picture — what is happening, who is waiting on whom, and what ZeroTape is doing about it.'
              : 'This course is calm. Here is the whole picture — what is happening, who is waiting on whom, and what ZeroTape is watching.'
            : undefined
        }
      />
      <PanelState
        loading={loading}
        error={modulesQ.error}
        empty={!loading && !modulesQ.error && modulesQ.data && !m}
        emptyText={`No course called ${courseId} was returned.`}
        onRetry={modulesQ.refresh}
      />
      {m && (
        <div className="space-y-14">
          {/* hero stat moments */}
          <section aria-label="Course health">
            <div className="grid gap-10 sm:grid-cols-3">
              <div>
                <p className={`font-display text-[64px] font-medium leading-none tracking-tight ${m.alert ? 'text-zt-rose' : 'text-zt-teal'}`}>
                  {out}
                  <span className="text-[26px] text-slate-400"> / 100</span>
                </p>
                <p className="mt-2.5 text-[13px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Students failing
                </p>
                <p className="mt-1.5 text-[14px] leading-relaxed text-slate-400">
                  {m.alert
                    ? `Past the limit of ${limit} out of 100 — ZeroTape has stepped in.`
                    : `Under the limit of ${limit} out of 100.`}
                </p>
              </div>
              <div>
                <p className="font-display text-[64px] font-medium leading-none tracking-tight text-slate-50">
                  {m.students}
                </p>
                <p className="mt-2.5 text-[13px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Students in the course
                </p>
                <p className="mt-1.5 text-[14px] leading-relaxed text-slate-400">
                  {m.cohort ? `Cohort ${m.cohort}.` : ''}
                  {atRiskHere.length > 0 &&
                    ` ${atRiskHere.length} ${atRiskHere.length === 1 ? 'is' : 'are'} on the at-risk list right now.`}
                </p>
              </div>
              <div>
                <p className={`font-display text-[64px] font-medium leading-none tracking-tight ${openCases.length > 0 ? 'text-zt-yellow' : 'text-zt-teal'}`}>
                  {openCases.length}
                </p>
                <p className="mt-2.5 text-[13px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Cases still open
                </p>
                <p className="mt-1.5 text-[14px] leading-relaxed text-slate-400">
                  {openCases.length === 0
                    ? 'Every case in this course has been settled.'
                    : 'Listed below, with their full records.'}
                </p>
              </div>
            </div>
            <div className="mt-8 max-w-[640px]">
              <ChunkBar pct={out} tone={m.alert ? 'rose' : 'lime'} tickPct={limit} />
              <p className="mt-2 flex justify-between text-[11.5px] text-slate-500">
                <span>failing now: {out} out of 100</span>
                <span>the limit: {limit} out of 100</span>
              </p>
            </div>
            {(m.teacher || m.mentor || m.description) && (
              <p className="mt-6 max-w-[640px] text-[15px] leading-relaxed text-slate-300">
                {m.teacher && <>Taught by {m.teacher}. </>}
                {m.mentor && <>Mentor: {m.mentor}. </>}
                {m.description}
              </p>
            )}
          </section>

          {/* who is waiting on whom */}
          <section aria-label="Who is waiting on whom">
            <SectionHead kicker="Who is waiting on whom" title="Nobody should have to guess." tone="text-zt-cyan" />
            {openDirectives.length === 0 && escalated.length === 0 ? (
              <p className="text-[16px] leading-relaxed text-slate-300">
                Nobody is waiting on anyone in this course right now.
              </p>
            ) : (
              <ul className="space-y-3.5">
                {openDirectives.map((d) => (
                  <li key={d.id} className="flex items-baseline gap-3">
                    <span className="mt-[3px] h-2.5 w-2.5 shrink-0 translate-y-[-2px] rounded-full bg-zt-yellow" aria-hidden="true" />
                    <p className="text-[16px] leading-[1.6] text-slate-200">
                      <span className="font-semibold text-slate-50">
                        {APPROVER_LABELS[d.needs_approval_from] || 'A person'} is being waited on
                      </span>{' '}
                      — for the paused case: {(() => {
                        const h = contractHeadline({
                          action: byContract.get(d.contract_id)?.action,
                          params: byContract.get(d.contract_id)?.params,
                          status: byContract.get(d.contract_id)?.status,
                        })
                        return h.charAt(0).toLowerCase() + h.slice(1)
                      })()}
                      . The Dean's direction: “{d.direction}”
                    </p>
                  </li>
                ))}
                {escalated.length > 0 && (
                  <li className="flex items-baseline gap-3">
                    <span className="mt-[3px] h-2.5 w-2.5 shrink-0 translate-y-[-2px] rounded-full bg-zt-rose" aria-hidden="true" />
                    <p className="text-[16px] leading-[1.6] text-slate-200">
                      <span className="font-semibold text-slate-50">A person is being waited on</span>{' '}
                      — {escalated.length === 1 ? 'one decision from this course waits' : `${escalated.length} decisions from this course wait`}{' '}
                      at the Assistant's desk.{' '}
                      <QuietLink onClick={() => go({ name: 'decisions' })}>Open the decisions</QuietLink>
                    </p>
                  </li>
                )}
              </ul>
            )}
          </section>

          {/* the question the class keeps getting wrong */}
          {clusters.length > 0 && (
            <section aria-label="Shared mistakes in this course">
              <SectionHead kicker="Shared mistakes" title="The question the class keeps getting wrong." tone="text-zt-yellow" />
              <ul className="space-y-3">
                {clusters.map((c) => (
                  <li key={c.cluster_id} className="text-[16px] leading-[1.6] text-slate-200">
                    <span className="font-semibold text-slate-50">
                      {c.size} students missed “{c.question}”
                    </span>{' '}
                    — {c.wrong} of {c.attempts} attempts were wrong. A short lesson can be drafted
                    from it on the teaching desk; a teacher always says yes before students see it.
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* open cases */}
          {openCases.length > 0 && (
            <section aria-label="Open cases in this course">
              <SectionHead kicker="Open cases" title="Still being worked on." tone="text-zt-yellow" />
              <div className="space-y-4">
                {openCases.map((c) => (
                  <ContractCard key={c.contract_id} contract={c} onOpenReceipt={setReceiptFor} />
                ))}
              </div>
            </section>
          )}

          {/* settled decisions in this course */}
          {settled.length > 0 && (
            <section aria-label="Decisions in this course">
              <SectionHead kicker="Decisions in this course" title="What was decided here." />
              <ul className="divide-y divide-line/70">
                {settled.map((c) => (
                  <li key={c.contract_id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-3.5">
                    <span className="min-w-0 flex-1 text-[16px] leading-relaxed text-slate-100">
                      {contractHeadline(c)}
                    </span>
                    <StatusChip status={c.status} />
                    <QuietLink onClick={() => setReceiptFor(c.contract_id)}>Receipt</QuietLink>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* watching */}
          <section aria-label="What ZeroTape is watching in this course">
            <SectionHead kicker="In this course" title="What ZeroTape is watching." />
            <ul className="space-y-2.5">
              {COURSE_WATCHES.map(([label, line]) => (
                <li key={label} className="text-[15.5px] leading-relaxed text-slate-300">
                  <span className="font-semibold text-slate-100">{label}</span> — {line}
                </li>
              ))}
            </ul>
            <p className="mt-6 max-w-[640px] text-[15px] leading-relaxed text-slate-400">
              Every decision in this course carries its receipt — who asked, who agreed, what was
              decided, and the Dean's words where she gave them.{' '}
              <QuietLink onClick={() => go({ name: 'decisions' })}>See every decision and its receipt</QuietLink>
            </p>
          </section>
        </div>
      )}
      {receiptFor && <ReceiptModal contractId={receiptFor} onClose={() => setReceiptFor(null)} />}
    </div>
  )
}
