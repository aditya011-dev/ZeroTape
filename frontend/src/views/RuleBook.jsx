import { useCallback, useEffect, useState } from 'react'
import { api, getRole } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel, PanelState, fmtTs } from '../components/ui'
import PageHead from '../components/PageHead'
import { humanize, plainPolicy, plainTrait } from '../plain'

// The rule book: the rules the helpers obey, in plain words, where each one
// came from, and the never-use list. The rules system (beta.19): a teacher
// or mentor suggests a rule in their own words, the Dean approves it and
// only then does it go live; the Dean's own rules go live at once; students
// never see a suggest box. Words the system cannot turn into a numbered
// limit travel as guidance notes — labelled as guidance, never dressed up
// as enforced rules. Handbook text can still be read in the old way.

// One rule in plain words. Known rules get a full sentence; anything else
// falls back to the humanised name with its value, so nothing is hidden.
function plainRule(key, value) {
  switch (key) {
    case 'max_extension_days':
      return `More time for work: up to ${value} extra days`
    case 'ta_budget_cap':
      return `Teaching assistants: up to ${value} for one subject in a term`
    case 'ta_max_weeks':
      return `A teaching assistant can stay for up to ${value} weeks`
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

// Where a running rule came from, as a small chip.
function TagChip({ tag }) {
  const cls = tag === 'by the Dean'
    ? 'border-zt-teal/40 bg-zt-teal/10 text-zt-teal'
    : tag.startsWith('suggested by')
      ? 'border-zt-cyan/40 bg-zt-cyan/10 text-zt-cyan'
      : 'border-line bg-panel2 text-slate-400'
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide ${cls}`}>
      {tag}
    </span>
  )
}

// What became of one suggestion, as a small chip.
function ProposalStatus({ proposal }) {
  const map = {
    waiting: ['border-zt-yellow/40 bg-zt-yellow/10 text-zt-yellow', 'Waiting for the Dean'],
    approved: ['border-zt-teal/40 bg-zt-teal/10 text-zt-teal', 'Live'],
    'active-by-dean': ['border-zt-teal/40 bg-zt-teal/10 text-zt-teal', "Live — the Dean's own rule"],
    'active-by-teacher': ['border-zt-teal/40 bg-zt-teal/10 text-zt-teal', 'Live — your own working rule'],
    rejected: ['border-red-400/40 bg-red-400/10 text-red-300', 'The Dean said no'],
  }
  const [cls, words] = map[proposal.status] || ['border-line bg-panel2 text-slate-300', proposal.status]
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide ${cls}`}>
      {words}
    </span>
  )
}

// What the system understood from a suggestion, in plain words — or the
// honest line when it could not be turned into a numbered limit.
function Understood({ proposal }) {
  if (proposal.kind === 'limit' && proposal.mapped_rule) {
    return (
      <p className="text-sm leading-relaxed text-slate-300">
        <span className="text-slate-100">Understood as:</span>{' '}
        {Object.entries(proposal.mapped_rule).map(([k, v]) => plainRule(k, v)).join(' · ')}
      </p>
    )
  }
  return (
    <p className="text-sm leading-relaxed text-slate-400">
      Not a numbered limit — this travels as a guidance note a person reads.
    </p>
  )
}

