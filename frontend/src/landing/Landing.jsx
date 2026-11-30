import { useEffect, useRef, useState } from 'react'
import {
  Building2,
  Compass,
  GraduationCap,
  Inbox,
  School,
  ShieldCheck,
} from 'lucide-react'
import { useApi } from '../hooks'
import { contractHeadline, plainOutcome, votesSummary } from '../plain'
import RingMark from './RingMark'
import { APP_URL } from '../appUrl'
import HeroCanvas from './HeroCanvas'
import ParticlePortrait from './ParticlePortrait'

// ZeroTape's front door. Editorial voice (Fraunces + Inter + JetBrains
// Mono), Ink & Signal palette, our own discipline: giant headlines with ONE
// italic accent, numbered sections, honesty captions, and every number on
// the page either live from the brain or clearly labelled an illustration.
// Plain words only — if a Dean can't get a section in five seconds, the
// section is wrong.

const REDUCED =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/* ---------------------------------- bits --------------------------------- */

function Reveal({ children, className = '', delay = 0 }) {
  const ref = useRef(null)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    if (REDUCED) {
      setShown(true)
      return undefined
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setShown(true)
          io.disconnect()
        }
      },
      { threshold: 0.15, rootMargin: '0px 0px -6% 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={`fd-reveal ${shown ? 'fd-in' : ''} ${className}`}
    >
      {children}
    </div>
  )
}

function Kicker({ children, className = '' }) {
  return (
    <p
      className={`inline-block border-2 border-paper bg-[#FACC15] px-[10px] py-[5px] font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#0A0A0A] ${className}`}
    >
      {children}
    </p>
  )
}

function SectionHead({ kicker, title, intro }) {
  return (
    <Reveal>
      <Kicker>{kicker}</Kicker>
      <h2 className="mt-6 max-w-4xl font-display text-[clamp(2.5rem,5.2vw,4.6rem)] font-black uppercase leading-[1.0] tracking-[-0.015em]">
        {title}
      </h2>
      {intro && (
        <p className="mt-6 max-w-[54ch] text-lg leading-relaxed text-paper/65">{intro}</p>
      )}
    </Reveal>
  )
}

/* ---------------------------------- hero --------------------------------- */

function LiveStrip({ health, error, loading }) {
  const offline = !health && !!error
  const counts = health?.counts || {}
  const paused = health?.controls?.paused
  const secondChecker =
    health?.services?.second_referee && health.services.second_referee !== 'off'
  return (
    <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2.5 border-t-[3px] border-paper pt-5 font-mono text-[11px] uppercase tracking-[0.14em] text-paper/55 sm:text-xs">
      <span className="flex items-center gap-2.5">
        <span
          className={`h-2 w-2 rounded-full ${
            offline ? 'bg-[#DC2626]' : health ? 'fd-live-dot bg-signal' : 'bg-paper/40'
          }`}
        />
        {offline
          ? 'The brain is asleep — start ZeroTape on your computer to watch it live'
          : health
            ? 'Brain online'
            : loading
              ? 'Waking the brain…'
              : 'Checking the brain…'}
      </span>
      {health && (
        <>
          <span>{paused ? 'Agents paused' : 'Agents running'}</span>
          <span>
            Fairness checks on{secondChecker ? ' · a second checker too' : ''}
          </span>
          <span>{counts.contracts ?? 0} decisions on record</span>
          <span>{counts.audit ?? 0} steps written down</span>
        </>
      )}
    </div>
  )
}

/* The hero's live case — the Public Record notice from the approved
   Direction C mock, fed with the newest real decision when the brain
   is awake. When it sleeps, the notice carries the mock's
   illustrative case (the page says plainly, below, that the brain is
   asleep — nothing here pretends to be live when it is not). */
