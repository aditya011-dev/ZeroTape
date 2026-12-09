// ZeroTape console — shared shell + all six seats.
// Drop-in replacement for console-login-react/components/Console.jsx:
// same props ({ role, onSignOut }), same import of './Console.css'
// (this folder's stylesheet, ported from the prototype).
//
// Role isolation: the seat is fixed at sign-in. A signed-in seat sees
// ONLY its own console — the sidebar shows only that seat's sections,
// there is no seat switcher inside the console, and changing seat means
// signing out and signing in again. Mentor = Teacher: one console for
// both seats. The Red-Team Auditor is not a seat at all — it opens from
// the separate "Open the Auditor veto view" link on the sign-in step
// (see AuditorLink.jsx), never from a seat radio.
//
// Plain words in the UI. The store (store.js) is the single data layer:
// every action maps to a real docs/api-contract.md endpoint in code
// only (data.js ENDPOINTS). The console is live against the backend
// (2026-12-02, all-live wiring): decisions, meetings, jobs, mail,
// briefing, Ask, courses, departments, policy versions, at-risk,
// evidence, lessons, teacher requests, rule suggestions, the whole
// Student seat, Assistant proposals, and the Developer + Auditor
// system views — each in its own mapping file next to this one. The
// views that stay demo (pause-with-direction, Policy approve, the
// Auditor veto, Start a class, "Send the digest") are marked
// demo-local in code + README; they work in-memory and never call
// the backend.

import React, { useCallback, useEffect, useRef, useState } from 'react'
import './Console.css'
import { setStoredRole } from '../api'
import { loadDecisions, decideContractLive, triggerTestCase } from './decisions'
import { loadBriefing } from './briefing'
import { loadMeets } from './meets'
import { loadJobs } from './jobs'
import { loadMail, MAIL_LIVE_ROLES } from './mail'
import { loadModules, addModuleLive } from './modules'
import { loadDepartments, loadDeadlines } from './departments'
import { loadPolicyVersions, proposeRuleLive } from './rules'
import {
  loadAtRisk, checkInLive, loadEvidence, disposeEvidenceLive,
  loadLessons, reviewLessonLive, loadTeacherRequests, decideTeacherRequestLive,
} from './learning'
import { loadStudent, fileAppealLive } from './student'
import { loadProposals, proposeDecisionLive } from './propose'
import {
  loadHealth, toggleAgentLive, setPauseLive, setSafeModeLive, toggleShadowLive,
  loadShadowReport, loadChaosLast, runChaosLive, loadShieldCases, runShieldLive,
  loadBrainLast, runBrainLive, loadBrainLab, recordShadowLive,
  loadIncidents, resolveIncidentLive, loadWatchers, updateWatchersLive, runWatchersLive,
} from './developer'
import { loadTrust, loadAuditorShield, runAuditorShield } from './auditor'
import {
  HOME, NAV_GROUP, NAV_GROUP_ORDER, menuOrderFor, bottomBarFor,
  isTeacherSeat, isStudentSeat, isAssistantSeat, isDeveloperSeat, isAuditorView,
} from './data'
import { useConsoleStore, countsFor } from './store'
import { CountCell } from './components/shared'
import { HomeSection, JobsSection, MeetingsSection, MailSection, RecordSection } from './components/SharedSections'
import { DecisionsSection, DeptSection, PolicySection } from './components/DeanSections'
import {
  AtRiskSection, CheckWorkSection, LessonsSection, CohortSection,
  TeacherRequestsSection, SuggestSection, TeacherCoursesSection,
} from './components/TeacherSections'
import {
  DeadlinesSection, StudentDecisionsSection, HoldingsSection, AppealSection,
} from './components/StudentSections'
import { DigestSection, ProposeSection, AssistantCoursesSection } from './components/AssistantSections'
import {
  HealthSection, ControlsSection, ChecksSection, BrainSection,
  IncidentsSection, LiveSection,
} from './components/DeveloperSections'
import { VetoSection, ScanSection, TrustSection } from './components/AuditorSections'

