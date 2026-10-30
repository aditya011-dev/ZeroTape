export type Role = 'Dean' | 'Assistant' | 'Teacher' | 'Mentor' | 'Student' | 'Developer'
export type PageId = 'command' | 'decisions' | 'students' | 'audit' | 'system'
export type ContractStatus = 'AWAITING' | 'COMMITTED' | 'ESCALATED' | 'REJECTED'

export interface Contract {
  id: string
  title: string
  action: string
  module: string
  proposer: string
  status: ContractStatus
  round: number
  updated: string
  priority: 'High' | 'Medium' | 'Low'
  rationale: string
  student?: string
  policy: string
  votes: { agent: string; vote: 'Approve' | 'Object' | 'Abstain' | 'Pending'; note?: string }[]
  hash: string
}

export const contractsSeed: Contract[] = [
  {
    id: 'ZT-2048',
    title: 'Allocate one TA to CS201',
    action: 'request_tas',
    module: 'CS201 · Data Structures',
    proposer: 'Dean Agent',
    status: 'AWAITING',
    round: 2,
    updated: '4 min ago',
    priority: 'High',
    rationale: 'Failure rate reached 31%, above the 25% intervention threshold. One additional TA for six weeks is projected to restore tutorial capacity without changing assessment.',
    policy: 'Academic Handbook §4.2 · Maximum intervention: 1 TA / 6 weeks',
    votes: [
      { agent: 'Dean', vote: 'Approve', note: 'Policy threshold exceeded.' },
      { agent: 'Mentor', vote: 'Approve', note: 'Tutorial capacity is the bottleneck.' },
      { agent: 'Assistant', vote: 'Pending' },
      { agent: 'Auditor', vote: 'Approve', note: 'No protected attributes used.' },
    ],
    hash: 'a41b7c9e2f08d6a341c8f93b0a72e8d11c4a6b90f2d38e71a59c0f46b28d17e5a9c3',
  },
  {
    id: 'ZT-2047',
    title: 'Extend Aisha’s project deadline',
    action: 'grant_extension',
    module: 'CS304 · Distributed Systems',
    proposer: 'Student Agent',
    status: 'AWAITING',
    round: 1,
    updated: '12 min ago',
    priority: 'Medium',
    rationale: 'Three deadlines collide within 36 hours. A four-day extension resolves the collision while keeping the submission inside the same assessment window.',
    student: 'Aisha Khan · s-006',
    policy: 'Assessment Policy §2.1 · Extensions up to 7 days with documented collision',
    votes: [
      { agent: 'Student', vote: 'Approve', note: 'Deadline collision verified.' },
      { agent: 'Teacher', vote: 'Approve' },
      { agent: 'Mentor', vote: 'Pending' },
      { agent: 'Auditor', vote: 'Approve', note: 'Rationale uses schedule data only.' },
    ],
    hash: 'f46b28d17e5a9c3a41b7c9e2f08d6a341c8f93b0a72e8d11c4a6b90f2d38e71a59c0',
  },
  {
    id: 'ZT-2044',
    title: 'Escalate recurring lighting fault',
    action: 'escalate_incident',
    module: 'Block C · Electrical',
    proposer: 'Assistant Agent',
    status: 'ESCALATED',
    round: 3,
    updated: '38 min ago',
    priority: 'High',
    rationale: 'The same lighting fault has been reported five times in fourteen days. Automated contractor assignment deadlocked after three rounds and requires a named facilities owner.',
    policy: 'Campus Operations §7.3 · Repeat incidents escalate after third report',
    votes: [
      { agent: 'Assistant', vote: 'Approve' },
      { agent: 'Dean', vote: 'Approve' },
      { agent: 'Auditor', vote: 'Abstain', note: 'Operational action; no student impact.' },
    ],
    hash: 'b90f2d38e71a59c0f46b28d17e5a9c3a41b7c9e2f08d6a341c8f93b0a72e8d11c4a6',
  },
  {
    id: 'ZT-2041',
    title: 'Launch recursion support cohort',
    action: 'launch_cohort',
    module: 'CS201 · Data Structures',
    proposer: 'Teacher Agent',
    status: 'COMMITTED',
    round: 2,
    updated: '1 hr ago',
    priority: 'Medium',
    rationale: 'Eighteen students missed the same recursion question. A five-minute micro-lesson and optional thirty-minute support session were approved for the affected cohort.',
    policy: 'Teaching Support §3.4 · Cohort interventions require teacher approval',
    votes: [
      { agent: 'Teacher', vote: 'Approve' },
      { agent: 'Mentor', vote: 'Approve' },
      { agent: 'Dean', vote: 'Approve' },
      { agent: 'Auditor', vote: 'Approve' },
    ],
    hash: 'e8d11c4a6b90f2d38e71a59c0f46b28d17e5a9c3a41b7c9e2f08d6a341c8f93b0a72',
  },
  {
    id: 'ZT-2038',
    title: 'Notify mentor of sustained load',
    action: 'mentor_intervention',
    module: 'Student Support · Week 8',
    proposer: 'Mentor Agent',
    status: 'COMMITTED',
    round: 1,
    updated: '2 hrs ago',
    priority: 'Low',
    rationale: 'A student’s workload remained above their historical baseline for seven days. The approved action was an email-only mentor check-in with no disciplinary or grading effect.',
    student: 'Rohan Mehta · s-011',
    policy: 'Student Support §1.6 · Early intervention; email only',
    votes: [
      { agent: 'Mentor', vote: 'Approve' },
      { agent: 'Teacher', vote: 'Approve' },
      { agent: 'Auditor', vote: 'Approve' },
    ],
    hash: 'c8f93b0a72e8d11c4a6b90f2d38e71a59c0f46b28d17e5a9c3a41b7c9e2f08d6a341',
  },
  {
    id: 'ZT-2035',
    title: 'Auto-flag submissions for discipline',
    action: 'misconduct_verdict',
    module: 'CS304 · Assessment',
    proposer: 'Teacher Agent',
    status: 'REJECTED',
    round: 1,
    updated: '3 hrs ago',
    priority: 'High',
    rationale: 'The proposal attempted to convert similarity signals directly into a misconduct verdict. The Auditor issued a hard veto: evidence requires human review and a suggested viva.',
    policy: 'ZeroTape Guardrail · Similarity is not proof; humans decide',
    votes: [
      { agent: 'Teacher', vote: 'Approve' },
      { agent: 'Auditor', vote: 'Object', note: 'Hard veto: automatic misconduct verdicts are prohibited.' },
      { agent: 'Dean', vote: 'Object' },
    ],
    hash: '2f08d6a341c8f93b0a72e8d11c4a6b90f2d38e71a59c0f46b28d17e5a9c3a41b7c9e',
  },
]

