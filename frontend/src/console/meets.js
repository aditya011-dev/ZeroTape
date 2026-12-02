// ZeroTape console — Meetings, LIVE against the real backend.
// Same pattern as decisions.js: one mapping file, calls go through
// the src/api.js already on main (VITE_API_BASE, X-ZT-Role header).
//
// Verified 2026-12-02 against docs/api-contract.md + backend/app/main.py
// on main (HEAD 8f592530) and backend/app/services/meets.py:
//   GET  /meets                          the caller's own meets only
//   POST /meets/{id}/answer             { action: accept|decline|counter, words? }
//   POST /meets/{id}/nudge              requester only, while WAITING, max 2
// There is NO POST /meets: a meeting is only created through the
// Centre (Ask -> confirm turn -> POST /centre/confirm). No create
// form is built here.
// A meet's words come from the backend: topic, when_label, clash_note,
// notices. Counter words must parse to a time ("tomorrow morning") —
// the view only offers word-chips the backend can parse.

import { api } from '../api.js'

// Word-chips for "another time": each one carries a day word AND a
// daypart word, which is what the backend's time parser needs.
export const COUNTER_WORDS = [
  'Tomorrow morning',
  'Tomorrow afternoon',
  'Tomorrow evening',
  'Today afternoon',
  'Today evening',
]

const STATUS_WORDS = {
  WAITING: ['Waiting', 'warn', false],
  COUNTERED: ['New time offered', 'sky', false],
  BOOKED: ['Confirmed', 'good', true],
  DECLINED: ['Said no', 'urgent', true],
  CLOSED: ['Closed', '', true],
}

// One backend meet -> one row the Meetings view already renders.
// The demo row shape is kept ({ id, title, meta, slot, status, cls,
// done, altOpen }) and extended with live-only fields the view uses.
export function meetToRow(m) {
  const [status, cls, done] = STATUS_WORDS[m.status] || ['Waiting', 'warn', false]
  const other = m.side === 'target' ? m.requester_name : m.target_name
  return {
    id: m.id,
    title: m.topic || 'A meeting',
    meta: `${other || ''}${m.module ? ` · ${m.module}` : ''}${m.clash_note ? ` · ${m.clash_note}` : ''}`.replace(/^ · /, ''),
    slot: m.when_label || 'a time that suits you both',
    status,
    cls,
    done,
    altOpen: false,
    side: m.side,
    needsMyAnswer: !!m.needs_my_answer,
    canNudge: m.side === 'requester' && m.status === 'WAITING' && (m.nudges_used || 0) < 2,
    nudgesUsed: m.nudges_used || 0,
    countersUsed: m.counters_used || 0,
  }
}

// GET /meets returns { identity, incoming, outgoing, booked, all,
// jobs, notices }. The view shows three groups: waiting for you
// (incoming needing your answer), coming up (booked), and you asked
// still waiting (outgoing WAITING, nudgeable).
export function splitMeets(data) {
  const all = Array.isArray(data.all) ? data.all : []
  const rows = all.map(meetToRow)
  return {
    waiting: rows.filter((r) => r.needsMyAnswer),
    booked: rows.filter((r) => r.status === 'Confirmed'),
    outgoing: rows.filter((r) => r.side === 'requester' && !r.done),
    notices: Array.isArray(data.notices) ? data.notices : [],
  }
}

export async function loadMeets(dispatch, role) {
  dispatch({ type: 'MEETS_LOADING' })
  try {
    const data = await api.get('/meets', { role })
    dispatch({ type: 'MEETS_LOADED', meets: splitMeets(data || {}) })
  } catch (e) {
    dispatch({ type: 'MEETS_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

// Answer a meet: 'yes' -> accept, 'no' -> decline, 'newtime' ->
// counter with words. Reloads the whole list afterwards so every
// group (waiting / booked / outgoing) stays true.
export async function answerMeetLive(dispatch, id, decision, slot, role) {
  dispatch({ type: 'MEET_ACT_START', id })
  try {
    const action = decision === 'yes' ? 'accept' : decision === 'no' ? 'decline' : 'counter'
    await api.post(`/meets/${encodeURIComponent(id)}/answer`, { action, words: slot || '' }, { role })
    await loadMeets(dispatch, role)
  } catch (e) {
    dispatch({ type: 'MEET_ACT_FAILED', id, message: e.message || 'That answer did not go through.' })
  }
}

export async function nudgeMeetLive(dispatch, id, role) {
  dispatch({ type: 'MEET_ACT_START', id })
  try {
    await api.post(`/meets/${encodeURIComponent(id)}/nudge`, undefined, { role })
    await loadMeets(dispatch, role)
  } catch (e) {
    dispatch({ type: 'MEET_ACT_FAILED', id, message: e.message || 'That nudge did not go through.' })
  }
}
