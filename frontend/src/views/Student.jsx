import { useMemo, useState } from 'react'
import { Eye, Scale } from 'lucide-react'
import { api, getStudentId, setStudentId } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel, PanelState, StatusChip } from '../components/ui'
import { ReceiptModal } from '../components/ContractCard'
import { plainAction, plainTrait, statusWord } from '../plain'
import AskPanel from '../components/AskPanel'
import SeeMore from '../components/SeeMore'
import { CanDoPanel, StatusLine, WatchesStrip } from '../components/Seamless'

// Student Survival Guide, seamless (beta.17): identity, one status line,
// then what needs the student (deadline clashes), their status, deadlines,
// receipts and the appeal route — then what ZeroTape watches and what it
// can do. Identity follows the backend's own convention (see
// GET /students/{sid}/transparency): the caller identifies with the
// X-ZT-Student-Id header; with none set, the demo identity is the first
// seeded student. The selector lists the real seeded students from
// GET /students — nothing is hardcoded here.

const BAND_STYLES = {
  low: 'border-zt-teal/40 bg-zt-teal/10 text-zt-teal',
  moderate: 'border-zt-cyan/40 bg-zt-cyan/10 text-zt-cyan',
  high: 'border-zt-yellow/40 bg-zt-yellow/10 text-zt-yellow',
  critical: 'border-zt-rose/40 bg-zt-rose/10 text-zt-rose',
}

// Fill colour for the load meter, keyed by the backend's own band label.
const BAND_FILL = {
  low: 'bg-zt-teal',
  moderate: 'bg-zt-cyan',
  high: 'bg-zt-yellow',
  critical: 'bg-zt-rose',
}

// One plain line per band — the band itself comes from the backend payload;
// these sentences only translate that label, they set no thresholds.
const LOAD_LINES = {
  low: 'Your next two weeks look light.',
  moderate: 'Your next two weeks look manageable.',
  high: 'Your next two weeks look heavy.',
  critical: 'Your next two weeks look very heavy.',
}

// Load meter: a plain chunky gauge (the backend scores load 0–100). The
// filled part and the marker sit at the real score; the fill colour is the
// payload's own band, in the console's semantic colours.
function LoadMeter({ score, band }) {
  const pct = Math.min(100, Math.max(0, Number(score) || 0))
  return (
    <div>
      <div className="relative pt-1.5">
        <div className="h-3.5 w-full overflow-hidden rounded-full bg-panel2">
          <div
            className={`h-full rounded-full ${BAND_FILL[band] || BAND_FILL.low}`}
            style={{ width: `${pct}%` }}
          />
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

function daysLeft(due) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((Date.parse(due) - today.getTime()) / 86400000)
}

export default function Student() {
  const studentsQ = useApi('/students')
  const radarQ = useApi('/collision-radar')
  const students = Array.isArray(studentsQ.data) ? studentsQ.data : []
  const [chosen, setChosen] = useState(getStudentId())
  const sid = chosen || students[0]?.id || ''
  const me = students.find((s) => s.id === sid)
  const tQ = useApi(sid ? `/students/${sid}/transparency` : null)

  const myCollisions = (radarQ.data?.warnings || []).filter((w) => w.student_id === sid)
  const soonDeadlines = (tQ.data?.deadlines || []).filter((d) => daysLeft(d.due_date) <= 3)
  const needs = radarQ.data || tQ.data ? myCollisions.length + soonDeadlines.length : 0

  function pickStudent(v) {
    setChosen(v)
    setStudentId(v)
  }

  return (
    <div className="space-y-5">
      <Panel title="I am…" kicker="Who you are">
        <PanelState
          loading={studentsQ.loading}
          error={studentsQ.error}
          empty={!studentsQ.loading && !studentsQ.error && students.length === 0}
          emptyText="No students were returned."
          onRetry={studentsQ.refresh}
        />
        {students.length > 0 && (
          <>
            <select
              value={sid}
              onChange={(e) => pickStudent(e.target.value)}
              className="w-full cursor-pointer rounded-md border border-line bg-panel2 px-2.5 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60 sm:max-w-xs"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.alias} ({s.id}) · {s.cohort}
                </option>
              ))}
            </select>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              For this demo, the app tells the system who you picked, and the system only
              lets a student read their own record. Contact rule:{' '}
              <span className="text-slate-300">
                students are reached by email only — ZeroTape never calls or texts a student.
              </span>
            </p>
          </>
        )}
      </Panel>

      <StatusLine needs={needs} />

      {sid && (
        <MyRecord
          key={sid}
          sid={sid}
          alias={me?.alias || sid}
          tQ={tQ}
          collisions={myCollisions}
          radarLoading={radarQ.loading}
          radarError={radarQ.error}
          radarRefresh={radarQ.refresh}
        />
      )}

      <Panel title="What ZeroTape watches for you" kicker="Always watching">
        <WatchesStrip />
      </Panel>

      <CanDoPanel />

      <SeeMore label="Ask a question, and how your work is checked">
        <AskPanel />
        <EvidenceExplainer />
      </SeeMore>
    </div>
  )
}

