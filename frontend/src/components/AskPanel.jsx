import { useState } from 'react'
import { Info, Send } from 'lucide-react'
import { api } from '../api'
import { ActionButton, Panel } from './ui'
import { actionWord, humanize, statusWord } from '../plain'

const INTENT_LABELS = {
  vetoed_contracts: 'blocked decisions',
  contracts_by_agent: 'decisions by one agent',
  at_risk: 'students at risk',
  collisions: 'deadline pile-ups',
  trust_ranking: 'agent trust',
  cost_so_far: 'AI cost',
  audit_verify: 'record check',
  contract_counts: 'decision counts',
  free_form: 'free question — worked out from the records',
  unknown: 'not sure',
}

// Starter chips: examples, NOT a limit list. The first two are fixed
// questions (answered straight from the records); the last two show the
// free-form style the AI adviser can work out from the same records.
const STARTERS = [
  'Who is at risk of falling behind?',
  'How many decisions were approved?',
  'Why is CS201 struggling, and what should we do first?',
  'What needs my attention this week?',
]

// Ask ZeroTape (POST /ask): ask anything in your own words. Fixed questions
// are answered deterministically from real contracts, the audit log and
// student data. Free questions go to the AI adviser with a role-scoped pack
// of the same real records — grounded in the pack only, never invented, and
// the panel says plainly when the adviser is off. Shared by every role view.
export default function AskPanel({ kicker }) {
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState(null)
  const [error, setError] = useState(null)

  async function runAsk(text) {
    const q = (text ?? question).trim()
    if (!q || busy) return
    setQuestion(q)
    setBusy(true)
    setError(null)
    setAnswer(null)
    try {
      setAnswer(await api.post('/ask', { question: q }))
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  function ask(e) {
    e.preventDefault()
    runAsk()
  }

  const chips =
    Array.isArray(answer?.supported_questions) && answer.supported_questions.length > 0
      ? answer.supported_questions
      : STARTERS

  return (
    <Panel title="Ask ZeroTape" kicker={kicker}>
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        Ask anything, in your own words. Some questions are answered straight from ZeroTape&apos;s
        real decisions, records and student data. Open questions are worked out by the AI adviser
        from those same records — it never makes up names or numbers, and it says so when the
        records do not hold the answer.
      </p>
      <form onSubmit={ask} className="flex gap-2">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask anything — a decision, a student, a course, your week…"
          className="min-w-0 flex-1 rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
        />
        <ActionButton busy={busy} className="shrink-0 py-2">
          <Send size={13} /> Ask
        </ActionButton>
      </form>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {chips.map((q) => (
          <button
            key={q}
            type="button"
            disabled={busy}
            onClick={() => runAsk(q)}
            className="rounded-full border border-line bg-ink px-2.5 py-1 text-[11px] text-slate-400 transition hover:border-zt-cyan/50 hover:text-slate-200 disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>
      {error && <p className="mt-3 text-sm text-red-400">{error.message}</p>}
      {answer && (
        <div className="mt-4 space-y-2">
          <p className="whitespace-pre-line text-sm leading-relaxed text-slate-100">{answer.summary}</p>
          {answer.adviser === 'off' && (
            <p className="rounded-md border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs leading-relaxed text-amber-200">
              Free questions need the AI adviser — it is off right now. The fixed questions above
              still work. (The adviser runs when the backend has a Groq or Gemini key set.)
            </p>
          )}
          <p className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
            <span className="rounded bg-ink px-1.5 py-0.5">About: {INTENT_LABELS[answer.intent] || humanize(answer.intent)}</span>
            <span className="inline-flex items-center gap-1">
              <Info size={12} /> Source: {answer.data_source}
            </span>
          </p>
          {Array.isArray(answer.sources) && answer.sources.length > 0 && (
            <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
              <span>Worked out from:</span>
              {answer.sources.map((s) => (
                <span key={s} className="rounded-full border border-line bg-ink px-2 py-0.5 text-slate-300">
                  {s}
                </span>
              ))}
            </p>
          )}
          {answer.results && Object.keys(answer.results).length > 0 && (
            <div className="zt-scroll overflow-x-auto rounded-lg border border-line bg-ink p-3">
              <AskResults results={answer.results} />
            </div>
          )}
        </div>
      )}
    </Panel>
  )
}

function fmtVal(k, v) {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'object') return JSON.stringify(v)
  if (k === 'action') return actionWord(v)
  if (k === 'status') return statusWord(v)
  return String(v)
}

function fmtObj(obj) {
  return Object.entries(obj)
    .map(([k, v]) => `${humanize(k)}: ${fmtVal(k, v)}`)
    .join(' · ')
}

function AskResults({ results }) {
  return (
    <dl className="space-y-2 text-xs">
      {Object.entries(results).map(([key, value]) => (
        <div key={key} className="flex flex-wrap gap-2">
          <dt className="shrink-0 font-medium text-zt-teal">{humanize(key)}</dt>
          <dd className="min-w-0 flex-1 text-slate-300">
            {Array.isArray(value) ? (
              value.length === 0 ? (
                <span className="text-slate-500">none</span>
              ) : (
                <ul className="space-y-1">
                  {value.map((item, i) => (
                    <li key={i} className="break-words">
                      {item && typeof item === 'object'
                        ? Object.entries(item)
                            .filter(([, v]) => v === null || ['string', 'number', 'boolean'].includes(typeof v))
                            .map(([k, v]) => `${humanize(k)}: ${fmtVal(k, v)}`)
                            .join(' · ')
                        : String(item)}
                    </li>
                  ))}
                </ul>
              )
            ) : value && typeof value === 'object' ? (
              key === 'counts_by_status'
                ? Object.entries(value)
                    .map(([k, v]) => `${statusWord(k)}: ${v}`)
                    .join(' · ')
                : fmtObj(value)
            ) : (
              String(value)
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}