// Every menu row in the prototype, with its tone and its count.
// roles: which seats see it. The Auditor sees no meetings, jobs or
// mail of its own. Count tones: urgent = light pink, wait = light
// amber, info = light blue, good = light green (the default).
const NAV_ITEMS = [
  { tab: 'home', label: 'Overview', roles: 'all' },
  { tab: 'decisions', label: 'Decisions', roles: ['Dean'], tone: 'wait', count: 'dec' },
  { tab: 'atrisk', label: 'At-risk students', roles: ['Teacher', 'Mentor'], tone: 'urgent', count: 'atrisk' },
  { tab: 'checkwork', label: 'Check work', roles: ['Teacher', 'Mentor'], tone: 'wait', count: 'check' },
  { tab: 'lessons', label: 'Short lessons', roles: ['Teacher', 'Mentor'], tone: 'good', count: 'lesson' },
  { tab: 'cohort', label: 'Start a class', roles: ['Teacher', 'Mentor'] },
  { tab: 'trequests', label: 'Requests', roles: ['Teacher', 'Mentor'], tone: 'wait', count: 'treq' },
  { tab: 'tsuggest', label: 'Suggest a rule', roles: ['Teacher', 'Mentor'] },
  { tab: 'meetings', label: 'Meetings', roles: 'all', tone: 'wait', count: 'meet' },
  { tab: 'jobs', label: 'Jobs', roles: 'all', tone: 'info', count: 'jobs' },
  { tab: 'mail', label: 'Mail', roles: 'all', tone: 'info', count: 'mail' },
  { tab: 'tcourses', label: 'Courses', roles: ['Teacher', 'Mentor'] },
  { tab: 'dept', label: 'Department setup', roles: ['Dean'] },
  { tab: 'policy', label: 'Policy & rules', roles: ['Dean'] },
  { tab: 'audit', label: 'Record check', roles: 'all' },
  { tab: 'sdeadlines', label: 'Deadlines', roles: ['Student'], tone: 'wait', count: 'dl' },
  { tab: 'sdecisions', label: 'Decisions about you', roles: ['Student'], tone: 'info', count: 'sdec' },
  { tab: 'sdata', label: 'What we hold', roles: ['Student'] },
  { tab: 'sappeal', label: 'Appeal', roles: ['Student'] },
  { tab: 'adigest', label: 'Daily digest', roles: ['Assistant'] },
  { tab: 'apropose', label: 'Propose a decision', roles: ['Assistant'] },
  { tab: 'acourses', label: 'Courses', roles: ['Assistant'] },
  { tab: 'dhealth', label: 'System health', roles: ['Developer'] },
  { tab: 'dcontrols', label: 'System controls', roles: ['Developer'] },
  { tab: 'dchecks', label: 'Checks', roles: ['Developer'] },
  { tab: 'dbrain', label: 'Brain report', roles: ['Developer'] },
  { tab: 'dincidents', label: 'Incidents', roles: ['Developer'], tone: 'urgent', count: 'inc' },
  { tab: 'dlive', label: 'Live view', roles: ['Developer'] },
  { tab: 'aveto', label: 'Decisions to check', roles: ['Auditor'], tone: 'urgent', count: 'veto' },
  { tab: 'ascan', label: 'Fairness scan', roles: ['Auditor'] },
  { tab: 'atrust', label: 'Trust scores', roles: ['Auditor'] },
]

function visibleFor(item, role) {
  if (item.roles === 'all') {
    // The Auditor is a veto view, not a seat: no meetings, jobs or mail.
    if (isAuditorView(role) && ['meetings', 'jobs', 'mail'].includes(item.tab)) return false
    return true
  }
  return item.roles.includes(role)
}