function HeroNotice() {
  const { data } = useApi('/contracts', { intervalMs: 30000 })
  const contracts = Array.isArray(data) ? data : null
  const latest =
    contracts && contracts.length
      ? [...contracts].sort((a, b) =>
          String(b.updated_at || b.created_at || '').localeCompare(
            String(a.updated_at || a.created_at || ''),
          ),
        )[0]
      : null

  const outcome = latest ? plainOutcome(latest) : 'approved'
  const stopped = outcome.startsWith('blocked')
  const waiting = outcome.startsWith('waiting')
  const agreed = outcome === 'approved'
  const stamp = agreed ? 'Agreed' : stopped ? 'Stopped' : null

  const title = latest
    ? contractHeadline(latest)
    : 'Seven more days for one student — a deadline extension in Data Structures.'
  const votes = latest ? votesSummary(latest) : null
  const rows = [
    {
      text: latest
        ? `Put forward by the ${latest.proposer || 'an'} agent`
        : 'Proposed by the Mentor agent',
      state: 'done',
    },
    { text: 'Checked for fairness by the Auditor', state: 'done' },
    { text: 'Argued once, where everyone can read it', state: 'done' },
    {
      text: votes ? `Voted on by the agents — ${votes}` : 'Voted on by all six agents',
      state: 'done',
    },
    waiting
      ? { text: 'A person has the final word', state: 'now' }
      : stopped
        ? { text: 'Stopped — and the reason is on the record', state: 'done' }
        : { text: 'Agreed, and carried out', state: 'done' },
  ]

  return (
    <div className="relative border-[3px] border-paper bg-white p-7 shadow-[10px_10px_0_#0A0A0A] sm:p-8">
      <div className="flex items-baseline justify-between gap-3 border-b-[3px] border-paper pb-3 font-display text-[15px] font-black uppercase tracking-[0.14em]">
        <span>Public notice</span>
        <span>{latest ? `Case ${latest.contract_id}` : 'Case 1,205'}</span>
      </div>
      {stamp && (
        <div className="c-stamp absolute right-6 top-16 border-[3px] border-[#DC2626] bg-white/85 px-2.5 py-1.5 font-display text-[13px] font-black uppercase tracking-[0.1em] text-[#DC2626]">
          {stamp}
        </div>
      )}
      <h3 className="mt-5 pr-14 font-display text-2xl font-extrabold leading-[1.2]">{title}</h3>
      <ol className="mt-4">
        {rows.map((r, i) => (
          <li
            key={i}
            className="flex items-baseline gap-3 border-b-2 border-[#E7E5E0] py-[9px] text-[16.5px] last:border-b-0"
          >
            <span
              className={`relative top-[2px] h-[17px] w-[17px] flex-none border-[2.5px] border-paper ${
                r.state === 'done' ? 'bg-signal' : 'bg-white'
              }`}
              aria-hidden="true"
            >
              {r.state === 'done' && (
                <svg viewBox="0 0 12 12" className="absolute inset-[1px] h-[11px] w-[11px]">
                  <path
                    d="M1.5 6.5 4.6 9.2 10.5 2.8"
                    stroke="#fff"
                    strokeWidth="2.4"
                    fill="none"
                    strokeLinecap="square"
                  />
                </svg>
              )}
            </span>
            <span>{r.text}</span>
            <span
              className={`ml-auto whitespace-nowrap text-[13px] font-bold uppercase tracking-[0.06em] ${
                r.state === 'now' ? 'text-[#DC2626]' : 'text-signal'
              }`}
            >
              {r.state === 'now' ? 'Waiting' : 'Signed'}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-5 bg-[#0A0A0A] px-3.5 py-3 font-mono text-[12.5px] leading-[1.8] text-white">
        {latest ? (
          <>
            PROOF CHAIN · case {latest.contract_id} · on the record
            <br />
            RECEIPTS · every step above can be checked, word for word
          </>
        ) : (
          <>
            PROOF CHAIN · entry 1,204 · a91f…c204 · sealed
            <br />
            PROOF CHAIN · entry 1,205 · 77bd…09e1 · sealed
          </>
        )}
      </div>
    </div>
  )
}

function Hero({ health, healthError, healthLoading, onExperience }) {
  return (
    <section className="relative flex min-h-[100svh] flex-col overflow-hidden">
      <HeroCanvas className="absolute inset-0 h-full w-full" />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(to bottom, transparent 72%, rgba(250,250,248,0.7) 100%)',
        }}
      />
      <div className="relative mx-auto flex w-full max-w-[1500px] flex-1 flex-col justify-center px-6 pb-12 pt-24 sm:px-10 lg:px-[5vw] lg:pt-24">
        <div className="grid items-center gap-14 lg:grid-cols-[1.06fr_0.94fr] lg:gap-8">
          <div>
            <Reveal>
              <Kicker>ZeroTape — The Autonomous University OS</Kicker>
              <h1 className="mt-7 font-display text-[clamp(2.9rem,5.9vw,5.75rem)] font-black uppercase leading-[0.99] tracking-[-0.015em]">
                Universities don&rsquo;t fail students with bad intent.{' '}
                <span className="hl-band">They fail them with latency.</span>
              </h1>
              <p className="mt-7 max-w-[50ch] text-lg leading-relaxed text-paper/75 sm:text-xl">
                Six agents watch over the university: they spot problems early, agree
                fairly, act in minutes — and keep proof of everything.
              </p>
            </Reveal>
            <Reveal delay={140}>
              <div className="mt-9 flex flex-wrap items-center gap-4">
                <a
                  href={APP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="border-2 border-paper bg-signal px-7 py-3.5 font-display text-base font-bold uppercase tracking-[0.03em] text-white shadow-[5px_5px_0_#0A0A0A] transition hover:bg-[#15803D] focus:outline-none focus-visible:ring-2 focus-visible:ring-signal"
                >
                  Enter the console →
                </a>
                <button
                  onClick={onExperience}
                  className="border-2 border-paper bg-white px-7 py-3.5 font-display text-base font-bold uppercase tracking-[0.03em] text-paper shadow-[5px_5px_0_#0A0A0A] transition hover:bg-[#F4F2EC] focus:outline-none focus-visible:ring-2 focus-visible:ring-paper"
                >
                  Experience ZeroTape.ai
                </button>
              </div>
            </Reveal>
            <Reveal delay={240}>
              <LiveStrip health={health} error={healthError} loading={healthLoading} />
            </Reveal>
          </div>
          <Reveal delay={200} className="relative">
            <HeroNotice />
            <p className="mt-7 text-center font-mono text-[11px] uppercase tracking-[0.24em] text-paper/45">
              Six agents · one ring · nothing slips
            </p>
          </Reveal>
        </div>
      </div>
      <div className="relative pb-7 text-center">
        <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-paper/35">
          Scroll
        </span>
        <span className="fd-cue-dot mx-auto mt-2 block h-1.5 w-1.5 rounded-full bg-signal" />
      </div>
    </section>
  )
}

/* -------------------------------- latency -------------------------------- */

function Latency() {
  return (
    <section className="relative border-t-[3px] border-paper">
      <div className="mx-auto w-full max-w-[1500px] px-6 py-24 sm:px-10 lg:px-[5vw] lg:py-32">
        <SectionHead
          kicker="01 · The cost of waiting"
          title={
            <>
              Waiting, <em className="hl-band">made visible.</em>
            </>
          }
        />
        <div className="mt-16 grid items-center gap-16 lg:grid-cols-2 lg:gap-10">
          <Reveal>
            <div>
              <div className="grid max-w-[520px] grid-cols-12 gap-2.5 sm:gap-3">
                {Array.from({ length: 72 }).map((_, i) => (
                  <span key={i} className="h-2 w-2 rounded-full bg-paper/15 sm:h-2.5 sm:w-2.5" />
                ))}
              </div>
              <p className="mt-7 max-w-[40ch] text-lg leading-relaxed text-paper/65">
                One dot = one hour a routine decision can wait today. Seventy-two of
                them is <span className="text-paper">three working days</span> — gone,
                before anyone has even said no.
              </p>
            </div>
          </Reveal>
          <Reveal delay={140}>
            <div className="flex flex-col items-start lg:items-center lg:text-center">
              <span className="fd-dot-glow block h-14 w-14 rounded-full bg-signal sm:h-16 sm:w-16" />
              <p className="mt-9 font-display text-[clamp(2rem,3.4vw,3.1rem)] font-medium leading-[1.08]">
                With ZeroTape: <em className="hl-band">under an hour.</em>
              </p>
              <p className="mt-4 max-w-[38ch] text-lg leading-relaxed text-paper/65">
                Usually minutes. The agents don&rsquo;t sleep, and they don&rsquo;t queue.
              </p>
            </div>
          </Reveal>
        </div>
        <Reveal delay={120}>
          <p className="mt-20 border-t-[3px] border-paper pt-5 font-mono text-[11px] leading-relaxed tracking-[0.06em] text-paper/40">
            *The 72 dots illustrate a typical wait — not a measured promise. Today&rsquo;s
            real numbers are live inside the console, one click away.
          </p>
        </Reveal>
      </div>
    </section>
  )
}

/* --------------------------------- agents -------------------------------- */

const AGENTS = [
  {
    icon: Building2,
    name: 'Dean',
    tag: 'The whole picture',
    line: 'Watches the entire university. Brings in a person only when a decision is too big, or too close to call.',
  },
  {
    icon: Compass,
    name: 'Mentor',
    tag: 'The early warning',
    line: 'Follows each student\u2019s progress week by week, and speaks up while a small slip is still small.',
  },
  {
    icon: School,
    name: 'Teacher',
    tag: 'The classroom eye',
    line: 'Watches classes and results. When a whole topic trips everyone up, it says so — loudly, and early.',
  },
  {
    icon: GraduationCap,
    name: 'Student',
    tag: 'The student\u2019s voice',
    line: 'Argues the student\u2019s side in every discussion — workload, clashes, fairness. No decision happens without it.',
  },
  {
    icon: Inbox,
    name: "Dean's Assistant",
    tag: "The Dean's office",
    line: 'A role of its own — not a smaller Dean. Keeps every queue moving and every decision on schedule.',
  },
  {
    icon: ShieldCheck,
    name: 'Auditor',
    tag: 'The fairness guard',
    line: 'Checks every decision for fairness. If one leans on a student\u2019s background, health or identity, it stops it. It answers to no one.',
  },
]

function Agents() {
  return (
    <section className="relative border-t-[3px] border-paper">
      <div className="mx-auto w-full max-w-[1500px] px-6 py-24 sm:px-10 lg:px-[5vw] lg:py-32">
        <SectionHead
          kicker="02 · Who does the work"
          title={
            <>
              Meet the <em className="hl-band">six agents.</em>
            </>
          }
          intro="Each one has exactly one job, said in plain words. Together they watch everything, so people only handle what truly needs a person."
        />
        <Reveal delay={100}>
          <div className="mt-16 grid gap-[3px] border-[3px] border-paper bg-paper shadow-[10px_10px_0_#0A0A0A] md:grid-cols-2 lg:grid-cols-3">
            {AGENTS.map((a, i) => {
              const Icon = a.icon
              return (
                <div key={a.name} className="bg-white p-8 transition-colors hover:bg-[#F4F2EC] sm:p-9">
                  <div className="flex items-start justify-between">
                    <span className="flex h-11 w-11 items-center justify-center border-2 border-paper text-signal">
                      <Icon size={19} strokeWidth={1.8} />
                    </span>
                    <span className="font-display text-[13px] font-black tracking-[0.18em] text-paper/40">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                  </div>
                  <h3 className="mt-7 font-display text-[1.65rem] font-extrabold uppercase leading-none">
                    {a.name}
                  </h3>
                  <p className="mt-2 font-mono text-[10.5px] uppercase tracking-[0.2em] text-signal/90">
                    {a.tag}
                  </p>
                  <p className="mt-4 leading-relaxed text-paper/65">{a.line}</p>
                </div>
              )
            })}
          </div>
        </Reveal>
        <Reveal delay={120}>
          <div className="mt-10 flex flex-col gap-5 border-[3px] border-paper bg-white px-7 py-7 shadow-[8px_8px_0_#0A0A0A] lg:flex-row lg:items-center">
            <p className="shrink-0 font-mono text-[11px] uppercase tracking-[0.24em] text-paper/45">
              How they line up
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 text-[15px]">
              {['Dean', 'Mentor', 'Teacher', 'Student'].map((n, i, arr) => (
                <span key={n} className="flex items-center gap-3">
                  <span className="border-2 border-paper px-4 py-1.5 font-semibold">{n}</span>
                  {i < arr.length - 1 && <span className="text-signal">→</span>}
                </span>
              ))}
              <span className="text-paper/50">(Mentor and Teacher stand nearly level.)</span>
            </div>
            <p className="leading-relaxed text-paper/60 lg:ml-auto lg:max-w-[34ch]">
              The Dean&rsquo;s Assistant stands apart — the Dean&rsquo;s office, its own
              role. The Auditor stands outside the line entirely: it can stop
              anyone&rsquo;s decision.
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  )
}

/* ---------------------------------- proof -------------------------------- */

function timeAgo(ts) {
  if (!ts) return ''
  const d = new Date(String(ts).replace(' ', 'T'))
  if (Number.isNaN(d.getTime())) return ''
  const s = Math.max(0, (Date.now() - d.getTime()) / 1000)
  if (s < 90) return 'just now'
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  const days = Math.round(s / 86400)
  return days === 1 ? '1 day ago' : `${days} days ago`
}

function outcomeTone(outcome) {
  if (outcome === 'approved') return 'border-paper bg-signal text-white'
  if (outcome.startsWith('blocked')) return 'border-paper bg-[#DC2626] text-white'
  if (outcome.startsWith('waiting')) return 'border-paper bg-[#FACC15] text-[#0A0A0A]'
  return 'border-paper bg-[#F4F2EC] text-paper/70'
}

function ReceiptCard({ c }) {
  const outcome = plainOutcome(c)
  const votes = votesSummary(c)
  const when = timeAgo(c.updated_at || c.created_at)
  return (
    <article className="flex flex-col border-2 border-paper bg-white p-6 shadow-[5px_5px_0_#0A0A0A]">
      <div className="flex items-center justify-between gap-3">
        <span
          className={`border-2 px-3 py-1 font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] ${outcomeTone(outcome)}`}
        >
          {outcome}
        </span>
        {when && <span className="font-mono text-[11px] text-paper/40">{when}</span>}
      </div>
      <h3 className="mt-4 text-[1.05rem] font-medium leading-snug text-paper">
        {contractHeadline(c)}
      </h3>
      {votes && <p className="mt-3 text-sm leading-relaxed text-paper/50">{votes}</p>}
      <p className="mt-auto pt-5 font-mono text-[10.5px] tracking-[0.08em] text-paper/35">
        RECEIPT {c.contract_id}
      </p>
    </article>
  )
}

function Proof({ health }) {
  const { data, error, loading, refresh } = useApi('/contracts', { intervalMs: 30000 })
  const contracts = Array.isArray(data) ? data : null
  const recent = contracts
    ? [...contracts]
        .sort((a, b) =>
          String(b.updated_at || b.created_at || '').localeCompare(
            String(a.updated_at || a.created_at || ''),
          ),
        )
        .slice(0, 6)
    : []
  const offline = !contracts && !!error
  const counts = health?.counts || {}

  return (
    <section className="relative border-t-[3px] border-paper">
      <div className="mx-auto w-full max-w-[1500px] px-6 py-24 sm:px-10 lg:px-[5vw] lg:py-32">
        <SectionHead
          kicker="03 · The receipts"
          title={
            <>
              Proof, not <em className="hl-band">promises.</em>
            </>
          }
        />
        <Reveal delay={80}>
          <p className="mt-14 max-w-4xl font-display text-[clamp(1.85rem,3.6vw,3.15rem)] font-semibold leading-[1.18]">
            A decision that uses a student&rsquo;s background, health or identity is
            stopped automatically.{' '}
            <em className="hl-band">Every time.</em>
          </p>
        </Reveal>

        <div className="mt-16 flex flex-wrap items-baseline justify-between gap-3">
          <h3 className="font-mono text-[11px] uppercase tracking-[0.24em] text-paper/45">
            Decided recently — live from the system
          </h3>
          {contracts && (
            <p className="font-mono text-[11px] tracking-[0.08em] text-paper/40">
              {counts.contracts ?? contracts.length} decisions ·{' '}
              {counts.audit ?? '—'} steps written down, so far
            </p>
          )}
        </div>

        <div className="mt-6">
          {loading && !contracts && !offline && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-44 animate-pulse bg-paper/5" />
              ))}
            </div>
          )}
          {offline && (
            <div className="border-2 border-paper bg-white px-7 py-10 shadow-[7px_7px_0_#0A0A0A] sm:px-10">
              <p className="font-display text-2xl font-bold text-paper">
                The brain is asleep right now.
              </p>
              <p className="mt-3 max-w-[52ch] leading-relaxed text-paper/60">
                Start ZeroTape on your computer and this space fills with real
                decisions, as they happen. Nothing here is ever faked — an empty
                space is more honest than a made-up one.
              </p>
              <div className="mt-6 flex flex-wrap gap-3.5">
                <button
                  onClick={refresh}
                  className="border-2 border-paper bg-white px-5 py-2.5 text-sm font-semibold text-paper shadow-[4px_4px_0_#0A0A0A] transition hover:bg-[#F4F2EC]"
                >
                  Check again
                </button>
                <a
                  href={APP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="border-2 border-paper bg-signal px-5 py-2.5 font-display text-sm font-bold uppercase tracking-[0.03em] text-white shadow-[4px_4px_0_#0A0A0A] transition hover:bg-[#15803D]"
                >
                  Enter the console anyway →
                </a>
              </div>
            </div>
          )}
          {contracts && recent.length === 0 && (
            <div className="border-2 border-paper bg-white px-7 py-10 shadow-[7px_7px_0_#0A0A0A] sm:px-10">
              <p className="font-display text-2xl font-bold text-paper">
                Nothing decided yet.
              </p>
              <p className="mt-3 max-w-[52ch] leading-relaxed text-paper/60">
                The system is awake and watching. The moment the agents settle
                something, its receipt appears here — what was asked, how it ended,
                and when.
              </p>
            </div>
          )}
          {recent.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {recent.map((c) => (
                <ReceiptCard key={c.contract_id} c={c} />
              ))}
            </div>
          )}
        </div>

        <p className="mt-10 font-mono text-[11px] leading-relaxed tracking-[0.06em] text-paper/40">
          *Pulled live from ZeroTape&rsquo;s brain just now. This demo runs on practice
          data — a real university connects its own records, and every receipt can be
          checked.
        </p>
      </div>
    </section>
  )
}

