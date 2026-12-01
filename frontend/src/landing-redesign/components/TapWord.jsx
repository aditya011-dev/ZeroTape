import { useState } from 'react'

// Tappable key word with a plain-English note, as defined by the source
// page's .tapword / .tapnote CSS and its vanilla tap handler.
//
// NOTE — faithfulness check: the exported HTML defines the tapword
// styles and script but contains NO tapword element in its markup
// (zero occurrences of class="tapword" in the body), so no tapword
// notes exist to copy. No notes have been invented here. This component
// is the faithful port of the behaviour, ready to use if a note is
// added later — e.g. <TapWord word="contract" note="…"> — without
// touching landing.css.
export default function TapWord({ word, note, children }) {
  const [open, setOpen] = useState(false)
  return (
    <span className={`tapwrap${open ? ' open' : ''}`}>
      <button
        type="button"
        className="tapword"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {word}
      </button>
      {open && (
        <span className="tapnote">
          <b>Plain English</b>
          {note || children}
        </span>
      )}
    </span>
  )
}
