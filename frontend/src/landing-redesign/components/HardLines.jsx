import { useState } from 'react'
import SplitWords from './SplitWords'

// "What We Refuse" (#lines): the four hard lines. Tapping a row
// toggles its red highlight (.touched), as in the source.
const LINES = [
  {
    no: 'NEVER 01',
    title: 'No auto grades',
    text: 'No agent assigns or changes a grade. Teachers decide grades — the system only keeps the record.',
  },
  {
    no: 'NEVER 02',
    title: 'No misconduct verdicts',
    text: 'Similarity is not plagiarism. The evidence shows split metrics and suggests a viva — a human teacher makes the call.',
  },
  {
    no: 'NEVER 03',
    title: 'Students stay email-only',
    text: 'Students are email-only in both directions. The Student agent speaks for them at the table.',
  },
  {
    no: 'NEVER 04',
    title: 'No real student data in demos',
    text: 'Every demo runs on synthetic data only. Real student records never go in.',
  },
]

export default function HardLines() {
  const [touched, setTouched] = useState({})
  return (
    <section id="lines" data-scene>
      <div className="wrap section-pad">
        <div className="sec-head">
          <span className="sec-tag">The lines it never crosses</span>
          <SplitWords text="Hard limits." />
          <p className="sec-lede">
            The agents run the process and the paperwork, end to end.
            <br />
            <strong>Judgement stays with humans — these lines are never crossed.</strong>
          </p>
        </div>

        <div className="lines-list">
          {LINES.map((line, i) => (
            <div
              key={line.no}
              className={`line-row reveal-row${touched[i] ? ' touched' : ''}`}
              onClick={() => setTouched((t) => ({ ...t, [i]: !t[i] }))}
            >
              <span className="no">{line.no}</span>
              <h3>{line.title}</h3>
              <p>{line.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
