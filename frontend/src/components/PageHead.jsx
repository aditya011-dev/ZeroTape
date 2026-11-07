import { ArrowLeft } from 'lucide-react'
import { useNav } from '../convo/nav'

// The designed page header (beta.21): pages open from the conversation,
// so each one leads back to it, then states itself the way the front
// door does — a small-caps kicker, a big Fraunces title, one plain
// sentence about what the page is for.
export default function PageHead({ kicker, title, intro }) {
  const { go } = useNav()
  return (
    <header className="mb-8">
      <button
        type="button"
        onClick={() => go({ name: 'home' })}
        className="inline-flex items-center gap-1.5 text-[14.5px] font-medium text-slate-400 transition hover:text-zt-teal"
      >
        <ArrowLeft size={15} /> Back to the conversation
      </button>
      <p className="mt-7 text-[11.5px] font-semibold uppercase tracking-[0.18em] text-zt-teal">{kicker}</p>
      <h1 className="mt-2 font-display text-[40px] font-medium leading-[1.12] tracking-tight text-slate-50 sm:text-[46px]">
        {title}
      </h1>
      {intro && <p className="mt-3 max-w-[640px] text-[16px] leading-[1.65] text-slate-400">{intro}</p>}
    </header>
  )
}
