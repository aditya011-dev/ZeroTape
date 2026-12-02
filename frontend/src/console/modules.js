// ZeroTape console — Courses & subjects, LIVE against the real backend.
// Same pattern as decisions.js: one mapping file, calls go through
// the src/api.js already on main (VITE_API_BASE, X-ZT-Role header).
//
// Verified 2026-12-02 against docs/api-contract.md + backend/app/main.py
// on main (HEAD 8f592530):
//   GET   /modules            full catalogue, fail-rate order, all roles
//   POST  /modules            { code, name, ... } — dean, teacher, mentor,
//                             developer only; assistant and student get 403
//   PATCH /modules/{code}     edit a course — same writers; the code itself
//                             can never change (no edit form uses it here)
// The module object carries id (= the code), name, fail_rate, threshold,
// students, cohort, alert (fail_rate > threshold), credits, semester,
// teacher, mentor, description, department_id. fail_rate / students are
// measured by the system and never accepted from the client.

import { api } from '../api.js'

// One backend module -> one row the CourseList already renders:
// [code, name, teacher line]. The list keeps its "the code can't be
// changed" line; the teacher line names the teacher / mentor when the
// backend knows them.
export function moduleToCourse(m) {
  const who = [m.teacher, m.mentor].filter(Boolean).join(' · ')
  return [m.id || m.code, m.name || m.id || m.code, who || 'No teacher named yet']
}

export async function loadModules(dispatch, role) {
  dispatch({ type: 'MODULES_LOADING' })
  try {
    const data = await api.get('/modules', { role })
    const list = Array.isArray(data) ? data : []
    dispatch({ type: 'MODULES_LOADED', courses: list.map(moduleToCourse), modules: list })
  } catch (e) {
    dispatch({ type: 'MODULES_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

// Add a course. Only the code + name come from the form; the rest is
// the server's defaults (threshold 0.20, department dept-1). On success
// the whole list reloads so the new row shows exactly as stored.
export async function addModuleLive(dispatch, code, name, role) {
  dispatch({ type: 'MODULE_ACT_START' })
  try {
    await api.post('/modules', { code, name }, { role })
    await loadModules(dispatch, role)
  } catch (e) {
    dispatch({ type: 'MODULES_ERROR', message: e.message || 'That course did not go through.' })
  }
}
