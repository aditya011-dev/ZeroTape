import { ArrowLeft } from 'lucide-react'
import { useNav } from '../convo/nav'

// The sheet head (beta.24, the approved app shell): every page opens
// as a sheet inside the app — a "← ZeroTape" pill back to the home,
// the title in Space Grotesk (chrome is product sans; Fraunces is
// data only), an optional quiet note on the right, and the page's one
// plain intro line underneath. (Older callers pass a `kicker`; sheet
// heads do not carry one — it is accepted and not rendered.)
export default function PageHead({ title, intro, note }) {
  const { go } = useNav()
  const t = String(title || '').replace(/\.\s*$/, '')
  return (
    <header className="mb-7">
      <div className="flex items-center gap-3.5">
        <button
          type="button"
          onClick={() => go({ name: 'home' })}
          className="sh-press inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full border border-line bg-panel2 py-2 pl-3 pr-4 text-[14.5px] font-medium text-slate-100 hover:border-slate-500"
        >
          <ArrowLeft size={16} /> ZeroTape
        </button>
        <h1 className="min-w-0 truncate text-2xl font-semibold tracking-[-0.01em] text-slate-50">
          {t}
        </h1>
        {note && (
          <span className="ml-auto hidden shrink-0 text-[13px] text-slate-500 sm:block">{note}</span>
        )}
      </div>
      {intro && (
        <p className="mt-4 max-w-[640px] text-[15.5px] leading-[1.6] text-slate-400">{intro}</p>
      )}
    </header>
  )
}
