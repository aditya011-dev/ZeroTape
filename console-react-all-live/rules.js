// ZeroTape console — Rules & policy, LIVE against the real backend.
// Same pattern as decisions.js: one mapping file, calls go through
// the src/api.js already on main.
//
// Verified 2026-12-02 against docs/api-contract.md + backend/app/main.py
// on main (HEAD 8f592530) and backend/app/services/rules.py +
// core/policy.py:
//   POST /rules/propose {text, by?, scope: department|own, module?}
//         — teacher, mentor, dean. Described in the contract's beta.22
//         notes (no table row): a teacher's own-subject extra-days
//         limit inside the department ceiling goes live at once
//         (active-by-teacher); anything else waits for the Dean.
//   GET  /policy/versions              compiled versions, active marked
//   POST /policy/compile {text, compiled_by} — dean, developer; the
//         compiled version becomes live at once.
// NOT contracted — stay demo, do not wire:
//   GET  /rules/proposals and POST /rules/proposals/{pid}/decide exist
//   in code but have no contract row, so the Dean's approve-a-rule
//   list stays demo-local (see PolicySection). GET /rules/active and
//   GET /policy likewise have no contract row.

import { api } from '../api.js'

// The server's proposal status, in plain words.
const PROPOSAL_WORDS = {
  waiting: ['Waiting for the Dean', 'warn'],
  'active-by-teacher': ['Live now — your own subject', 'good'],
  'active-by-dean': ['Live now', 'good'],
  approved: ['Approved — in force', 'good'],
  rejected: ['Turned down', 'urgent'],
}

export function proposalToRow(p) {
  const [status, cls] = PROPOSAL_WORDS[p.status] || ['Waiting for the Dean', 'warn']
  return {
    text: p.text || '',
    scope: p.scope === 'own' ? `My classes only${p.module ? ` · ${p.module}` : ''}` : 'Whole department',
    status,
    cls,
    note: p.scope_note || '',
  }
}

// Suggest a rule. scope 'department' or 'own'; module only matters
// for 'own'. by is the seat's display name — the server defaults it
// to the role word when omitted, so send the real seat name. The
// response says whether the words mapped to a numbered rule
// (understood) and whether it is live now or waiting for the Dean —
// render that, never assume.
export async function proposeRuleLive(dispatch, text, scope, module, role) {
  dispatch({ type: 'SUGGEST_SENDING' })
  try {
    const body = { text, by: role, scope: scope === 'own' ? 'own' : 'department' }
    if (body.scope === 'own' && module) body.module = module
    const out = await api.post('/rules/propose', body, { role: role.toLowerCase() })
    const row = out && out.proposal ? proposalToRow(out.proposal) : null
    const note = out && out.proposal && out.proposal.scope_note
      ? out.proposal.scope_note
      : row
        ? `Sent — ${row.status.toLowerCase()}.`
        : 'Sent — the Dean sees it now.'
    dispatch({ type: 'SUGGEST_SENT', row, note })
  } catch (e) {
    dispatch({ type: 'SUGGEST_ERROR', message: e.message || 'That suggestion did not go through.' })
  }
}

// One compiled policy version: { version, rules: { key: { value,
// source } }, contradictions, created_at, active }.
export function versionToRow(v) {
  const rules = v.rules || {}
  const lines = Object.keys(rules).map((k) => `${k.replace(/_/g, ' ')}: ${rules[k].value}`)
  return {
    version: v.version || '',
    active: !!v.active,
    title: v.active ? 'In force now' : `Version ${String(v.version || '').slice(0, 18)}`,
    meta: lines.length ? lines.join(' · ') : 'No numbered rules in this version',
    created: v.created_at || '',
    contradictions: Array.isArray(v.contradictions) ? v.contradictions.length : 0,
  }
}

export async function loadPolicyVersions(dispatch, role) {
  dispatch({ type: 'POLICY_LOADING' })
  try {
    const data = await api.get('/policy/versions', { role })
    const list = Array.isArray(data) ? data : []
    dispatch({ type: 'POLICY_LOADED', versions: list.map(versionToRow) })
  } catch (e) {
    dispatch({ type: 'POLICY_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

// Compile handbook text into live rules. The compiled version becomes
// the active one at once; contradictions are cited, not enforced.
export async function compilePolicyLive(dispatch, text, role) {
  dispatch({ type: 'POLICY_COMPILING' })
  try {
    const out = await api.post('/policy/compile', { text, compiled_by: role }, { role: role.toLowerCase() })
    const note = out && out.note
      ? out.note
      : `Done — version ${out && out.version ? String(out.version).slice(0, 18) : ''} is now in force.`
    dispatch({ type: 'POLICY_COMPILED', note })
    await loadPolicyVersions(dispatch, role.toLowerCase())
  } catch (e) {
    dispatch({ type: 'POLICY_ERROR', message: e.message || 'That handbook text did not go through.' })
  }
}
