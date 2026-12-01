import { useState } from 'react'
import SplitWords from './SplitWords'

// "Why ZeroTape" — plain-English section (#plain): three steps, old way
// vs ZeroTape way, audience switcher, tap-a-situation scenarios.
const STEPS = [
  {
    accent: 'var(--blue)',
    no: '01',
    title: 'A request comes in',
    text: 'A deadline extension, a timetable clash, an exam concern — whatever it is, it becomes one public case, called a ',
    bold: 'contract',
    tail: ', that anyone can follow.',
    eg: 'EXAMPLE → “Can I get 7 more days for Data Structures?”',
  },
  {
    accent: 'var(--amber)',
    no: '02',
    title: 'Six agents argue it',
    text: 'Six AI agents debate the case in writing, in the open — every objection, reply and vote is there for anyone to read.',
    eg: 'YOU CAN READ → Every objection, reply & vote',
  },
  {
    accent: 'var(--green)',
    no: '03',
    title: 'Sealed forever',
    text: 'The result is locked into a SHA-256 hash-chained record. Nobody can edit it afterwards — not even quietly.',
    eg: 'RESULT → Committed · Rejected · Escalated to a human',
  },
]

const AUDIENCES = [
  {
    tab: 'I’m a student',
    label: 'For students',
    benefits: [
      {
        accent: 'var(--coral)',
        title: 'Follow your case live',
        text: 'Watch your request move through all five stages — Proposed to Sealed — instead of wondering whose desk it is sitting on.',
      },
      {
        accent: 'var(--amber)',
        title: 'Get the real reasons',
        text: 'You hear why the decision landed the way it did, argued in the open — not just a yes or a no.',
      },
      {
        accent: 'var(--green)',
        title: 'You stay email-only',
        text: 'No console to log into, no seat at the table to fight for. Your agent argues your side for you — email is all you ever use.',
      },
    ],
  },
  {
    tab: 'I’m a teacher / mentor',
    label: 'For teachers and mentors',
    benefits: [
      {
        accent: 'var(--blue)',
        title: 'No chasing paper',
        text: 'No buried inboxes or corridor follow-ups — the agents run the process end to end, and the case file builds itself.',
      },
      {
        accent: 'var(--red)',
        title: 'You keep the human calls',
        text: 'Grades and judgement stay with you. No auto grades, no misconduct verdicts — the system keeps the record, you make the calls.',
      },
      {
        accent: 'var(--violet)',
        title: 'Precedent on the record',
        text: 'Every objection, reply and earlier case is written down — so the same mercy can be checked for everyone, the way Case 1,187 was.',
      },
    ],
  },
  {
    tab: 'I’m the Dean',
    label: 'For the Dean',
    benefits: [
      {
        accent: 'var(--amber)',
        title: 'The final call is yours',
        text: 'All six argue and vote in public first — then you commit the decision and lock it in the log.',
      },
      {
        accent: 'var(--green)',
        title: 'Proof you can check',
        text: 'Every decision is sealed into a SHA-256 hash-chained record. Change one letter and the chain breaks — visibly, for anyone.',
      },
      {
        accent: 'var(--violet)',
        title: 'Nothing off the record',
        text: 'If it isn’t in the record, it didn’t happen. No corridor decisions, no quiet edits — the whole institution reads the same page.',
      },
    ],
  },
]

const SCENARIOS = [
  {
    tab: 'Deadline extension',
    cols: [
      { b: 'Student needs', text: 'A student needs 7 more days for a Data Structures assignment.' },
      {
        b: 'Agents do',
        text: 'The Mentor proposes it, the Auditor checks the same mercy was offered before, and all six vote.',
      },
      { b: 'Result', result: true, strong: 'Granted.', text: ' Sealed as Case 1,205, with the reasons on record.' },
    ],
  },
  {
    tab: 'Timetable clash',
    cols: [
      { b: 'Student needs', text: 'Two classes clash in the timetable, and one of them has to move.' },
      {
        b: 'Agents do',
        text: 'The Assistant lists the options, and the Student and Dean agents argue which move hurts least.',
      },
      { b: 'Result', result: true, strong: 'Resolved.', text: ' The new slot is on the record for everyone to see.' },
    ],
  },
  {
    tab: 'Exam concern',
    cols: [
      { b: 'Student needs', text: 'A student raises a concern about an exam.' },
      {
        b: 'Agents do',
        text: 'The student stays email-only — their agent speaks for them at the table while the Auditor stress-tests the concern.',
      },
      { b: 'Result', result: true, strong: 'Escalated to a human.', text: ' Some calls are never left to agents.' },
    ],
  },
  {
    tab: 'Admin request',
    cols: [
      { b: 'Student needs', text: 'A routine admin request that would normally bounce between offices.' },
      {
        b: 'Agents do',
        text: 'The Assistant prepares the case and the Developer checks the system side, so nothing stalls halfway.',
      },
      { b: 'Result', result: true, strong: 'Done in one pass.', text: ' Sealed with proof, like everything else.' },
    ],
  },
]