export const studentsSeed = [
  { id: 's-006', name: 'Aisha Khan', initials: 'AK', program: 'B.Tech · Year 3', score: 82, risk: 'High', trend: '+12%', factors: ['3 deadline collisions', 'Load above baseline for 7 days'], lastAction: 'Extension proposed', email: 'aisha.k@synthetic.edu' },
  { id: 's-011', name: 'Rohan Mehta', initials: 'RM', program: 'B.Tech · Year 2', score: 74, risk: 'High', trend: '+8%', factors: ['Attendance down 14%', '2 missed tutorials'], lastAction: 'Mentor email sent', email: 'rohan.m@synthetic.edu' },
  { id: 's-019', name: 'Meera Iyer', initials: 'MI', program: 'B.Tech · Year 3', score: 61, risk: 'Watch', trend: '+3%', factors: ['Recursion misconception cluster', 'Late submission ×1'], lastAction: 'Cohort invited', email: 'meera.i@synthetic.edu' },
  { id: 's-023', name: 'Kabir Shah', initials: 'KS', program: 'B.Tech · Year 1', score: 48, risk: 'Watch', trend: '-4%', factors: ['Quiz score below cohort', 'No missed classes'], lastAction: 'Micro-lesson assigned', email: 'kabir.s@synthetic.edu' },
  { id: 's-027', name: 'Sara Thomas', initials: 'ST', program: 'B.Tech · Year 2', score: 29, risk: 'Stable', trend: '-11%', factors: ['Workload returned to baseline'], lastAction: 'No action required', email: 'sara.t@synthetic.edu' },
]

export const telemetrySeed = [
  { time: '10:42:18', agent: 'Auditor', kind: 'fairness', text: 'Policy scan passed for ZT-2048', tone: 'teal' },
  { time: '10:42:12', agent: 'Mentor', kind: 'vote', text: 'Approved CS201 support allocation', tone: 'cyan' },
  { time: '10:41:56', agent: 'Assistant', kind: 'proposal', text: 'Countered tutorial schedule · round 2', tone: 'yellow' },
  { time: '10:41:32', agent: 'Teacher', kind: 'evidence', text: 'Found 18-student misconception cohort', tone: 'cyan' },
  { time: '10:40:08', agent: 'Dean', kind: 'contract', text: 'Requested one TA for CS201', tone: 'yellow' },
  { time: '10:38:44', agent: 'System', kind: 'receipt', text: 'Receipt ZT-2041 sealed to audit chain', tone: 'teal' },
]

export const chartRanges = {
  '24h': [8, 12, 9, 16, 14, 19, 17, 26, 22, 29, 25, 34],
  '7d': [14, 19, 17, 25, 22, 31, 28, 38, 34, 41, 39, 48],
  '30d': [20, 18, 27, 24, 33, 29, 39, 36, 45, 42, 52, 58],
}

export const roleCopy: Record<Role, { name: string; greeting: string; subtitle: string; label: string }> = {
  Dean: { name: 'Dr. Aditya Sharma', greeting: 'Good morning, Aditya', subtitle: 'Your agents handled 28 actions overnight. Three need your attention.', label: 'Dean command center' },
  Assistant: { name: 'Pranjay Gurung', greeting: 'Good morning, Pranjay', subtitle: 'The queue is moving. Two contracts are waiting for your decision.', label: 'Decision workspace' },
  Teacher: { name: 'Prof. Neha Verma', greeting: 'Good morning, Neha', subtitle: 'Two learning patterns and five students may need your attention today.', label: 'Teaching command center' },
  Mentor: { name: 'Arjun Rao', greeting: 'Good morning, Arjun', subtitle: 'Your mentees are stable overall. Two sustained-load signals need review.', label: 'Mentor workspace' },
  Student: { name: 'Aisha Khan', greeting: 'Good morning, Aisha', subtitle: 'Your week has one deadline collision. ZeroTape has already proposed a fix.', label: 'Student survival guide' },
  Developer: { name: 'Aditya Sharma', greeting: 'System nominal, Aditya', subtitle: 'All six agents are responsive. The audit chain verified cleanly at 10:40.', label: 'Developer telemetry' },
}
