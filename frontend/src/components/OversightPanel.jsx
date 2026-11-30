import { useState } from 'react'
import { api } from '../api'
import { useApi } from '../hooks'

// Across your department (beta.38): the Dean's one oversight
// surface. Every open job and task in the department, named by the
// person who HOLDS it — never "owner: Teacher" — stuck ones first,
// then the longest waiting. It is read-only but for ONE action:
// Remind, which lands in the holder's home (a task) or rides the
// meeting's own follow-up (a meeting ask). The Dean does not start,
// finish or check other people's work from here — that was the old
// board's mistake, and the owner's verdict retired it.
export default function OversightPanel() {
  const q = useApi('/jobs/oversight')
  const items = q.data?.items || []
  const [busyId, setBusyId] = useState(null)
  const [receipts, setReceipts] = useState({})
  const [error, setError] = useState(null)

  async function remind(item) {
    setBusyId(item.id)
    setError(null)
    try {
      const out = await api.post('/jobs/remind', { kind: item.kind, id: item.id })
      setReceipts((r) => ({ ...r, [item.id]: out.receipt }))
      q.refresh()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section aria-label="Across your department" className="mt-10">
      <h2 className="mb-[7px] ml-5 text-[13px] font-semibold uppercase tracking-[0.035em] text-slate-500">
        Across your department
      </h2>
      <p className="mb-3 px-5 text-[13.5px] leading-relaxed text-slate-500">
        Every open piece of work in the department, with the person who holds it. You do not
        check this work — the holder finishes it, and the result reaches the person who asked.
        The one thing you can do from here is send a reminder into the holder&rsquo;s home.
      </p>
      {q.loading && !q.data ? (
        <p className="px-5 text-[14.5px] leading-relaxed text-slate-400">Reading the department…</p>
      ) : items.length === 0 ? (
        <p className="px-5 text-[14.5px] leading-relaxed text-slate-400">
          Nothing is open anywhere in the department right now.
        </p>
      ) : (
        <div className="ios-shadow overflow-hidden rounded-[14px] border border-line bg-panel">
          {items.map((item, i) => (
            <div
              key={`${item.kind}-${item.id}`}
              className={`flex items-start gap-3 px-[14px] py-[11px] ${i ? 'border-t border-line' : ''}`}
            >
              <span
                className={`mt-0.5 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${
                  item.stuck ? 'bg-zt-rose' : 'bg-slate-500'
                }`}
                aria-hidden="true"
              >
                {item.stuck ? '!' : <span className="block h-[7px] w-[7px] rounded-full bg-white/85" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[14.5px] leading-[1.45] text-slate-200">{item.title}</p>
                <p className="text-[13px] leading-[1.4] text-slate-400">
                  With {item.holder_name} · {item.waiting_words}
                  {item.stuck ? ' · Stuck' : ''}
                  {item.urgent && (
                    <span className="font-semibold text-zt-yellow">
                      {' '}
                      · {item.urgent_reason === 'due soon' ? 'Due soon' : 'Waiting a long time'}
                    </span>
                  )}
                </p>
                {item.stuck?.reason && (
                  <p className="mt-0.5 text-[13px] leading-[1.45] text-slate-400">
                    {item.holder_name} said: “{item.stuck.reason}”
                  </p>
                )}
                {receipts[item.id] ? (
                  <p className="mt-1 text-[13px] leading-[1.45] text-slate-400">
                    {receipts[item.id]}
                  </p>
                ) : item.can_remind ? (
                  <p className="mt-2">
                    <button
                      onClick={() => remind(item)}
                      disabled={busyId === item.id}
                      className="rounded-md border border-line bg-panel2 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:text-white disabled:opacity-60"
                    >
                      Remind
                    </button>
                  </p>
                ) : (
                  <p className="mt-0.5 text-[13px] leading-[1.45] text-slate-500">
                    This meeting ask has had its two follow-ups — a fresh ask is the way from
                    here.
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {error && <p className="mt-2 px-5 text-xs font-medium text-zt-rose">{error}</p>}
    </section>
  )
}
