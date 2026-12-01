// ZeroTape console login — synthetic demo data only.
// Ported from the exported prototype zerotape-console-prototype.html.
// In-memory only, nothing persisted, no backend, no API endpoints.
// Mentor = Teacher: identical home / access (see Mentor entry below).
// Evidence is teacher-upload only; similarity is never a verdict.

export const ROLES = ['Dean', 'Teacher', 'Mentor', 'Student', 'Assistant', 'Developer']

export const SEATS = [
  { role: 'Dean', hint: 'Full oversight' },
  { role: 'Teacher', hint: 'Classes & evidence' },
  { role: 'Mentor', hint: 'Same access as Teacher' },
  { role: 'Student', hint: 'Your cases only' },
  { role: 'Assistant', hint: 'Dean’s office' },
  { role: 'Developer', hint: 'System & telemetry' },
]

export const STAGES = ['Proposed', 'Objected', 'Countered', 'Voting', 'Sealed']

export const STAGE_TEXT = [
  '0:00 — Proposed. The Student proposes 7 extra days for Data Structures, citing a documented outage.',
  'Objected. The Red-Team Auditor objects: the outage window covers 2 of the 7 days asked for.',
  'Countered. The Mentor counters with precedent — Case 1,180 granted 4 days on similar facts.',
  'Voting. Dean, Teacher and Mentor vote. Groq and Gemini watch with veto only — they can block, never vote.',
  'Sealed. Committed by the Dean and written to the SHA-256 audit log. Don’t trust, verify.',
]

export const HOME = {
  Dean: {
    hello: 'Full oversight, one screen.',
    stats: [['3', 'Open cases', ''], ['1', 'Waiting on you', 'att'], ['12', 'Sealed this week', 'up'], ['1', 'Needs a human', 'urg']],
    brief: 'While you were away: 3 cases moved, 1 new objection landed on Case 1,204, and the similarity flag on Case 1,201 is still waiting for a human teacher — the system will not call it plagiarism.',
    rec: 'Recommendation: clear Case 1,201 first — it is the only one blocked on a person, not a process.',
    queue: [['Case 1,201 — similarity flag', 'Suggested viva · human decides', 'Needs human'], ['Case 1,205 — 7 extra days, Data Structures', 'At Proposed · stepper in Decisions', 'Proposed'], ['Jobs — 2 seats idle', 'Remind from the Jobs tab', 'Waiting']],
  },
  Teacher: {
    hello: 'Your classes, your evidence.',
    stats: [['28', 'Students in view', ''], ['2', 'At-risk flags', 'att'], ['4', 'Evidence to review', ''], ['1', 'Case waiting', 'urg']],
    brief: 'Digest: 2 students flagged at-risk in Data Structures, 4 pieces of evidence are in your review queue, and Case 1,205 (7 extra days) names your course. Evidence intake is teacher-upload only.',
    rec: 'Recommendation: review the 4 evidence items before the Case 1,205 vote opens.',
    queue: [['Evidence queue — 4 items', 'Teacher-upload only · review in Decisions', 'Review'], ['Case 1,205 — 7 extra days, Data Structures', 'Mentor countered with the Case 1,180 precedent', 'Countered'], ['At-risk — 2 students', 'Misconception cluster: recursion base cases', 'Watch']],
  },
  Mentor: {
    hello: 'Same access as Teacher.',
    stats: [['28', 'Students in view', ''], ['2', 'At-risk flags', 'att'], ['4', 'Evidence to review', ''], ['1', 'Case waiting', 'urg']],
    brief: 'Digest: as Mentor you see exactly what a Teacher sees — same classes, same evidence queue. Case 1,205 is waiting on the counter-precedent you filed (Case 1,180: 4 days granted).',
    rec: 'Recommendation: check the Case 1,205 stepper — Voting opens once the counter is read.',
    queue: [['Case 1,205 — your counter is live', 'Precedent: Case 1,180 · 4 days', 'Countered'], ['Evidence queue — 4 items', 'Shared with Teachers', 'Review'], ['At-risk — 2 students', 'Misconception cluster: recursion base cases', 'Watch']],
  },
  Student: {
    hello: 'Your cases only.',
    stats: [['1', 'Your open case', ''], ['7', 'Days requested', ''], ['0', 'Decisions sealed', ''], ['—', 'Grades', '']],
    brief: 'Your Case 1,205 — 7 extra days for Data Structures — is at Proposed. You are email-only in both directions: every update reaches you by email, and there is no upload here because evidence is teacher-upload only.',
    rec: 'Next: nothing for you to do — the Mentor counter comes next, and you will get it by email.',
    queue: [['Case 1,205 — 7 extra days, Data Structures', 'Proposed · Mentor to counter', 'Proposed']],
  },
  Assistant: {
    hello: 'The Dean’s office, organised.',
    stats: [['6', 'Courses live', ''], ['3', 'Open cases', ''], ['5', 'Jobs in flight', ''], ['0', 'Final calls', 'urg']],
    brief: 'While you were away: 3 cases moved and 2 jobs finished. Reminder — the Assistant prepares and routes, but makes no final call: final decisions sit with Dean, Teacher and Mentor seats only.',
    rec: 'Recommendation: route Case 1,204 — its vote closes today.',
    queue: [['Case 1,204 — lab re-sit', 'Voting · closes today', 'Voting'], ['Courses — 6 live', 'Add or edit in Courses & Subjects', 'Live'], ['Jobs — Dean’s office', '2 awaiting routing', 'Waiting']],
  },
  Developer: {
    hello: 'System & telemetry.',
    stats: [['324', 'Backend tests green', 'up'], ['6', 'Agents online', ''], ['2', 'Referees watching', ''], ['100%', 'Audit chain intact', 'up']],
    brief: 'All six agents are online. Groq and Gemini referees are in veto-only mode — vetoes this week: 0. The audit chain verifies end to end; no broken links.',
    rec: 'Recommendation: nothing is on fire. Watch the Case 1,205 seal — it is the next chain entry.',
    queue: [['Audit chain', 'Verifies end to end', 'Intact'], ['Referees — Groq · Gemini', 'Veto-only · 0 vetoes this week', 'Watching'], ['Case 1,205', 'Next entry when sealed', 'Proposed']],
  },
}