/* ------------------------------ developers ------------------------------ */

// Portraits live in /public/people/. A real photo dropped at one of
// these paths simply becomes the person — until then, the portrait
// engine draws their initials in particles instead.
const PEOPLE = {
  aditya: '/people/aditya.jpg',
  pranjay: '/people/pranjay.jpg',
  priya: '/people/priya-sadna.jpg',
  preeti: '/people/preeti-sharma.jpg',
}

function DevCard({ photo, initials, accent, name, role, delay = 0, children }) {
  return (
    <Reveal delay={delay} className="h-full">
      <article className="flex h-full flex-col border-2 border-paper bg-white p-6 shadow-[7px_7px_0_#0A0A0A] sm:p-8">
        <div className="relative overflow-hidden border-2 border-paper bg-[#0A0A0A]">
          <ParticlePortrait
            src={photo}
            initials={initials}
            accent={accent}
            mono
            target={6000}
            label={`${name} — a portrait in particles. Move across it.`}
            className="block aspect-[4/3] w-full"
          />
        </div>
        <h3 className="mt-7 font-display text-[1.9rem] font-extrabold leading-none">
          {name}
        </h3>
        <p className="mt-2.5 font-mono text-[10.5px] uppercase tracking-[0.2em] text-signal/90">
          {role}
        </p>
        <div className="mt-4 leading-relaxed text-paper/65">{children}</div>
      </article>
    </Reveal>
  )
}

