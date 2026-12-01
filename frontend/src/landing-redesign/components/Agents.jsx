import SplitWords from './SplitWords'

// "Meet The Table" (#agents): the six agents. Mentor and Teacher are
// equals — identical access, everywhere. Tilt on pointer move (fine
// pointer only, not under reduced motion); the glow follows the pointer
// via --gx / --gy. Groq + Gemini are fairness referees: veto only,
// never a vote.
const AGENTS = [
  {
    idx: 'AGENT 01 · THE BOSS',
    accent: 'var(--amber)',
    glyph: (
      <svg viewBox="0 0 24 24" fill="none" strokeWidth="2">
        <path d="M4 20 L12 4 L20 20 Z" />
        <path d="M8.5 20 L12 12.5 L15.5 20" />
      </svg>
    ),
    name: 'The Dean',
    role: 'Final authority',
    text: 'Makes the final call and owns policy — and still has to argue in public, like everyone else.',
  },
  {
    idx: 'AGENT 02 · THE STUDENT VOICE',
    accent: 'var(--coral)',
    glyph: (
      <svg viewBox="0 0 24 24" fill="none" strokeWidth="2">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21 C4 16.5 7.6 14 12 14 C16.4 14 20 16.5 20 21" />
      </svg>
    ),
    name: 'The Student',
    role: 'The reason all this exists',
    text: 'Argues the student’s side of every case. Students themselves stay email-only, in both directions.',
  },
  {
    idx: 'AGENT 03 · THE SUPPORTER',
    accent: 'var(--green)',
    glyph: (
      <svg viewBox="0 0 24 24" fill="none" strokeWidth="2">
        <path d="M12 21 C7 17.5 4 14 4 9.8 C4 6.6 6.4 4.5 9 4.5 C10.4 4.5 11.5 5.1 12 6 C12.5 5.1 13.6 4.5 15 4.5 C17.6 4.5 20 6.6 20 9.8 C20 14 17 17.5 12 21 Z" />
      </svg>
    ),
    name: 'The Mentor',
    role: 'Equal to Teacher — identical access',
    text: 'Pushes for second chances and support — openly, on the record, never in a corridor.',
  },
  {
    idx: 'AGENT 04 · THE ORGANISER',
    accent: 'var(--blue)',
    glyph: (
      <svg viewBox="0 0 24 24" fill="none" strokeWidth="2">
        <rect x="4" y="4" width="16" height="16" />
        <path d="M8 12 L11 15 L16 9" />
      </svg>
    ),
    name: 'Dean’s Assistant',
    role: 'Keeps the machine honest & moving',
    text: 'Builds the case file, chases the steps and keeps the decision moving — but never makes the final call.',
  },
  {
    idx: 'AGENT 05 · THE SCEPTIC',
    accent: 'var(--red)',
    glyph: (
      <svg viewBox="0 0 24 24" fill="none" strokeWidth="2">
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="M15.5 15.5 L21 21" />
        <path d="M7.5 10.5 L13.5 10.5" />
      </svg>
    ),
    name: 'Red-Team Auditor',
    role: 'Paid in suspicion',
    text: 'Attacks every proposal, hunts for flaws and unfairness, and forces the weak spots into the open before anything ships.',
  },
  {
    idx: 'AGENT 06 · THE GUARDIAN',
    accent: 'var(--violet)',
    glyph: (
      <svg viewBox="0 0 24 24" fill="none" strokeWidth="2">
        <path d="M8 6 L3 12 L8 18" />
        <path d="M16 6 L21 12 L16 18" />
      </svg>
    ),
    name: 'The Developer',
    role: 'Guardian of the record',
    text: 'Watches the system itself — guards the audit record and flags anything that looks like a glitch or a tamper.',
  },
]

export default function Agents() {
  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const finePointer =
    typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches

  const onPointerMove = (e) => {
    if (!finePointer || reduced) return
    const card = e.currentTarget
    const r = card.getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width
    const py = (e.clientY - r.top) / r.height
    card.style.setProperty('--gx', `${px * 100}%`)
    card.style.setProperty('--gy', `${py * 100}%`)
    requestAnimationFrame(() => {
      card.style.transform = `rotateY(${(px - 0.5) * 10}deg) rotateX(${(0.5 - py) * 10}deg)`
    })
  }
  const onPointerLeave = (e) => {
    e.currentTarget.style.transform = ''
  }

  return (
    <section id="agents" data-scene>
      <div className="wrap section-pad">
        <div className="sec-head">
          <span className="sec-tag">The six at the table</span>
          <SplitWords text="Six agents. One table." />
          <p className="sec-lede">
            Six roles with different jobs, arguing around one table until a decision lands.
            <br />
            <strong>Mentor and Teacher are equals — identical access, everywhere.</strong>
          </p>
        </div>

        <div className="agents-grid" id="agents-grid">
          {AGENTS.map((a) => (
            <article
              key={a.name}
              className="agent tilt"
              style={{ '--ac': a.accent }}
              onPointerMove={onPointerMove}
              onPointerLeave={onPointerLeave}
            >
              <div className="agent-top">
                <span className="idx">{a.idx}</span>
              </div>
              <div className="glyph" aria-hidden="true">
                {a.glyph}
              </div>
              <h3>{a.name}</h3>
              <p className="role">{a.role}</p>
              <p>{a.text}</p>
            </article>
          ))}
        </div>

        <div className="referee-strip">
          <span className="who">Groq + Gemini</span>
          <p>
            Groq and Gemini act as <strong>fairness referees</strong> — they watch the argument
            for bias and can veto an unfair decision, but they never get a vote.
          </p>
          <span className="veto">Veto only — never vote</span>
        </div>
      </div>
    </section>
  )
}
