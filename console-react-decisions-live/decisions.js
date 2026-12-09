// ZeroTape console — Dean Decisions, LIVE against the real backend.
// One file between the Decisions view and src/api.js (already on main:
// VITE_API_BASE, default http://localhost:8000, X-ZT-Role header).
//
// Only contracted endpoints, all verified against docs/api-contract.md
// + backend/app/main.py on main (HEAD 8f592530, 2026-12-02):
//   GET  /contracts                     list contracts (Dean sees all)
//   POST /contracts/{id}/decision       { decision: approve|reject|escalate, by }
//   POST /demo/trigger/failing-module   make a test case appear (Dean allowed)
// The backend shapes every contract for a user role with a `plain`
// block { chip, case, title, line1, line2, fixing, rework } — the UI
// renders ONLY that plain block, never raw status enums or AI text.
// Statuses: PROPOSED / OBJECTED / COUNTERED / VOTING / COMMITTED /
// REJECTED / ESCALATED / ON_HOLD / SHADOW. A row is finished when its
// status is COMMITTED, REJECTED, ON_HOLD (paused by a direction) or
// SHADOW (test only) — ESCALATED stays open, it still needs a person.
//
// Auth note: with ZT_AUTH off (the backend default) the X-ZT-Role
// header is the identity, so these calls work as-is. With ZT_AUTH on,
// the backend's sign-in gate replaces the header from the session
// cookie — the calls still work, but only after a real Google sign-in,
// and the role is whatever the signed-in person holds. Nothing here
// invents auth; the seat picker stays demo until Aditya contracts it.
//
// The walkthrough card above the list (Case 1,205 stepper) stays demo:
// it is a guided tour of one case, not a backend read. Only the
// "Waiting for you" list below it is live.

import { api } from '../api.js'

// Chip word -> the row's tag class (same classes the demo rows use).
const CHIP_CLS = {
  Approved: 'good',
  'Said no': 'urgent',
  'Needs you': 'warn',
  'Being fixed': 'sky',
  Waiting: 'warn',
  'Test only': '',
}

const FINISHED = new Set(['COMMITTED', 'REJECTED', 'ON_HOLD', 'SHADOW'])

// One backend contract -> one row the Decisions view already renders.
// Keeps the view's shape { id, title, meta, status, cls, decided }.
export function contractToRow(c) {
  const plain = c.plain || {}
  const status = c.status || ''
  return {
    id: c.contract_id,
    title: plain.title || plain.case || 'A request',
    meta: plain.line2 || plain.case || '',
    status: plain.chip || status,
    cls: CHIP_CLS[plain.chip] || '',
    decided: FINISHED.has(status),
  }
}

// Live work first (what needs the Dean), then the settled record,
// newest first inside each group — same order as the beta Decisions
// page, so the list reads as work, not a ledger.
export function sortContracts(rows) {
  const open = (r) => !r.decided
  return [...rows].sort((a, b) => {
    if (open(a) !== open(b)) return open(a) ? -1 : 1
    return 0 // backend already returns oldest first; newest-first
    // ordering comes from reversing the fetch list, not from here.
  })
}

// Load the Dean's decisions. Leaves the demo rows untouched on
// failure — the view shows the error and a retry instead of silently
// falling back to demo data as if it were live.
export async function loadDecisions(dispatch, role = 'dean') {
  dispatch({ type: 'DECISIONS_LOADING' })
  try {
    const data = await api.get('/contracts', { role })
    const list = Array.isArray(data) ? data : []
    const rows = list.map(contractToRow).reverse()
    dispatch({ type: 'DECISIONS_LOADED', contracts: sortContracts(rows) })
  } catch (e) {
    dispatch({ type: 'DECISIONS_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

// The Dean's call on one contract. On success the row is marked
// decided from the server's own answer (the reducer re-maps the
// returned contract); on failure the row stays open and the error is
// shown — a failed tap never looks like a decision.
export async function decideContractLive(dispatch, id, decision, role = 'dean') {
  dispatch({ type: 'DECIDE_START', id })
  try {
    const out = await api.post(
      `/contracts/${encodeURIComponent(id)}/decision`,
      { decision, by: 'Dean' },
      { role },
    )
    dispatch({ type: 'DECIDE_CONTRACT', id, decision, role: 'Dean', server: out || null })
  } catch (e) {
    dispatch({ type: 'DECIDE_FAILED', id, message: e.message || 'That decision did not go through.' })
  }
}

// Make a real case appear, for testing the link. A fresh backend has
// no contracts at all (the seed plants students, modules and deadlines
// but no contracts), so an empty live list is normal until something
// creates one. This runs the contracted demo trigger, then reloads.
export async function triggerTestCase(dispatch, role = 'dean') {
  dispatch({ type: 'DECISIONS_LOADING' })
  try {
    await api.post('/demo/trigger/failing-module', undefined, { role })
    await loadDecisions(dispatch, role)
  } catch (e) {
    dispatch({ type: 'DECISIONS_ERROR', message: e.message || 'Could not make a test case.' })
  }
}
