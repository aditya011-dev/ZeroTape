// ZeroTape console — the single data layer (store).
// One useReducer between the UI and the backend. Every action below maps
// to a real endpoint in docs/api-contract.md via ENDPOINTS in data.js —
// see the mapping comments there.
//
// Dean Decisions is LIVE (2026-12-02): the list loads from
// GET /contracts and a Dean decision goes through
// POST /contracts/{id}/decision, both via decisions.js + src/api.js.
// Every other action still resolves against the synthetic demo state
// in data.js (in-memory only, nothing persisted, no fetch). Swapping
// another view to real fetch later means the same pattern: a helper in
// its own file + reducer cases here — never the views.
//
// Plain words: no endpoint names, API terms or role codes are rendered
// by the views. The role is passed with every action (the real backend
// takes it as the X-ZT-Role header) but it never appears on screen
// except as the seat name in "Signed in as …".
//
// DEMO-LOCAL actions (no contracted endpoint yet — see README.md):
// decideMeeting, pauseDecision, and all Developer / Auditor system
// actions (health, controls, chaos, brain, incidents, veto, scan,
// trust). They work in-memory here and are marked demo-local in code.
// Policy approve is also demo-local until the contract adds one.

import { useReducer } from 'react'
import {
  STAGES, demoHash, initialState,
  isTeacherSeat, isStudentSeat, isAssistantSeat, isDeveloperSeat, isAuditorView,
} from './data'
import { contractToRow } from './decisions'

function addAudit(state, label, meta) {
  return {
    ...state,
    auditEntries: [...state.auditEntries, { label, meta }],
    auditFresh: true,
  }
}

function activeMeetings(state, role) {
  if (isTeacherSeat(role)) return state.meetings.Teacher
  if (isStudentSeat(role)) return state.meetings.Student
  if (isAssistantSeat(role)) return state.meetings.Assistant
  if (isDeveloperSeat(role)) return state.meetings.Developer
  if (isAuditorView(role)) return []
  return state.meetings.Dean
}

function activeMail(state, role) {
  if (isTeacherSeat(role)) return state.mail.Teacher
  if (isStudentSeat(role)) return state.mail.Student
  if (isAssistantSeat(role)) return state.mail.Assistant
  if (isDeveloperSeat(role)) return state.mail.Developer
  if (isAuditorView(role)) return []
  return state.mail.Dean
}

function mapList(list, id, fn) {
  return list.map((x) => (x.id === id ? fn(x) : x))
}

