// ZeroTape console — Department setup + deadlines, LIVE against the
// real backend. Same pattern as decisions.js: one mapping file, calls
// go through the src/api.js already on main.
//
// Verified 2026-12-02 against docs/api-contract.md + backend/app/main.py
// on main (HEAD 8f592530) and backend/app/services/departments.py:
//   GET   /departments                  list with counts — dean, developer
//   GET   /departments/{id}            full: classes, people, subjects,
//                                       ceilings — staff (student 403)
//   POST  /departments {name}          new department — dean only
//   PATCH /departments/{id} {name}     rename — dean only
//   POST  /departments/{id}/classes {name, pathway?, mentor_id?} — dean
//   POST  /departments/{id}/people {name, role, email?} — dean
//   PATCH /departments/{id}/people/{pid} {email} — dean
//   PATCH /departments/{id}/subjects/{code} {teacher_id?, mentor_id?}
//                                       — dean, teacher, mentor
//   PUT   /departments/{id}/policy {ceilings: {max_extension_days?,
//         ta_budget_cap?, ta_max_weeks?}} — dean only
//   GET   /deadlines?module=&student_id= — all roles; bare array
// Every department write returns the FULL department object, never
// the created child — the new class / person id only exists inside
// that response, so the view re-reads from it (or reloads the list).

import { api } from '../api.js'

// GET /departments returns a bare array with integer counts.
export function departmentToRow(d) {
  return {
    id: d.id,
    name: d.name,
    classes: d.classes || 0,
    people: d.people || 0,
    subjects: d.subjects || 0,
    meta: `${d.classes || 0} classes · ${d.people || 0} people · ${d.subjects || 0} subjects`,
  }
}

export async function loadDepartments(dispatch, role) {
  dispatch({ type: 'DEPARTMENTS_LOADING' })
  try {
    const data = await api.get('/departments', { role })
    const list = Array.isArray(data) ? data : []
    dispatch({ type: 'DEPARTMENTS_LOADED', departments: list.map(departmentToRow) })
  } catch (e) {
    dispatch({ type: 'DEPARTMENTS_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

// One department in full: classes, people, subjects, ceilings.
export async function loadDepartment(dispatch, role, id) {
  dispatch({ type: 'DEPARTMENT_DETAIL_LOADING', id })
  try {
    const d = await api.get(`/departments/${encodeURIComponent(id)}`, { role })
    dispatch({ type: 'DEPARTMENT_DETAIL_LOADED', detail: d || null })
  } catch (e) {
    dispatch({ type: 'DEPARTMENT_DETAIL_ERROR', message: e.message || 'Could not open that department.' })
  }
}

export async function addDepartmentLive(dispatch, name, role) {
  dispatch({ type: 'DEPARTMENT_ACT_START' })
  try {
    await api.post('/departments', { name }, { role })
    await loadDepartments(dispatch, role)
  } catch (e) {
    dispatch({ type: 'DEPARTMENTS_ERROR', message: e.message || 'That department did not go through.' })
  }
}

export async function addClassLive(dispatch, deptId, name, pathway, mentorId, role) {
  dispatch({ type: 'DEPARTMENT_ACT_START' })
  try {
    const body = { name }
    if (pathway) body.pathway = pathway
    if (mentorId) body.mentor_id = mentorId
    const d = await api.post(`/departments/${encodeURIComponent(deptId)}/classes`, body, { role })
    dispatch({ type: 'DEPARTMENT_DETAIL_LOADED', detail: d || null })
    await loadDepartments(dispatch, role)
  } catch (e) {
    dispatch({ type: 'DEPARTMENTS_ERROR', message: e.message || 'That class did not go through.' })
  }
}

export async function addPersonLive(dispatch, deptId, name, personRole, email, role) {
  dispatch({ type: 'DEPARTMENT_ACT_START' })
  try {
    const body = { name, role: personRole }
    if (email) body.email = email
    const d = await api.post(`/departments/${encodeURIComponent(deptId)}/people`, body, { role })
    dispatch({ type: 'DEPARTMENT_DETAIL_LOADED', detail: d || null })
    await loadDepartments(dispatch, role)
  } catch (e) {
    dispatch({ type: 'DEPARTMENTS_ERROR', message: e.message || 'That person did not go through.' })
  }
}

// Ceilings are whole numbers, 0 or more; only the three known keys
// are written. The response is the full department object.
export async function setCeilingsLive(dispatch, deptId, ceilings, role) {
  dispatch({ type: 'DEPARTMENT_ACT_START' })
  try {
    const d = await api.put(`/departments/${encodeURIComponent(deptId)}/policy`, { ceilings }, { role })
    dispatch({ type: 'DEPARTMENT_DETAIL_LOADED', detail: d || null })
  } catch (e) {
    dispatch({ type: 'DEPARTMENTS_ERROR', message: e.message || 'Those limits did not go through.' })
  }
}

// Deadline rows, oldest due first. due_date is a plain YYYY-MM-DD
// string; the view turns it into short date words.
export function deadlineToRow(d) {
  return {
    id: d.id,
    module: d.module || '',
    title: d.title || 'A deadline',
    due: d.due_date || '',
    weight: d.weight_pct,
    studentId: d.student_id || '',
  }
}

export function dueWords(iso) {
  if (!iso) return 'No date yet'
  const dt = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(dt.getTime())) return iso
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${days[dt.getUTCDay()]} ${dt.getUTCDate()} ${months[dt.getUTCMonth()]}`
}

export async function loadDeadlines(dispatch, role, query) {
  dispatch({ type: 'DEADLINES_LOADING' })
  try {
    const data = await api.get(`/deadlines${query || ''}`, { role })
    const list = Array.isArray(data) ? data : []
    dispatch({ type: 'DEADLINES_LOADED', deadlines: list.map(deadlineToRow) })
  } catch (e) {
    dispatch({ type: 'DEADLINES_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}
