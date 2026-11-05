import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'

// One clear "See more" doorway per area (beta.17 seamless rule): the user
// views stay short enough to understand in one look, and everything that
// used to crowd them lives behind a single labelled door like this one —
// still one click away, never deleted.
export default function SeeMore({ label, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className="rounded-xl border border-line bg-panel">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-5 py-4 text-left transition hover:bg-panel2/60 sm:px-6"
      >
        <span className="text-base font-semibold tracking-tight text-slate-100">{label}</span>
        <span className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-zt-cyan">
          {open ? (
            <>
              Hide <ChevronUp size={14} />
            </>
          ) : (
            <>
              See more <ChevronDown size={14} />
            </>
          )}
        </span>
      </button>
      {open && <div className="space-y-5 border-t border-line p-4 sm:p-5">{children}</div>}
    </section>
  )
}
