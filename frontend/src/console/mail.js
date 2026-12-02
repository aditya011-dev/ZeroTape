// ZeroTape console — Mail, LIVE against the real backend.
// Same pattern as decisions.js: mapping file, calls through the
// src/api.js already on main (VITE_API_BASE, X-ZT-Role header).
//
// Verified 2026-12-02 against docs/api-contract.md + backend/app/main.py
// on main (HEAD 8f592530) and backend/app/services/mail.py:
//   GET  /mail/threads            oversight mirror, newest first
//   GET  /mail/threads/{id}      one thread in full, with delivery state
//   POST /mail/check              run the initiators once
//   POST /mail/inbox/check       fetch new replies from Gmail now
//   GET  /mail/outbox             the tray: sent or held, with reasons
//   GET  /mail/settings           kill switch, cap, quiet hours, redirect
// Roles: dean, assistant, developer ONLY. Teacher, Mentor and Student
// get 403 — there is no per-person "my mail" view, so Mail stays demo
// for those seats.
// Mail is an OVERSIGHT MIRROR, not an inbox (beta.27 removed the
// in-app mailbox): delivery is real Gmail, people read and answer in
// their own email. There is NO reply endpoint and NO unread endpoint —
// the reply box is not rendered for live seats; a plain line says
// replies go by email.

import { api } from '../api.js'

export const MAIL_LIVE_ROLES = ['dean', 'assistant', 'developer']

// One thread -> one inbox row. No unread flag exists on a thread;
// the list shows who it is with and the first words of the last
// message. Purpose is the chip.
export function threadToRow(t) {
  return {
    id: t.id,
    subject: t.subject || 'No subject',
    from: t.person || '',
    snippet: t.preview || '',
    meta: `${t.person || ''}${t.person_email ? ` · ${t.person_email}` : ''}`,
    purpose: t.purpose || '',
    about: t.about || '',
    count: t.messages_count || 0,
    lastFrom: t.last_from || '',
  }
}

// One outbox row -> one Sent row.
export function outboxToRow(o) {
  return {
    id: o.id,
    subject: o.subject || 'No subject',
    to: o.person || '',
    meta: `${o.status === 'held' ? 'Held' : 'Sent'}${o.reason ? ` — ${o.reason}` : ''}${o.sent_to ? ` · to ${o.sent_to}` : ''}`,
    text: '',
    status: o.status,
  }
}

// Load the mirror: threads + outbox together. Both must succeed;
// a half-loaded mirror would mislead.
export async function loadMail(dispatch, role) {
  dispatch({ type: 'MAIL_LOADING' })
  try {
    const [threads, outbox] = await Promise.all([
      api.get('/mail/threads', { role }),
      api.get('/mail/outbox', { role }),
    ])
    dispatch({
      type: 'MAIL_LOADED',
      threads: ((threads && threads.threads) || []).map(threadToRow),
      sent: ((outbox && outbox.outbox) || []).map(outboxToRow),
    })
  } catch (e) {
    dispatch({ type: 'MAIL_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

// One thread in full, with every message and its delivery state.
export async function loadThread(dispatch, id, role) {
  dispatch({ type: 'MAIL_THREAD_LOADING', id })
  try {
    const data = await api.get(`/mail/threads/${encodeURIComponent(id)}`, { role })
    dispatch({ type: 'MAIL_THREAD_LOADED', thread: data || null })
  } catch (e) {
    dispatch({ type: 'MAIL_THREAD_ERROR', message: e.message || 'Could not open that thread.' })
  }
}

// "Check for new mail": fetch replies from Gmail now, then reload.
export async function checkInboxLive(dispatch, role) {
  dispatch({ type: 'MAIL_CHECKING' })
  try {
    const res = await api.post('/mail/inbox/check', undefined, { role })
    const note = res && res.configured === false
      ? (res.note || 'Gmail is not connected yet, so there is no inbox to check.')
      : `Checked — ${res.new || 0} new ${res.new === 1 ? 'reply' : 'replies'}, ${res.answered || 0} answered.`
    dispatch({ type: 'MAIL_CHECKED', note })
    await loadMail(dispatch, role)
  } catch (e) {
    dispatch({ type: 'MAIL_CHECK_ERROR', message: e.message || 'That check did not go through.' })
  }
}

// Run the initiators once (course lines, settled decisions, near
// deadlines, evidence pairs). Idempotent — never writes twice.
export async function runMailCheckLive(dispatch, role) {
  dispatch({ type: 'MAIL_CHECKING' })
  try {
    const res = await api.post('/mail/check', undefined, { role })
    dispatch({ type: 'MAIL_CHECKED', note: `Checked — ${res.created || 0} new, ${res.sent || 0} sent, ${res.held || 0} held.` })
    await loadMail(dispatch, role)
  } catch (e) {
    dispatch({ type: 'MAIL_CHECK_ERROR', message: e.message || 'That check did not go through.' })
  }
}