export default function PlainEnglish() {
  const [aud, setAud] = useState(0)
  const [sc, setSc] = useState(0)

  return (
    <section id="plain" data-scene>
      <div className="wrap section-pad">
        <div className="sec-head">
          <span className="sec-tag" style={{ background: 'var(--lime)', color: '#101410' }}>
            30 seconds. No jargon.
          </span>
          <SplitWords text="What it does" />
          <p className="sec-lede">
            Every decision becomes a public case that anyone can follow from start to finish.
            <br />
            <strong>Argued in the open. Voted on. Sealed for good.</strong>
          </p>
        </div>

        <div className="steps3">
          {STEPS.map((s) => (
            <article key={s.no} className="step3" data-reveal style={{ '--ac': s.accent }}>
              <div className="big-no">{s.no}</div>
              <h3>{s.title}</h3>
              <p>
                {s.text}
                {s.bold && <strong>{s.bold}</strong>}
                {s.tail || ''}
              </p>
              <div className="eg">{s.eg}</div>
            </article>
          ))}
        </div>

        <div className="vs-grid" aria-label="Old way compared with ZeroTape">
          <div className="vs-card old" data-reveal>
            <h3>
              The old way <span aria-hidden="true">✕</span>
            </h3>
            <ul>
              <li>
                <span>→</span>
                <span>Requests get lost in an inbox, and nobody knows whose desk they are sitting on.</span>
              </li>
              <li>
                <span>→</span>
                <span>Decisions get made in corridors and meetings you never hear about.</span>
              </li>
              <li>
                <span>→</span>
                <span>You finally hear the answer when it is already too late to act on it.</span>
              </li>
              <li>
                <span>→</span>
                <span>Ask who approved it, and nobody can actually show you.</span>
              </li>
            </ul>
          </div>
          <div className="vs-card new" data-reveal>
            <h3>
              The ZeroTape way <span aria-hidden="true">✓</span>
            </h3>
            <ul>
              <li>
                <span>✓</span>
                <span>Your request becomes a public case the moment it arrives — nothing sits buried in an inbox.</span>
              </li>
              <li>
                <span>✓</span>
                <span>The six agents argue it in writing, in the open, so you can read the whole debate yourself.</span>
              </li>
              <li>
                <span>✓</span>
                <span>They vote, explain the decision in plain words, and it lands fast — no waiting weeks for an answer.</span>
              </li>
              <li>
                <span>✓</span>
                <span>The result is sealed with SHA-256 into a record nobody can edit afterwards. Forever means forever.</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="aud-switch" data-reveal>
          <div className="aud-tabs" role="tablist" aria-label="Who are you?">
            {AUDIENCES.map((a, i) => (
              <button
                key={a.tab}
                className="aud-tab"
                role="tab"
                aria-selected={aud === i}
                data-aud={i}
                type="button"
                onClick={() => setAud(i)}
              >
                {a.tab}
              </button>
            ))}
          </div>
          {AUDIENCES.map((a, i) => (
            <div
              key={a.tab}
              className={`aud-panel${aud === i ? ' active' : ''}`}
              data-aud-panel={i}
              role="tabpanel"
              aria-label={a.label}
            >
              {a.benefits.map((b) => (
                <div key={b.title} className="benefit" style={{ '--ac': b.accent }}>
                  <span className="dot"></span>
                  <div>
                    <h4>{b.title}</h4>
                    <p>{b.text}</p>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>

        <div className="scenario-wrap" data-reveal>
          <div className="scenario-head">
            <h3>Tap a situation</h3>
            <p>Pick one. See how it ends.</p>
          </div>
          <div className="scenario-tabs" role="tablist" aria-label="Example situations">
            {SCENARIOS.map((s, i) => (
              <button
                key={s.tab}
                className="scenario-tab"
                role="tab"
                aria-selected={sc === i}
                data-sc={i}
                type="button"
                onClick={() => setSc(i)}
              >
                {s.tab}
              </button>
            ))}
          </div>
          {SCENARIOS.map((s, i) => (
            <div key={s.tab} className={`scenario-panel${sc === i ? ' active' : ''}`} data-panel={i}>
              {s.cols.map((c) => (
                <div key={c.b} className={`sc-col${c.result ? ' result' : ''}`}>
                  <b>{c.b}</b>
                  <p>
                    {c.strong && <strong>{c.strong}</strong>}
                    {c.text}
                  </p>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