function reducer(state, action) {
  switch (action.type) {
    case 'AUDIT_FRESH_CLEAR':
      return { ...state, auditFresh: false }

    // Dean Decisions — live link (2026-12-02). The list is replaced
    // only by a successful backend read; a failed read keeps the old
    // list in state but the view shows the error, never demo rows
    // dressed up as live ones.
    case 'DECISIONS_LOADING':
      return { ...state, decisionsStatus: 'loading', decisionsError: '' }

    case 'DECISIONS_LOADED':
      return { ...state, decisionsStatus: 'live', decisionsError: '', contracts: action.contracts }

    case 'DECISIONS_ERROR':
      return { ...state, decisionsStatus: 'error', decisionsError: action.message || 'Could not reach the backend.' }

    case 'DECIDE_START':
      return { ...state, decidingId: action.id }

    case 'DECIDE_FAILED':
      return { ...state, decidingId: null, decisionsError: action.message || 'That decision did not go through.' }

    case 'STAGE_NEXT': {
      if (state.stageIdx >= STAGES.length - 1) return state
      const next = state.stageIdx + 1
      let s = { ...state, stageIdx: next }
      if (next === STAGES.length - 1) {
        s = addAudit(s, '7-day extension finished — 4 days given, as the Mentor suggested', 'Ref 1,205 · just now')
      }
      return s
    }
    case 'STAGE_BACK':
      return state.stageIdx > 0 ? { ...state, stageIdx: state.stageIdx - 1 } : state

    case 'DECIDE_CONTRACT': {
      const { id, decision, role } = action
      const c = state.contracts.find((x) => x.id === id)
      if (!c || c.decided) return state
      const label = decision === 'approve' ? 'Approved' : decision === 'reject' ? 'Rejected' : 'Escalated'
      const cls = decision === 'approve' ? 'good' : decision === 'reject' ? 'urgent' : 'sky'
      // Live answer: trust the server's own shaped contract for the
      // row's words and tag, then mark it decided — the Dean has made
      // the call even when the case now waits on someone else
      // (escalated). Demo rows keep the label mapping above.
      const decidedRow = action.server
        ? { ...contractToRow(action.server), decided: true }
        : { ...c, decided: true, status: label, cls }
      const contracts = state.contracts.map((x) =>
        x.id === id ? decidedRow : x,
      )
      return addAudit({ ...state, contracts, decidingId: null }, `Dean ${label.toLowerCase()} — ${c.title}`, `Ref ${id} · just now`)
    }

    case 'DECIDE_TEACHER_REQUEST': {
      const { id, decision, role } = action
      const c = state.tRequests.find((x) => x.id === id)
      if (!c || c.decided) return state
      const label = decision === 'approve' ? 'Approved' : decision === 'reject' ? 'Rejected' : 'Sent up to the Dean'
      const cls = decision === 'approve' ? 'good' : decision === 'reject' ? 'urgent' : 'sky'
      const tRequests = state.tRequests.map((x) =>
        x.id === id ? { ...x, decided: true, status: label, cls } : x,
      )
      return addAudit({ ...state, tRequests }, `${role} ${label.toLowerCase()} — ${c.title}`, `Ref ${id} · just now`)
    }

    case 'REMIND_JOB': {
      const { index, role } = action
      if (state.reminded[index]) return state
      const reminded = { ...state.reminded, [index]: true }
      return addAudit({ ...state, reminded }, `Dean reminded the ${state.jobs[index][0]} seat`, 'Jobs · just now')
    }

    case 'ADD_MODULE': {
      const { code, name, role } = action
      const courses = [...state.courses, [code, name, `${role} seat`]]
      return addAudit({ ...state, courses }, `Course ${code} ${name} added by ${role}`, 'Courses · just now')
    }

    case 'DECIDE_MEETING': {
      // demo-local: no contracted meetings endpoint yet (see data.js).
      const { id, decision, slot, role } = action
      const seat = isTeacherSeat(role) ? 'Teacher' : isStudentSeat(role) ? 'Student' : isAssistantSeat(role) ? 'Assistant' : isDeveloperSeat(role) ? 'Developer' : 'Dean'
      const list = state.meetings[seat]
      const m = list.find((x) => x.id === id)
      if (!m) return state
      if (decision === 'alt') {
        return { ...state, meetings: { ...state.meetings, [seat]: mapList(list, id, (x) => ({ ...x, altOpen: true })) } }
      }
      if (m.done) return state
      let patch
      let auditLabel
      if (decision === 'yes') {
        patch = { done: true, altOpen: false, status: 'Confirmed', cls: 'good', ...(slot ? { slot } : {}) }
        auditLabel = `${role} said yes to a meeting — ${m.title}`
      } else if (decision === 'no') {
        patch = { done: true, altOpen: false, status: 'Turned down', cls: 'urgent' }
        auditLabel = `${role} turned down a meeting — ${m.title}`
      } else {
        patch = { done: true, altOpen: false, status: 'New time sent', cls: 'sky', slot }
        auditLabel = `${role} sent a new time — ${m.title} · ${slot}`
      }
      const meetings = { ...state.meetings, [seat]: mapList(list, id, (x) => ({ ...x, ...patch })) }
      return addAudit({ ...state, meetings }, auditLabel, 'Meetings · just now')
    }

    case 'NUDGE': {
      if (state.nudged) return state
      return addAudit({ ...state, nudged: true }, `${action.role} nudged about a meeting`, 'Meetings · just now')
    }

    case 'OPEN_MAIL': {
      const { id, role } = action
      const seat = isTeacherSeat(role) ? 'Teacher' : isStudentSeat(role) ? 'Student' : isAssistantSeat(role) ? 'Assistant' : isDeveloperSeat(role) ? 'Developer' : 'Dean'
      const mail = { ...state.mail, [seat]: state.mail[seat].map((t) => (t.id === id ? { ...t, unread: false } : t)) }
      return { ...state, mail, openMailId: id }
    }

    case 'SEND_MAIL': {
      const { to, subject, text, role } = action
      const sentMail = [{ to, subject, text, meta: 'Just now' }, ...state.sentMail]
      return addAudit({ ...state, sentMail }, `${role} sent mail — ${subject}`, 'Mail · just now')
    }

    case 'PAUSE_DECISION': {
      // demo-local: pause-with-direction is not contracted yet (see data.js).
      const { title, direction, who } = action
      const pauses = [{ title, direction, who, status: `Paused — waiting for ${who}` }, ...state.pauses]
      return addAudit({ ...state, pauses }, `Dean paused a decision — ${title} · direction sent to ${who}`, 'Policy · just now')
    }

    case 'CHECK_IN': {
      const { id, role } = action
      const s = state.atRisk.find((x) => x.id === id)
      if (!s || s.done) return state
      const atRisk = state.atRisk.map((x) => (x.id === id ? { ...x, done: true, tag: 'Checked in', cls: 'good' } : x))
      return addAudit({ ...state, atRisk }, `${role} checked in — ${s.name}`, 'At-risk · just now')
    }

    case 'ACT_ON_WORK': {
      // Similarity is never a verdict: only suggest a short oral check
      // or clear it. A person decides.
      const { id, decision, role } = action
      const w = state.checkWork.find((x) => x.id === id)
      if (!w || w.acted) return state
      let patch
      let auditLabel
      if (decision === 'viva') {
        patch = { acted: true, status: 'Check booked — Thu 10 am', cls: 'sky' }
        auditLabel = `${role} suggested a short oral check — ${w.title}`
      } else {
        patch = { acted: true, status: 'Cleared by you', cls: 'good' }
        auditLabel = `${role} cleared work after looking — ${w.title}`
      }
      const checkWork = state.checkWork.map((x) => (x.id === id ? { ...x, ...patch } : x))
      return addAudit({ ...state, checkWork }, auditLabel, 'Check work · just now')
    }

    case 'APPROVE_LESSON': {
      const { id, role } = action
      const l = state.lessons.find((x) => x.id === id)
      if (!l || l.sent) return state
      const lessons = state.lessons.map((x) => (x.id === id ? { ...x, sent: true, status: 'Sent to students', cls: 'good' } : x))
      return addAudit({ ...state, lessons }, `${role} sent a short lesson — ${l.title}`, 'Lessons · just now')
    }

    case 'LAUNCH_COHORT': {
      const { name, course, plan, role } = action
      const cohorts = [{ name, course, plan, status: 'Live' }, ...state.cohorts]
      return addAudit({ ...state, cohorts }, `${role} started a class — ${name}`, 'Classes · just now')
    }

    case 'SUGGEST_RULE': {
      const { text, scope, role } = action
      const suggestedRules = [{ text, scope, status: 'Waiting for the Dean', cls: 'warn' }, ...state.suggestedRules]
      return addAudit({ ...state, suggestedRules }, `${role} suggested a rule — ${text}`, 'Rules · just now')
    }

    case 'FILE_APPEAL': {
      const { title, text } = action
      const appeals = [{ title, text, status: 'With the Dean', cls: 'warn' }, ...state.appeals]
      return addAudit({ ...state, appeals }, `Student sent an appeal — ${title}`, 'Appeal · just now')
    }

    case 'SEND_DIGEST': {
      if (state.digestSent) return state
      return addAudit({ ...state, digestSent: true }, 'Assistant sent the daily digest to the Dean', 'Digest · just now')
    }

    case 'PROPOSE_DECISION': {
      const { title, why } = action
      const proposals = [{ title, why, status: 'With the Dean', cls: 'warn' }, ...state.proposals]
      return addAudit({ ...state, proposals }, `Assistant proposed a decision — ${title} (Dean decides)`, 'Proposals · just now')
    }

    case 'TOGGLE_AGENT': {
      // demo-local: system controls are not contracted yet (see data.js).
      const { name } = action
      const a = state.agentList.find((x) => x.name === name)
      if (!a) return state
      const agentList = state.agentList.map((x) => (x.name === name ? { ...x, on: !x.on } : x))
      return addAudit({ ...state, agentList }, `Developer turned the ${name} agent ${a.on ? 'off' : 'on'}`, 'System · just now')
    }

    case 'SET_SAFE': {
      const { on } = action
      return addAudit({ ...state, safeMode: on }, `Developer turned safe mode ${on ? 'on — reading only' : 'off'}`, 'System · just now')
    }
    case 'SET_PAUSE_ALL': {
      const { on } = action
      return addAudit({ ...state, allPaused: on }, `Developer ${on ? 'paused all decisions' : 'restarted decisions'}`, 'System · just now')
    }
    case 'SET_SHADOW': {
      const { on } = action
      return addAudit({ ...state, shadowMode: on }, `Developer turned shadow mode ${on ? 'on' : 'off'}`, 'System · just now')
    }

    case 'RUN_CHAOS': {
      const { id } = action
      const c = state.chaosChecks.find((x) => x.id === id)
      if (!c || c.done) return state
      const chaosChecks = state.chaosChecks.map((x) => (x.id === id ? { ...x, done: true, result: 'Passed' } : x))
      return addAudit({ ...state, chaosChecks }, `Chaos check passed — ${c.name}`, 'Checks · just now')
    }

    case 'RUN_DEV_FAIR': {
      const { id } = action
      const c = state.devFairChecks.find((x) => x.id === id)
      if (!c || c.done) return state
      const devFairChecks = state.devFairChecks.map((x) => (x.id === id ? { ...x, done: true, result: 'Passed — same answer' } : x))
      return addAudit({ ...state, devFairChecks }, `Fairness check passed — ${c.name}`, 'Checks · just now')
    }

    case 'ACK_INCIDENT': {
      const { id } = action
      const s = state.incidents.find((x) => x.id === id)
      if (!s || s.done) return state
      const incidents = state.incidents.map((x) => (x.id === id ? { ...x, done: true, status: 'Handled', cls: 'good' } : x))
      return addAudit({ ...state, incidents }, `Developer marked an incident handled — ${s.title}`, 'Incidents · just now')
    }

    case 'VETO_DECISION': {
      // demo-local: the Auditor has no X-ZT-Role seat; the veto is a
      // system action on the record, not a signed-in role call.
      const { id, decision } = action
      const v = state.vetoItems.find((x) => x.id === id)
      if (!v || v.acted) return state
      let patch
      let auditLabel
      if (decision === 'veto') {
        patch = { acted: true, status: 'Vetoed — stopped', cls: 'urgent' }
        auditLabel = `Auditor vetoed a decision — ${v.title}`
      } else {
        patch = { acted: true, status: 'Looks fair — left to run', cls: 'good' }
        auditLabel = `Auditor let a decision run — ${v.title}`
      }
      const vetoItems = state.vetoItems.map((x) => (x.id === id ? { ...x, ...patch } : x))
      return addAudit({ ...state, vetoItems }, auditLabel, 'Veto · just now')
    }

    case 'RUN_SCAN': {
      if (state.scanDone) return state
      const s = addAudit({ ...state, scanDone: true }, 'Auditor ran a fairness scan — 128 decisions, 1 pattern flagged', 'Scan · just now')
      return s
    }

    case 'APPROVE_POLICY': {
      // demo-local: Policy & rules has no endpoint in the contracted
      // Dean set, so approving stays demo-local until the contract adds one.
      if (state.policyApproved) return state
      return addAudit({ ...state, policyApproved: true }, 'Dean approved the rule: lab re-sits within 10 working days', 'Policy · just now')
    }

    default:
      return state
  }
}

