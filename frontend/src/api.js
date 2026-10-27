// ZeroTape API client — every panel in the app goes through here.
// Base URL: VITE_API_BASE, default http://localhost:8000 (backend CORS allows :5173).
// Auth: X-ZT-Role header read from localStorage on every request, so the
// role switcher takes effect immediately without a reload.

export const API_BASE = (import.meta.env.VITE_API_BASE || 'http://localhost:8000').replace(/\/$/, '')
export const WS_URL = API_BASE.replace(/^http/, 'ws') + '/ws/telemetry'

export const ROLES = ['student', 'teacher', 'mentor', 'assistant', 'dean', 'developer']

export function getRole() {
  const r = localStorage.getItem('zt-role')
  return ROLES.includes(r) ? r : 'dean'
}
export function setStoredRole(r) { localStorage.setItem('zt-role', r) }

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message)
    this.status = status
    this.body = body
    this.isDenied = status === 403
    this.isOffline = status === 0
  }
}

async function request(path, { method = 'GET', body, role } = {}) {
  let res
  try {
    res = await fetch(API_BASE + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-ZT-Role': role || getRole(),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch (e) {
    throw new ApiError(
      `Cannot reach the ZeroTape backend at ${API_BASE}. Is it running? Start it, then retry.`,
      0, null,
    )
  }
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!res.ok) {
    const detail =
      (data && (data.detail || data.message || data.error)) ||
      (typeof data === 'string' && data) ||
      res.statusText
    const msg = res.status === 403
      ? `403 — role "${role || getRole()}" is not allowed to do this. ${typeof detail === 'string' ? detail : ''}`.trim()
      : `${res.status} — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`
    throw new ApiError(msg, res.status, data)
  }
  return data
}

/** Defensive unwrapping: backend may return a bare array or {key: [...]}. */
export function asArray(data, ...keys) {
  if (Array.isArray(data)) return data
  if (data && typeof data === 'object') {
    for (const k of keys) if (Array.isArray(data[k])) return data[k]
    for (const v of Object.values(data)) if (Array.isArray(v)) return v
  }
  return []
}

export const api = {
  get: (path, opts) => request(path, opts),
  post: (path, body, opts) => request(path, { method: 'POST', body: body ?? {}, ...opts }),

  health: () => request('/system/health'),
  pause: (on) => request('/system/pause', { method: 'POST', body: { on } }),
  safeMode: (on) => request('/system/safe-mode', { method: 'POST', body: { on } }),

  agents: () => request('/agents'),
  agentState: (role) => request(`/agents/${role}/state`),
  toggleAgent: (name, on) => request(`/agents/${encodeURIComponent(name)}/toggle`, { method: 'POST', body: { on } }),

  contracts: (status) => request('/contracts' + (status ? `?status=${encodeURIComponent(status)}` : '')),
  contract: (id) => request(`/contracts/${encodeURIComponent(id)}`),
  createContract: (payload) => request('/contracts', { method: 'POST', body: payload }),
  decideContract: (id, decision, by) => request(`/contracts/${encodeURIComponent(id)}/decision`, { method: 'POST', body: { decision, by } }),
  appealContract: (id, by, reason) => request(`/contracts/${encodeURIComponent(id)}/appeal`, { method: 'POST', body: { by, reason } }),
  contractReceipt: (id) => request(`/contracts/${encodeURIComponent(id)}/receipt`),

  policy: () => request('/policy'),
  students: () => request('/students'),
  studentsAtRisk: () => request('/students/at-risk'),
  modules: () => request('/modules'),
  collisionRadar: () => request('/collision-radar'),

  tasks: () => request('/tasks'),
  createTask: (payload, idempotencyKey) => request('/tasks', {
    method: 'POST',
    body: idempotencyKey ? { ...payload, idempotency_key: idempotencyKey } : payload,
  }),
  transitionTask: (id, to, by) => request(`/tasks/${encodeURIComponent(id)}/transition`, { method: 'POST', body: { to, by } }),

  cohorts: () => request('/cohorts'),
  launchCohort: (id) => request(`/cohorts/${encodeURIComponent(id)}/launch`, { method: 'POST', body: {} }),

  evidenceJobs: () => request('/evidence/jobs'),
  createEvidenceJob: (payload) => request('/evidence/jobs', { method: 'POST', body: payload }),
  evidenceReport: (id) => request(`/evidence/jobs/${encodeURIComponent(id)}/report`),
  evidenceDisposition: (id, reviewer, disposition, note) =>
    request(`/evidence/jobs/${encodeURIComponent(id)}/disposition`, { method: 'POST', body: { reviewer, disposition, note } }),

  feedback: () => request('/feedback'),
  createFeedback: (payload) => request('/feedback', { method: 'POST', body: payload }),
  reviewFeedback: (id, reviewer, disposition) =>
    request(`/feedback/${encodeURIComponent(id)}/review`, { method: 'POST', body: { reviewer, disposition } }),

  incidents: () => request('/incidents'),
  resolveIncident: (id) => request(`/incidents/${encodeURIComponent(id)}/resolve`, { method: 'POST', body: {} }),

  audit: () => request('/audit'),
  auditVerify: () => request('/audit/verify'),
  auditTamperTest: () => request('/audit/tamper-test', { method: 'POST', body: {} }),

  demoReset: () => request('/demo/reset', { method: 'POST', body: {} }),
  demoTrigger: (scenario) => request(`/demo/trigger/${encodeURIComponent(scenario)}`, { method: 'POST', body: {} }),

  digitalTwin: (payload) => request('/digital-twin/simulate', { method: 'POST', body: payload }),
  telemetryRecent: () => request('/telemetry/recent'),
  dashboard: (role) => request(`/dashboard/${encodeURIComponent(role)}`),
}
