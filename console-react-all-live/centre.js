// ZeroTape console — Ask / the Centre, LIVE against the real backend.
// Same pattern as decisions.js: calls through the src/api.js already
// on main (VITE_API_BASE, X-ZT-Role header).
//
// Verified 2026-12-02 against docs/api-contract.md + backend/app/main.py
// on main (HEAD 8f592530) and backend/app/services/centre.py:
//   POST /centre          { text, context[], resume?, history[] }
//                         -> { turns: [...], command_id }
//   POST /centre/confirm  { pending } — the person's yes, re-checked server-side
//   POST /centre/cancel   { pending } — the person's no, nothing runs
//   POST /ask             { question } -> { summary, ... } (read-only)
// Turn kinds: answer / done / confirm / clarify / refusal / note.
// Only a confirm turn needs buttons: Yes sends its `pending` object
// back VERBATIM to /centre/confirm, No to /centre/cancel — never
// rebuild the slots. A clarify turn's options send their `resume`
// back in the next /centre call.
// The `history` array (speaker + text + pending) MUST be sent on
// every call: it is the only way a bare "yes" binds to the open
// proposal. The Centre never executes anything without a confirm
// turn and an explicit yes.

import { api } from '../api.js'

// Ask the Centre. `history` is the conversation so far (from state);
// `resume` pins an intent when the user tapped a clarify option.
// `role` is the signed-in seat, sent as X-ZT-Role; the Auditor has no
// seat, so its Ask never calls this (it keeps the demo answers).
export async function askCentre(dispatch, text, history, resume, role) {
  dispatch({ type: 'CENTRE_ASKING', text })
  try {
    const data = await api.post('/centre', {
      text,
      context: [],
      resume: resume || null,
      history: history || [],
    }, { role })
    dispatch({ type: 'CENTRE_TURNS', turns: (data && data.turns) || [], asked: text })
  } catch (e) {
    dispatch({ type: 'CENTRE_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

// Answer a confirm turn: yes runs it, no drops it. The pending
// object goes back exactly as the server sent it.
export async function answerCentreConfirm(dispatch, pending, yes, role) {
  dispatch({ type: 'CENTRE_ASKING', text: yes ? 'Yes' : 'No' })
  try {
    const data = await api.post(yes ? '/centre/confirm' : '/centre/cancel', { pending }, { role })
    dispatch({ type: 'CENTRE_TURNS', turns: (data && data.turns) || [], asked: yes ? 'Yes' : 'No' })
  } catch (e) {
    dispatch({ type: 'CENTRE_ERROR', message: e.message || 'That answer did not go through.' })
  }
}

// Read-only question path: answers only, never executes. Used where
// the view only ever asks (never orders).
export async function askReadOnly(question, role) {
  const data = await api.post('/ask', { question }, { role })
  return (data && data.summary) || ''
}
