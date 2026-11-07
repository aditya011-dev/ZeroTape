import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Info } from 'lucide-react'
import { api } from '../api'
import RingMark from '../landing/RingMark'
import { actionWord, humanize, statusWord } from '../plain'

// The conversation itself (beta.21): ZeroTape speaks in plain text
// turns — no boxes around its words — the human's messages are the only
// bubbles, and the composer at the bottom is wired to the real Ask
// ZeroTape (POST /ask). Answers arrive in the thread: fixed questions
// straight from the records, free questions from the AI adviser with
// its sources named, and an honest line when the adviser is off.

export function ZTMark({ size = 30 }) {
  return (
    <span
      className="mt-[3px] flex shrink-0 items-center justify-center rounded-full bg-raise"
      style={{ width: size + 8, height: size + 8 }}
      aria-hidden="true"
    >
      <RingMark size={size - 8} orbit={false} />
    </span>
  )
}

// One of ZeroTape's turns. `tag` is the small coloured word after its
// name (for example "Needs you" in rose).
export function ZTTurn({ tag = null, children, arrive = false }) {
  return (
    <div className={`flex gap-3.5 ${arrive ? 'cv-arrive' : ''}`}>
      <ZTMark />
      <div className="min-w-0 flex-1">
        <p className="mb-1.5 text-[11.5px] font-medium uppercase tracking-[0.16em] text-slate-500">
          ZeroTape
          {tag && (
            <>
              {'  ·  '}
              <span className={tag.tone === 'rose' ? 'text-zt-rose' : 'text-zt-yellow'}>{tag.text}</span>
            </>
          )}
        </p>
        <div className="max-w-[620px] space-y-3 text-[16.5px] leading-[1.68] text-slate-100 [&_p]:leading-[1.68]">
          {children}
        </div>
      </div>
    </div>
  )
}

export function UserTurn({ children, arrive = false }) {
  return (
    <div className={`flex justify-end ${arrive ? 'cv-arrive' : ''}`}>
      <div className="max-w-[470px] rounded-[20px] rounded-br-md bg-raise px-[19px] py-3.5 text-[16px] leading-[1.55] text-slate-100">
        {children}
      </div>
    </div>
  )
}

// A quiet underlined link inside a sentence — the mock's voice.
export function QuietLink({ onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="font-medium text-paper underline decoration-zt-teal decoration-[1.5px] underline-offset-[5px] transition hover:text-zt-teal"
    >
      {children}
    </button>
  )
}

// Tap-answer chips under a turn — the same shapes as the mock.
export function Chip({ tone = 'plain', onClick, busy = false, children }) {
  const cls =
    tone === 'go'
      ? 'border-transparent bg-zt-teal font-semibold text-ink hover:brightness-110'
      : tone === 'no'
        ? 'border-zt-rose/50 font-semibold text-zt-rose hover:bg-zt-rose/10'
        : 'border-line font-medium text-slate-100 hover:border-slate-400'
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={`rounded-full border px-[22px] py-3 text-[15px] transition disabled:cursor-not-allowed disabled:opacity-50 ${cls}`}
    >
      {children}
    </button>
  )
}

export function Chips({ children }) {
  return <div className="flex flex-wrap gap-2.5 pt-1">{children}</div>
}

// The Dean's (or anyone's) quoted words inside a turn.
export function Quote({ children }) {
  return (
    <blockquote className="my-1 border-l-2 border-zt-yellow py-0.5 pl-4 font-display text-[19px] font-medium italic leading-[1.5] text-slate-100">
      “{children}”
    </blockquote>
  )
}

export function ThinkingTurn() {
  return (
    <div className="cv-arrive flex gap-3.5">
      <ZTMark />
      <div className="flex items-center gap-1.5 pt-3" aria-label="ZeroTape is thinking">
        <span className="cv-think-dot h-2 w-2 rounded-full bg-slate-400" />
        <span className="cv-think-dot h-2 w-2 rounded-full bg-slate-400" />
        <span className="cv-think-dot h-2 w-2 rounded-full bg-slate-400" />
      </div>
    </div>
  )
}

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