// One fetch of the transparency record feeds four panels: status, deadlines,
// receipts and the appeal form — exactly the data the backend holds for
// this student, nothing invented. Collision warnings sit between status
// and deadlines: they are the student's needs-you zone.
function MyRecord({ sid, alias, tQ, collisions, radarLoading, radarError, radarRefresh }) {
  const { data, error, loading, refresh } = tQ
  const [receiptFor, setReceiptFor] = useState(null)

  return (
    <>
      <StatusPanel data={data} error={error} loading={loading} refresh={refresh} sid={sid} />
      <CollisionsPanel
        warnings={collisions}
        loading={radarLoading}
        error={radarError}
        refresh={radarRefresh}
      />
      <DeadlinesPanel data={data} error={error} loading={loading} refresh={refresh} />
      <ReceiptsPanel data={data} error={error} loading={loading} refresh={refresh} onOpen={setReceiptFor} />
      <AppealPanel data={data} error={error} loading={loading} refresh={refresh} alias={alias} />
      {receiptFor && <ReceiptModal contractId={receiptFor} onClose={() => setReceiptFor(null)} />}
    </>
  )
}

function StatusPanel({ data, error, loading, refresh, sid }) {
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
  return (
    <Panel title="My status" kicker="My status">
      <p className="mb-3 text-xs leading-relaxed text-slate-500">How heavy your workload looks right now.</p>
      <PanelState loading={loading} error={error} empty={!loading && !error && !data} onRetry={refresh} />
      {data && load && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-6xl font-semibold leading-none tracking-tight text-slate-50">{load.score}</p>
            <div>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${BAND_STYLES[load.band] || BAND_STYLES.low}`}
              >
                {load.band} load
              </span>
              <p className="mt-1 text-xs text-slate-500">{load.explain}</p>
            </div>
            <div className="ml-auto text-right text-xs text-slate-500">
              <p>
                cohort <span className="text-slate-300">{data.cohort}</span>
              </p>
              <p>
                deadlines listed: <span className="text-slate-300">{data.deadlines?.length ?? 0}</span>
              </p>
            </div>
          </div>
          <LoadMeter score={load.score} band={load.band} />
          {LOAD_LINES[load.band] && <p className="text-sm text-slate-200">{LOAD_LINES[load.band]}</p>}
          <p className="text-xs leading-relaxed text-slate-500">
            Your workload score is worked out in the open — {load.formula}. It uses only your
            deadlines, how much each piece of work is worth, and your grade trend. Nothing else
            about you is ever scored.
          </p>
          <div className="flex flex-wrap items-center gap-2 border-t border-line/60 pt-3">
            <p className="text-xs text-slate-400">
              Counted in non-essential checks:{' '}
              <span className={data.opt_out.analytics_opt_out ? 'text-zt-yellow' : 'text-zt-teal'}>
                {data.opt_out.analytics_opt_out ? 'no — you asked not to be' : 'yes'}
              </span>
            </p>
            <ActionButton onClick={toggleOptOut} busy={busy} className="ml-auto">
              {data.opt_out.analytics_opt_out ? 'Count me again' : 'Stop counting me'}
            </ActionButton>
          </div>
          {note && <p className="text-xs leading-relaxed text-slate-400">{note}</p>}
          <div className="grid gap-3 border-t border-line/60 pt-3 text-xs leading-relaxed sm:grid-cols-2">
            <div>
              <p className="mb-1 font-semibold uppercase tracking-wide text-slate-500">Data held about you</p>
              <ul className="list-inside list-disc space-y-0.5 text-slate-400">
                {(data.data_held || []).map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="mb-1 font-semibold uppercase tracking-wide text-slate-500">Never used</p>
              <div className="flex flex-wrap gap-1">
                {(data.never_used || []).map((n) => (
                  <span key={n} className="rounded bg-ink px-1.5 py-0.5 text-[10px] text-slate-400">
                    {plainTrait(n)}
                  </span>
                ))}
              </div>
              <p className="mt-1.5 text-slate-500">{data.contact_rule}</p>
            </div>
          </div>
        </div>
      )}
    </Panel>
  )
}

function DeadlinesPanel({ data, error, loading, refresh }) {
  const deadlines = data?.deadlines || []
  return (
    <Panel title="My deadlines" kicker="My deadlines">
      <p className="mb-3 text-xs leading-relaxed text-slate-500">What&apos;s due, and whether any dates clash.</p>
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && !!data && deadlines.length === 0}
        emptyText="No deadlines on record for you — new ones appear here as your teachers set them."
        onRetry={refresh}
      />
      {data && deadlines.length > 0 && (
        <ul className="divide-y divide-line/60">
          {deadlines.map((d) => {
            const left = daysLeft(d.due_date)
            return (
              <li key={d.id} className="flex flex-wrap items-center gap-2 py-2.5">
                <span className="rounded bg-ink px-2 py-0.5 font-mono text-[11px] text-zt-cyan">{d.module}</span>
                <span className="text-sm text-slate-200">{d.title}</span>
                <span className="ml-auto flex items-center gap-2 text-xs text-slate-500">
                  <span>worth {d.weight_pct}% of the grade</span>
                  <span
                    className={`font-mono font-semibold ${
                      left < 0 ? 'text-red-300' : left <= 3 ? 'text-zt-yellow' : 'text-slate-300'
                    }`}
                  >
                    {left < 0 ? `${-left}d overdue` : left === 0 ? 'due today' : `${left}d left`}
                  </span>
                  <span>{d.due_date}</span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}

function CollisionsPanel({ warnings, loading, error, refresh }) {
  const mine = warnings || []
  return (
    <Panel title="Needs you — dates that clash" kicker="Collision warnings">
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && mine.length === 0}
        emptyText="No deadline collision predicted for you in the next 21 days — if dates start to pile up, a warning appears here."
        onRetry={refresh}
      />
      {mine.length > 0 &&
        mine.map((w, i) => (
          <div key={i} className="space-y-2">
            <p className="rounded-lg border border-zt-yellow/40 bg-zt-yellow/5 px-3 py-2.5 text-sm leading-relaxed text-slate-200">
              {w.message}
            </p>
            <ul className="space-y-1.5">
              {(w.cluster || []).map((d) => (
                <li
                  key={d.id}
                  className="flex flex-wrap items-center gap-2 rounded-md bg-panel2 px-2.5 py-1.5 text-xs text-slate-300"
                >
                  <span className="font-mono text-zt-cyan">{d.module}</span> {d.title}
                  <span className="ml-auto font-mono text-slate-400">{d.due_date}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-slate-500">
              Worked out from the deadline calendar and your workload score only — your
              workload score right now is <span className="font-mono text-slate-300">{w.load_score}</span>.
            </p>
          </div>
        ))}
    </Panel>
  )
}

function ReceiptsPanel({ data, error, loading, refresh, onOpen }) {
  const receipts = data?.receipts || []
  return (
    <Panel title="What has happened for you" kicker="My receipts">
      <p className="mb-3 text-xs leading-relaxed text-slate-500">Proof of every decision that affected you.</p>
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && !!data && receipts.length === 0}
        emptyText="No decision has affected you yet, so there are no receipts. When the agents decide something about you, its receipt lands here."
        onRetry={refresh}
      />
      {data && receipts.length > 0 && (
        <div className="space-y-2.5">
          {receipts.map((r) => (
            <article key={r.contract_id} className="rounded-lg border border-line bg-panel2 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-zt-cyan">{r.contract_id}</span>
                <StatusChip status={r.status} />
                <button
                  onClick={() => onOpen(r.contract_id)}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-line bg-ink px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-zt-teal/50 hover:text-zt-teal"
                >
                  <Eye size={13} /> Full receipt (English / हिंदी)
                </button>
              </div>
              {r.plain_language_receipt && (
                <p className="mt-2 text-sm leading-relaxed text-slate-300">{r.plain_language_receipt}</p>
              )}
            </article>
          ))}
        </div>
      )}
    </Panel>
  )
}

const DECIDED = ['COMMITTED', 'REJECTED', 'ESCALATED']

function AppealPanel({ data, error, loading, refresh, alias }) {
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
    <Panel title="Appeal a decision" kicker="Appeal a decision">
      <PanelState
        loading={loading}
        error={error}
        empty={!loading && !error && !!data && options.length === 0}
        emptyText="Nothing to appeal yet. When a finished decision affects you, you can ask for it to be looked at again here."
        onRetry={refresh}
      />
      {data && options.length > 0 && (
        <>
          <p className="mb-3 text-xs leading-relaxed text-slate-500">
            Appeals go to the Courtroom: a judge agent with fresh eyes re-reads the full record.
            If a decision is overturned, a learning note is written for the agent who suggested
            it — for information only; it never changes anything on its own.
          </p>
          <form onSubmit={submit} className="space-y-2.5">
            <select
              value={selected}
              onChange={(e) => setCid(e.target.value)}
              className="w-full cursor-pointer rounded-md border border-line bg-panel2 px-2.5 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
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
              className="w-full rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
            />
            <ActionButton busy={busy} className="py-2" tone="escalate">
              <Scale size={13} /> Submit appeal
            </ActionButton>
          </form>
          {fail && <p className="mt-3 text-sm text-red-400">{fail.message}</p>}
          {result && (
            <div className="mt-4 rounded-lg border border-zt-teal/30 bg-zt-teal/5 px-3 py-2.5 text-sm leading-relaxed text-slate-200">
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
    </Panel>
  )
}

// Students never upload — that is a deliberate rule, not a missing button.
// The teacher submits the class set to the Evidence Engine; the student
// sees every decision that affects them under "My receipts" and can appeal.
function EvidenceExplainer() {
  return (
    <Panel title="Your work & the Evidence Engine" kicker="Your work & evidence">
      <p className="text-sm leading-relaxed text-slate-300">
        When your teacher checks class work for similarity, they submit it to the Evidence Engine
        themselves — <span className="text-slate-100">students never upload anything here</span>.
        The engine reports how similar the work looks, one check at a time — never a single
        “copying percentage” and never a verdict; a teacher reads it and decides, often with a
        short viva (a brief talk) where you explain your own work. Every decision that affects
        you lands under{' '}
        <span className="text-slate-100">My receipts</span> above, and you can appeal it from this
        page.
      </p>
    </Panel>
  )
}
