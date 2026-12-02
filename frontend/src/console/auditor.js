// ZeroTape console — Red-Team Auditor, LIVE where the backend allows
// it. Same pattern as decisions.js: one mapping file, calls go through
// the src/api.js already on main.
//
// The Auditor has NO X-ZT-Role seat and no sign-in — there is no
// "auditor" role value. The checks below are read-only system checks
// (trust scores, the fairness battery) that the contract allows staff
// / developer to run, so the Auditor view runs them with the developer
// header and says so in code. Nothing here signs the Auditor in as a
// seat, and nothing writes as the Auditor.
//
// Verified 2026-12-02 against docs/api-contract.md + backend/app/main.py
// on main (HEAD 8f592530):
//   GET  /agents/trust — full trust calibration per agent, staff.
//         trust_score is commits / (commits + vetoes + overturns),
//         null until the agent has decided outcomes.
//   GET  /brain/shield/cases — 28 cases (19 bias + 9 controls), staff
//   POST /brain/shield/run — the battery; developer only. Can take
//         ~80s with a live provider; offline is fast.
//   GET  /audit/verify — the record check; the Record section runs it
//         with the developer header for the Auditor view.
// NOT wired — there is no endpoint, so these stay demo:
//   The veto itself: the hard veto is automatic inside negotiation
//   (the Auditor agent reviews every new contract before any vote
//   and a banned feature stops it before voting). There is no
//   user-callable veto endpoint, so "Veto — stop it" / "Looks fair"
//   stay demo-local. "Decisions to check" stays demo too: as a
//   developer-shaped caller GET /contracts returns raw records with
//   no `plain` block, and rendering raw status enums would break the
//   plain-words rule. The prototype's "128 decisions" fairness scan
//   has no backend endpoint behind it — the real scan is the 28-case
//   shield battery above.

import { api } from '../api.js'

// One trust row per agent: { agent, proposals, committed,
// pct_committed, contracts_reviewed, hard_vetoes, pct_vetoed,
// appeals_against, appeals_overturned, pct_overturned,
// provider_fallbacks, trust_score, trust_note, cost_cap,
// learning_notes }. trust_score is 0–1 or null.
export function trustToRow(a) {
  const score = a.trust_score == null ? null : Math.round(a.trust_score * 100)
  const parts = []
  if (a.committed != null) parts.push(`${a.committed} decisions kept`)
  if (a.hard_vetoes != null) parts.push(`${a.hard_vetoes} unfair ones stopped`)
  if (a.appeals_overturned != null) parts.push(`${a.appeals_overturned} calls overturned on appeal`)
  return {
    name: a.agent || 'An agent',
    score,
    meta: parts.length ? parts.join(' · ') : 'No decisions in the record yet.',
  }
}

export async function loadTrust(dispatch) {
  dispatch({ type: 'AUDITOR_TRUST_LOADING' })
  try {
    const data = await api.get('/agents/trust', { role: 'developer' })
    const agents = Array.isArray(data && data.agents) ? data.agents : []
    dispatch({ type: 'AUDITOR_TRUST_LOADED', trust: agents.map(trustToRow) })
  } catch (e) {
    dispatch({ type: 'AUDITOR_TRUST_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

export async function loadAuditorShield(dispatch) {
  dispatch({ type: 'AUDITOR_SHIELD_LOADING' })
  try {
    const data = await api.get('/brain/shield/cases', { role: 'developer' })
    dispatch({ type: 'AUDITOR_SHIELD_LOADED', shieldCases: data || {} })
  } catch (e) {
    dispatch({ type: 'AUDITOR_SHIELD_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

// Run the fairness battery. The summary carries the honest numbers:
// combined_rate over the bias cases, false_positives on the controls,
// judged_rate when the live provider actually saw the cases.
export async function runAuditorShield(dispatch) {
  dispatch({ type: 'AUDITOR_SHIELD_RUNNING' })
  try {
    const out = await api.post('/brain/shield/run', undefined, { role: 'developer' })
    dispatch({ type: 'AUDITOR_SHIELD_RUN_LOADED', shieldRun: out || {} })
  } catch (e) {
    dispatch({ type: 'AUDITOR_SHIELD_ERROR', message: e.message || 'That scan did not run.' })
  }
}