// An Ask answer, rendered in the thread: the summary in ZeroTape's
// voice, the honest adviser-off note when it applies, and the sources
// it worked from — the same facts the old Ask panel showed.
export function AnswerBody({ answer }) {
  return (
    <>
      <p className="whitespace-pre-line">{answer.summary}</p>
      {answer.adviser === 'off' && (
        <p className="rounded-xl border border-zt-yellow/30 bg-zt-yellow/5 px-4 py-3 text-[13.5px] leading-relaxed text-amber-100">
          Free questions need the AI adviser — it is off right now. The fixed questions still
          work. (The adviser runs when the backend has a Groq or Gemini key set.)
        </p>
      )}
      {answer.results && Object.keys(answer.results).length > 0 && (
        <div className="rounded-xl border border-line bg-panel px-4 py-3">
          <AskResults results={answer.results} />
        </div>
      )}
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-slate-500">
        <span>About: {INTENT_LABELS[answer.intent] || humanize(answer.intent)}</span>
        <span className="inline-flex items-center gap-1">
          <Info size={12} /> Source: {answer.data_source}
        </span>
      </p>
      {Array.isArray(answer.sources) && answer.sources.length > 0 && (
        <p className="flex flex-wrap items-center gap-1.5 text-[12px] text-slate-500">
          <span>Worked out from:</span>
          {answer.sources.map((s) => (
            <span key={s} className="rounded-full border border-line bg-panel px-2 py-0.5 text-slate-300">
              {s}
            </span>
          ))}
        </p>
      )}
    </>
  )
}

function fmtVal(k, v) {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'object') return JSON.stringify(v)
  if (k === 'action') return actionWord(v)
  if (k === 'status') return statusWord(v)
  return String(v)
}

function AskResults({ results }) {
  return (
    <dl className="space-y-2 text-[13px]">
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
                : Object.entries(value)
                    .map(([k, v]) => `${humanize(k)}: ${fmtVal(k, v)}`)
                    .join(' · ')
            ) : (
              String(value)
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

const DEFAULT_STARTERS = [
  'Who is at risk of falling behind?',
  'How many decisions were approved?',
  'What needs my attention this week?',
]

// The thread: the seed turns the home composed (what happened, in
// sentences), then this person's own questions and ZeroTape's answers.
// The composer stays in reach at the bottom of the column.
export default function Thread({ seedTurns = [], starters = DEFAULT_STARTERS }) {
  const [turns, setTurns] = useState([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [chips, setChips] = useState(starters)
  const endRef = useRef(null)
  const firstRender = useRef(true)

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    endRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' })
  }, [turns, busy])

  async function ask(text) {
    const q = (text ?? draft).trim()
    if (!q || busy) return
    setDraft('')
    setBusy(true)
    setTurns((t) => [...t, { kind: 'user', text: q }])
    try {
      const answer = await api.post('/ask', { question: q })
      setTurns((t) => [...t, { kind: 'answer', answer }])
      if (Array.isArray(answer?.supported_questions) && answer.supported_questions.length > 0) {
        setChips(answer.supported_questions.slice(0, 4))
      }
    } catch (e) {
      setTurns((t) => [...t, { kind: 'error', text: e.message }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="space-y-9">
        {seedTurns}
        {turns.map((t, i) => {
          if (t.kind === 'user') {
            return (
              <UserTurn key={i} arrive>
                {t.text}
              </UserTurn>
            )
          }
          if (t.kind === 'answer') {
            return (
              <ZTTurn key={i} arrive>
                <AnswerBody answer={t.answer} />
              </ZTTurn>
            )
          }
          return (
            <ZTTurn key={i} arrive>
              <p className="text-red-300">{t.text}</p>
            </ZTTurn>
          )
        })}
        {busy && <ThinkingTurn />}
        <div ref={endRef} />
      </div>

      <div className="mt-10 flex flex-wrap gap-2">
        {chips.map((q) => (
          <button
            key={q}
            type="button"
            disabled={busy}
            onClick={() => ask(q)}
            className="rounded-full border border-line bg-panel px-3.5 py-2 text-[12.5px] text-slate-400 transition hover:border-zt-cyan/50 hover:text-slate-100 disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      <div className="sticky bottom-4 z-20 mt-5">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            ask()
          }}
          className="flex items-center gap-3 rounded-full border border-line bg-[#141419]/95 py-[7px] pl-6 pr-[7px] shadow-[0_18px_44px_-18px_rgba(0,0,0,0.85)] backdrop-blur"
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Tell ZeroTape what to do, or ask anything…"
            aria-label="Ask ZeroTape anything, or tell it what to do"
            className="min-w-0 flex-1 bg-transparent text-[16px] text-slate-100 outline-none placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={busy || !draft.trim()}
            aria-label="Send"
            className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full bg-zt-teal text-ink transition hover:brightness-110 disabled:opacity-40"
          >
            <ArrowUp size={19} strokeWidth={2.5} />
          </button>
        </form>
        <p className="mt-2.5 px-2 text-[12.5px] text-slate-600">
          ZeroTape answers from the real record. Anything it cannot do, it will say so here.
        </p>
      </div>
    </div>
  )
}
