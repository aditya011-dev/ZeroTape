// ZeroTape console — Teacher / Mentor work, LIVE against the real
// backend. Same pattern as decisions.js: one mapping file, calls go
// through the src/api.js already on main.
//
// Verified 2026-12-02 against docs/api-contract.md + backend/app/main.py
// on main (HEAD 8f592530) and backend/app/services/{learning,
// misconceptions, evidence}.py:
//   GET  /students/at-risk            load-score rows, staff (the
//         contract's "(assigned only)" is NOT enforced in code —
//         any staff role sees every at-risk student)
//   POST /students/{sid}/notes {kind, text, module?, by?}
//         — teacher, mentor; a check-in is a plain note on the record
//   GET  /evidence/jobs               teacher, mentor (list also dean,
//         developer); GET /evidence/jobs/{id}/report (teacher, mentor,
//         dean); POST /evidence/jobs/{id}/disposition {reviewer,
//         disposition, note} — teacher, mentor
//   POST /evidence/jobs {submissions, created_by} — teacher-upload
//         only; a submission is {student_alias, kind, content}
//   GET  /misconceptions              clusters, staff
//   POST /misconceptions/{id}/micro-lesson — draft, teacher/mentor/dean
//   GET  /misconceptions/lessons      drafts, staff
//   PATCH /misconceptions/lessons/{id} {reviewer, disposition,
//         edits?} — teacher, mentor; disposition approved /
//         approved_with_edits / rejected
//   GET  /contracts + POST /contracts/{id}/decision — the teacher's
//         requests; the backend shapes contracts with a `plain` block
//         for non-developer roles (see decisions.js)
// NOT contracted — stay demo, do not wire:
//   GET /cohorts (only the launch is contracted) and GET /students
//   (no contract row): the Start-a-class list has no contracted read,
//   so the class form stays demo-local. GET /collision-radar and
//   GET /feedback have no contract row either.

import { api } from '../api.js'
import { contractToRow } from './decisions'

// --- At-risk -------------------------------------------------------
// Inclusion: load score >= 30 or grade drop >= 10%. load.explain is
// the server's plain-words reason — render it, never the raw numbers.
const BAND_WORDS = {
  critical: ['Needs help', 'urgent'],
  high: ['Needs help', 'warn'],
  moderate: ['Watch', 'sky'],
  low: ['Watch', 'sky'],
}

export function atRiskToRow(s) {
  const band = (s.load && s.load.band) || 'moderate'
  const [tag, cls] = BAND_WORDS[band] || ['Watch', 'sky']
  return {
    id: s.id,
    name: `${s.alias || 'A student'}${s.modules && s.modules[0] ? ` — ${s.modules[0]}` : ''}`,
    why: (s.load && s.load.explain) || 'Falling behind.',
    tag,
    cls,
    done: false,
  }
}

