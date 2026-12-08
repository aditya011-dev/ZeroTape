import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUp, Info } from 'lucide-react'
import { api, getRole } from '../api'
import RingMark from '../landing/RingMark'
import { actionWord, humanize, statusWord } from '../plain'
import { useNav } from './nav'

// The conversation itself (beta.21), now the Centre (beta.23): the
// composer is the command centre of the whole product. A person talks
// in plain words — questions AND orders — and ZeroTape understands,
// checks the speaker's authority against the truth table, confirms
// consequential acts in-thread, executes through the same endpoints
// the buttons use, and narrates the result with its receipt
// (POST /centre; /ask lives on inside it as the question capability).
// The thread's turns are kept per role in this browser (localStorage),
// so a refresh does not wipe the conversation. Since beta.29.2 the
// recent turns also ride with each new message as its history, so a
// follow-up ("yes", "booked or no?") is answered with the thread in
// view instead of statelessly; the seeded home story is display only
// and is never sent.

export function ZTMark({ size = 30 }) {
  return (
    <span
      className="mt-[1px] flex shrink-0 items-start justify-center"
      style={{ width: size + 4, height: size + 4 }}
      aria-hidden="true"
    >
      <RingMark size={size - 4} spin />
    </span>
  )
}

// One of ZeroTape's turns. `tag` is the small coloured word after its
// name (for example "Needs you" in rose). `bare` drops the mark
// column — used inside ask cards, where the card itself is the frame.
export function ZTTurn({ tag = null, children, arrive = false, bare = false }) {
  return (
    <div className={`flex gap-2.5 ${arrive ? 'cv-arrive' : ''}`}>
      {!bare && <ZTMark />}
      <div className="min-w-0 flex-1">
        <p className="mb-1.5 text-[13px] font-semibold text-slate-200">
          ZeroTape
          {tag && (
            <>
              {'  ·  '}
              <span
                className={
                  tag.tone === 'rose'
                    ? 'font-medium text-zt-rose'
                    : tag.tone === 'lime'
                      ? 'font-medium text-zt-teal'
                      : 'font-medium text-zt-yellow'
                }
              >
                {tag.text}
              </span>
            </>
          )}
        </p>
        <div className="max-w-[620px] space-y-3 text-[16px] leading-[1.5] text-slate-100 [&_p]:leading-[1.5]">
          {children}
        </div>
      </div>
    </div>
  )
}

export function UserTurn({ children, arrive = false }) {
  return (
    <div className={`flex justify-end ${arrive ? 'cv-arrive' : ''}`}>
      <div className="zt-userbubble max-w-[470px] rounded-[20px] px-4 py-2.5 text-[16px] leading-[1.45]">
        {children}
      </div>
    </div>
  )
}

// A quiet link inside a sentence — green, iOS's tint voice.
export function QuietLink({ onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="font-medium text-zt-teal transition hover:brightness-110"
    >
      {children}
    </button>
  )
}

// Tap-answer buttons under a turn — iOS shapes (beta.29): the way
// forward is a filled green button; everything else sits on the
// grouped gray fill, with a refusal in red text.
export function Chip({ tone = 'plain', onClick, busy = false, children }) {
  const cls =
    tone === 'go'
      ? 'bg-zt-teal font-semibold text-white hover:brightness-110'
      : tone === 'no'
        ? 'bg-panel2 font-semibold text-zt-rose hover:bg-zt-rose/10'
        : 'bg-panel2 font-medium text-slate-50 hover:brightness-[0.98]'
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={`sh-press rounded-[10px] px-4 py-2.5 text-[15px] leading-[1.15] transition disabled:cursor-not-allowed disabled:opacity-50 ${cls}`}
    >
      {children}
    </button>
  )
}

export function Chips({ children }) {
  return <div className="flex flex-wrap gap-2 pt-1">{children}</div>
}