function MentorCard({ photo, initials, accent, name, role, delay = 0, children }) {
  return (
    <Reveal delay={delay} className="h-full">
      <article className="flex h-full flex-col gap-6 border-2 border-paper bg-white p-6 shadow-[7px_7px_0_#0A0A0A] sm:flex-row sm:items-center sm:p-7">
        <div className="relative w-full flex-none overflow-hidden border-2 border-paper bg-[#0A0A0A] sm:w-40">
          <ParticlePortrait
            src={photo}
            initials={initials}
            accent={accent}
            mono
            label={`${name} — a portrait in particles. Move across it.`}
            className="block aspect-square w-full"
          />
        </div>
        <div>
          <h3 className="font-display text-[1.5rem] font-extrabold leading-none">{name}</h3>
          <p className="mt-2 font-mono text-[10.5px] uppercase tracking-[0.2em] text-signal/90">
            {role}
          </p>
          <p className="mt-3.5 leading-relaxed text-paper/65">{children}</p>
        </div>
      </article>
    </Reveal>
  )
}

function Developers() {
  return (
    <section className="relative border-t-[3px] border-paper">
      <div className="mx-auto w-full max-w-[1500px] px-6 py-24 sm:px-10 lg:px-[5vw] lg:py-32">
        <SectionHead
          kicker="04 · The developers"
          title={
            <>
              Built by <em className="hl-band">two students.</em>
            </>
          }
          intro="Everything before this point was designed, built and checked by the two of us — one of us on the brain, one of us on the face. Our portraits are made of the same particles as the rest of ZeroTape. Run a hand across one."
        />
        <div className="mt-16 grid gap-4 lg:grid-cols-2">
          <DevCard
            photo={PEOPLE.aditya}
            initials="AS"
            accent={0.3}
            name="Aditya Sharma"
            role="Backend, APIs & the AI brain"
          >
            ZeroTape&rsquo;s brain is his. Aditya designed the six agents and the
            contract protocol that lets them argue, vote and settle a question
            fairly — no single voice decides. He built the Fairness Firewall that
            stops a biased decision cold, the tamper-proof audit chain behind
            every receipt, and the APIs the whole system runs on. The AI
            modelling at the centre of it is his craft.
          </DevCard>
          <DevCard
            photo={PEOPLE.pranjay}
            initials="PG"
            accent={0.45}
            name="Pranjay Gurung"
            role="Frontend, graphics & 3-D"
            delay={120}
          >
            The face is his. Every screen you have seen, the living particle
            world, the 3-D and the motion — the frontend and the graphics of
            ZeroTape are Pranjay&rsquo;s work, completely. He also builds on the
            Python and backend side of the system, so the face and the brain are
            never strangers to each other.
          </DevCard>
        </div>

        <div className="mt-24 lg:mt-28">
          <Reveal>
            <Kicker>With gratitude</Kicker>
            <h3 className="mt-6 max-w-3xl font-display text-[clamp(1.9rem,3.4vw,3rem)] font-extrabold leading-[1.08]">
              Special thanks to{' '}
              <em className="hl-band">our mentors.</em>
            </h3>
            <p className="mt-5 max-w-[56ch] text-lg leading-relaxed text-paper/65">
              Good systems stand on good teaching. Two teachers, especially, are
              written into how ZeroTape was built — this is us saying it out loud.
            </p>
          </Reveal>
          <div className="mt-12 grid gap-4 lg:grid-cols-2">
            <MentorCard
              photo={PEOPLE.priya}
              initials="PS"
              accent={0.55}
              name="Dr Priya Sadana"
              role="Python mentor"
            >
              Thank you for Python — the fundamentals, patiently taught, and the
              way of thinking that came with them. The idea for ZeroTape took
              shape on those foundations, and the brain still runs on them today.
            </MentorCard>
            <MentorCard
              photo={PEOPLE.preeti}
              initials="PS"
              accent={0.85}
              name="Dr Preeti Sharma"
              role="Open source & source code management"
              delay={120}
            >
              Thank you for open source. You taught us how code is shared,
              versioned and improved together — commits, branches, contributions,
              credit where it is due. That is exactly how ZeroTape itself was
              built, and how it will keep being built.
            </MentorCard>
          </div>
        </div>
      </div>
    </section>
  )
}