export const INITIAL_COURSES = [
  ['CS-201', 'Data Structures', 'Teacher seat'],
  ['CS-305', 'Database Systems', 'Teacher seat'],
  ['MA-110', 'Discrete Mathematics', 'Mentor seat'],
  ['CS-410', 'Capstone Project', 'Dean seat'],
]

export const INITIAL_JOBS = [
  ['Dean', 'Seal Case 1,205 once voting closes', 'Waiting'],
  ['Teacher', 'Review 4 evidence items', 'In progress'],
  ['Mentor', 'File counter-precedent on Case 1,205', 'Done'],
  ['Student', 'No jobs — students are email-only', '—'],
  ['Assistant', 'Route Case 1,204 before its vote closes', 'Waiting'],
  ['Developer', 'Verify audit chain after next seal', 'Waiting'],
]

export const INITIAL_AUDIT = [
  { label: 'Case 1,204 moved to Voting', meta: 'Contract · today 09:12' },
  { label: 'Case 1,203 evidence received (teacher upload)', meta: 'Evidence · today 08:47' },
  { label: 'Course CS-201 Data Structures published', meta: 'Courses · yesterday 16:20' },
]

export const OTHER_CASES = [
  { title: 'Case 1,204 — Lab re-sit request', meta: 'Voting · closes today', tag: 'Voting', tone: 'warn' },
  { title: 'Case 1,203 — Attendance waiver, medical', meta: 'Evidence with teacher · teacher-upload only', tag: 'Objected', tone: '' },
  { title: 'Case 1,201 — Similarity flag, suggested viva', meta: 'Similarity is not a verdict — a human teacher decides', tag: 'Needs human', tone: 'urgent' },
]

// Demo-only hash: NOT SHA-256, NOT a real audit hash. It only lets the
// prototype show a hash-chained list (each entry carries the previous
// entry's hash). Labelled as demo in the UI; never present as real.
export function demoHash(str) {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  let out = ''
  for (let r = 0; r < 4; r++) {
    for (let i = 0; i < str.length; i++) {
      h1 = Math.imul(h1 ^ str.charCodeAt(i), 2654435761)
      h2 = Math.imul(h2 ^ str.charCodeAt(i), 1597334677)
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
    out += ('00000000' + (h2 >>> 0).toString(16)).slice(-8) + ('00000000' + (h1 >>> 0).toString(16)).slice(-8)
  }
  return out
}

export function centreAnswer(question, role, stageIdx, courses, auditCount) {
  const q = question.trim().toLowerCase()
  if (q.includes('1205') || q.includes('case')) {
    return `Case 1,205 (7 extra days, Data Structures) is at ${STAGES[stageIdx]}. ${STAGE_TEXT[stageIdx]}`
  }
  if (q.includes('wait') || q.includes('today') || q.includes('me')) {
    return `From the record for the ${role} seat: ${HOME[role].rec}`
  }
  if (q.includes('course') || q.includes('subject')) {
    return `There are ${courses.length} live courses: ${courses.map((c) => `${c[0]} ${c[1]}`).join(' · ')}.`
  }
  if (q.includes('audit') || q.includes('hash')) {
    return `The audit log holds ${auditCount} sealed entries and the chain verifies end to end. Open the Audit Log tab to check any hash.`
  }
  return `From the record: 3 open cases (1,205 at ${STAGES[stageIdx]}), ${courses.length} live courses, ${auditCount} audit entries. Try asking about Case 1,205, courses, or what is waiting on you.`
}
