import { useState } from 'react'
import { api } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel, PanelState, fmtTs } from '../components/ui'
import { humanize, plainPolicy, plainTrait } from '../plain'

// The rule book: the rules the helpers cite, in plain words, the list of
// things that are never used to judge a student, and a way to read new
// rules in from handbook text. When two places in the handbook say
// different things about the same rule, that fight is shown plainly — a
// person must pick which one counts.

// One rule in plain words. Known rules get a full sentence; anything else
// falls back to the humanised name with its value, so nothing is hidden.
function plainRule(key, value) {
  switch (key) {
    case 'max_extension_days':
      return `More time for work: up to ${value} extra days`
    case 'ta_budget_cap':
      return `Helper teachers: up to ${value} for one subject in a term`
    case 'ta_max_weeks':
      return `A helper teacher can stay for up to ${value} weeks`
    case 'fail_threshold':
      return `ZeroTape steps in when more than ${Math.round(Number(value) * 100)} out of 100 students are failing a subject`
    case 'max_rounds':
      return `The helpers talk for at most ${value} rounds, then a person decides`
    case 'budget_threshold_escalate':
      return `Spending over $${value} goes to a person to decide`
    default:
      return `${humanize(key).charAt(0).toUpperCase() + humanize(key).slice(1)}: ${value}`
  }
}

// A short plain name for a rule, used where the full sentence is too long
// (the "rules fighting" cards).
function ruleName(key) {
  return plainPolicy(key) || humanize(key)
}

export default function RuleBook() {
  const policyQ = useApi('/policy')
  const versionsQ = useApi('/policy/versions')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [compileError, setCompileError] = useState(null)
  const [compiled, setCompiled] = useState(null)

  const policy = policyQ.data?.policy || null
  const banned = policyQ.data?.banned_features || []
  const activeVersion = policyQ.data?.active_compiled_version
  const versions = Array.isArray(versionsQ.data) ? versionsQ.data : []

  async function compile() {
    setBusy(true)
    setCompileError(null)
    setCompiled(null)
    try {
      const data = await api.post('/policy/compile', { text, compiled_by: 'dean' })
      setCompiled(data)
      versionsQ.refresh()
      policyQ.refresh()
    } catch (e) {
      setCompileError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <Panel title="Rules in use now" kicker="Rule book">
        <PanelState
          loading={policyQ.loading}
          error={policyQ.error}
          empty={!policyQ.loading && !policyQ.error && !policy}
          emptyText="No rules could be loaded."
          onRetry={policyQ.refresh}
        />
        {policy && (
          <div>
            <ul className="divide-y divide-line">
              {Object.entries(policy).map(([key, value]) => (
                <li key={key} className="py-2.5 text-sm leading-relaxed text-slate-200 first:pt-0 last:pb-0">
                  {plainRule(key, value)}
                </li>
              ))}
            </ul>
            {banned.length > 0 && (
              <p className="mt-4 border-t border-line pt-3 text-sm leading-relaxed text-slate-300">
                <span className="font-medium text-slate-100">Never used to judge a student:</span>{' '}
                {banned.map((feature) => plainTrait(feature)).join(', ')}.
              </p>
            )}
            {activeVersion && (
              <p className="mt-2 text-xs text-slate-500">
                Rule book in use: {activeVersion} (written from handbook text)
              </p>
            )}
          </div>
        )}
      </Panel>

      <Panel title="Write rules from the handbook" kicker="Rule book">
        <label className="block">
          <span className="mb-1.5 block text-sm leading-relaxed text-slate-300">
            Paste lines from the handbook. For example: &lsquo;Maximum extension is 7 days
            (Handbook page 42)&rsquo; or &lsquo;ta_max_weeks = 6 # Teaching handbook&rsquo;.
          </span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            className="w-full rounded-md border border-line bg-ink px-3 py-2 text-sm leading-relaxed text-slate-100 outline-none focus:border-zt-cyan/60"
            placeholder="Paste handbook lines here"
          />
        </label>
        <div className="mt-3">
          <ActionButton tone="approve" busy={busy} onClick={compile}>
            Read these rules in
          </ActionButton>
        </div>
        {compileError && <p className="mt-3 text-sm text-red-400">{compileError}</p>}

        {compiled && (
          <div className="mt-4 space-y-3">
            <p className="text-sm font-medium leading-relaxed text-zt-teal">
              Saved. This is now the rule book the helpers cite ({compiled.version}) —{' '}
              {Object.keys(compiled.rules || {}).length} rules read in.
            </p>
            {compiled.note && (
              <p className="text-xs leading-relaxed text-slate-500">{compiled.note}</p>
            )}
            {Object.keys(compiled.rules || {}).length > 0 && (
              <ul className="divide-y divide-line rounded-lg border border-line bg-panel2 px-4 py-1">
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
                  className="rounded-lg border border-zt-yellow/40 bg-zt-yellow/5 px-4 py-3"
                >
                  <p className="text-sm leading-relaxed text-slate-200">
                    <span className="font-semibold text-zt-yellow">These two rules fight:</span>{' '}
                    {ruleName(fight.key)} — one place says {String(first.value)} ({first.source}),
                    another says {String(second.value)} ({second.source}). A person must pick
                    which one counts. Until then, the built-in rules keep running.
                  </p>
                </div>
              )
            })}
          </div>
        )}
      </Panel>

      <Panel title="Saved rule books" kicker="Rule book">
        <PanelState
          loading={versionsQ.loading}
          error={versionsQ.error}
          empty={!versionsQ.loading && !versionsQ.error && versions.length === 0}
          emptyText="No rule books have been read in from the handbook yet. The built-in rules are running."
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
                    <span className="inline-flex items-center rounded-full border border-zt-teal/40 bg-zt-teal/10 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-zt-teal">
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
    </div>
  )
}
