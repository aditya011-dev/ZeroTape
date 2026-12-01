import { useState } from 'react'
import SplitWords from './SplitWords'

// "Straight Answers" (#faq): 4 questions, ALL closed by default
// (openIndex starts at null). Tap to open; one open at a time —
// opening one closes the others.
const FAQS = [
  {
    qno: 'Q 01',
    q: 'Who decides in the end?',
    a: (
      <>
        <strong>The Dean.</strong> All six agents argue the case in public and vote on it first
        — then the Dean makes the final call and locks it into the record. Even the boss decides
        in the open, with reasons anyone can read.
      </>
    ),
  },
  {
    qno: 'Q 02',
    q: 'Can a decision be changed after sealing?',
    a: (
      <>
        <strong>No.</strong> Sealed means sealed. Every entry is chained to the one before it
        with a SHA-256 hash — change a single letter and every link after it breaks, and anyone
        who checks can see it. Try the tamper button in the proof section above: the chain
        catches it instantly.
      </>
    ),
  },
  {
    qno: 'Q 03',
    q: 'What if the referees disagree?',
    a: (
      <>
        Groq and Gemini are fairness referees — <strong>veto only, never a vote</strong>. If a
        referee vetoes a decision as biased, it doesn’t get sealed until that bias is answered
        on the record. They can stop an unfair decision; they can never make one.
      </>
    ),
  },
  {
    qno: 'Q 04',
    q: 'Will an agent grade me — or accuse me of cheating?',
    a: (
      <>
        <strong>Never.</strong> No auto grades, no misconduct verdicts. Similarity is not
        plagiarism: the evidence shows split metrics and suggests a viva, and a human teacher
        makes the call. The agents run the process — judgement stays human.
      </>
    ),
  },
]

export default function Faq() {
  const [openIndex, setOpenIndex] = useState(null) // null = all closed
  return (
    <section id="faq" data-scene>
      <div className="wrap section-pad">
        <div className="sec-head">
          <span className="sec-tag">Asked often</span>
          <SplitWords text="Straight answers." />
          <p className="sec-lede">
            The questions everyone asks first.
            <br />
            <strong>Short answers, on the record — no fine print.</strong>
          </p>
        </div>

        <div className="faq-list">
          {FAQS.map((item, i) => {
            const open = openIndex === i
            return (
              <div key={item.qno} className={`faq-item${open ? ' open' : ''}`}>
                <button
                  className="faq-q"
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenIndex(open ? null : i)}
                >
                  <span className="qno">{item.qno}</span>
                  <span className="qtext">{item.q}</span>
                  <span className="fx" aria-hidden="true">
                    +
                  </span>
                </button>
                <div className="faq-a">
                  <p>{item.a}</p>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
