import { useMemo, useState } from 'react'
import { api, getRole } from '../api'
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

// A paused case waits on the subject's mentor or teacher — never on
// the Dean's Assistant (truth table, beta.22).
const APPROVER_LABELS = { mentor: 'The mentor', teacher: 'The teacher' }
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
  const role = getRole()
  const canTeach = role === 'teacher' || role === 'mentor'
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
                      <span className="font-semibold text-slate-50">
                        {escalated[0].waiting_on?.name || 'A person'} is being waited on
                      </span>{' '}
                      — {escalated.length === 1
                        ? 'one decision from this course waits with the teacher of this course, who will decide it'
                        : `${escalated.length} decisions from this course wait with their teachers — each one names on its record who it waits for`}
                      .{' '}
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

          {/* deadlines — the teacher's own job (beta.22, R2) */}
          {canTeach && <CourseDeadlines courseId={courseId} />}

          {/* notes and warnings — a person's own words (beta.22, Part E) */}
          {canTeach && <CourseNotes courseId={courseId} />}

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

// Deadlines in this course (beta.22, register R2): setting and moving
// deadlines is the teacher's own job — done here, on the course's own
// page, with no Dean and no Assistant in the path. Every change is
// written into the proof record with the old and new dates.
function CourseDeadlines({ courseId }) {
  const deadlinesQ = useApi(`/deadlines?module=${courseId}`)
  const studentsQ = useApi('/students')
  const [dates, setDates] = useState({})
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState('')
  const [fail, setFail] = useState('')
  const [form, setForm] = useState({ student_id: '', title: '', due_date: '', weight_pct: 10 })

  const rows = Array.isArray(deadlinesQ.data) ? deadlinesQ.data : []
  const students = Array.isArray(studentsQ.data) ? studentsQ.data : []

  async function move(d) {
    const next = dates[d.id] || d.due_date
    if (next === d.due_date) return
    setBusy(d.id); setFail(''); setNote('')
    try {
      const out = await api.patch(`/deadlines/${d.id}`, { due_date: next })
      setNote(`Moved: ${d.title} for ${d.student_id} — was due ${out.old_due_date}, now due ${out.due_date}. It is in the record.`)
      deadlinesQ.refresh()
    } catch (e) {
      setFail(e.message)
    } finally {
      setBusy('')
    }
  }

  async function add() {
    setFail(''); setNote('')
    try {
      const out = await api.post('/deadlines', {
        student_id: form.student_id, module: courseId, title: form.title,
        due_date: form.due_date, weight_pct: Number(form.weight_pct) || 10,
      })
      setNote(`Set: ${out.title} for ${out.student_id}, due ${out.due_date}. It is in the record.`)
      setForm({ student_id: '', title: '', due_date: '', weight_pct: 10 })
      deadlinesQ.refresh()
    } catch (e) {
      setFail(e.message)
    }
  }

  return (
    <section aria-label="Deadlines in this course">
      <SectionHead kicker="Deadlines" title="Deadlines in this course — yours to set." tone="text-zt-cyan" />
      <p className="mb-5 max-w-[640px] text-[15px] leading-relaxed text-slate-400">
        Deadlines for this course are your job — set them and move them here, and the change is
        saved in the record at once. When more time is approved for a student, their deadline
        here moves by itself.
      </p>
      {rows.length === 0 ? (
        <p className="text-[15.5px] text-slate-400">No deadlines are set in this course yet.</p>
      ) : (
        <ul className="max-w-[820px] divide-y divide-line/70">
          {rows.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <span className="min-w-[220px] flex-1">
                <span className="block text-[15.5px] font-medium text-slate-100">{d.title}</span>
                <span className="block text-[13px] text-slate-500">
                  For {d.student_id} · worth {d.weight_pct} out of 100 · due {d.due_date}
                </span>
              </span>
              <input type="date" value={dates[d.id] ?? d.due_date}
                onChange={(e) => setDates((s) => ({ ...s, [d.id]: e.target.value }))}
                className="rounded-md border border-line bg-ink px-2.5 py-1.5 text-[13.5px] text-slate-100 outline-none focus:border-zt-cyan/60"
                aria-label={`New date for ${d.title}`} />
              <button type="button" disabled={busy === d.id || (dates[d.id] ?? d.due_date) === d.due_date}
                onClick={() => move(d)}
                className="rounded-full border border-zt-teal/50 px-3.5 py-1.5 text-[13px] font-semibold text-zt-teal transition hover:bg-zt-teal/10 disabled:opacity-40">
                {busy === d.id ? 'Moving…' : 'Move it'}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6 flex max-w-[820px] flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-[12.5px] text-slate-500">For which student</span>
          <select value={form.student_id} onChange={(e) => setForm((f) => ({ ...f, student_id: e.target.value }))}
            className="cursor-pointer rounded-md border border-line bg-panel2 px-3 py-2 text-[13.5px] text-slate-100 outline-none focus:border-zt-cyan/60">
            <option value="">Choose…</option>
            {students.map((s) => <option key={s.id} value={s.id}>{s.alias} ({s.id})</option>)}
          </select>
        </label>
        <label className="block min-w-[200px] flex-1">
          <span className="mb-1 block text-[12.5px] text-slate-500">The work</span>
          <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="For example: Assignment 4"
            className="w-full rounded-md border border-line bg-ink px-3 py-2 text-[13.5px] text-slate-100 outline-none focus:border-zt-cyan/60" />
        </label>
        <label className="block">
          <span className="mb-1 block text-[12.5px] text-slate-500">Due date</span>
          <input type="date" value={form.due_date} onChange={(e) => setForm((f) => ({ ...f, due_date: e.target.value }))}
            className="rounded-md border border-line bg-ink px-3 py-2 text-[13.5px] text-slate-100 outline-none focus:border-zt-cyan/60" />
        </label>
        <button type="button" disabled={!form.student_id || !form.title.trim() || !form.due_date}
          onClick={add}
          className="rounded-full bg-zt-teal px-4 py-2 text-[13.5px] font-semibold text-ink transition hover:brightness-110 disabled:opacity-40">
          Set this deadline
        </button>
      </div>
      {note && <p className="mt-4 text-[14.5px] font-medium text-zt-teal">{note}</p>}
      {fail && <p className="mt-4 text-[14.5px] text-zt-rose">{fail}</p>}
    </section>
  )
}

// Notes and warnings (beta.22, Part E): a teacher's or mentor's own
// words on a student's record. The student can read everything written
// about them; a warning never changes a mark or carries out any
// punishment by itself.
function CourseNotes({ courseId }) {
  const studentsQ = useApi('/students')
  const students = Array.isArray(studentsQ.data) ? studentsQ.data : []
  const [sid, setSid] = useState('')
  const notesQ = useApi(sid ? `/students/${sid}/notes` : null)
  const [kind, setKind] = useState('note')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState('')
  const [done, setDone] = useState('')

  const notes = (Array.isArray(notesQ.data) ? notesQ.data : []).filter(
    (n) => !n.module || n.module === courseId,
  )

  async function record() {
    setBusy(true); setFail(''); setDone('')
    try {
      await api.post(`/students/${sid}/notes`, { kind, text, module: courseId })
      setDone(`Recorded on ${sid}'s record. They can see it on their own page, and it is in the proof record.`)
      setText('')
      notesQ.refresh()
    } catch (e) {
      setFail(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Notes and warnings">
      <SectionHead kicker="Notes and warnings" title="Your words, on the record." tone="text-zt-yellow" />
      <p className="mb-5 max-w-[640px] text-[15px] leading-relaxed text-slate-400">
        Record a note, a warning, or a final warning for a student in this course, in your own
        words. The student can read everything on their own record. A warning never changes a
        mark, and it never carries out any punishment by itself.
      </p>
      <label className="mb-5 flex items-center gap-3 text-[14px] text-slate-400">
        Student
        <select value={sid} onChange={(e) => setSid(e.target.value)}
          className="cursor-pointer rounded-full border border-line bg-panel2 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60">
          <option value="">Choose a student…</option>
          {students.map((s) => <option key={s.id} value={s.id}>{s.alias} ({s.id}) · {s.cohort}</option>)}
        </select>
      </label>
      {sid && (
        <>
          {notes.length > 0 ? (
            <ul className="mb-6 max-w-[760px] space-y-3">
              {notes.map((n) => (
                <li key={n.id} className="rounded-lg border border-line bg-panel2 px-4 py-3">
                  <p className="text-[13px] font-semibold uppercase tracking-[0.12em] text-zt-yellow">
                    {n.kind} · {n.by_name}
                  </p>
                  <p className="mt-1 text-[15px] leading-relaxed text-slate-100">“{n.text}”</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-6 text-[15px] text-slate-400">Nothing is recorded for this student in this course yet.</p>
          )}
          <div className="max-w-[760px]">
            <div className="mb-3 flex flex-wrap gap-2" role="radiogroup" aria-label="What kind of note">
              {[['note', 'A note'], ['warning', 'A warning'], ['final warning', 'A final warning']].map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={kind === v}
                  onClick={() => setKind(v)}
                  className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                    kind === v ? 'bg-zt-yellow/15 text-zt-yellow' : 'border border-line text-slate-300 hover:text-slate-50'
                  }`}>
                  {l}
                </button>
              ))}
            </div>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3}
              placeholder="Write it in your own words — the student will read this."
              className="w-full rounded-md border border-line bg-ink px-3 py-2.5 text-[14.5px] leading-relaxed text-slate-100 outline-none focus:border-zt-cyan/60" />
            <button type="button" disabled={busy || !text.trim()} onClick={record}
              className="mt-3 rounded-full bg-zt-teal px-4 py-2 text-[13.5px] font-semibold text-ink transition hover:brightness-110 disabled:opacity-40">
              {busy ? 'Recording…' : 'Record it on their record'}
            </button>
            {done && <p className="mt-3 text-[14.5px] font-medium text-zt-teal">{done}</p>}
            {fail && <p className="mt-3 text-[14.5px] text-zt-rose">{fail}</p>}
          </div>
        </>
      )}
    </section>
  )
}