// Same ordering as the prototype: group first, then most-used first
// within the group. Group labels were removed in the prototype — the
// list is one plain list, only the order still follows the groups.
function orderedMenu(role) {
  const rank = {}
  menuOrderFor(role).forEach((k, i) => { rank[k] = i })
  return NAV_ITEMS
    .filter((item) => visibleFor(item, role))
    .sort((a, b) => {
      const ga = NAV_GROUP[a.tab] || 'work'
      const gb = NAV_GROUP[b.tab] || 'work'
      const gi = NAV_GROUP_ORDER.indexOf(ga)
      const gj = NAV_GROUP_ORDER.indexOf(gb)
      if (gi !== gj) return gi - gj
      return (rank[a.tab] ?? 999) - (rank[b.tab] ?? 999)
    })
}

function sectionFor(tab, props) {
  switch (tab) {
    case 'home': return <HomeSection {...props} />
    case 'decisions': return <DecisionsSection {...props} />
    case 'atrisk': return <AtRiskSection {...props} />
    case 'checkwork': return <CheckWorkSection {...props} />
    case 'lessons': return <LessonsSection {...props} />
    case 'cohort': return <CohortSection {...props} />
    case 'trequests': return <TeacherRequestsSection {...props} />
    case 'tsuggest': return <SuggestSection {...props} />
    case 'meetings': return <MeetingsSection {...props} />
    case 'jobs': return <JobsSection {...props} />
    case 'mail': return <MailSection {...props} />
    case 'tcourses': return <TeacherCoursesSection {...props} />
    case 'dept': return <DeptSection {...props} />
    case 'policy': return <PolicySection {...props} />
    case 'audit': return <RecordSection {...props} />
    case 'sdeadlines': return <DeadlinesSection {...props} />
    case 'sdecisions': return <StudentDecisionsSection {...props} />
    case 'sdata': return <HoldingsSection {...props} />
    case 'sappeal': return <AppealSection {...props} />
    case 'adigest': return <DigestSection {...props} />
    case 'apropose': return <ProposeSection {...props} />
    case 'acourses': return <AssistantCoursesSection {...props} />
    case 'dhealth': return <HealthSection {...props} />
    case 'dcontrols': return <ControlsSection {...props} />
    case 'dchecks': return <ChecksSection {...props} />
    case 'dbrain': return <BrainSection {...props} />
    case 'dincidents': return <IncidentsSection {...props} />
    case 'dlive': return <LiveSection {...props} />
    case 'aveto': return <VetoSection {...props} />
    case 'ascan': return <ScanSection {...props} />
    case 'atrust': return <TrustSection {...props} />
    default: return <HomeSection {...props} />
  }
}

