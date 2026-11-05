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
  unknown: 'not sure',
}

// Ask ZeroTape (POST /ask): answers are computed from real contracts, the
// audit log and student data — templated summaries, never generated
// guesses. Shared by every role view.
export default function AskPanel({ kicker }) {
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState(null)
  const [error, setError] = useState(null)

  async function ask(e) {
    e.preventDefault()
    if (!question.trim()) return
    setBusy(true)
    setError(null)
    setAnswer(null)
    try {
      setAnswer(await api.post('/ask', { question: question.trim() }))
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Ask ZeroTape" kicker={kicker}>
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        Answers are worked out from ZeroTape&apos;s real decisions, records and student data —
        never made-up guesses. Try “which students are at risk?”, “how many decisions were
        approved?” or “were any decisions blocked?”.
      </p>
      <form onSubmit={ask} className="flex gap-2">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about deadlines, decisions, blocked decisions, cost…"
          className="min-w-0 flex-1 rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
        />
        <ActionButton busy={busy} className="shrink-0 py-2">
          <Send size={13} /> Ask
        </ActionButton>
      </form>
      {error && <p className="mt-3 text-sm text-red-400">{error.message}</p>}
      {answer && (
        <div className="mt-4 space-y-2">
          <p className="text-sm leading-relaxed text-slate-100">{answer.summary}</p>
          <p className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
            <span className="rounded bg-ink px-1.5 py-0.5">About: {INTENT_LABELS[answer.intent] || humanize(answer.intent)}</span>
            <span className="inline-flex items-center gap-1">
              <Info size={12} /> Source: {answer.data_source}
            </span>
          </p>
          {Array.isArray(answer.supported_questions) && answer.supported_questions.length > 0 && (
            <ul className="list-inside list-disc space-y-0.5 text-xs text-slate-400">
              {answer.supported_questions.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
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
