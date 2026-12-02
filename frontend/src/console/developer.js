// ZeroTape console — Developer seat, LIVE against the real backend.
// Same pattern as decisions.js: one mapping file, calls go through
// the src/api.js already on main (WS_URL for the live stream).
//
// Verified 2026-12-02 against docs/api-contract.md + backend/app/main.py
// on main (HEAD 8f592530):
//   GET  /system/health              services + controls + counts +
//         agent caps + shadow agents (contract: developer; code: all)
//   POST /system/pause {on}         developer — Toggle {on}
//   POST /system/safe-mode {on}     developer — same joint contract line
//   POST /agents/{name}/toggle {on} developer; name is capitalised
//         server-side; unknown agent -> 404
//   POST /agents/{name}/shadow {on} developer; per-agent shadow mode —
//         there is NO global shadow endpoint, so the old global
//         shadow switch is replaced by one toggle per agent
//   GET  /shadow/report              shadow (would-have-done) contracts
//   POST /chaos/run · GET /chaos/last — throwaway-DB resilience
//         battery; run is developer, last is staff; a run is slow and
//         has no progress endpoint, so the view shows "running" until
//         the summary comes back
//   GET  /brain/shield/cases · POST /brain/shield/run — 28 cases
//         (19 bias + 9 controls); run is developer and can take ~80s
//         with a live provider; offline is fast
//   POST /brain/report-card · GET /brain/report-card/last — benchmark
//         pack in a throwaway DB; run is developer, last is staff
//   GET  /brain-lab/report-card     developer; stored file, no endpoint
//         trains — "ran: false" until a training run is stored
//   GET  /brain-lab/shadow          developer; aggregate counts only
//   POST /brain-lab/shadow/run      developer; observes the current
//         live situation only — the console cannot pick a scenario
//   GET  /incidents · POST /incidents/{id}/resolve — resolve is
//         developer / dean / assistant; resolving silently turns
//         safe-mode OFF, so health reloads after a resolve
//   GET  /watchers/settings · PATCH /watchers/settings — dean/developer
//   GET  /watchers/log · POST /watchers/run — developer runs a sweep
//   WS   /ws/telemetry              thought, proposal, objection,
//         vote, commit, fallback, error — developer, dean; the socket
//         sends the last 20 events on connect, then new rows live
// NOT contracted — stay demo, do not wire: GET /agents (bare list),
// GET /telemetry/recent (only the WS is contracted), GET /dashboard/*,
// GET /routine (inspection machinery, no console view),
// POST /digital-twin/simulate (contracted, but no console view yet).

import { api, WS_URL } from '../api.js'

// --- System health ---------------------------------------------------
// health: { status, version, services, controls { paused, safe_mode,
// agents { Dean: true, ... } }, counts, agent_caps, shadow_agents,
// disabled_in_v1 }.
export function healthToItems(h) {
  const items = []
  const services = h.services || {}
  Object.keys(services).forEach((k) => {
    const v = String(services[k])
    const bad = /down|off|error|fail/i.test(v) && !/disabled/.test(v)
    items.push([k.replace(/_/g, ' '), v, bad ? 'Check' : 'Good', bad ? 'warn' : 'good'])
  })
  const counts = h.counts || {}
  if (counts.contracts != null) items.push(['Decisions in the record', `${counts.contracts} cases`, 'Count', 'sky'])
  if (counts.incidents != null) items.push(['Incidents recorded', `${counts.incidents} in total`, 'Count', 'sky'])
  if (counts.audit != null) items.push(['Record entries', `${counts.audit} entries, hash-chained`, 'Good', 'good'])
  return items
}

export function healthToAgents(h) {
  const agents = (h.controls && h.controls.agents) || {}
  const shadow = Array.isArray(h.shadow_agents) ? h.shadow_agents : []
  const jobs = {
    Dean: 'Makes the final call',
    Student: 'Asks and appeals',
    Mentor: 'Suggests and supports — same as Teacher',
    Assistant: 'Organises for the Dean',
    Auditor: 'Blocks unfair decisions — never votes',
    Developer: 'Keeps the system running',
  }
  return Object.keys(agents).map((name) => ({
    name,
    job: jobs[name] || 'Agent',
    on: !!agents[name],
    shadow: shadow.includes(name),
  }))
}

