// ZeroTape console — Jobs, LIVE against the real backend.
// Same pattern as decisions.js: mapping file, calls through the
// src/api.js already on main (VITE_API_BASE, X-ZT-Role header).
//
// Verified 2026-12-02 against docs/api-contract.md + backend/app/main.py
// on main (HEAD 8f592530):
//   GET  /jobs                 the caller's own job envelopes (meets are job-type #1)
//   GET  /jobs/tasks           the caller's own non-spine tasks, with the exact
//                              actions open to this viewer
//   GET  /jobs/oversight      Dean only: every open task + meet job, stuck first
//   POST /jobs/remind         { kind: task|meet, id } — Dean only
//   POST /tasks/{id}/start · /done · /stuck {reason} · /cancel
//   POST /jobs/{id}/done      assignee marks an assignment job done
//   POST /jobs/{id}/problem   { note } — assignee flags a problem
// Every row renders the backend's own plain words: plain_status as
// the chip, next_line / consequence as the line under it. Never invent
// status words from the raw status enum.

import { api } from '../api.js'

const CHIP_CLS = {
  'Needs you': 'warn',
  Waiting: 'warn',
  Done: 'good',
  'Said no': 'urgent',
  Closed: '',
}

// One spine job envelope -> one row the Jobs view renders.
export function spineJobToRow(j) {
  return {
    key: `job:${j.id}`,
    kind: 'job',
    title: j.title || 'A job',
    seat: j.counterpart_name || j.owner_name || '',
    status: j.plain_status || 'Waiting',
    cls: CHIP_CLS[j.plain_status] || '',
    nextLine: j.next_line || '',
    done: ['DONE', 'DECLINED', 'CANCELLED'].includes(j.status),
    jobKind: j.kind,
    id: j.id,
    linkId: j.link_id,
    stuck: j.task_stuck || null,
    ownerKey: j.owner_key || '',
    counterpartKey: j.counterpart_key || '',
  }
}

// One own task -> one row. `actions` is the exact button set for
// this viewer, straight from the backend.
export function taskToRow(t) {
  return {
    key: `task:${t.id}`,
    kind: 'task',
    title: t.title || 'A task',
    seat: t.owner_name || '',
    status: t.plain_status || 'Waiting',
    cls: CHIP_CLS[t.plain_status] || '',
    nextLine: t.consequence || '',
    done: ['Done', 'Cancelled'].includes(t.status),
    group: t.group || 'waiting',
    actions: Array.isArray(t.actions) ? t.actions : [],
    urgent: !!t.urgent,
    urgentReason: t.urgent_reason || '',
    dueWords: t.due_words || '',
    waitingWords: t.waiting_words || '',
    stuck: t.stuck || null,
    id: t.id,
  }
}

// One oversight item (Dean) -> one row. Remind sends `kind` + `id`
// (for a meet, the meet id — not the job id).
export function oversightToRow(item) {
  return {
    key: `over:${item.kind}:${item.id}`,
    kind: 'oversight',
    title: item.title || 'A job',
    seat: item.holder_name || '',
    status: item.status === 'WAITING' || item.status === 'COUNTERED' ? 'Waiting' : item.status,
    cls: item.stuck ? 'urgent' : item.urgent ? 'warn' : '',
    nextLine: item.waiting_words || '',
    done: false,
    canRemind: !!item.can_remind,
    stuck: item.stuck || null,
    remindKind: item.kind,
    id: item.id,
  }
}

// Dean loads oversight (everyone's open work, with Remind) plus their
// own spine jobs. Everyone else loads their own spine jobs + tasks.
export async function loadJobs(dispatch, role) {
  dispatch({ type: 'JOBS_LOADING' })
  try {
    if (role === 'dean') {
      const [over, mine] = await Promise.all([
        api.get('/jobs/oversight', { role }),
        api.get('/jobs', { role }),
      ])
      dispatch({
        type: 'JOBS_LOADED',
        jobs: {
          spine: ((mine && mine.jobs) || []).map(spineJobToRow),
          tasks: [],
          oversight: ((over && over.items) || []).map(oversightToRow),
          identityKey: (mine && mine.identity && mine.identity.key) || '',
        },
      })
    } else {
      const [spine, tasks] = await Promise.all([
        api.get('/jobs', { role }),
        api.get('/jobs/tasks', { role }),
      ])
      dispatch({
        type: 'JOBS_LOADED',
        jobs: {
          spine: ((spine && spine.jobs) || []).map(spineJobToRow),
          tasks: ((tasks && tasks.tasks) || []).map(taskToRow),
          oversight: [],
          identityKey: (spine && spine.identity && spine.identity.key) || '',
        },
      })
    }
  } catch (e) {
    dispatch({ type: 'JOBS_ERROR', message: e.message || 'Could not reach the backend.' })
  }
}

async function reloadAfter(dispatch, role, fn) {
  try {
    await fn()
    await loadJobs(dispatch, role)
  } catch (e) {
    dispatch({ type: 'JOBS_ERROR', message: e.message || 'That did not go through.' })
  }
}

// Dean's Remind on an oversight item.
export function remindJobLive(dispatch, kind, id, role) {
  dispatch({ type: 'JOB_ACT_START', key: `over:${kind}:${id}` })
  return reloadAfter(dispatch, role, () =>
    api.post('/jobs/remind', { kind, id }, { role }))
}

// One of the task buttons the backend opened to this viewer.
export function taskActionLive(dispatch, id, action, reason, role) {
  dispatch({ type: 'JOB_ACT_START', key: `task:${id}` })
  const body = action === 'stuck' ? { reason: reason || 'Flagged from Jobs.' } : undefined
  return reloadAfter(dispatch, role, () =>
    api.post(`/tasks/${encodeURIComponent(id)}/${action}`, body, { role }))
}

// Assignment-job actions on a spine row.
export function spineJobDoneLive(dispatch, id, role) {
  dispatch({ type: 'JOB_ACT_START', key: `job:${id}` })
  return reloadAfter(dispatch, role, () =>
    api.post(`/jobs/${encodeURIComponent(id)}/done`, undefined, { role }))
}

export function spineJobProblemLive(dispatch, id, note, role) {
  dispatch({ type: 'JOB_ACT_START', key: `job:${id}` })
  return reloadAfter(dispatch, role, () =>
    api.post(`/jobs/${encodeURIComponent(id)}/problem`, { note: note || 'Flagged from Jobs.' }, { role }))
}
