import { useCallback, useEffect, useState } from 'react'
import { api, getRole } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel, PanelState, fmtTs } from '../components/ui'
import PageHead from '../components/PageHead'
import { humanize, plainTrait } from '../plain'
import { shareWords } from '../convo/sentences'

// Rules (beta.29; the rules system itself is beta.19): the rules the
// helpers obey, in plain words, where each one came from, and the
// never-use list. A teacher or mentor suggests a rule in their own
// words; the Dean approves it and only then does it go live; the
// Dean's own rules go live at once; students never see a suggest box.
// Words the system cannot turn into a numbered limit travel as
// guidance notes — labelled as guidance, never dressed up as
// enforced rules. The Dean's approvals are READ-ONLY here: decisions
// happen in the Dean's home conversation (the de-complexity law —
// one home for needs-you actions). The handbook writer that used to
// sit at this page's foot lives in the Developer view now
// (components/HandbookWriter.jsx); its endpoint is unchanged.

// Teacher rules (beta.46) — the scoped tier's standing list. A
// teacher's rules for her own classes: proposed by the teacher,
// checked by the Dean's helper, live for the time being, enforced
// literally in her classes only. The Dean retires or promotes
// from here (the instant notice itself lives in her home feed);
// a teacher sees her own rules and what became of them.
function TeacherRulesPanel({ role }) {
  const canSee = role === 'dean' || role === 'developer' || role === 'teacher' || role === 'mentor'
  const q = useApi(canSee ? '/teacher-rules' : null)
  const [busyId, setBusyId] = useState(null)
  const [note, setNote] = useState('')
  if (!canSee) return null
  const rules = Array.isArray(q.data) ? q.data : []
  const act = async (r, kind) => {
    setBusyId(r.id)
    setNote('')
    try {
      await api.post(`/teacher-rules/${r.id}/${kind}`, {})
      setNote(
        kind === 'retire'
          ? 'Done — recorded. The rule is retired and stops shaping her classes from now.'
          : 'Done — recorded. The rule now travels the core path as the Dean\u2019s own, for everyone.',
      )
      q.refresh()
    } catch {
      setNote('That did not go through just now — nothing was changed. Try again in a moment.')
    } finally {
      setBusyId(null)
    }
  }
  const statusWords = {
    live: 'Live for the time being',
    'not passed': 'Not live — see the note',
    retired: 'Retired by the Dean',
    promoted: 'Made a core rule by the Dean',
  }
  return (
    <Panel title="Teachers' own rules" kicker="Rules">
      <PanelState
        loading={q.loading}
        error={q.error}
        empty={!q.loading && !q.error && rules.length === 0}
        emptyText="No teacher rules yet. A teacher adds one from the conversation — say “add a rule” — and it is checked and live for her classes at once."
        onRetry={q.refresh}
      />
      {rules.length > 0 && (
        <ul className="divide-y divide-line">
          {rules.map((r) => (
            <li key={r.id} className="py-3 first:pt-0 last:pb-0">
              <p className="text-sm leading-relaxed text-slate-200">“{r.text}”</p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                {role === 'dean' || role === 'developer' ? `By ${r.teacher_name} — ` : ''}
                covers {(r.modules || []).join(', ') || 'no classes'} ·{' '}
                {statusWords[r.status] || r.status}
              </p>
              {r.status === 'not passed' && r.check_note && (
                <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{r.check_note}</p>
              )}
              {r.status === 'live' && (role === 'dean' || role === 'developer') && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <ActionButton busy={busyId === r.id} onClick={() => act(r, 'retire')}>
                    Retire this rule
                  </ActionButton>
                  {role === 'dean' && (
                    <ActionButton busy={busyId === r.id} onClick={() => act(r, 'promote')}>
                      Make it a rule for everyone
                    </ActionButton>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {note && <p className="mt-3 text-sm leading-relaxed text-slate-300">{note}</p>}
    </Panel>
  )
}

// One rule in plain words. Known rules get a full sentence; anything else
// falls back to the humanised name with its value, so nothing is hidden.
export function plainRule(key, value) {
  switch (key) {
    case 'max_extension_days':
      return `More time for work: up to ${value} extra days`
    case 'ta_budget_cap':
      return `Teaching assistants: up to ${value} for one subject in a term`
    case 'ta_max_weeks':
      return `A teaching assistant can stay for up to ${value} weeks`
    case 'fail_threshold': {
      // beta.43: the limit in words, as a share — never a rate
      // dressed as a count out of 100.
      const share = shareWords(value)
      return share
        ? `ZeroTape steps in when more than ${share} students are failing a subject`
        : 'ZeroTape steps in when the share of failing students passes the line set for a subject'
    }
    case 'max_rounds':
      return `The helpers talk for at most ${value} rounds, then a person decides`
    case 'budget_threshold_escalate':
      return `Spending over $${value} goes to a person to decide`
    case 'checking_marks_per_question':
      return `When work is checked, each question is worth ${value} marks`
    case 'checking_late_deduction_pct_per_day':
      return `Work handed in late loses ${value}% for each day it is late, when work is checked`
    case 'checking_missing_working_deduction':
      return `When work is checked, ${value} marks come off if the working is not shown`
    case 'checking_word_limit':
      return `Checked answers are expected to stay within ${value} words`
    case 'pass_mark_pct':
      return `Pass mark: ${value}% — every student must score at least this much to pass`
    default:
      return `${humanize(key).charAt(0).toUpperCase() + humanize(key).slice(1)}: ${value}`
  }
}

// Where a running rule came from, as a small chip.
function TagChip({ tag }) {
  const cls = tag === 'by the Dean'
    ? 'bg-zt-teal/10 text-zt-teal'
    : tag.startsWith('suggested by')
      ? 'bg-zt-cyan/10 text-zt-cyan'
      : 'bg-panel2 text-slate-400'
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide ${cls}`}>
      {tag}
    </span>
  )
}

// What became of one suggestion, as a small chip.
function ProposalStatus({ proposal }) {
  const map = {
    waiting: ['bg-zt-yellow/10 text-zt-yellow', 'Waiting for the Dean'],
    approved: ['bg-zt-teal/10 text-zt-teal', 'Live'],
    'active-by-dean': ['bg-zt-teal/10 text-zt-teal', "Live — the Dean's own rule"],
    'active-by-teacher': ['bg-zt-teal/10 text-zt-teal', 'Live — your own working rule'],
    rejected: ['bg-zt-rose/10 text-zt-rose', 'The Dean said no'],
  }
  const [cls, words] = map[proposal.status] || ['bg-panel2 text-slate-300', proposal.status]
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide ${cls}`}>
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
  const [nearDismissed, setNearDismissed] = useState([])
  // Scope (beta.22, R5): a teacher's rule for their OWN subject — the
  // extra-days limit inside the department's ceiling — is live at once;
  // a rule for the whole department goes to the Dean.
  const [scope, setScope] = useState('department')
  const [scopeModule, setScopeModule] = useState('')

  async function suggest() {
    setSuggestBusy(true)
    setSuggestError(null)
    setSuggestResult(null)
    setNearDismissed([])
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

  const active = activeQ.data
  const waiting = proposals.filter((p) => p.status === 'waiting')
  const decided = proposals.filter((p) => p.status !== 'waiting')

  return (
    <div className="space-y-5">
      <PageHead
        kicker="Rules"
        title="Rules"
        intro="Every rule running now, where it came from, and what is never used to judge a student. Teachers and mentors can suggest a rule in plain words — the Dean approves before it goes live; the Dean's own rules go live at once. A teacher's own rule for her own classes is checked by the Dean's helper and goes live for the time being at once — the Dean is told the moment it happens, and can retire it at any time."
      />
      <Panel title="Rules running now" kicker="Rules">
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

      <TeacherRulesPanel role={role} />

      {canSuggest && (
        <Panel title="Suggest a rule" kicker="Rules">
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
          {suggestError && <p className="mt-3 text-sm text-zt-rose">{suggestError}</p>}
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
              {/* Typo safeguard (beta.44): a line that matched no rule
                  but sits close to a known one is offered back as a
                  "Did you mean" reading — with the suggester's own
                  number, never a corrected one. Nothing is in force
                  from it until the person files the clear wording
                  themselves. */}
              {Array.isArray(suggestResult.near_matches) &&
                suggestResult.near_matches
                  .filter((nm) => !nearDismissed.includes(nm.line))
                  .map((nm) => (
                    <div key={nm.line} className="mt-3 rounded-lg border border-line bg-ink px-3 py-2.5">
                      <p className="text-sm leading-relaxed text-slate-200">
                        One line was not understood as written: &ldquo;{nm.line}&rdquo;
                      </p>
                      <p className="mt-1 text-sm leading-relaxed text-slate-100">
                        Did you mean: {nm.did_you_mean}?
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500">{nm.note}</p>
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          onClick={() => { setSuggestText(nm.did_you_mean); setSuggestResult(null) }}
                          className="rounded-md border border-line bg-panel2 px-2.5 py-1.5 text-xs font-medium text-slate-100 transition hover:border-zt-teal/60 hover:text-zt-teal"
                        >
                          Use this wording
                        </button>
                        <button
                          type="button"
                          onClick={() => setNearDismissed((d) => [...d, nm.line])}
                          className="rounded-md border border-line px-2.5 py-1.5 text-xs font-medium text-slate-400 transition hover:text-slate-200"
                        >
                          No, that is not what I meant
                        </button>
                      </div>
                    </div>
                  ))}
            </div>
          )}
        </Panel>
      )}

      {isDean && waiting.length > 0 && (
        <Panel title="Waiting for the Dean" kicker="Rules">
          <div className="space-y-3">
            {waiting.map((p) => (
              <article key={p.id} className="rounded-[12px] bg-panel2 px-4 py-3">
                <p className="text-sm leading-relaxed text-slate-100">&ldquo;{p.text}&rdquo;</p>
                <p className="mt-1 text-xs text-slate-500">
                  Suggested by {p.proposer} ({p.proposer_role}) · {fmtTs(p.created_at)}
                </p>
                <div className="mt-2"><Understood proposal={p} /></div>
              </article>
            ))}
          </div>
          <p className="mt-4 text-sm leading-relaxed text-slate-400">
            The Dean decides these from her home page — each one is waiting there as a question,
            with its tap answers. Nothing is decided on this page.
          </p>
        </Panel>
      )}

      {canSeeProposals && decided.length > 0 && (
        <Panel
          title={role === 'teacher' || role === 'mentor' ? 'Your suggestions' : 'Suggestions and what became of them'}
          kicker="Rules"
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
                  <p className="mt-1.5 text-sm leading-relaxed text-zt-rose">
                    The Dean&rsquo;s reason: {p.decision_reason}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {canSeeProposals && role !== 'dean' && waiting.length > 0 && (
        <Panel title="Still waiting for the Dean" kicker="Rules">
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

    </div>
  )
}