/* ------------------------------ bar + footer ------------------------------ */

function TopBar({ onExperience }) {
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b-[3px] border-paper bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-[1500px] items-center justify-between px-6 py-3.5 sm:px-10 lg:px-[5vw]">
        <span className="flex items-center gap-3">
          <RingMark size={30} spin />
          <span className="font-display text-[17px] font-bold tracking-tight">
            ZeroTape<span className="text-[#FF4030]">.</span>
          </span>
        </span>
        <span className="flex items-center gap-2.5 sm:gap-4">
          <button
            onClick={onExperience}
            className="rounded-full px-3 py-2.5 text-sm font-medium text-paper/75 transition hover:text-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-paper/60"
          >
            Experience ↗
          </button>
          <a
            href={APP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="border-2 border-paper bg-signal px-5 py-2.5 font-display text-sm font-bold uppercase tracking-[0.03em] text-white shadow-[4px_4px_0_#0A0A0A] transition hover:bg-[#15803D] focus:outline-none focus-visible:ring-2 focus-visible:ring-signal"
          >
            Enter the console →
          </a>
        </span>
      </div>
    </header>
  )
}

function ExperienceBand({ onExperience }) {
  return (
    <section className="relative border-t-[3px] border-paper">
      <div className="mx-auto w-full max-w-[1500px] px-6 py-24 sm:px-10 lg:px-[5vw] lg:py-28">
        <Reveal>
          <div className="flex flex-col gap-10 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <Kicker>05 · The experience</Kicker>
              <h2 className="mt-6 max-w-3xl font-display text-[clamp(2.5rem,5.2vw,4.6rem)] font-black uppercase leading-[1.0] tracking-[-0.015em]">
                Don&rsquo;t read about it.{' '}
                <em className="hl-band">Scroll through it.</em>
              </h2>
              <p className="mt-6 max-w-[52ch] text-lg leading-relaxed text-paper/65">
                A two-minute journey through one semester — the six agents as living
                light, and the five ways things quietly go wrong, caught in the act.
              </p>
            </div>
            <button
              onClick={onExperience}
              className="shrink-0 border-[3px] border-paper px-7 py-3.5 font-display text-base font-bold uppercase tracking-[0.03em] text-signal shadow-[5px_5px_0_#0A0A0A] transition hover:bg-signal hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-signal"
            >
              Enter the experience ↗
            </button>
          </div>
        </Reveal>
      </div>
    </section>
  )
}

