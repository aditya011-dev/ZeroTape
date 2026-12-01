import { useState } from 'react'

// Section heading with poppable words, as in the source page:
// each word is its own span; clicking one plays the .popped animation.
// (The CSS for .split-words .word lives in landing.css.)
export default function SplitWords({ text, className = 'big split-words' }) {
  const [popped, setPopped] = useState(-1)
  const words = text.trim().split(/\s+/)
  return (
    <h2 className={className}>
      {words.map((word, i) => (
        <span key={i}>
          <span
            className={`word${popped === i ? ' popped' : ''}`}
            onClick={() => {
              setPopped(i)
              window.setTimeout(() => setPopped((p) => (p === i ? -1 : p)), 600)
            }}
          >
            {word}
          </span>{' '}
        </span>
      ))}
    </h2>
  )
}