export default function RuleBook() {
  const role = getRole()
  const activeQ = useApi('/rules/active')
  const versionsQ = useApi('/policy/versions')
  const modulesQ = useApi('/modules')

  const canSuggest = ['teacher', 'mentor', 'dean'].includes(role)
  const canSeeProposals = ['dean', 'developer', 'teacher', 'mentor'].includes(role)
  const isDean = role === 'dean'

  const [proposals, setProposals] = useState([])
  const refreshProposals = useCallback(async () => {
    if (!canSeeProposals) return
    try {
      setProposals(await api.get('/rules/proposals'))
    } catch {
      setProposals([])
    }
  }, [canSeeProposals])
  useEffect(() => { refreshProposals() }, [refreshProposals])

  // ---- suggest a rule ----
  const [suggestText, setSuggestText] = useState('')
  const [suggestBusy, setSuggestBusy] = useState(false)
  const [suggestError, setSuggestError] = useState(null)
  const [suggestResult, setSuggestResult] = useState(null)
  // Scope (beta.22, R5): a teacher's rule for their OWN subject — the
  // extra-days limit inside the department's ceiling — is live at once;
  // a rule for the whole department goes to the Dean.
  const [scope, setScope] = useState('department')
  const [scopeModule, setScopeModule] = useState('')

  async function suggest() {
    setSuggestBusy(true)
    setSuggestError(null)
    setSuggestResult(null)
    try {
      const body = { text: suggestText, by: role }
      if (!isDean) {
        body.scope = scope
        if (scope === 'own' && scopeModule) body.module = scopeModule
      }
      const data = await api.post('/rules/propose', body)
      setSuggestResult(data)
      setSuggestText('')
      refreshProposals()
      activeQ.refresh()
    } catch (e) {
      setSuggestError(e.message)
    } finally {
      setSuggestBusy(false)
    }
  }

  // ---- the Dean decides ----
  const [rejectReason, setRejectReason] = useState({})
  const [rejectOpen, setRejectOpen] = useState({})
  const [decideBusy, setDecideBusy] = useState(null)
  const [decideError, setDecideError] = useState({})

  async function decide(proposal, approve) {
    if (!approve && !(rejectReason[proposal.id] || '').trim()) {
      setDecideError((s) => ({ ...s, [proposal.id]: 'A no needs a reason — the suggester will read it.' }))
      return
    }
    setDecideBusy(proposal.id)
    setDecideError((s) => ({ ...s, [proposal.id]: null }))
    try {
      await api.post(`/rules/proposals/${proposal.id}/decide`, {
        approve,
        reason: approve ? '' : rejectReason[proposal.id],
      })
      refreshProposals()
      activeQ.refresh()
      versionsQ.refresh()
    } catch (e) {
      setDecideError((s) => ({ ...s, [proposal.id]: e.message }))
    } finally {
      setDecideBusy(null)
    }
  }

  // ---- handbook compile (the old way in — Dean and Developer only) ----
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
      activeQ.refresh()
    } catch (e) {
      setCompileError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const active = activeQ.data
  const versions = Array.isArray(versionsQ.data) ? versionsQ.data : []
  const waiting = proposals.filter((p) => p.status === 'waiting')
  const decided = proposals.filter((p) => p.status !== 'waiting')

  return (
    <div className="space-y-5">
      <PageHead
        kicker="Rule book"
        title="The rules the helpers live by."
        intro="Every rule running now, where it came from, and what is never used to judge a student. A teacher or mentor can suggest a new rule in plain words — the Dean approves it before it goes live, and the Dean's own rules go live at once. One thing is the teacher's own call: the limit on extra days for their own subject, inside the department's limit, goes live at once."
      />
      <Panel title="Rules running now" kicker="Rule book">
        <PanelState
          loading={activeQ.loading}
          error={activeQ.error}
          empty={!activeQ.loading && !activeQ.error && !active}
          emptyText="No rules could be loaded."
          onRetry={activeQ.refresh}
        />
        {active && (
          <div>
            <ul className="divide-y divide-line">
              {(active.rules || []).map((rule) => (
                <li key={rule.key} className="flex flex-wrap items-center gap-2 py-2.5 first:pt-0 last:pb-0">
                  <span className="text-sm leading-relaxed text-slate-200">{plainRule(rule.key, rule.value)}</span>
                  <span className="ml-auto"><TagChip tag={rule.tag} /></span>
                </li>
              ))}
            </ul>
            {(active.teacher_rules || []).length > 0 && (
              <div className="mt-4 border-t border-line pt-3">
                <p className="text-sm font-medium text-slate-100">Teachers&rsquo; own working rules</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                  A teacher&rsquo;s own limit for their own subject — live at once, inside the
                  department&rsquo;s limit, and it binds only that subject.
                </p>
                <ul className="mt-2 space-y-2">
                  {active.teacher_rules.map((tr) => (
                    <li key={tr.id} className="flex flex-wrap items-center gap-2">
                      <span className="text-sm leading-relaxed text-slate-300">
                        {plainRule(tr.key, tr.value)} — for {tr.module} only
                      </span>
                      <span className="ml-auto"><TagChip tag={tr.tag} /></span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {(active.guidance || []).length > 0 && (
              <div className="mt-4 border-t border-line pt-3">
                <p className="text-sm font-medium text-slate-100">Guidance the helpers follow</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                  These are standing notes from people, not numbered limits — they guide, they do not block.
                </p>
                <ul className="mt-2 space-y-2">
                  {active.guidance.map((g) => (
                    <li key={g.id} className="flex flex-wrap items-center gap-2">
                      <span className="text-sm leading-relaxed text-slate-300">&ldquo;{g.text}&rdquo;</span>
                      <span className="ml-auto"><TagChip tag={g.tag} /></span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {(active.banned_features || []).length > 0 && (
              <p className="mt-4 border-t border-line pt-3 text-sm leading-relaxed text-slate-300">
                <span className="font-medium text-slate-100">Never used to judge a student:</span>{' '}
                {active.banned_features.map((feature) => plainTrait(feature)).join(', ')}.
              </p>
            )}
            {active.active_compiled_version && (
              <p className="mt-2 text-xs text-slate-500">
                Rule book in use: {active.active_compiled_version}
              </p>
            )}
          </div>
        )}
      </Panel>

      {canSuggest && (
        <Panel title="Suggest a rule" kicker="Rule book">
          <label className="block">
            <span className="mb-1.5 block text-sm leading-relaxed text-slate-300">
              Write your rule in your own words — for example: &lsquo;don&rsquo;t give more than
              3 extra days&rsquo; or &lsquo;at most 2 teaching assistants&rsquo;.
              {isDean
                ? ' Your rules go live at once.'
                : ' The Dean reads it first — it goes live only if the Dean approves it.'}
            </span>
            <textarea
              value={suggestText}
              onChange={(e) => setSuggestText(e.target.value)}
              rows={3}
              className="w-full rounded-md border border-line bg-ink px-3 py-2 text-sm leading-relaxed text-slate-100 outline-none focus:border-zt-cyan/60"
              placeholder="Write your rule in your own words"
            />
          </label>
          {!isDean && (
            <div className="mt-4">
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Who is this rule for">
                <button type="button" role="radio" aria-checked={scope === 'own'}
                  onClick={() => setScope('own')}
                  className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                    scope === 'own' ? 'bg-zt-teal/15 text-zt-teal' : 'border border-line text-slate-300 hover:text-slate-50'
                  }`}>
                  For my own subject — live at once
                </button>
                <button type="button" role="radio" aria-checked={scope === 'department'}
                  onClick={() => setScope('department')}
                  className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                    scope === 'department' ? 'bg-zt-teal/15 text-zt-teal' : 'border border-line text-slate-300 hover:text-slate-50'
                  }`}>
                  For the whole department — the Dean decides
                </button>
              </div>
              {scope === 'own' && (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-sm text-slate-300">
                    My subject
                    <select value={scopeModule} onChange={(e) => setScopeModule(e.target.value)}
                      className="cursor-pointer rounded-full border border-line bg-panel2 px-3 py-1.5 text-[13px] text-slate-100 outline-none focus:border-zt-cyan/60">
                      <option value="">Choose…</option>
                      {(Array.isArray(modulesQ.data) ? modulesQ.data : []).map((m) => (
                        <option key={m.id} value={m.id}>{m.id} — {m.name}</option>
                      ))}
                    </select>
                  </label>
                  <p className="text-[13px] leading-relaxed text-slate-500">
                    Only the limit on extra days can be your own working rule, and only inside
                    your department&rsquo;s limit — anything wider goes to the Dean.
                  </p>
                </div>
              )}
            </div>
          )}
          <div className="mt-3">
            <ActionButton tone="approve" busy={suggestBusy} onClick={suggest}>
              {isDean ? 'Add this rule' : 'Suggest this rule'}
            </ActionButton>
          </div>
          {suggestError && <p className="mt-3 text-sm text-red-400">{suggestError}</p>}
          {suggestResult && (
            <div className="mt-4 rounded-lg border border-line bg-panel2 px-4 py-3">
              {suggestResult.understood ? (
                <p className="text-sm leading-relaxed text-slate-200">
                  <span className="font-medium text-slate-100">I understood:</span>{' '}
                  {Object.entries(suggestResult.understood)
                    .map(([k, v]) => plainRule(k, v))
                    .join(' · ')}
                </p>
              ) : (
                <p className="text-sm leading-relaxed text-slate-300">
                  I can&rsquo;t turn this into a numbered limit —{' '}
                  {isDean
                    ? 'I have saved it as guidance instead.'
                    : 'I will pass it to the Dean as a note.'}
                </p>
              )}
              <p className="mt-1.5 text-sm leading-relaxed text-zt-teal">
                {suggestResult.proposal.status === 'active-by-dean'
                  ? suggestResult.proposal.kind === 'limit'
                    ? 'Your rule is live now — the helpers already follow it.'
                    : 'Saved as guidance — it is listed with the running rules.'
                  : suggestResult.proposal.status === 'active-by-teacher'
                    ? 'Your own working rule is live now — the helpers follow it for your subject.'
                    : 'Sent to the Dean. It goes live only if the Dean approves it.'}
              </p>
              {suggestResult.proposal.scope_note && (
                <p className="mt-1 text-sm leading-relaxed text-slate-400">
                  {suggestResult.proposal.scope_note}
                </p>
              )}
            </div>
          )}
        </Panel>
      )}

      {isDean && waiting.length > 0 && (
        <Panel title="Waiting for the Dean" kicker="Needs you">
          <div className="space-y-3">
            {waiting.map((p) => (
              <article key={p.id} className="rounded-lg border border-line bg-panel2 px-4 py-3">
                <p className="text-sm leading-relaxed text-slate-100">&ldquo;{p.text}&rdquo;</p>
                <p className="mt-1 text-xs text-slate-500">
                  Suggested by {p.proposer} ({p.proposer_role}) · {fmtTs(p.created_at)}
                </p>
                <div className="mt-2"><Understood proposal={p} /></div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <ActionButton tone="approve" busy={decideBusy === p.id} onClick={() => decide(p, true)}>
                    Approve — make it live
                  </ActionButton>
                  <ActionButton
                    tone="reject"
                    busy={decideBusy === p.id}
                    onClick={() => setRejectOpen((s) => ({ ...s, [p.id]: !s[p.id] }))}
                  >
                    Say no
                  </ActionButton>
                </div>
                {rejectOpen[p.id] && (
                  <div className="mt-3">
                    <label className="block">
                      <span className="mb-1.5 block text-sm text-slate-300">
                        Why not? The suggester will read this.
                      </span>
                      <textarea
                        value={rejectReason[p.id] || ''}
                        onChange={(e) => setRejectReason((s) => ({ ...s, [p.id]: e.target.value }))}
                        rows={2}
                        className="w-full rounded-md border border-line bg-ink px-3 py-2 text-sm leading-relaxed text-slate-100 outline-none focus:border-zt-cyan/60"
                        placeholder="Your reason, in plain words"
                      />
                    </label>
                    <div className="mt-2">
                      <ActionButton tone="danger" busy={decideBusy === p.id} onClick={() => decide(p, false)}>
                        Send the no, with this reason
                      </ActionButton>
                    </div>
                  </div>
                )}
                {decideError[p.id] && <p className="mt-2 text-sm text-red-400">{decideError[p.id]}</p>}
              </article>
            ))}
          </div>
        </Panel>
      )}

      {canSeeProposals && decided.length > 0 && (
        <Panel
          title={role === 'teacher' || role === 'mentor' ? 'Your suggestions' : 'Suggestions and what became of them'}
          kicker="Rule book"
        >
          <ul className="divide-y divide-line">
            {decided.map((p) => (
              <li key={p.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm leading-relaxed text-slate-200">&ldquo;{p.text}&rdquo;</span>
                  <span className="ml-auto"><ProposalStatus proposal={p} /></span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Suggested by {p.proposer} ({p.proposer_role}) · {fmtTs(p.created_at)}
                </p>
                <div className="mt-1.5"><Understood proposal={p} /></div>
                {p.scope_note && (
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{p.scope_note}</p>
                )}
                {p.status === 'rejected' && p.decision_reason && (
                  <p className="mt-1.5 text-sm leading-relaxed text-red-300">
                    The Dean&rsquo;s reason: {p.decision_reason}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {canSeeProposals && role !== 'dean' && waiting.length > 0 && (
        <Panel title="Still waiting for the Dean" kicker="Rule book">
          <ul className="divide-y divide-line">
            {waiting.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 py-3 first:pt-0 last:pb-0">
                <span className="text-sm leading-relaxed text-slate-200">&ldquo;{p.text}&rdquo;</span>
                <span className="ml-auto"><ProposalStatus proposal={p} /></span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {(isDean || role === 'developer') && (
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
                Saved. This is now the rule book the helpers follow ({compiled.version}) —{' '}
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
                      which one counts. Until then, that rule stays at its built-in value.
                    </p>
                  </div>
                )
              })}
            </div>
          )}
        </Panel>
      )}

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
