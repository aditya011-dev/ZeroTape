import { useState } from 'react'
import { ShieldCheck, TriangleAlert } from 'lucide-react'
import { api } from '../api'
import { ActionButton, Panel, fmtTs } from '../components/ui'
import PageHead from '../components/PageHead'
import { kindWord } from '../plain'

// Receipt checker: every decision gets a receipt with a long code. Paste
// the code (or a whole check link) here and the record chain is re-checked
// from the very first record up to that one, so a changed record is
// caught. A second check walks every record in the chain at once.
function extractHash(value) {
  const trimmed = String(value || '').trim()
  const marker = '/audit/verify/'
  const at = trimmed.indexOf(marker)
  if (at >= 0) return trimmed.slice(at + marker.length).split(/[?#\s]/)[0]
  return trimmed
}

function initialHash() {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('hash')
    return fromUrl ? extractHash(fromUrl) : ''
  } catch {
    return ''
  }
}

export default function ReceiptChecker() {
  const [value, setValue] = useState(initialHash)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [errorKind, setErrorKind] = useState(null) // notfound | denied | other
  const [errorText, setErrorText] = useState('')
  const [chainBusy, setChainBusy] = useState(false)
  const [chain, setChain] = useState(null)
  const [chainError, setChainError] = useState('')

  async function check() {
    const hash = extractHash(value)
    if (!hash) {
      setResult(null)
      setErrorKind('other')
      setErrorText('Type or paste the code from the receipt first.')
      return
    }
    setBusy(true)
    setResult(null)
    setErrorKind(null)
    setErrorText('')
    try {
      const data = await api.get(`/audit/verify/${encodeURIComponent(hash)}`)
      setResult(data)
    } catch (e) {
      if (e.status === 404) setErrorKind('notfound')
      else if (e.status === 403 || e.isDenied) setErrorKind('denied')
      else {
        setErrorKind('other')
        setErrorText(e.message)
      }
    } finally {
      setBusy(false)
    }
  }

  async function checkAll() {
    setChainBusy(true)
    setChain(null)
    setChainError('')
    try {
      const data = await api.get('/audit/verify')
      setChain(data)
    } catch (e) {
      setChainError(e.message)
    } finally {
      setChainBusy(false)
    }
  }

  const record = result?.record

  return (
    <div className="space-y-5">
      <PageHead
        kicker="Receipt checker"
        title="Check a receipt."
        intro="Every decision gets a receipt with a long code. Type or paste the code here to check the decision is real and that nobody changed the record later."
      />
      <Panel title="Check a receipt" kicker="Receipt checker">
        <p className="max-w-3xl text-sm leading-relaxed text-slate-300">
          Every decision gets a receipt with a long code. Type or paste the code here to check
          the decision is real and that nobody changed the record later.
        </p>
        <div className="mt-4 flex flex-wrap items-start gap-3">
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Paste the long code from a receipt"
            className="min-w-0 flex-1 rounded-md border border-line bg-ink px-3 py-2 font-mono text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
          />
          <ActionButton tone="approve" busy={busy} onClick={check} className="py-2">
            Check this receipt
          </ActionButton>
        </div>

        {result && result.valid === true && (
          <div className="mt-4 rounded-lg border border-zt-teal/40 bg-zt-teal/5 px-5 py-4">
            <p className="flex items-center gap-2.5 text-2xl font-semibold leading-snug text-zt-teal">
              <ShieldCheck size={26} className="shrink-0" />
              This receipt is real.
            </p>
            <div className="mt-3 space-y-1 text-sm leading-relaxed text-slate-200">
              <p>Record number {result.seq}</p>
              {record?.kind && <p>Record kind: {kindWord(record.kind)}</p>}
              {record?.ts && <p>Written down: {fmtTs(record.ts)}</p>}
              {record?.text && <p className="text-slate-300">{record.text}</p>}
            </div>
            {result.reason && (
              <p className="mt-2 text-xs leading-relaxed text-slate-500">{result.reason}</p>
            )}
          </div>
        )}

        {result && result.valid === false && (
          <div className="mt-4 rounded-lg border border-zt-rose/50 bg-zt-rose/10 px-5 py-4">
            <p className="flex items-center gap-2.5 text-2xl font-semibold leading-snug text-zt-rose">
              <TriangleAlert size={26} className="shrink-0" />
              This record was changed.
            </p>
            {result.reason && (
              <p className="mt-2 text-sm leading-relaxed text-slate-200">{result.reason}</p>
            )}
          </div>
        )}

        {errorKind === 'notfound' && (
          <div className="mt-4 rounded-lg border border-zt-yellow/40 bg-zt-yellow/5 px-5 py-4">
            <p className="text-base font-semibold leading-relaxed text-zt-yellow">
              We could not find that code. Check the code and try again.
            </p>
          </div>
        )}

        {errorKind === 'denied' && (
          <div className="mt-4 rounded-lg border border-zt-yellow/40 bg-zt-yellow/5 px-5 py-4">
            <p className="text-base font-semibold leading-relaxed text-zt-yellow">
              This checker is for staff. Switch to a staff role above, then try again.
            </p>
          </div>
        )}

        {errorKind === 'other' && errorText && (
          <p className="mt-4 text-sm text-zt-rose">{errorText}</p>
        )}
      </Panel>

      <Panel title="Check every record" kicker="Receipt checker">
        <p className="max-w-3xl text-sm leading-relaxed text-slate-300">
          This walks the whole chain of records from the first one to the last one and checks that
          every link still matches.
        </p>
        <div className="mt-3">
          <ActionButton busy={chainBusy} onClick={checkAll}>
            Check every record
          </ActionButton>
        </div>
        {chainError && <p className="mt-3 text-sm text-zt-rose">{chainError}</p>}
        {chain && chain.ok && (
          <p className="mt-4 flex items-start gap-2 text-base font-semibold leading-relaxed text-zt-teal">
            <ShieldCheck size={19} className="mt-0.5 shrink-0" />
            Every record checks out — {chain.records} records, and not one has been changed.
          </p>
        )}
        {chain && !chain.ok && (
          <p className="mt-4 flex items-start gap-2 text-base font-semibold leading-relaxed text-zt-rose">
            <TriangleAlert size={19} className="mt-0.5 shrink-0" />
            The chain of records is broken at record {chain.first_broken_seq}. That record, and
            everything after it, cannot be trusted.
          </p>
        )}
      </Panel>
    </div>
  )
}
