import { ChevronLeft } from 'lucide-react'
import { useNav } from '../convo/nav'

// The sheet head, in the iOS console's language (beta.29): every
// page opens as a sheet inside the app — a green "‹ ZeroTape" back
// link in the tint colour, the page's title as an iOS large title
// underneath, an optional quiet note on the title's right, and the
// page's one plain intro line below. (Older callers pass a `kicker`;
// sheet heads do not carry one — it is accepted and not rendered.)
export default function PageHead({ title, intro, note }) {
  const { go } = useNav()
  const t = String(title || '').replace(/\.\s*$/, '')
  return (
    <header className="mb-6">
      <button
        type="button"
        onClick={() => go({ name: 'home' })}
        className="sh-press -ml-1.5 inline-flex min-h-[36px] items-center gap-0.5 py-1 pl-0.5 pr-2 text-[16px] text-zt-teal"
      >
        <ChevronLeft size={22} strokeWidth={2.2} /> ZeroTape
      </button>
      <div className="mt-1 flex items-end gap-3">
        <h1 className="min-w-0 text-[30px] font-semibold leading-[1.12] tracking-[-0.022em] text-slate-50">
          {t}
        </h1>
        {note && (
          <span className="ml-auto hidden shrink-0 pb-1 text-[13px] text-slate-500 sm:block">{note}</span>
        )}
      </div>
      {intro && (
        <p className="mt-2.5 max-w-[640px] text-[15px] leading-[1.5] text-slate-400">{intro}</p>
      )}
    </header>
  )
}
