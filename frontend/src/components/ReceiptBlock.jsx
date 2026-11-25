import { useEffect, useState } from 'react'
import { ShieldCheck, TriangleAlert } from 'lucide-react'
import { api } from '../api'
import { PanelState, StatusChip, VoteChip } from './ui'

// The decision receipt as a first-class sight (beta.16): QR code, short
// audit hash, chain status and the EN/हिंदी toggle are visible right here —
// no digging. Data is GET /contracts/{cid}/receipt?lang=… plus the QR
// image from GET /contracts/{cid}/receipt/qr (an SVG; fetched with the
// role header and shown via a blob URL). `compact` shrinks the QR and
// folds the long text behind a toggle for use inside contract cards.
export default function ReceiptBlock({ contractId, compact = false }) {
  const [lang, setLang] = useState('en')
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [qrUrl, setQrUrl] = useState(null)
  const [open, setOpen] = useState(!compact)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    api
      .get(`/contracts/${contractId}/receipt?lang=${lang}`)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(e))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [contractId, lang])

  useEffect(() => {
    let alive = true
    let url = null
    api
      .get(`/contracts/${contractId}/receipt/qr`)
      .then((svg) => {
        if (!alive || typeof svg !== 'string') return
        url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
        setQrUrl(url)
      })
      .catch(() => {})
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [contractId])

  const shortHash = data?.audit_hash ? `${data.audit_hash.slice(0, 12)}…` : null

  return (
    <div>
      <div className="mb-3 flex items-center gap-1">
        {[
          ['en', 'English'],
          ['hi', 'हिंदी'],
        ].map(([l, label]) => (
          <button
            key={l}
            onClick={() => setLang(l)}
            className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition ${
              lang === l
                ? 'border-zt-teal/60 bg-zt-teal/10 text-zt-teal'
                : 'border-line bg-panel2 text-slate-400 hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
        {data?.chain_ok !== undefined && (
          <span
            className={`ml-auto inline-flex items-center gap-1.5 text-xs font-medium ${
              data.chain_ok ? 'text-zt-teal' : 'text-zt-rose'
            }`}
          >
            {data.chain_ok ? <ShieldCheck size={14} /> : <TriangleAlert size={14} />}
            {data.chain_ok
              ? 'Record chain intact'
              : 'Record chain broken — do not trust this receipt'}
          </span>
        )}
      </div>

      <PanelState loading={loading} error={error} empty={!loading && !error && !data} />

      {data && (
        <div className="flex gap-4">
          {qrUrl && (
            <img
              src={qrUrl}
              alt={`QR code to verify receipt ${contractId}`}
              className={`shrink-0 self-start rounded-lg bg-white p-1.5 ${compact ? 'h-20 w-20' : 'h-32 w-32'}`}
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip status={data.status} word={data.plain_status} />
              {data.audit_hash && (
                <span className="text-xs text-slate-400">
                  Check code{' '}
                  <span className="break-all font-mono text-slate-200">{data.audit_hash}</span>
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              Recorded in the proof chain — check it any time on the receipt checker page.
            </p>
            {data.what && (
              <p className={`mt-2 font-medium leading-snug text-slate-100 ${compact ? 'text-sm' : 'text-base'}`}>
                {data.what}
              </p>
            )}
            {compact && (
              <button
                onClick={() => setOpen((v) => !v)}
                className="mt-2 text-xs font-medium text-zt-cyan transition hover:text-slate-100"
              >
                {open ? 'Hide the full receipt' : 'Show the full receipt'}
              </button>
            )}
            {open && (
              <>
                {data.plain_language_receipt && (
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">{data.plain_language_receipt}</p>
                )}
                {data.votes && Object.keys(data.votes).length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {Object.entries(data.votes).map(([agent, vote]) => (
                      <VoteChip key={agent} agent={agent} vote={vote} />
                    ))}
                  </div>
                )}
                {data.verify_with && (
                  <p className="mt-3 text-[12px] leading-relaxed text-slate-500">
                    {data.verify_with}
                  </p>
                )}
                {data.receipt_text && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs text-slate-500 hover:text-slate-300">
                      The receipt as a document
                    </summary>
                    <pre className="zt-scroll mt-2 overflow-x-auto whitespace-pre-wrap rounded-lg border border-line bg-ink p-3 font-mono text-[11px] leading-relaxed text-slate-300">
                      {data.receipt_text}
                    </pre>
                  </details>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