export async function loadAtRisk(dispatch, role) {
  dispatch({ type: 'ATRISK_LOADING' })
  try {
    const data = await api.get('/students/at-risk', { role })
    const list = Array.isArray(data && data.at_risk) ? data.at_risk : []
    dispatch({ type: 'ATRISK_LOADED', students: list.map(atRiskToRow) })
  } catch (e) {
    dispatch({ type: 'ATRISK_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

// A check-in is a note on the student's record, in the teacher's own
// words. by is the seat name; the server resolves a writer name
// itself when it is omitted, so the seat name is enough.
export async function checkInLive(dispatch, id, name, role) {
  dispatch({ type: 'ATRISK_ACT_START', id })
  try {
    await api.post(`/students/${encodeURIComponent(id)}/notes`, {
      kind: 'note',
      text: `Checked in with ${name} today — a short talk about the work.`,
      by: role,
    }, { role: role.toLowerCase() })
    dispatch({ type: 'ATRISK_CHECKED', id })
  } catch (e) {
    dispatch({ type: 'ATRISK_ERROR', message: e.message || 'That check-in did not go through.' })
  }
}

// --- Check work (evidence) -----------------------------------------
// A job row: { job_id, status, pairs, pairs_checked, pairs_flagged,
// created_at, disposition }. The pairs themselves only come from the
// per-job report — the list never guesses at them.
export function evidenceJobToRow(j) {
  const flagged = j.pairs_flagged != null ? j.pairs_flagged : j.pairs
  return {
    id: j.job_id,
    title: `Work check — ${j.pairs_checked != null ? `${j.pairs_checked} pieces looked at` : 'a set of work'}`,
    student: 'Work uploaded by a teacher',
    parts: flagged ? `${flagged} pair${flagged === 1 ? '' : 's'} flagged for a look` : 'No pairs flagged',
    note: 'Similarity is shown split by method — never one blended score, never a verdict.',
    status: j.status === 'disposition_recorded' ? 'Decided by you' : 'Needs a check',
    cls: j.status === 'disposition_recorded' ? 'good' : 'warn',
    acted: j.status === 'disposition_recorded',
  }
}

export async function loadEvidence(dispatch, role) {
  dispatch({ type: 'EVIDENCE_LOADING' })
  try {
    const data = await api.get('/evidence/jobs', { role })
    const list = Array.isArray(data) ? data : []
    dispatch({ type: 'EVIDENCE_LOADED', jobs: list.map(evidenceJobToRow) })
  } catch (e) {
    dispatch({ type: 'EVIDENCE_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

// One pair, scores kept apart by method exactly as the backend
// reports them (text / code / structure / notebook). Never add them
// up: the backend deliberately produces no blended score.
export function evidencePairToRow(p) {
  const scores = []
  if (p.text_similarity != null) scores.push(`Same words ${Math.round(p.text_similarity * 100)}%`)
  if (p.code_similarity != null) scores.push(`Same steps ${Math.round(p.code_similarity * 100)}%`)
  if (p.ast_similarity != null) scores.push(`Same method ${Math.round(p.ast_similarity * 100)}%`)
  if (p.notebook_similarity != null) scores.push(`Same notebook ${Math.round(p.notebook_similarity * 100)}%`)
  return {
    a: p.a || 'One student',
    b: p.b || 'Another student',
    kind: p.kind || 'text',
    scores: scores.join(' · ') || 'No score',
    excerpt: p.matched_excerpt || '',
    priority: p.review_priority === 'high' ? 'Needs a check first' : 'Needs a check',
  }
}

export async function loadEvidenceReport(dispatch, role, jobId) {
  dispatch({ type: 'EVIDENCE_REPORT_LOADING', id: jobId })
  try {
    const data = await api.get(`/evidence/jobs/${encodeURIComponent(jobId)}/report`, { role })
    const pairs = Array.isArray(data && data.pairs) ? data.pairs.map(evidencePairToRow) : []
    dispatch({
      type: 'EVIDENCE_REPORT_LOADED',
      report: {
        id: jobId,
        pairs,
        next: (data && data.suggested_next_step) || 'Hold a short oral check with the student(s) and ask them to explain their work before deciding anything.',
        disclaimer: (data && data.disclaimer) || '',
        disposition: (data && data.disposition) || null,
      },
    })
  } catch (e) {
    dispatch({ type: 'EVIDENCE_ERROR', message: e.message || 'Could not open that check.' })
  }
}

// disposition is free text — the UI only ever sends one of two plain
// words: the teacher suggests a short oral check, or clears it. A
// person decides; the system never decides whether work was copied.
export async function disposeEvidenceLive(dispatch, jobId, decision, role) {
  dispatch({ type: 'EVIDENCE_ACT_START', id: jobId })
  try {
    await api.post(`/evidence/jobs/${encodeURIComponent(jobId)}/disposition`, {
      reviewer: role,
      disposition: decision === 'viva' ? 'viva suggested' : 'no action',
      note: decision === 'viva'
        ? 'Suggested a short oral check — the teacher decides after the talk.'
        : 'Looked at the work and cleared it.',
    }, { role: role.toLowerCase() })
    await loadEvidence(dispatch, role.toLowerCase())
    dispatch({ type: 'EVIDENCE_REPORT_CLOSED' })
  } catch (e) {
    dispatch({ type: 'EVIDENCE_ERROR', message: e.message || 'That call did not go through.' })
  }
}

// Teacher upload: pasted work, one student at a time. student_alias
// is a display alias, not a student id; kind is text / code /
// notebook. Students never upload here — this call is teacher-only.
export async function uploadEvidenceLive(dispatch, alias, kind, content, role) {
  dispatch({ type: 'EVIDENCE_ACT_START', id: null })
  try {
    await api.post('/evidence/jobs', {
      submissions: [{ student_alias: alias, kind, content }],
      created_by: role,
    }, { role: role.toLowerCase() })
    await loadEvidence(dispatch, role.toLowerCase())
  } catch (e) {
    dispatch({ type: 'EVIDENCE_ERROR', message: e.message || 'That upload did not go through.' })
  }
}

// --- Short lessons ---------------------------------------------------
// A cluster: { cluster_id, module, question, topic, students_wrong,
// attempts, wrong, fail_rate, size }. A lesson draft: { id,
// cluster_id, module, question, title, key_points, worked_example,
// check_questions, status, review }.
export function clusterToRow(c) {
  return {
    id: c.cluster_id,
    module: c.module || '',
    title: c.topic ? `${c.topic} — ${c.module || ''}` : (c.question || 'A mix-up'),
    meta: `${c.size || (c.students_wrong || []).length || 0} students got this wrong · ${c.module || ''}`,
    question: c.question || '',
  }
}

export function lessonToRow(l) {
  const approved = l.status === 'APPROVED'
  const rejected = l.status === 'REJECTED'
  return {
    id: l.id,
    title: l.title || 'A 5-minute lesson',
    who: l.module ? `For ${l.module} students` : 'For students who got this wrong',
    body: Array.isArray(l.key_points) && l.key_points[0] ? l.key_points[0] : '',
    status: approved ? 'Sent to students' : rejected ? 'Turned down' : 'Ready',
    cls: approved ? 'good' : rejected ? 'urgent' : 'sky',
    sent: approved || rejected,
  }
}

export async function loadLessons(dispatch, role) {
  dispatch({ type: 'LESSONS_LOADING' })
  try {
    const clusters = await api.get('/misconceptions', { role })
    const lessons = await api.get('/misconceptions/lessons', { role })
    dispatch({
      type: 'LESSONS_LOADED',
      clusters: Array.isArray(clusters && clusters.clusters) ? clusters.clusters.map(clusterToRow) : [],
      lessons: Array.isArray(lessons) ? lessons.map(lessonToRow) : [],
    })
  } catch (e) {
    dispatch({ type: 'LESSONS_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

// Draft a 5-minute lesson for one cluster. No body; the server drafts
// from the question bank and stores it as DRAFT.
export async function draftLessonLive(dispatch, clusterId, role) {
  dispatch({ type: 'LESSONS_ACT_START', id: clusterId })
  try {
    await api.post(`/misconceptions/${encodeURIComponent(clusterId)}/micro-lesson`, undefined, { role })
    await loadLessons(dispatch, role)
  } catch (e) {
    dispatch({ type: 'LESSONS_ERROR', message: e.message || 'That draft did not go through.' })
  }
}

// Approve (send) or turn down a draft. reviewer is the seat name —
// the server requires a name and there is no lookup for it.
export async function reviewLessonLive(dispatch, lessonId, disposition, role) {
  dispatch({ type: 'LESSONS_ACT_START', id: lessonId })
  try {
    await api.patch(`/misconceptions/lessons/${encodeURIComponent(lessonId)}`, {
      reviewer: role,
      disposition,
    }, { role: role.toLowerCase() })
    await loadLessons(dispatch, role.toLowerCase())
  } catch (e) {
    dispatch({ type: 'LESSONS_ERROR', message: e.message || 'That call did not go through.' })
  }
}

// --- Teacher requests -------------------------------------------------
// GET /contracts as teacher/mentor: the list is NOT scoped server-side
// (every contract comes back), so the view keeps the open ones — the
// same open-first rule as the Dean's list. teacher_seat, when the
// server can resolve it, says whose subject a case is.
export async function loadTeacherRequests(dispatch, role) {
  dispatch({ type: 'TREQUESTS_LOADING' })
  try {
    const data = await api.get('/contracts', { role })
    const list = Array.isArray(data) ? data : []
    const rows = list.map(contractToRow).reverse().filter((r) => !r.decided)
    dispatch({ type: 'TREQUESTS_LOADED', requests: rows })
  } catch (e) {
    dispatch({ type: 'TREQUESTS_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

// The teacher's call on one request — same endpoint as the Dean's,
// POST /contracts/{id}/decision { decision, by }.
export async function decideTeacherRequestLive(dispatch, id, decision, role) {
  dispatch({ type: 'TREQUESTS_ACT_START', id })
  try {
    const out = await api.post(
      `/contracts/${encodeURIComponent(id)}/decision`,
      { decision, by: role },
      { role: role.toLowerCase() },
    )
    dispatch({ type: 'TREQUESTS_DECIDED', id, decision, role, server: out || null })
  } catch (e) {
    dispatch({ type: 'TREQUESTS_ERROR', message: e.message || 'That decision did not go through.' })
  }
}