export async function loadHealth(dispatch, role = 'developer') {
  dispatch({ type: 'DEV_HEALTH_LOADING' })
  try {
    const h = await api.get('/system/health', { role })
    dispatch({ type: 'DEV_HEALTH_LOADED', health: h || {} })
  } catch (e) {
    dispatch({ type: 'DEV_HEALTH_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

export async function toggleAgentLive(dispatch, name, on) {
  dispatch({ type: 'DEV_ACT_START', key: `agent:${name}` })
  try {
    await api.post(`/agents/${encodeURIComponent(name)}/toggle`, { on }, { role: 'developer' })
    await loadHealth(dispatch)
  } catch (e) {
    dispatch({ type: 'DEV_HEALTH_ERROR', message: e.message || 'That switch did not go through.' })
  }
}

export async function setPauseLive(dispatch, on) {
  dispatch({ type: 'DEV_ACT_START', key: 'pause' })
  try {
    await api.post('/system/pause', { on }, { role: 'developer' })
    await loadHealth(dispatch)
  } catch (e) {
    dispatch({ type: 'DEV_HEALTH_ERROR', message: e.message || 'That pause did not go through.' })
  }
}

export async function setSafeModeLive(dispatch, on) {
  dispatch({ type: 'DEV_ACT_START', key: 'safe' })
  try {
    await api.post('/system/safe-mode', { on }, { role: 'developer' })
    await loadHealth(dispatch)
  } catch (e) {
    dispatch({ type: 'DEV_HEALTH_ERROR', message: e.message || 'Safe mode did not change.' })
  }
}

export async function toggleShadowLive(dispatch, name, on) {
  dispatch({ type: 'DEV_ACT_START', key: `shadow:${name}` })
  try {
    await api.post(`/agents/${encodeURIComponent(name)}/shadow`, { on }, { role: 'developer' })
    await loadHealth(dispatch)
    await loadShadowReport(dispatch)
  } catch (e) {
    dispatch({ type: 'DEV_HEALTH_ERROR', message: e.message || 'That shadow switch did not go through.' })
  }
}

export async function loadShadowReport(dispatch) {
  dispatch({ type: 'DEV_SHADOW_LOADING' })
  try {
    const r = await api.get('/shadow/report', { role: 'developer' })
    dispatch({ type: 'DEV_SHADOW_LOADED', shadow: r || {} })
  } catch (e) {
    dispatch({ type: 'DEV_SHADOW_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

// --- Checks ------------------------------------------------------------
// Chaos: { run_id, ts, checks: [{ check, pass, detail }], passed,
// total, score, ran_in }. Last: { ran, ...same } or { ran: false }.
export async function loadChaosLast(dispatch) {
  dispatch({ type: 'DEV_CHAOS_LOADING' })
  try {
    const last = await api.get('/chaos/last', { role: 'developer' })
    dispatch({ type: 'DEV_CHAOS_LOADED', chaos: last || {} })
  } catch (e) {
    dispatch({ type: 'DEV_CHAOS_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

export async function runChaosLive(dispatch) {
  dispatch({ type: 'DEV_CHAOS_RUNNING' })
  try {
    const out = await api.post('/chaos/run', undefined, { role: 'developer' })
    dispatch({ type: 'DEV_CHAOS_LOADED', chaos: { ...(out || {}), ran: true } })
  } catch (e) {
    dispatch({ type: 'DEV_CHAOS_ERROR', message: e.message || 'That check did not run.' })
  }
}

// Shield: cases { cases, total, bias_cases, control_cases, about };
// run { mode, provider, cases, summary { total_cases, bias_cases,
// control_cases, scan_caught, provider_caught, combined_caught,
// combined_rate, false_positives, provider_fallbacks, judged_rate } }.
export async function loadShieldCases(dispatch, role = 'developer') {
  dispatch({ type: 'DEV_SHIELD_LOADING' })
  try {
    const data = await api.get('/brain/shield/cases', { role })
    dispatch({ type: 'DEV_SHIELD_LOADED', shieldCases: data || {} })
  } catch (e) {
    dispatch({ type: 'DEV_SHIELD_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

export async function runShieldLive(dispatch, role = 'developer') {
  dispatch({ type: 'DEV_SHIELD_RUNNING' })
  try {
    const out = await api.post('/brain/shield/run', undefined, { role })
    dispatch({ type: 'DEV_SHIELD_RUN_LOADED', shieldRun: out || {} })
  } catch (e) {
    dispatch({ type: 'DEV_SHIELD_ERROR', message: e.message || 'That check did not run.' })
  }
}

// --- Brain report ------------------------------------------------------
// Report card: { run_id, ts, scenarios, consistency, fairness_probes,
// ai, checks, passed, total, score, ran_in }. Last: { ran, ... } or
// { ran: false }. Brain Lab card: { ran, policy, baseline,
// agreement_with_baseline, promotion, ... } or { ran: false }.
// Brain Lab shadow: { current { situation { words }, baseline_action,
// policy_action, agree }, records }.
export async function loadBrainLast(dispatch) {
  dispatch({ type: 'DEV_BRAIN_LOADING' })
  try {
    const last = await api.get('/brain/report-card/last', { role: 'developer' })
    dispatch({ type: 'DEV_BRAIN_LOADED', brainLast: last || {} })
  } catch (e) {
    dispatch({ type: 'DEV_BRAIN_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

export async function runBrainLive(dispatch) {
  dispatch({ type: 'DEV_BRAIN_RUNNING' })
  try {
    const out = await api.post('/brain/report-card', undefined, { role: 'developer' })
    dispatch({ type: 'DEV_BRAIN_LOADED', brainLast: { ...(out || {}), ran: true } })
  } catch (e) {
    dispatch({ type: 'DEV_BRAIN_ERROR', message: e.message || 'That report did not run.' })
  }
}

export async function loadBrainLab(dispatch) {
  dispatch({ type: 'DEV_LAB_LOADING' })
  try {
    const [card, shadow] = await Promise.all([
      api.get('/brain-lab/report-card', { role: 'developer' }),
      api.get('/brain-lab/shadow', { role: 'developer' }),
    ])
    dispatch({ type: 'DEV_LAB_LOADED', labCard: card || {}, labShadow: shadow || {} })
  } catch (e) {
    dispatch({ type: 'DEV_LAB_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

export async function recordShadowLive(dispatch) {
  dispatch({ type: 'DEV_LAB_ACT_START' })
  try {
    await api.post('/brain-lab/shadow/run', undefined, { role: 'developer' })
    await loadBrainLab(dispatch)
  } catch (e) {
    dispatch({ type: 'DEV_LAB_ERROR', message: e.message || 'That observation did not go through.' })
  }
}

// --- Incidents ---------------------------------------------------------
// Raw rows: { id, kind, message, status, created_at, resolved_at },
// oldest first. kind words are mapped plainly; an unknown kind is
// shown as-is rather than guessed at.
const INCIDENT_WORDS = {
  university_api_outage: 'Outside system was down',
}

export function incidentToRow(i) {
  const done = i.status === 'resolved'
  return {
    id: i.id,
    title: INCIDENT_WORDS[i.kind] || (i.kind || 'Something went wrong').replace(/_/g, ' '),
    meta: `${i.message || ''}${i.created_at ? ` · ${String(i.created_at).slice(0, 10)}` : ''}`,
    status: done ? 'Handled' : 'Open',
    cls: done ? 'good' : 'warn',
    done,
  }
}

export async function loadIncidents(dispatch) {
  dispatch({ type: 'DEV_INCIDENTS_LOADING' })
  try {
    const data = await api.get('/incidents', { role: 'developer' })
    const list = Array.isArray(data) ? data : []
    dispatch({ type: 'DEV_INCIDENTS_LOADED', incidents: list.map(incidentToRow).reverse() })
  } catch (e) {
    dispatch({ type: 'DEV_INCIDENTS_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

export async function resolveIncidentLive(dispatch, id) {
  dispatch({ type: 'DEV_ACT_START', key: `incident:${id}` })
  try {
    await api.post(`/incidents/${encodeURIComponent(id)}/resolve`, undefined, { role: 'developer' })
    await loadIncidents(dispatch)
    // Resolving silently turns safe-mode off — re-read health so the
    // controls show the true state.
    await loadHealth(dispatch)
  } catch (e) {
    dispatch({ type: 'DEV_INCIDENTS_ERROR', message: e.message || 'That incident did not go through.' })
  }
}

// --- Watchers ----------------------------------------------------------
// Settings: { settings: { failing_count, deadline_hours,
// job_wait_hours }, watchers_on }. Log: { log: [{ kind, kind_words,
// detail, fired_at, dedupe_key? }] }, newest first. Run: { enabled,
// fired: [{ kind, detail }], counts, note? }.
export async function loadWatchers(dispatch) {
  dispatch({ type: 'DEV_WATCHERS_LOADING' })
  try {
    const [settings, log] = await Promise.all([
      api.get('/watchers/settings', { role: 'developer' }),
      api.get('/watchers/log', { role: 'developer' }),
    ])
    dispatch({
      type: 'DEV_WATCHERS_LOADED',
      watchers: {
        settings: (settings && settings.settings) || {},
        on: !!(settings && settings.watchers_on),
        log: Array.isArray(log && log.log) ? log.log : [],
      },
    })
  } catch (e) {
    dispatch({ type: 'DEV_WATCHERS_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

export async function updateWatchersLive(dispatch, patch) {
  dispatch({ type: 'DEV_WATCHERS_ACT_START' })
  try {
    await api.patch('/watchers/settings', patch, { role: 'developer' })
    await loadWatchers(dispatch)
  } catch (e) {
    dispatch({ type: 'DEV_WATCHERS_ERROR', message: e.message || 'Those numbers did not go through.' })
  }
}

export async function runWatchersLive(dispatch) {
  dispatch({ type: 'DEV_WATCHERS_ACT_START' })
  try {
    const out = await api.post('/watchers/run', undefined, { role: 'developer' })
    const fired = Array.isArray(out && out.fired) ? out.fired.length : 0
    dispatch({
      type: 'DEV_WATCHERS_RAN',
      note: out && out.enabled === false
        ? (out.note || 'The watchers are switched off, so nothing fired.')
        : `Sweep done — ${fired} thing${fired === 1 ? '' : 's'} fired.`,
    })
    await loadWatchers(dispatch)
  } catch (e) {
    dispatch({ type: 'DEV_WATCHERS_ERROR', message: e.message || 'That sweep did not run.' })
  }
}

// --- Live view (WebSocket) ---------------------------------------------
// WS /ws/telemetry is the contracted live stream (developer, dean).
// The socket sends the last 20 events on connect, then each new row.
// Events are raw: { ts, agent, kind, contract_id, text, data } —
// text is already a plain sentence from the server. The socket is
// kept in module state and started / stopped by the Live view; a
// closed socket shows an honest "not connected" line with a retry,
// never a stale list dressed up as live.
let telemetrySocket = null

export function startTelemetry(dispatch) {
  if (telemetrySocket) return
  dispatch({ type: 'DEV_LIVE_CONNECTING' })
  let socket
  try {
    socket = new WebSocket(WS_URL)
  } catch (e) {
    dispatch({ type: 'DEV_LIVE_ERROR', message: 'Could not open the live stream.' })
    return
  }
  telemetrySocket = socket
  socket.onopen = () => dispatch({ type: 'DEV_LIVE_OPEN' })
  socket.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data)
      dispatch({ type: 'DEV_LIVE_EVENT', event: data })
    } catch (e) {
      // A line that is not JSON is ignored — the stream stays live.
    }
  }
  socket.onerror = () => dispatch({ type: 'DEV_LIVE_ERROR', message: 'The live stream dropped. Retry to reconnect.' })
  socket.onclose = () => {
    if (telemetrySocket === socket) telemetrySocket = null
    dispatch({ type: 'DEV_LIVE_CLOSED' })
  }
}

export function stopTelemetry() {
  if (!telemetrySocket) return
  const socket = telemetrySocket
  telemetrySocket = null
  try {
    socket.close()
  } catch (e) {
    // Already closed — nothing to do.
  }
}

export function telemetryEventToRow(ev) {
  return {
    label: ev.text || `${ev.agent || 'ZeroTape'} — ${ev.kind || 'update'}`,
    meta: `${ev.agent || 'ZeroTape'} · ${ev.kind || ''}${ev.ts ? ` · ${String(ev.ts).slice(11, 16)}` : ''}`.replace(/ · $/, ''),
  }
}