function ConsoleView({ role, onSignOut }) {
  const [state, baseDispatch] = useConsoleStore()
  const [tab, setTab] = useState('home')
  const [menuClosed, setMenuClosed] = useState(false)
  const [menuClosing, setMenuClosing] = useState(false)
  const closeTimer = useRef(null)

  // Live actions (2026-12-02, all-live wiring). A tap goes to the
  // real backend while its area is live; otherwise it goes straight
  // to the demo reducer, exactly as before. The Dean's decision tap
  // (DECIDE_CONTRACT) is routed the same way, above.
  const stateRef = useRef(state)
  stateRef.current = state
  const dispatch = useCallback((action) => {
    const s = stateRef.current
    if (action.type === 'DECIDE_CONTRACT' && s.decisionsStatus === 'live') {
      decideContractLive(baseDispatch, action.id, action.decision, 'dean')
      return
    }
    if (action.type === 'DECIDE_TEACHER_REQUEST' && s.teacherRequestsLive.status === 'live') {
      decideTeacherRequestLive(baseDispatch, action.id, action.decision, action.role)
      return
    }
    if (action.type === 'CHECK_IN' && s.atRiskLive.status === 'live') {
      const student = s.atRiskLive.students.find((x) => x.id === action.id)
      checkInLive(baseDispatch, action.id, student ? student.name : 'a student', action.role)
      return
    }
    if (action.type === 'ACT_ON_WORK' && s.evidenceLive.status === 'live') {
      disposeEvidenceLive(baseDispatch, action.id, action.decision, action.role)
      return
    }
    if (action.type === 'APPROVE_LESSON' && s.lessonsLive.status === 'live') {
      reviewLessonLive(baseDispatch, action.id, 'approved', action.role)
      return
    }
    if (action.type === 'REJECT_LESSON' && s.lessonsLive.status === 'live') {
      reviewLessonLive(baseDispatch, action.id, 'rejected', action.role)
      return
    }
    if (action.type === 'ADD_MODULE' && s.modulesLive.status === 'live' && ['Dean', 'Teacher', 'Mentor'].includes(action.role)) {
      addModuleLive(baseDispatch, action.code, action.name, action.role.toLowerCase())
      return
    }
    if (action.type === 'SUGGEST_RULE' && isTeacherSeat(action.role)) {
      proposeRuleLive(baseDispatch, action.text, action.scope === 'My classes only' ? 'own' : 'department', action.module || '', action.role)
      return
    }
    if (action.type === 'FILE_APPEAL' && s.studentLive.status === 'live') {
      fileAppealLive(baseDispatch, action.id, action.text, s.studentLive.studentName, s.studentLive.studentId)
      return
    }
    if (action.type === 'PROPOSE_DECISION' && s.proposeLive.status === 'live') {
      proposeDecisionLive(baseDispatch, action, 'assistant')
      return
    }
    if (action.type === 'TOGGLE_AGENT' && s.devLive.health.status === 'live' && action.on !== undefined) {
      toggleAgentLive(baseDispatch, action.name, action.on)
      return
    }
    if (action.type === 'SET_SAFE' && s.devLive.health.status === 'live') {
      setSafeModeLive(baseDispatch, action.on)
      return
    }
    if (action.type === 'SET_PAUSE_ALL' && s.devLive.health.status === 'live') {
      setPauseLive(baseDispatch, action.on)
      return
    }
    if (action.type === 'TOGGLE_SHADOW_AGENT' && s.devLive.health.status === 'live') {
      toggleShadowLive(baseDispatch, action.name, action.on)
      return
    }
    if (action.type === 'RUN_CHAOS' && s.devLive.chaos.status === 'live') {
      runChaosLive(baseDispatch)
      return
    }
    if (action.type === 'RUN_DEV_FAIR' && s.devLive.shield.status === 'live') {
      runShieldLive(baseDispatch)
      return
    }
    if (action.type === 'RUN_BRAIN' && s.devLive.brain.status === 'live') {
      runBrainLive(baseDispatch)
      return
    }
    if (action.type === 'RECORD_SHADOW' && s.devLive.lab.status === 'live') {
      recordShadowLive(baseDispatch)
      return
    }
    if (action.type === 'ACK_INCIDENT' && s.devLive.incidents.status === 'live') {
      resolveIncidentLive(baseDispatch, action.id)
      return
    }
    if (action.type === 'UPDATE_WATCHERS' && s.devLive.watchers.status === 'live') {
      updateWatchersLive(baseDispatch, action.patch)
      return
    }
    if (action.type === 'RUN_WATCHERS' && s.devLive.watchers.status === 'live') {
      runWatchersLive(baseDispatch)
      return
    }
    if (action.type === 'RUN_SCAN' && s.auditorLive.shield.status === 'live') {
      runAuditorShield(baseDispatch)
      return
    }
    baseDispatch(action)
  }, [baseDispatch])

  // On sign-in: remember the seat for src/api.js (it reads the stored
  // role for every call), and load the live areas for this seat. The
  // Auditor has no seat, so nothing is stored for it — its trust
  // scores and fairness scan run with the developer header instead
  // (see auditor.js), and its veto view stays demo.
  //   Dean: decisions + briefing + meets + jobs + mail + modules +
  //         departments + deadlines + policy versions
  //   Teacher / Mentor: briefing + meets + jobs + modules + at-risk
  //         + evidence + lessons + requests
  //   Student: briefing + meets + jobs + the student record
  //         (deadlines, decisions, holdings, appeals)
  //   Assistant: briefing + meets + jobs + mail + modules + at-risk
  //         (student picker for proposals) + own proposals
  //   Developer: briefing + meets + jobs + mail + health + shadow +
  //         chaos + shield + brain + lab + incidents + watchers
  //   Auditor: trust scores + fairness scan cases
  useEffect(() => {
    if (isAuditorView(role)) {
      loadTrust(baseDispatch)
      loadAuditorShield(baseDispatch)
      return
    }
    const r = role.toLowerCase()
    setStoredRole(r)
    loadBriefing(baseDispatch, r, null, [])
    loadMeets(baseDispatch, r)
    loadJobs(baseDispatch, r)
    if (MAIL_LIVE_ROLES.includes(r)) loadMail(baseDispatch, r)
    if (role === 'Dean') {
      loadDecisions(baseDispatch, 'dean')
      loadModules(baseDispatch, r)
      loadDepartments(baseDispatch, r)
      loadDeadlines(baseDispatch, r)
      loadPolicyVersions(baseDispatch, r)
    }
    if (isTeacherSeat(role)) {
      loadModules(baseDispatch, r)
      loadAtRisk(baseDispatch, r)
      loadEvidence(baseDispatch, r)
      loadLessons(baseDispatch, r)
      loadTeacherRequests(baseDispatch, r)
    }
    if (isStudentSeat(role)) loadStudent(baseDispatch)
    if (isAssistantSeat(role)) {
      loadModules(baseDispatch, r)
      loadAtRisk(baseDispatch, r)
      loadProposals(baseDispatch, r)
    }
    if (isDeveloperSeat(role)) {
      loadHealth(baseDispatch)
      loadShadowReport(baseDispatch)
      loadChaosLast(baseDispatch)
      loadShieldCases(baseDispatch)
      loadBrainLast(baseDispatch)
      loadBrainLab(baseDispatch)
      loadIncidents(baseDispatch)
      loadWatchers(baseDispatch)
    }
  }, [role, baseDispatch])

  // The newest record entry highlights once, then clears — same as the
  // prototype (it reset its flag inside renderAudit).
  useEffect(() => {
    if (!state.auditFresh) return undefined
    const t = window.setTimeout(() => dispatch({ type: 'AUDIT_FRESH_CLEAR' }), 600)
    return () => window.clearTimeout(t)
  }, [state.auditFresh])

  useEffect(() => () => { if (closeTimer.current) window.clearTimeout(closeTimer.current) }, [])

  // Closing removes the sidebar from the layout entirely — no tall
  // empty strip — so the main content takes the full width, and an
  // "Open menu" button shows at the top of the content. Opening from
  // either button brings the sidebar back. Reduced motion skips the
  // slide-out and closes at once.
  function setMenu(closed) {
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (closed && !reduce && !menuClosed) {
      setMenuClosing(true)
      if (closeTimer.current) window.clearTimeout(closeTimer.current)
      closeTimer.current = window.setTimeout(() => {
        closeTimer.current = null
        setMenuClosing(false)
        setMenuClosed(true)
      }, 180)
    } else {
      if (closeTimer.current) { window.clearTimeout(closeTimer.current); closeTimer.current = null }
      setMenuClosing(false)
      setMenuClosed(closed)
    }
  }

  function goTab(name) {
    setTab(name)
    window.scrollTo(0, 0)
  }

  const counts = countsFor(state, role)
  const menu = orderedMenu(role)
  const home = HOME[role] || HOME.Dean
  const hello = home.hello
  const helloSub = isAuditorView(role)
    ? 'Veto view — no sign-in seat. Here’s what needs a fairness look.'
    : `Signed in as ${role}. Here’s what needs you today.`
  const sideClass = [
    'shell-side', 'glass',
    menuClosed ? 'closed' : '',
    menuClosing ? 'closing' : '',
    isTeacherSeat(role) ? 'teacher' : '',
    role === 'Dean' ? 'dean' : '',
    isStudentSeat(role) ? 'student' : '',
  ].filter(Boolean).join(' ')
  const barItems = bottomBarFor(role)

  return (
    <div className="console">
      <div className="console-in">
        <div className={menuClosed ? 'shell menu-closed' : 'shell'}>
          <aside className={sideClass} aria-label={`${role} console`}>
            <div className="side-head">
              <div className="shell-identity" aria-label={`Signed in as ${role}`}>
                <i aria-hidden="true" />
                <div className="who">
                  <b>{role}</b>
                  <span>{isAuditorView(role) ? 'Veto view — no sign-in seat' : `Signed in as ${role}`}</span>
                </div>
              </div>
              <button
                type="button" className="menu-toggle" aria-expanded={!menuClosed}
                aria-controls="cNav" aria-label={menuClosed ? 'Open menu' : 'Close menu'}
                title={menuClosed ? 'Open menu' : 'Close menu'}
                onClick={() => setMenu(!menuClosed)}
              >
                <span className="mt-arrow" aria-hidden="true">{menuClosed ? '›' : '‹'}</span>
                <span className="mt-label">{menuClosed ? 'Open menu' : 'Close menu'}</span>
              </button>
            </div>
            <nav className="shell-nav" aria-label={`${role} console sections`}>
              {menu.map((item) => {
                const value = item.count ? counts[item.count] : 0
                // Jobs shows a count for the Dean only; other seats hide it.
                const showCount = item.count && (item.tab !== 'jobs' || counts.jobsVisible)
                return (
                  <button
                    type="button" key={item.tab}
                    className={tab === item.tab ? 'c-tab sel' : 'c-tab'}
                    onClick={() => goTab(item.tab)}
                  >
                    {item.tab === 'jobs' && role !== 'Dean' ? 'My jobs' : item.label}
                    {showCount ? <CountCell value={value} tone={item.tone} /> : null}
                  </button>
                )
              })}
            </nav>
            <p className="shell-note">You see only your own seat’s work — nothing from the other seats.</p>
          </aside>

          <div className="shell-main">
            <div className="c-top">
              <button
                type="button" className="menu-open-btn" aria-expanded={!menuClosed}
                aria-controls="cNav" aria-label="Open menu" title="Open menu"
                onClick={() => setMenu(false)}
              >
                <span className="mt-arrow" aria-hidden="true">›</span>
                <span>Open menu</span>
              </button>
              <span className="role-pill"><i aria-hidden="true" /><span>{role}</span></span>
              <button className="c-signout" type="button" onClick={onSignOut}>Sign out</button>
            </div>
            <p className="kicker" style={{ marginTop: 14 }}>ZeroTape console</p>
            <h1>{hello}</h1>
            <p className="sub" style={{ marginBottom: 0 }}>{helloSub}</p>
            <div key={tab} className="tab-in">
              {sectionFor(tab, {
                state, dispatch, role, goTab,
                reloadDecisions: () => loadDecisions(baseDispatch, 'dean'),
                makeTestCase: () => triggerTestCase(baseDispatch, 'dean'),
              })}
            </div>
          </div>
        </div>
      </div>
      <nav className="bottom-bar" aria-label="Quick sections">
        {barItems.map(([key, label]) => (
          <button
            type="button" key={key}
            className={tab === key ? 'sel' : ''}
            aria-current={tab === key ? 'page' : undefined}
            onClick={() => goTab(key)}
          >
            {label}
            {key === 'mail' && counts.mail > 0 && <span className="bb-dot" />}
          </button>
        ))}
      </nav>
    </div>
  )
}

// A fresh sign-in always starts with a fresh console: remounting on
// role change resets the tab, the menu, the demo state and the open
// mail — no seat ever inherits another seat's work.
export default function Console({ role, onSignOut }) {
  return <ConsoleView key={role} role={role} onSignOut={onSignOut} />
}
