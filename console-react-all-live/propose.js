// ZeroTape console — the Assistant proposes a decision, LIVE against
// the real backend. Same pattern as decisions.js: one mapping file,
// calls go through the src/api.js already on main.
//
// Verified 2026-12-02 against docs/api-contract.md + backend/app/main.py
// on main (HEAD 8f592530) and backend/app/services/negotiation.py:
//   POST /contracts {proposer, action, params, rationale,
//                    affected_agents?} — any role may create; the
//   Assistant's limit is only that it cannot decide (the decision
//   endpoint is dean / teacher / mentor). The contract mentions this
//   endpoint only in prose (beta.22: the default affected_agents is
//   now ["Mentor","Student","Auditor"]) — there is no table row.
//   GET  /contracts — list; the Assistant's own proposals are the
//   rows whose proposer is "Assistant" (no server-side filter).
// Actions are free strings, but only the known ones get plain-words
// rendering from the server, and params are action-specific and NOT
// validated by the handler — so the form only offers actions whose
// params the console can fill honestly from contracted reads:
//   request_extension {student, module, days} — the student comes
//     from GET /students/at-risk (staff), the module from GET /modules
//   request_tas {module, tas, weeks} — the module from GET /modules
// No other action is offered: inventing a student id, a module code
// or an action string would be guessing. The Dean always makes the
// final call, via POST /contracts/{id}/decision.

import { api } from '../api.js'
import { contractToRow } from './decisions'

export async function loadProposals(dispatch, role) {
  dispatch({ type: 'PROPOSE_LOADING' })
  try {
    const data = await api.get('/contracts', { role })
    const list = Array.isArray(data) ? data : []
    const mine = list
      .filter((c) => c.proposer === 'Assistant')
      .map((c) => {
        const row = contractToRow(c)
        return { title: row.title, why: c.rationale || '', status: row.status, cls: row.cls }
      })
      .reverse()
    dispatch({ type: 'PROPOSE_LOADED', proposals: mine })
  } catch (e) {
    dispatch({ type: 'PROPOSE_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

// kind 'extension' -> request_extension; kind 'tas' -> request_tas.
// rationale is the Assistant's one-line why, in plain words.
export async function proposeDecisionLive(dispatch, form, role) {
  dispatch({ type: 'PROPOSE_SENDING' })
  try {
    let body
    if (form.kind === 'tas') {
      body = {
        proposer: 'Assistant',
        action: 'request_tas',
        params: { module: form.module, tas: form.tas, weeks: form.weeks },
        rationale: form.why,
      }
    } else {
      body = {
        proposer: 'Assistant',
        action: 'request_extension',
        params: { student: form.studentId, module: form.module, days: form.days },
        rationale: form.why,
      }
    }
    const out = await api.post('/contracts', body, { role })
    const row = out ? contractToRow(out) : null
    const note = row
      ? `Sent — “${row.title}” is with the Dean now. ${row.meta || ''}`
      : 'Sent — the Dean sees it now and makes the final call.'
    dispatch({ type: 'PROPOSE_SENT', row: row ? { title: row.title, why: form.why, status: row.status, cls: row.cls } : null, note })
  } catch (e) {
    dispatch({ type: 'PROPOSE_ERROR', message: e.message || 'That proposal did not go through.' })
  }
}
