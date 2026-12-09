// ZeroTape console — Student seat, LIVE against the real backend.
// Same pattern as decisions.js: one mapping file, calls go through
// the src/api.js already on main.
//
// Verified 2026-12-02 against docs/api-contract.md + backend/app/main.py
// on main (HEAD 8f592530):
//   GET  /briefing — the identity key for a student caller is
//         "student:<id>"; that is the only honest source of the
//         student's own id in this console (the seat picker is demo
//         and stores no id). The id is saved with setStudentId so
//         src/api.js sends X-ZT-Student-Id on every later call.
//   GET  /deadlines?student_id=     the student's own deadlines only
//   GET  /students/{sid}/transparency — what is held, used, never
//         used, load, deadlines, actions, receipts, appeals, notes,
//         opt-out. Student = own record only.
//   GET  /contracts — the list is NOT scoped server-side, so the view
//         filters client-side to contracts whose params.student is
//         the student's own id. The backend shapes contracts with a
//         `plain` block for non-developer roles (see decisions.js).
//   POST /contracts/{id}/appeal {by, reason} — student, teacher,
//         mentor, dean. Only COMMITTED / REJECTED / ESCALATED cases
//         can be appealed. Mentioned in the contract's truth-fix
//         notes only (no table row).
// NOT contracted / not shown: GET /appeals is staff-only, so the
// student's appeals list comes from transparency.appeals instead.
// The transparency contact_rule says "email and text message" — that
// contradicts the email-only rule, so it is never rendered verbatim.

import { api, setStudentId } from '../api.js'
import { contractToRow } from './decisions'
import { deadlineToRow, dueWords } from './departments'

// Deadlines the student sees: what + course + short date words.
export function studentDeadlineToRow(d) {
  return {
    what: d.title || 'A deadline',
    course: d.module || '',
    when: dueWords(d.due),
    cls: 'sky',
    note: '',
  }
}

// Holdings rows: [title, meta] pairs, exactly what the view renders.
export function transparencyToHoldings(t) {
  const rows = []
  const held = Array.isArray(t.data_held) ? t.data_held : []
  const used = Array.isArray(t.data_used_for_you) ? t.data_used_for_you : []
  const never = Array.isArray(t.never_used) ? t.never_used : []
  if (held.length) rows.push(['What is kept on you', held.join(' · ')])
  if (used.length) rows.push(['What it is used for', used.join(' · ')])
  if (never.length) rows.push(['Never used', never.join(' · ')])
  if (t.load && t.load.explain) rows.push(['Your workload, in plain words', t.load.explain])
  if (t.notes_words) rows.push(['Notes on your record', t.notes_words])
  if (t.opt_out) {
    rows.push(['Counting in checks', t.opt_out.analytics_opt_out
      ? 'You asked not to be counted in non-essential checks — your deadlines, receipts and appeals still work.'
      : 'You are counted in the usual checks. You can ask not to be counted — your own deadlines, receipts and appeals stay available.'])
  }
  if (!rows.length) rows.push(['Your record', 'Nothing is held on you that you cannot see here.'])
  return rows
}

export async function loadStudent(dispatch) {
  dispatch({ type: 'STUDENT_LOADING' })
  try {
    // Identity first: the briefing knows who the caller is.
    const briefing = await api.get('/briefing', { role: 'student' })
    const key = (briefing && briefing.identity && briefing.identity.key) || ''
    const sid = key.startsWith('student:') ? key.slice('student:'.length) : ''
    if (!sid) throw new Error('The backend did not say who you are — sign in again and retry.')
    setStudentId(sid)
    const name = (briefing.identity && briefing.identity.name) || 'Student'

    const [deadlines, transparency, contracts] = await Promise.all([
      api.get(`/deadlines?student_id=${encodeURIComponent(sid)}`, { role: 'student' }),
      api.get(`/students/${encodeURIComponent(sid)}/transparency`, { role: 'student' }),
      api.get('/contracts', { role: 'student' }),
    ])

    const dl = Array.isArray(deadlines) ? deadlines.map(deadlineToRow).map(studentDeadlineToRow) : []
    const mine = Array.isArray(contracts)
      ? contracts
        .filter((c) => c.params && c.params.student === sid)
        .map(contractToRow)
        .reverse()
      : []
    const appeals = Array.isArray(transparency && transparency.appeals)
      ? transparency.appeals.map((a) => ({
        title: `Appeal on Ref ${a.contract_id || ''}`,
        text: a.reasoning || '',
        status: a.outcome === 'overturned' ? 'Overturned — the decision was changed' : 'Upheld — the decision stands',
        cls: a.outcome === 'overturned' ? 'good' : 'sky',
      }))
      : []
    dispatch({
      type: 'STUDENT_LOADED',
      student: {
        studentId: sid,
        studentName: name,
        deadlines: dl,
        decisions: mine,
        holdings: transparencyToHoldings(transparency || {}),
        appeals,
      },
    })
  } catch (e) {
    dispatch({ type: 'STUDENT_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

// File an appeal on one of the student's own decided cases. by is
// the student's name from the briefing identity. The server answers
// with a courtroom review (upheld / overturned) — render its
// reasoning, never guess the outcome.
export async function fileAppealLive(dispatch, contractId, reason, by, sid) {
  dispatch({ type: 'STUDENT_ACT_START', id: contractId })
  try {
    const out = await api.post(`/contracts/${encodeURIComponent(contractId)}/appeal`, {
      by,
      reason,
    }, { role: 'student' })
    const review = (out && out.courtroom_review) || {}
    const outcome = review.outcome || (out && out.status) || ''
    const appeal = {
      title: `Appeal on Ref ${contractId}`,
      text: reason,
      status: outcome === 'overturned'
        ? 'Overturned — the decision was changed'
        : outcome === 'upheld'
          ? 'Upheld — the decision stands'
          : 'With the Dean',
      cls: outcome === 'overturned' ? 'good' : 'warn',
      reasoning: review.reasoning || '',
    }
    dispatch({ type: 'STUDENT_APPEAL_FILED', appeal })
  } catch (e) {
    dispatch({ type: 'STUDENT_ERROR', message: e.message || 'That appeal did not go through.' })
  }
}
