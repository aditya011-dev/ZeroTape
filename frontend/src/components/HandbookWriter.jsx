import { useState } from 'react'
import { api } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel, PanelState, fmtTs } from './ui'
import { humanize, plainPolicy } from '../plain'
import { plainRule } from '../views/RuleBook'

// The handbook writer (beta.29): the old way rules come in — paste
// lines from the handbook and the system reads numbered limits out
// of them, saving a new rule book version. Until beta.29 this sat at
// the foot of the Rules page, where it read as part of the everyday
// rules job; the de-complexity law moves machinery like this to the
// Developer view. The endpoint (POST /policy/compile) and the saved
// versions list are exactly as they were — only the room changed.

function ruleName(key) {
  return plainPolicy(key) || humanize(key)
}

export default function HandbookWriter() {
  const versionsQ = useApi('/policy/versions')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [compileError, setCompileError] = useState(null)
  const [compiled, setCompiled] = useState(null)

  async function compile() {
    setBusy(true)
    setCompileError(null)
    setCompiled(null)
    try {
      const data = await api.post('/policy/compile', { text, compiled_by: 'dean' })
      setCompiled(data)
      versionsQ.refresh()
    } catch (e) {
      setCompileError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const versions = Array.isArray(versionsQ.data) ? versionsQ.data : []

  return (
    <>
      <Panel title="Write rules from the handbook" kicker="Rules">
        <label className="block">
          <span className="mb-1.5 block text-sm leading-relaxed text-slate-300">
            Paste lines from the handbook. For example: &lsquo;Maximum extension is 7 days
            (Handbook page 42)&rsquo; or &lsquo;ta_max_weeks = 6 # Teaching handbook&rsquo;.
          </span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            className="w-full rounded-[10px] border border-line bg-ink px-3 py-2 text-sm leading-relaxed text-slate-100 outline-none focus:border-zt-cyan/60"
            placeholder="Paste handbook lines here"
          />
        </label>
        <div className="mt-3">
          <ActionButton tone="approve" busy={busy} onClick={compile}>
            Read these rules in
          </ActionButton>
        </div>
        {compileError && <p className="mt-3 text-sm text-zt-rose">{compileError}</p>}

        {compiled && (
          <div className="mt-4 space-y-3">
            <p className="text-sm font-medium leading-relaxed text-zt-teal">
              Saved. This is now the rule book the helpers follow ({compiled.version}) —{' '}
              {Object.keys(compiled.rules || {}).length} rules read in.
            </p>
            {compiled.note && (
              <p className="text-xs leading-relaxed text-slate-500">{compiled.note}</p>
            )}
            {Object.keys(compiled.rules || {}).length > 0 && (
              <ul className="divide-y divide-line rounded-[12px] bg-panel2 px-4 py-1">
                {Object.entries(compiled.rules).map(([key, rule]) => (
                  <li key={key} className="py-2.5 first:pt-3 last:pb-3">
                    <p className="text-sm leading-relaxed text-slate-200">
                      {plainRule(key, rule.value)}
                    </p>
                    {rule.source && <p className="mt-0.5 text-xs text-slate-500">{rule.source}</p>}
                  </li>
                ))}
              </ul>
            )}
            {(compiled.contradictions || []).map((fight, i) => {
              const first = fight.values?.[0]
              const second = fight.values?.[1]
              if (!first || !second) return null
              return (
                <div
                  key={`${fight.key}-${i}`}
                  className="rounded-[12px] bg-zt-yellow/10 px-4 py-3"
                >
                  <p className="text-sm leading-relaxed text-slate-200">
                    <span className="font-semibold text-zt-yellow">These two rules fight:</span>{' '}
                    {ruleName(fight.key)} — one place says {String(first.value)} ({first.source}),
                    another says {String(second.value)} ({second.source}). A person must pick
                    which one counts. Until then, that rule stays at its built-in value.
                  </p>
                </div>
              )
            })}
          </div>
        )}
      </Panel>

      <Panel title="Saved rule books" kicker="Rules">
        <PanelState
          loading={versionsQ.loading}
          error={versionsQ.error}
          empty={!versionsQ.loading && !versionsQ.error && versions.length === 0}
          emptyText="No handbook rules yet — the built-in rules are running."
          onRetry={versionsQ.refresh}
        />
        {versions.length > 0 && (
          <ul className="divide-y divide-line">
            {versions.map((version) => {
              const ruleCount = Object.keys(version.rules || {}).length
              const fightCount = (version.contradictions || []).length
              return (
                <li key={version.version} className="flex flex-wrap items-center gap-2 py-3 first:pt-0 last:pb-0">
                  <span className="font-mono text-sm text-slate-100">{version.version}</span>
                  <span className="text-xs text-slate-500">{fmtTs(version.created_at)}</span>
                  {version.active && (
                    <span className="inline-flex items-center rounded-full bg-zt-teal/10 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-zt-teal">
                      In use now
                    </span>
                  )}
                  <span className="ml-auto text-sm text-slate-400">
                    {ruleCount} rules
                    {fightCount > 0 && <> · {fightCount} rules fighting</>}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </Panel>
    </>
  )
}