// The Dean's (or anyone's) quoted words inside a turn.
export function Quote({ children }) {
  return (
    <blockquote className="my-1 border-l-[3px] border-zt-yellow py-0.5 pl-4 text-[17px] font-medium leading-[1.5] text-slate-100">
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
  casual: 'just a chat',
  general_knowledge: 'general knowledge — not the record',
  conversation: 'open conversation',
  status: 'the short picture',
  draft: 'made in this conversation',
  not_yet: 'an honest limit',
  follow_up: 'this conversation, checked against the record',
  meeting_request: 'a meeting ask — carried to the person, agent to agent',
  triage: 'what needs you — from the record',
  check: 'a full check — from the record',
}

// The record intents (beta.29.1) ship ready-to-read lines with
// their payloads; their card shows those sentences. The generic
// field-pair dumper below must never see them — it printed machine
// formatting ("gap days: 2 · first: …") on a user surface.
const RECORD_INTENTS = new Set(['student_rankings', 'date_clashes', 'planner', 'triage', 'check'])

function RecordLines({ lines }) {
  return (
    <ul className="space-y-1.5 text-[13.5px] leading-relaxed text-slate-200">
      {lines.map((line, i) => (
        <li key={i}>{line}</li>
      ))}
    </ul>
  )
}

// An Ask answer, rendered in the thread: the summary in ZeroTape's
// voice, the honest adviser-off note when it applies, and the sources
// it worked from — the same facts the old Ask panel showed.
export function AnswerBody({ answer }) {
  const recordLines =
    answer.results && Array.isArray(answer.results.lines) ? answer.results.lines : []
  return (
    <>
      <p className="whitespace-pre-line">{answer.summary}</p>
      {answer.adviser === 'off' && (
        <p className="rounded-[12px] bg-zt-yellow/10 px-4 py-3 text-[13.5px] leading-relaxed text-slate-200">
          Free questions need the AI adviser, which is off right now (it needs a Groq or
          Gemini key on the backend). The fixed questions still work.
        </p>
      )}
      {answer.results &&
        Object.keys(answer.results).length > 0 &&
        (RECORD_INTENTS.has(answer.intent) ? (
          recordLines.length > 0 ? (
            <div className="rounded-[12px] border border-line bg-panel px-4 py-3">
              <RecordLines lines={recordLines} />
            </div>
          ) : null
        ) : (
          <div className="rounded-[12px] border border-line bg-panel px-4 py-3">
            <AskResults results={answer.results} />
          </div>
        ))}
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
            <span key={s} className="rounded-full bg-panel2 px-2.5 py-0.5 text-slate-300">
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

// Where a done turn's receipt link leads, and what the link says.
// (beta.29: the old desks dissolved — deadlines, students and tasks
// all land on the one Jobs page now.)
const LINK_ROUTES = {
  deadlines: { route: { name: 'tasks' }, label: 'See the jobs' },
  students: { route: { name: 'tasks' }, label: 'See the jobs' },
  rules: { route: { name: 'rules' }, label: 'Open Rules' },
  courses: { route: { name: 'courses' }, label: 'See the courses' },
  setup: { route: { name: 'setup' }, label: 'Open Department setup' },
  tasks: { route: { name: 'tasks' }, label: 'See the jobs' },
  meets: { route: { name: 'tasks' }, label: 'See your meets' },
  evidence: { route: { name: 'evidence' }, label: 'Look at the pair' },
}

// The in-chat rule card (beta.46) — the front door for a teacher's
// own rules. It opens inline when a teacher or mentor says "add a
// rule": write the rule → see what ZeroTape understood (with the
// typo near-match suggestion) → confirm → the Dean-agent check
// runs and the answer lands in this same card, in the same thread.
// No new page; the card is the whole surface.
function RuleCard({ turn }) {
  const [text, setText] = useState('')
  const [stage, setStage] = useState('write') // write | preview | done
  const [preview, setPreview] = useState(null)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const modules = Array.isArray(turn.modules) ? turn.modules : []

  const seeUnderstood = async (value) => {
    setBusy(true)
    setFailed('')
    try {
      const out = await api.post('/teacher-rules/preview', { text: value })
      setPreview(out)
      setStage('preview')
    } catch {
      setFailed('ZeroTape could not read that just now — nothing was filed. Try again in a moment.')
    } finally {
      setBusy(false)
    }
  }
  const confirm = async () => {
    setBusy(true)
    setFailed('')
    try {
      const out = await api.post('/teacher-rules', { text })
      setResult(out)
      setStage('done')
    } catch {
      setFailed('ZeroTape could not file that just now — nothing was added. Try again in a moment.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ZTTurn arrive tag={{ text: 'A rule for your classes', tone: 'amber' }}>
      <p>{turn.say}</p>
      {modules.length > 0 && (
        <p className="text-[14px] opacity-80">
          It will cover {modules.length === 1 ? 'your class' : 'your classes'}:{' '}
          {modules.join(', ')} — and no one else's.
        </p>
      )}
      {stage !== 'done' && (
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            if (stage === 'preview') setStage('write')
          }}
          rows={2}
          placeholder="Write the rule in your own words — for example: every student must score 75% to pass"
          className="mt-1 w-full rounded-xl border border-black/10 bg-white/70 px-3 py-2 text-[14.5px] text-[#201d15] placeholder:text-[#201d15]/40"
        />
      )}
      {stage === 'write' && (
        <Chips>
          <Chip tone="go" busy={busy || !text.trim()} onClick={() => seeUnderstood(text)}>
            See what ZeroTape understood
          </Chip>
        </Chips>
      )}
      {stage === 'preview' && preview && (
        <div className="space-y-2 pt-1">
          {(preview.lines || []).map((line, i) => (
            <p key={i} className="font-medium">{line}</p>
          ))}
          {(preview.near_matches || []).map((n, i) => (
            <div key={i} className="space-y-1">
              <p>Did you mean: “{n.suggestion}”?</p>
              <Chips>
                <Chip
                  busy={busy}
                  onClick={() => {
                    setText(n.suggestion)
                    seeUnderstood(n.suggestion)
                  }}
                >
                  Use this wording
                </Chip>
              </Chips>
            </div>
          ))}
          <Chips>
            <Chip tone="go" busy={busy} onClick={confirm}>
              Add this rule for my classes
            </Chip>
            <Chip busy={busy} onClick={() => setStage('write')}>
              Write it again
            </Chip>
          </Chips>
        </div>
      )}
      {stage === 'done' && result && (
        <div className="space-y-1 pt-1">
          <p>“{result.text}”</p>
          {result.status === 'live' ? (
            <p className="font-medium">
              Live now for your classes ({(result.modules || []).join(', ')}) — for the
              time being. The Dean has been told in her console at this very moment,
              and every step is on the record.
            </p>
          ) : (
            <p className="font-medium">{result.check_note}</p>
          )}
        </div>
      )}
      {failed && <p className="pt-1 font-medium">{failed}</p>}
    </ZTTurn>
  )
}

// One turn from the Centre, rendered in the conversation language:
// narration in sentences, a confirm with tap answers before anything
// consequential runs, clarify chips when a reference could mean more
// than one thing, and a receipt link on what was done.
function CentreTurn({ turn, busy, answered, onConfirm, onCancel, onClarify }) {
  const { go } = useNav()
  if (turn.type === 'rule_card') {
    return <RuleCard turn={turn} />
  }
  if (turn.type === 'answer' && turn.answer) {
    return (
      <ZTTurn arrive>
        <AnswerBody answer={turn.answer} />
      </ZTTurn>
    )
  }
  if (turn.type === 'done') {
    const link = LINK_ROUTES[turn.link]
    return (
      <ZTTurn arrive tag={{ text: 'Done', tone: 'lime' }}>
        <p>{turn.say}</p>
        {link && (
          <p>
            <QuietLink onClick={() => go(link.route)}>{link.label} ↓</QuietLink>
          </p>
        )}
      </ZTTurn>
    )
  }
  if (turn.type === 'refusal') {
    return (
      <ZTTurn arrive tag={{ text: "Can't do that", tone: 'rose' }}>
        <p>{turn.say}</p>
      </ZTTurn>
    )
  }
  if (turn.type === 'clarify') {
    return (
      <ZTTurn arrive tag={{ text: 'One question', tone: 'amber' }}>
        <p>{turn.say}</p>
        {Array.isArray(turn.options) && turn.options.length > 0 && (
          <Chips>
            {turn.options.map((o, i) => (
              <Chip key={i} busy={busy} onClick={() => onClarify(o)}>
                {o.label}
              </Chip>
            ))}
          </Chips>
        )}
      </ZTTurn>
    )
  }
  if (turn.type === 'confirm') {
    const actions = turn.actions || []
    return (
      <ZTTurn arrive tag={{ text: 'Your call', tone: 'amber' }}>
        {actions.length > 1 && <p>{turn.say}</p>}
        {actions.map((pending, i) => {
          const key = `${pending.action}:${JSON.stringify(pending.slots)}`
          const done = answered.has(key)
          return (
            <div key={i} className="space-y-3">
              <p>{pending.say}</p>
              {!done && (
                <Chips>
                  <Chip tone="go" busy={busy} onClick={() => onConfirm(pending, key)}>
                    Yes, do it
                  </Chip>
                  <Chip tone="no" busy={busy} onClick={() => onCancel(pending, key)}>
                    Not this
                  </Chip>
                </Chips>
              )}
              {done && <p className="text-[13.5px] text-slate-500">Answered above.</p>}
            </div>
          )
        })}
      </ZTTurn>
    )
  }
  return (
    <ZTTurn arrive>
      <p>{turn.say}</p>
    </ZTTurn>
  )
}

// The thread: the seed turns the home composed (what happened, in
// sentences), then this person's own conversation with the Centre.
// The dock — starter chips, then the composer — stays pinned above
// the tab bar. `extraChips` are action chips a home adds beside the
// question chips (the teacher's "Give feedback", which opens a form
// instead of sending words to the Centre).
export default function Thread({ seedTurns = [], starters = DEFAULT_STARTERS, contextItems = [], extraChips = [], sendRef = null }) {
  const { dockEl } = useNav()
  const role = getRole()
  const storeKey = `zt-centre-turns-${role}`
  const [turns, setTurns] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storeKey) || '[]')
      return Array.isArray(saved) ? saved.slice(-40) : []
    } catch {
      return []
    }
  })
  const [draft, setDraft] = useState('')
  const [sentPop, setSentPop] = useState(false)
  const [busy, setBusy] = useState(false)
  const [chips, setChips] = useState(starters)
  // Which confirm proposals were already answered — by tap or, since
  // beta.29.2, by a typed "yes" the backend bound to them. Persisted
  // with the thread, so a reload cannot resurrect a spent proposal
  // as still-open when the thread is sent back as history.
  const answeredStoreKey = `zt-centre-answered-${role}`
  const [answered, setAnswered] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(answeredStoreKey) || '[]')
      return new Set(Array.isArray(saved) ? saved : [])
    } catch {
      return new Set()
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem(answeredStoreKey, JSON.stringify([...answered].slice(-60)))
    } catch {
      // A full or blocked store never breaks the conversation.
    }
  }, [answered, answeredStoreKey])
  const endRef = useRef(null)
  const firstRender = useRef(true)
  const contextRef = useRef(contextItems)
  contextRef.current = contextItems

  useEffect(() => {
    try {
      localStorage.setItem(storeKey, JSON.stringify(turns.slice(-40)))
    } catch {
      // A full or blocked store never breaks the conversation.
    }
  }, [turns, storeKey])

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    endRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' })
  }, [turns, busy])

  function appendCentre(out) {
    const fresh = (out?.turns || []).map((t) => ({ kind: 'centre', turn: t }))
    if (fresh.length > 0) setTurns((t) => [...t, ...fresh])
    return fresh
  }

  // Thread memory (beta.29.2): the person's own recent turns ride
  // with each message — speaker + words, plus any proposal a
  // ZeroTape turn carried and whether it is still open — so the
  // backend can bind a "yes" to the proposal it answers and answer
  // "booked or no?" from the thread instead of statelessly. The
  // seeded home story is display, not history, and is never sent.
  function pendingKey(p) {
    return `${p.action}:${JSON.stringify(p.slots)}`
  }

  function buildHistory(list, answeredSet) {
    const out = []
    for (const t of list) {
      if (t.kind === 'user') {
        out.push({ speaker: 'user', text: t.text })
      } else if (t.kind === 'centre') {
        const turn = t.turn || {}
        const entry = {
          speaker: 'zerotape',
          text: turn.say || turn.answer?.summary || '',
          type: turn.type || null,
        }
        if (turn.type === 'confirm' && Array.isArray(turn.actions) && turn.actions.length > 0) {
          const open = turn.actions.find((p) => !answeredSet.has(pendingKey(p)))
          entry.pending = open || turn.actions[0]
          entry.pending_state = open ? 'open' : 'answered'
        }
        out.push(entry)
      }
    }
    return out.slice(-10)
  }

  // The key of the proposal a typed yes would bind to — the newest
  // confirm turn's first unanswered action.
  function openPendingKey(list, answeredSet) {
    for (let i = list.length - 1; i >= 0; i--) {
      const t = list[i]
      if (t.kind === 'centre' && t.turn?.type === 'confirm' && Array.isArray(t.turn.actions)) {
        const open = t.turn.actions.find((p) => !answeredSet.has(pendingKey(p)))
        if (open) return pendingKey(open)
        return null
      }
    }
    return null
  }

  const AFFIRM_RE =
    /^(yes|yeah|yep|ok|okay|sure|go ahead|do it|yes do it|ok do it|okay do it|please do|yes please|send it|yes send it|go for it)[\s!?.]*$/i

  // A home may hand the thread's send out (fixing pass): a check-in
  // turn's "Set it up" chip sends its exact proposal sentence through
  // this same path, so it lands in the Centre's confirm flow like
  // anything the person typed themselves.
  useEffect(() => {
    if (sendRef) sendRef.current = send
  })

  async function send(text, resume = null, displayText = null) {
    if (busy) return
    const q = (text ?? draft).trim()
    if (!q && !resume) return
    setDraft('')
    setBusy(true)
    // The send button's one-shot pop (polish round motion).
    setSentPop(true)
    window.setTimeout(() => setSentPop(false), 320)
    if (q) setTurns((t) => [...t, { kind: 'user', text: q }])
    else if (displayText) setTurns((t) => [...t, { kind: 'user', text: displayText }])
    // Snapshot the thread as it stood BEFORE this message; the new
    // words travel as `text` itself.
    const history = buildHistory(turns, answered)
    const boundKey = q && AFFIRM_RE.test(q) ? openPendingKey(turns, answered) : null
    try {
      const out = await api.post('/centre', {
        text: q,
        context: contextRef.current || [],
        resume,
        history,
      })
      const fresh = appendCentre(out)
      // A typed yes the backend bound and executed: the proposal it
      // consumed is answered now, so the thread's later history can
      // never present it as open again.
      if (boundKey && fresh.some((f) => f.turn.type === 'done')) {
        setAnswered((s) => new Set(s).add(boundKey))
      }
      const ans = fresh.find((f) => f.turn.type === 'answer')?.turn?.answer
      if (Array.isArray(ans?.supported_questions) && ans.supported_questions.length > 0) {
        setChips(ans.supported_questions.slice(0, 4))
      }
    } catch (e) {
      setTurns((t) => [...t, { kind: 'error', text: e.message }])
    } finally {
      setBusy(false)
    }
  }

  async function confirmPending(pending, key) {
    if (busy) return
    setBusy(true)
    setAnswered((s) => new Set(s).add(key))
    try {
      appendCentre(await api.post('/centre/confirm', { pending }))
    } catch (e) {
      setTurns((t) => [...t, { kind: 'error', text: e.message }])
    } finally {
      setBusy(false)
    }
  }

  async function cancelPending(pending, key) {
    if (busy) return
    setBusy(true)
    setAnswered((s) => new Set(s).add(key))
    try {
      appendCentre(await api.post('/centre/cancel', { pending }))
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
          if (t.kind === 'centre') {
            return (
              <CentreTurn
                key={i}
                turn={t.turn}
                busy={busy}
                answered={answered}
                onConfirm={confirmPending}
                onCancel={cancelPending}
                onClarify={(o) => send('', o.resume, o.label)}
              />
            )
          }
          return (
            <ZTTurn key={i} arrive>
              <p className="font-medium text-zt-rose">{t.text}</p>
            </ZTTurn>
          )
        })}
        {busy && <ThinkingTurn />}
        <div ref={endRef} />
      </div>

      {/* The dock lives in the shell (beta.24), pinned above the tab
          bar, outside the scroll region — and since beta.29 it is
          drawn the iOS way: the starter chips ride above an
          iMessage-style composer (a white pill field and a circular
          green send button), exactly as the approved iOS mock draws
          it. It is the same form, portalled; if no dock exists it
          falls back to an in-flow place at the thread's foot. */}
      {(() => {
        // The conversation bar (beta.35): one glass pill in the
        // approved mock's shape — the input rides transparent on
        // the glass, the send button is the ink circle. Pure CSS
        // glass, so the bar that ships is the bar that was approved.
        const composerForm = (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              send()
            }}
            className="flex w-full items-center gap-2"
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Tell ZeroTape what to do, or ask anything…"
              aria-label="Ask ZeroTape anything, or tell it what to do"
              className="min-w-0 flex-1 bg-transparent text-[16px] text-slate-50 outline-none placeholder:text-slate-400"
            />
            <button
              type="submit"
              disabled={busy || !draft.trim()}
              aria-label="Send"
              className={`zt-userbubble ios-send flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition hover:opacity-85 disabled:opacity-40 ${sentPop ? 'ios-send-pop' : ''}`}
            >
              <ArrowUp size={19} strokeWidth={2.6} />
            </button>
          </form>
        )
        const composer = (
          <div className={dockEl ? '' : 'mt-8'}>
            <div className="flex flex-wrap gap-2 px-0.5 pb-2.5 pt-3">
              {chips.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={busy}
                  onClick={() => send(q)}
                  className="sh-press rounded-full border border-line bg-panel px-3.5 py-2 text-[14px] leading-[1.2] text-slate-100 transition disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
              {extraChips.map((c) => (
                <button
                  key={c.label}
                  type="button"
                  onClick={c.onClick}
                  className="sh-press rounded-full border border-line bg-panel px-3.5 py-2 text-[14px] font-medium leading-[1.2] text-zt-teal transition"
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="glass-composer flex h-[64px] items-center pl-7 pr-2">
              {composerForm}
            </div>
            <p className="px-6 pb-1 pt-[7px] text-center text-[11.5px] leading-[1.45] text-slate-500">
              Answers from the real record. If I cannot do something, I will say so here.
            </p>
          </div>
        )
        return dockEl ? createPortal(composer, dockEl) : composer
      })()}
    </div>
  )
}
