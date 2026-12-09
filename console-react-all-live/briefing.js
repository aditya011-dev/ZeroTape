// ZeroTape console — Home briefing, LIVE against the real backend.
// Same pattern as decisions.js: calls through the src/api.js already
// on main (VITE_API_BASE, X-ZT-Role header).
//
// Verified 2026-12-02 against docs/api-contract.md + backend/app/main.py
// on main (HEAD 8f592530) and backend/app/services/briefing.py:
//   GET /briefing?since=&seen=   the while-you-were-away briefing
// Response: { identity, events, lines, recommendation, newest,
//   picture: { needs_you, waiting, done_today }, own_modules,
//   daypart, checkins: [{ key, kind, say, move, send }] }
// - `lines` are numbers-first, one per kind; empty events = silence,
//   show nothing, not an error.
// - Send `newest` back as ?since= next time so the next briefing only
//   covers newer changes; omitted = last 7 days.
// - Send shown check-in keys back as ?seen= or they repeat.
// - A check-in whose `send` is set is a proposal: tapping it sends
//   that exact sentence to POST /centre (confirm flow, nothing runs
//   before the yes).

import { api } from '../api.js'

export async function loadBriefing(dispatch, role, since, seenKeys) {
  dispatch({ type: 'BRIEFING_LOADING' })
  try {
    const q = []
    if (since) q.push(`since=${encodeURIComponent(since)}`)
    if (seenKeys && seenKeys.length) q.push(`seen=${encodeURIComponent(seenKeys.join(','))}`)
    const data = await api.get(`/briefing${q.length ? `?${q.join('&')}` : ''}`, { role })
    dispatch({
      type: 'BRIEFING_LOADED',
      briefing: {
        lines: (data && data.lines) || [],
        recommendation: (data && data.recommendation) || '',
        picture: (data && data.picture) || { needs_you: 0, waiting: 0, done_today: 0 },
        checkins: (data && data.checkins) || [],
        newest: (data && data.newest) || null,
        events: (data && data.events) || [],
      },
    })
  } catch (e) {
    dispatch({ type: 'BRIEFING_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}