export function useConsoleStore() {
  const [state, dispatch] = useReducer(reducer, undefined, initialState)
  return [state, dispatch]
}

// Menu counts, exactly as the prototype's updateCounts() — a small light
// cell with just the number inside, hidden at zero, updating live.
// Tones come from the markup (urgent / wait / info / good), not from here.
export function countsFor(state, role) {
  const meetings = activeMeetings(state, role)
  const mail = activeMail(state, role)
  return {
    dec: state.contracts.filter((c) => !c.decided).length,
    atrisk: state.atRisk.filter((s) => !s.done).length,
    check: state.checkWork.filter((w) => !w.acted).length,
    lesson: state.lessons.filter((l) => !l.sent).length,
    treq: state.tRequests.filter((c) => !c.decided).length,
    meet: meetings.filter((m) => m.status === 'Waiting').length,
    jobs: role === 'Dean' ? state.jobs.length : 0,
    jobsVisible: role === 'Dean',
    mail: mail.filter((t) => t.unread).length,
    dl: state.sDeadlines.length,
    sdec: state.sDecisions.filter((d) => !d.final).length,
    inc: state.incidents.filter((s) => !s.done).length,
    veto: state.vetoItems.filter((v) => !v.acted).length,
  }
}

// The Centre — answers from the record, in plain words. Ported from
// the prototype's ZT.centreAsk: keyword matching over the live demo
// state, role-scoped, never inventing an answer it cannot ground.
export function centreAnswer(question, state, role) {
  const t = String(question || '').toLowerCase()
  const ml = activeMail(state, role)
  const mt = activeMeetings(state, role)

  if (isStudentSeat(role)) {
    if (t.includes('deadline') || t.includes('due')) {
      return 'From your record: 3 deadlines are coming — Data Structures assignment Fri 12 Dec, Database Systems lab work Tue 16 Dec, Discrete Mathematics quiz Fri 19 Dec. See them in Deadlines.'
    }
    if (t.includes('appeal')) {
      return 'From your record: you can appeal any decision about you. Say why in plain words in Appeal — a person reads it, and the answer comes here and by mail.'
    }
    if (t.includes('hold') || t.includes('data') || t.includes('about me')) {
      return 'From your record: we hold your name and university email, your requests and appeals, your work when a teacher uploads it, and the decisions about you. The full list is in What we hold.'
    }
    if (t.includes('extension') || t.includes('decision') || t.includes('7-day') || t.includes('extra days') || t.includes('waiting') || t.includes('my request')) {
      return 'From your record: your 7-day extension for Data Structures is at Countered — a Mentor suggested 4 days and the Dean makes the final call. You will hear the answer here and by mail.'
    }
  }

  if (isAssistantSeat(role)) {
    if (t.includes('digest')) {
      return `From the record: today’s digest is ready — 3 requests moved, 2 meetings waiting, 2 new mail for the Dean, and 1 thing needs a person. ${state.digestSent ? 'It has been sent to the Dean.' : 'Send it from Daily digest.'}`
    }
    if (t.includes('propos')) {
      return `From the record: you have ${state.proposals.length} proposals — ${state.proposals.map((p) => `“${p.title}” (${p.status})`).join('; ')}. You set them up; the Dean makes the final call.`
    }
  } else if (isDeveloperSeat(role)) {
    if (t.includes('health') || t.includes('running') || t.includes('system')) {
      return 'From the record: 324 checks passing, all 6 agents online, both referees watching, and the record checks out. One slow check is being watched — see System health.'
    }
    if (t.includes('agent')) {
      const off = state.agentList.filter((a) => !a.on)
      const on = state.agentList.filter((a) => a.on).length
      return `From the record: ${on} of ${state.agentList.length} agents are on${off.length ? ` — off: ${off.map((a) => a.name).join(', ')}` : ''}. Turn one on or off in System controls.`
    }
    if (t.includes('incident')) {
      const open = state.incidents.filter((s) => !s.done)
      return open.length ? `From the record: ${open.length} incident is open — ${open[0].title.toLowerCase()}. See Incidents.` : 'From the record: no open incidents.'
    }
    if (t.includes('brain') || t.includes('report')) {
      return 'From the record: 128 decisions this week, 0 referee blocks, and 9 in 10 matched an earlier similar decision. Next step: nothing urgent — see Brain report.'
    }
    if (t.includes('safe') || t.includes('shadow') || t.includes('pause')) {
      return `From the record: safe mode is ${state.safeMode ? 'on' : 'off'}, decisions are ${state.allPaused ? 'paused' : 'running'}, shadow mode is ${state.shadowMode ? 'on' : 'off'}. Change any of them in System controls.`
    }
  } else if (isAuditorView(role)) {
    if (t.includes('unfair') || t.includes('veto') || (t.includes('check') && t.includes('decision'))) {
      const open = state.vetoItems.filter((v) => !v.acted)
      return `From the record: ${open.length} decisions still need your call — ${open.map((v) => `“${v.title}” (${v.flag})`).join('; ')}. A veto stops a decision for good; you never vote.`
    }
    if (t.includes('trust') || t.includes('score')) {
      const scores = state.trustScores.map((x) => x[1])
      return `From the record: trust scores run from ${Math.min(...scores)} to ${Math.max(...scores)} out of 100. The full list is in Trust scores — a low score means look closer, not a verdict.`
    }
    if (t.includes('scan')) {
      return state.scanDone
        ? 'From the record: the last scan checked 128 decisions and flagged 1 pattern — the TA helpers. It is in Decisions to check.'
        : 'From the record: the scan has not run yet this visit. Run it in Fairness scan — it checks 128 decisions.'
    }
  }

  if (isTeacherSeat(role) && (t.includes('falling behind') || t.includes('at-risk') || t.includes('at risk') || t.includes('need help') || t.includes('struggling'))) {
    const open = state.atRisk.filter((s) => !s.done)
    return `From the record: ${open.length} students need help — ${open.map((s) => `${s.name.split(' — ')[0]} (${s.why})`).join('; ')}. See them in At-risk students.`
  }
  if (isTeacherSeat(role) && ((t.includes('work') && t.includes('check')) || t.includes('similar') || t.includes('viva') || t.includes('oral'))) {
    const left = state.checkWork.filter((w) => !w.acted).length
    return `From the record: ${left} pieces of work still need you in Check work. Similarity is shown by method and is never a verdict — suggest a short oral check and decide after the talk.`
  }
  if (isTeacherSeat(role) && (t.includes('lesson') || t.includes('wrong') || t.includes('misconception'))) {
    const left = state.lessons.filter((l) => !l.sent).length
    return `From the record: ${left} short lessons are ready — recursion (14 students) and joins (9 students). Approve one in Short lessons to send it.`
  }
  if (t.includes('1,205') || t.includes('extension') || t.includes('7-day') || t.includes('extra days') || t.includes('case') || t.includes('waiting')) {
    return isTeacherSeat(role)
      ? 'From the record: the 7-day extension for Data Structures is at Countered — a Mentor suggested 4 days. Your call is waiting in Requests.'
      : `From the record: the 7-day extension for Data Structures is at ${STAGES[state.stageIdx]}. Three requests are open and one is waiting on you — the similarity flag, which needs a teacher to do a short oral check first.`
  }
  if (t.includes('job') || t.includes('remind')) {
    const w = state.jobs.filter((j) => j[2] === 'Waiting').length
    return isTeacherSeat(role)
      ? 'From the record: your job is “Check 4 pieces of student work” — see My jobs.'
      : `From the record: ${w} seat jobs are waiting. As Dean you can nudge any of them from the Jobs tab with Remind.`
  }
  if (t.includes('audit') || t.includes('verify') || t.includes('hash') || t.includes('record')) {
    return `From the record: the decision record holds ${state.auditEntries.length} entries, each linked to the one before it — run the check yourself in Record check.`
  }
  if (t.includes('meet')) {
    const waiting = mt.filter((m) => m.status === 'Waiting')
    return waiting.length
      ? `From the record: ${waiting.length} people are waiting to meet you — ${waiting.map((m) => `${m.who} (${m.slot})`).join(', ')}. Say yes, no, or pick another time in Meetings.`
      : 'From the record: nobody is waiting to meet you right now.'
  }
  if (t.includes('mail') || t.includes('inbox') || t.includes('message')) {
    const unread = ml.filter((x) => x.unread)
    return `From the record: ${unread.length} new mail waiting — ${unread.map((x) => `“${x.subject}” from the ${x.from}`).join(', ') || 'none'}. Read and reply in Mail.`
  }
  if (t.includes('course') || t.includes('subject') || t.includes('module') || t.includes('class')) {
    return `From the record: ${state.courses.length} courses are live — ${state.courses.map((c) => c[0]).join(', ')}. A code can’t be changed once it’s created.${isTeacherSeat(role) ? ' Start a new group in Start a class.' : ''}`
  }
  if (isTeacherSeat(role)) {
    return `From the record: 3 students need help, ${state.checkWork.filter((w) => !w.acted).length} pieces of work need a check, and 3 requests are waiting. Ask me who needs help, what work needs checking, or about a lesson.`
  }
  if (isAssistantSeat(role)) {
    return `From the record: today’s digest is ${state.digestSent ? 'sent' : 'ready to send'}, you have ${state.proposals.length} proposals with the Dean, and ${ml.filter((x) => x.unread).length} new mail. Ask me about the digest or your proposals.`
  }
  if (isDeveloperSeat(role)) {
    return 'From the record: the system is healthy — 324 checks passing, all agents online, 1 incident open. Ask me about health, agents, incidents or the brain report.'
  }
  if (isAuditorView(role)) {
    return `From the record: ${state.vetoItems.filter((v) => !v.acted).length} decisions need your fairness call and trust scores are in Trust scores. Ask me what looks unfair or about the scan.`
  }
  return 'From the record: 3 requests are open, 1 is waiting on you, and 12 were decided this week. Ask me about a request, jobs, courses or the record and I will answer from the record.'
}

// The record, hash-chained for display: each entry links to the one
// before it. Uses demoHash (toy hash, NOT real SHA-256 — see data.js).
export function auditChain(auditEntries) {
  let prev = '0'.repeat(64)
  return auditEntries.map((en, i) => {
    const h = demoHash(prev + en.label)
    const row = { ...en, index: i + 1, first: i === 0, hash: h }
    prev = h
    return row
  })
}
