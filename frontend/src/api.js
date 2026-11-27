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
export function setStoredRole(r) {
  localStorage.setItem('zt-role', r)
}

// Student self-identity for the /students/{sid}/* endpoints. The backend
// reads the optional X-ZT-Student-Id header: a student-role caller may only
// read the record whose id matches it; without the header the demo identity
// is the first seeded student. The Student view's "I am…" selector stores
// the choice here so it is sent on every request.
export function getStudentId() {
  return localStorage.getItem('zt-student-id') || ''
}
export function setStudentId(sid) {
  if (sid) localStorage.setItem('zt-student-id', sid)
  else localStorage.removeItem('zt-student-id')
}

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message)
    this.status = status
    this.body = body
    this.isDenied = status === 403
    this.isOffline = status === 0
  }
}

// FastAPI error bodies: `detail` is a plain string for HTTPException, but
// an ARRAY of { loc, msg, type } objects for 422 validation errors — and
// String() on that array is the infamous "[object Object]". Turn every
// shape into one plain-words line, e.g. "reviewer: field required".
function softenMsg(msg) {
  const m = String(msg).replace(/^Value error,\s*/i, '')
  // Sentence case, unless the second letter is also a capital (an acronym).
  if (m.length > 1 && /[A-Z]/.test(m.charAt(0)) && !/[A-Z]/.test(m.charAt(1))) {
    return m.charAt(0).toLowerCase() + m.slice(1)
  }
  return m
}

function formatDetail(raw) {
  if (raw == null) return ''
  if (typeof raw === 'string') return raw
  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        if (typeof item === 'string') return item
        if (item && typeof item === 'object') {
          const where = Array.isArray(item.loc)
            ? item.loc.filter((p) => p !== 'body').join('.')
            : ''
          const msg = softenMsg(item.msg || item.message || 'is not valid')
          return where ? `${where}: ${msg}` : msg
        }
        return String(item)
      })
      .filter(Boolean)
      .join('; ')
  }
  if (typeof raw === 'object') {
    if (raw.msg || raw.message) return formatDetail(raw.msg || raw.message)
    return 'something went wrong — the server sent an error we could not read'
  }
  return String(raw)
}

async function request(path, { method = 'GET', body, role } = {}) {
  const headers = {
    'Content-Type': 'application/json',
    'X-ZT-Role': role || getRole(),
  }
  const sid = getStudentId()
  if (sid) headers['X-ZT-Student-Id'] = sid
  let res
  try {
    res = await fetch(API_BASE + path, {
      method,
      headers,
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch (e) {
    throw new ApiError(
      `Cannot reach the ZeroTape backend at ${API_BASE}. Is it running? Start it, then retry.`,
      0,
      null,
    )
  }
  const text = await res.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  if (!res.ok) {
    const detail = formatDetail(
      (data && (data.detail || data.message || data.error)) ||
        (typeof data === 'string' && data) ||
        res.statusText,
    )
    const msg =
      res.status === 403
        ? `403 — role "${role || getRole()}" is not allowed to do this. Switch role or ask for access. (${detail})`
        : `${res.status} — ${detail}`
    throw new ApiError(msg, res.status, data)
  }
  return data
}

export const api = {
  get: (path, opts) => request(path, { ...opts, method: 'GET' }),
  post: (path, body, opts) => request(path, { ...opts, method: 'POST', body }),
  patch: (path, body, opts) => request(path, { ...opts, method: 'PATCH', body }),
  put: (path, body, opts) => request(path, { ...opts, method: 'PUT', body }),
}