function Footer() {
  return (
    <footer className="border-t-[3px] border-paper">
      <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-12 px-6 py-16 sm:px-10 lg:flex-row lg:items-end lg:justify-between lg:px-[5vw]">
        <div>
          <span className="flex items-center gap-3.5">
            <RingMark size={46} spin />
            <span className="font-display text-2xl font-bold tracking-tight">
              ZeroTape<span className="text-[#FF4030]">.</span>
            </span>
          </span>
          <p className="mt-5 max-w-[44ch] leading-relaxed text-paper/55">
            The Autonomous University OS — built by Aditya Sharma &amp; Pranjay Gurung,
            on the Chitkara University × York University pathway.
          </p>
        </div>
        <div className="flex flex-col items-start gap-5 lg:items-end">
          <a
            href={APP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="border-2 border-paper bg-signal px-7 py-3.5 font-display text-base font-bold uppercase tracking-[0.03em] text-white shadow-[5px_5px_0_#0A0A0A] transition hover:bg-[#15803D] focus:outline-none focus-visible:ring-2 focus-visible:ring-signal"
          >
            Enter the console →
          </a>
          <p className="font-mono text-[11px] tracking-[0.08em] text-paper/40">
            STUDENTS HEAR FROM ZEROTAPE BY EMAIL AND TEXT MESSAGE — NEVER A CALL.
          </p>
        </div>
      </div>
    </footer>
  )
}

/* --------------------------------- page ---------------------------------- */

export default function Landing({ onExperience }) {
  // Arriving here (first load, or "Back to website" from the
  // Experience) always starts at the top of the website.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])
  const healthQ = useApi('/system/health', { intervalMs: 20000 })
  return (
    <div className="zt-site min-h-screen bg-void font-sans text-paper antialiased selection:bg-signal selection:text-white">
      <TopBar onExperience={onExperience} />
      <main>
        <Hero
          health={healthQ.data}
          healthError={healthQ.error}
          healthLoading={healthQ.loading}
          onExperience={onExperience}
        />
        <Latency />
        <Agents />
        <Proof health={healthQ.data} />
        <Developers />
        <ExperienceBand onExperience={onExperience} />
      </main>
      <Footer />
    </div>
  )
}
