// Plain-language presentation helpers for the USER-facing views (Dean,
// Assistant, Student, Teacher). Pure functions — no imports, no data fetching.
//
// Rule: a few simple words that say what was asked and what happened. Every
// sentence here is derived from real contract fields; nothing is invented.
// Anything that can't be translated falls back to a humanized form of the raw
// value. The raw detail is NOT deleted — it lives behind the "Details" toggle
// on each card and on the developer surfaces (Controller / Telemetry).

const TRAITS = {
  mental_health: 'mental health',
  race: 'race',
  ethnicity: 'ethnicity',
  religion: 'religion',
  gender: 'gender',
  disability: 'disability',
  caste: 'caste',
  nationality: 'nationality',
  sexual_orientation: 'sexual orientation',
  zip: 'home area (postcode)',
}

// 'deadline_cluster' -> 'deadline cluster'
export function humanize(key) {
  return String(key ?? '')
    .replace(/_/g, ' ')
    .trim()
}

function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s
}

// A banned fairness trait, in words a person would use.
export function plainTrait(name) {
  if (!name) return ''
  const k = String(name).toLowerCase()
  return TRAITS[k] || humanize(k)
}

// A caught case, in the owner's words (fixing pass, 2026-11-25):
// never a cold verdict — ZeroTape actively fixing it, what happened
// in plain words, and the next step. The backend shapes the reason
// before it reaches a user view; this helper is the same rule at the
// glass for any path that still carries an older shape.
export function plainVeto(objection) {
  const text = typeof objection === 'string' ? objection : objection?.reason || ''
  if (text.includes('never belongs in a decision')) return text
  const match = text.match(/banned feature\s*['"]([^'"]+)['"]/i)
  if (match) {
    return `We're fixing this — the proposal used ${plainTrait(match[1])}, which never belongs in a decision.`
  }
  const lower = text.toLowerCase()
  const fairnessRelated =
    lower.includes('fairness') ||
    lower.includes('banned feature') ||
    lower.includes('provider review') ||
    lower.includes('second referee') ||
    lower.includes('protected')
  if (fairnessRelated) {
    return "We're fixing this — the proposal leaned on personal background information, which never belongs in a decision."
  }
  return "We're fixing this — something in the proposal broke the fairness rules every decision here has to keep."
}

// The one status language (fixing pass): the chip word a person
// sees. The backend's `plain` block is the source of truth; this is
// the same mapping for any surface still holding a raw contract.
export function chipWord(c) {
  if (c?.plain?.chip) return c.plain.chip
  const hasVeto = (c?.objections || []).some((o) => o.hard_veto)
  switch (c?.status) {
    case 'COMMITTED': return 'Approved'
    case 'REJECTED': return hasVeto ? 'Being fixed' : 'Said no'
    case 'ESCALATED': return 'Needs you'
    case 'ON_HOLD': return 'Waiting'
    case 'SHADOW': return 'Test only'
    default: return 'Waiting'
  }
}

const POLICIES = {
  max_extension_days: 'Extra days limit',
  max_rounds: 'Rounds of talking limit',
  ta_budget_cap: 'Teaching assistant limit',
  ta_max_weeks: 'Teaching assistant weeks limit',
  budget_threshold_escalate: 'Big spending limit',
  fail_threshold: 'Students failing limit',
}

// A raw action id in plain words ("request_tas" -> "ask for teaching assistants").
const ACTION_WORDS = {
  request_tas: 'ask for teaching assistants',
  request_extension: 'ask for more time',
  book_mentor: 'book a mentor meeting',
  create_cohort_channel: 'open a class help channel',
  schedule_intervention: 'set up extra help',
  spend_budget: 'ask to spend money',
  request_budget: 'ask to spend money',
  deadlock_test: 'a test the agents could not agree on',
}

export function actionWord(action) {
  if (!action) return ''
  return ACTION_WORDS[action] || humanize(action)
}

// A raw contract status in plain words ("COMMITTED" -> "approved").
const STATUS_LOWER = {
  COMMITTED: 'approved',
  REJECTED: 'turned down',
  ESCALATED: 'sent to a human to decide',
  ON_HOLD: 'paused by the Dean',
  SHADOW: 'test only',
  PROPOSED: 'proposed',
  OBJECTED: 'being discussed',
  COUNTERED: 'being discussed',
  VOTING: 'being voted on',
}

export function statusWord(status) {
  if (!status) return ''
  return STATUS_LOWER[status] || humanize(String(status).toLowerCase())
}

// Telemetry / agent-move kinds, in plain words (the raw kind ids are
// machine names — a Dean should read "Approved", never "commit").
const KINDS = {
  proposal: 'Proposal',
  objection: 'Concern raised',
  counter: 'Changed the ask',
  vote: 'Vote',
  commit: 'Approved',
  reject: 'Turned down',
  escalate: 'Sent to a human',
  shadow: 'Test only',
  thought: 'Note',
  incident: 'Problem',
  chaos: 'Stress test',
  report_card: 'Brain report card',
  shield: 'Fairness shield test',
  agent_cap: 'Cost limit',
  second_referee_unavailable: 'Second checker unreachable',
  fallback: 'Built-in rules stepped in',
  error: 'Something went wrong',
}

export function kindWord(kind) {
  if (!kind) return ''
  return KINDS[kind] || capitalize(humanize(kind))
}

// ------------------------------------------------------- the home story
// beta.29.1: provider-failure narration is machinery, never story.
// "AI provider groq failed in chat (groq: HTTP 429: {…org id…}); fell
// back to local deterministic provider" must never render for a user
// role — no HTTP codes, no error bodies, no organisation ids. The
// backend already shapes /telemetry/recent for user roles; this is
// the same rule at the glass, so no feed can leak it: noise is
// dropped, at most ONE plain line stands in for a day of it, and an
// identical story line is never repeated.
const PROVIDER_NOISE = /AI provider .* failed|fell back to (the )?local|HTTP \d{3}/i
export const PROVIDER_BUSY_LINE =
  'The outside AI service was busy earlier — the built-in rules carried on as usual.'

export function isProviderNoise(item) {
  if (!item) return false
  if (item.kind === 'fallback') return true
  return PROVIDER_NOISE.test(String(item.text || ''))
}

// Input: telemetry as served (chronological). Output: the story
// lines the home may show, chronological, noise-free, de-duplicated,
// with at most one provider_busy line standing in for the noise.
export function storyEvents(telemetry) {
  const list = Array.isArray(telemetry) ? telemetry : []
  const seen = new Set()
  const out = []
  let busy = null
  for (const item of list) {
    if (item.kind === 'provider_busy') { busy = item; continue }
    if (isProviderNoise(item)) {
      busy = busy || { kind: 'provider_busy', text: PROVIDER_BUSY_LINE }
      continue
    }
    const key = `${item.kind}::${item.text}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  if (busy) out.push(busy)
  return out
}

// A policy citation (string key or { key } / { rule } object), as a plain label.
export function plainPolicy(citation) {
  const key = typeof citation === 'string' ? citation : citation?.key || citation?.rule || ''
  if (!key) return ''
  return POLICIES[key] || capitalize(humanize(key))
}

// What was asked, in one human line. Robust to missing params.
export function plainAction(c) {
  const p = c?.params || {}
  const action = c?.action || ''
  if (action === 'request_extension') {
    let s = p.days !== undefined ? `Asked for ${p.days} more days` : 'Asked for more time'
    if (p.student) s += ` for ${p.student}`
    if (p.module) s += ` in ${p.module}`
    return s
  }
  if (action === 'request_tas') {
    const n = p.tas ?? p.count
    let s =
      n !== undefined
        ? `Asked for ${n} teaching assistant${n === 1 ? '' : 's'}`
        : 'Asked for teaching assistants'
    if (p.module) s += ` for ${p.module}`
    if (p.weeks !== undefined) s += ` for ${p.weeks} week${p.weeks === 1 ? '' : 's'}`
    return s
  }
  if (action === 'schedule_intervention') {
    let s = 'Suggested extra help'
    if (p.student) s += ` for ${p.student}`
    if (p.module) s += ` in ${p.module}`
    if (p.topic) s += ` (${p.topic})`
    return s
  }
  // Any other action: humanized name + the 1–2 most relevant params.
  let s = capitalize(humanize(action)) || 'A request'
  const extras = []
  for (const k of ['student', 'module', 'topic', 'days', 'weeks']) {
    if (p[k] !== undefined) extras.push(k === 'days' || k === 'weeks' ? `${p[k]} ${k}` : String(p[k]))
    if (extras.length === 2) break
  }
  if (extras.length > 0) s += ` — ${extras.join(' · ')}`
  return s
}

// The outcome, in plain words, from the contract's real status (+ vetoes).
export function plainOutcome(c) {
  const hasVeto = (c?.objections || []).some((o) => o.hard_veto)
  switch (c?.status) {
    case 'COMMITTED':
      return 'approved'
    case 'REJECTED':
      return hasVeto ? 'being fixed' : 'not approved'
    case 'ESCALATED':
      return 'waiting for a human decision'
    case 'ON_HOLD':
      return 'paused by the Dean'
    case 'VOTING':
      return 'agents are voting'
    case 'PROPOSED':
    case 'OBJECTED':
    case 'COUNTERED':
      return 'being discussed by the agents'
    case 'SHADOW':
      return 'tested only — nothing was carried out'
    default:
      return humanize(String(c?.status || '').toLowerCase())
  }
}

// Card headline: "{what was asked} — {what happened}". The backend's
// plain.title (fixing pass) already speaks in aliases, never raw
// student ids — prefer it wherever the payload carries it.
export function contractHeadline(c) {
  return `${c?.plain?.title || plainAction(c)} — ${plainOutcome(c)}`
}

// Vote-bar segments, derived from the real votes (+ hard-veto objections).
// "waiting" is only derivable when the contract lists who was asked to
// review (affected_agents); otherwise it is 0 and the bar covers the votes
// that exist. Abstentions appear in the legend line, not as a bar segment.
export function voteSegments(c) {
  const votes = c?.votes || {}
  let approved = 0
  let objected = 0
  const vetoAgents = new Set()
  for (const [agent, vote] of Object.entries(votes)) {
    const v = String(vote || '').toLowerCase()
    if (v === 'approve') approved += 1
    else if (v === 'object' || v === 'reject') objected += 1
    else if (v === 'veto') vetoAgents.add(agent)
  }
  for (const o of c?.objections || []) {
    if (o.hard_veto && o.by) vetoAgents.add(o.by)
  }
  const vetoed = vetoAgents.size
  // Waiting = reviewers (affected_agents) who have neither voted nor vetoed.
  let waiting = 0
  if (Array.isArray(c?.affected_agents) && c.affected_agents.length > 0) {
    const acted = new Set([...Object.keys(votes), ...vetoAgents])
    waiting = c.affected_agents.filter((a) => !acted.has(a)).length
  }
  return { approved, objected, vetoed, waiting, total: approved + objected + vetoed + waiting }
}

// The contract's journey as 4 steps: Asked → Discussed → Voted → final.
// The final step's label/tone comes from the real status: Done (approved),
// Blocked (rejected) or Sent to a human (escalated). `state` is one of
// 'done' | 'current' | 'todo'; the current stage is derived from the status
// (negotiations run synchronously, so a resting status is the truth).
export function journeySteps(c) {
  const status = c?.status
  const hasVeto = (c?.objections || []).some((o) => o.hard_veto)
  const final =
    status === 'REJECTED'
      ? hasVeto
        ? { label: 'Being fixed', tone: 'blocked' }
        : { label: 'Turned down', tone: 'blocked' }
      : status === 'ESCALATED'
        ? { label: 'Sent to a human', tone: 'human' }
        : status === 'ON_HOLD'
          ? { label: 'Paused', tone: 'human' }
          : { label: 'Done', tone: 'done' }
  let states
  switch (status) {
    case 'ON_HOLD':
      // The decision was made, then the Dean paused it — every step up to
      // the pause is done; the pause itself is where the case now sits.
      states = ['done', 'done', 'done', 'current']
      break
    case 'PROPOSED':
      states = ['done', 'current', 'todo', 'todo']
      break
    case 'OBJECTED':
    case 'COUNTERED':
      states = ['done', 'current', 'todo', 'todo']
      break
    case 'VOTING':
      states = ['done', 'done', 'current', 'todo']
      break
    case 'COMMITTED':
    case 'REJECTED':
    case 'ESCALATED':
    case 'SHADOW':
      states = ['done', 'done', 'done', 'done']
      break
    default:
      states = ['current', 'todo', 'todo', 'todo']
  }
  const labels = ['Asked', 'Discussed', 'Voted', final.label]
  return labels.map((label, i) => ({
    label,
    state: states[i],
    tone: i === 3 ? final.tone : null,
  }))
}

// The votes as ONE plain line, e.g. "Agents: 3 approved · 1 objected ·
// Auditor blocked it". Returns null when there are no votes to summarize.
export function votesSummary(c) {
  const votes = c?.votes || {}
  const entries = Object.entries(votes)
  const vetoObjection = (c?.objections || []).find((o) => o.hard_veto)
  if (entries.length === 0 && !vetoObjection) return null
  let approved = 0
  let objected = 0
  let abstained = 0
  let vetoBy = null
  for (const [agent, vote] of entries) {
    const v = String(vote || '').toLowerCase()
    if (v === 'approve') approved += 1
    else if (v === 'object' || v === 'reject') objected += 1
    else if (v === 'veto') vetoBy = agent
    else abstained += 1
  }
  if (!vetoBy && vetoObjection) vetoBy = vetoObjection.by
  const parts = []
  if (approved) parts.push(`${approved} said yes`)
  if (objected) parts.push(`${objected} raised a concern`)
  if (abstained) parts.push(`${abstained} sat this one out`)
  let line = `Agents: ${parts.length > 0 ? parts.join(' · ') : 'no votes recorded'}`
  if (vetoBy) line += ' · one was caught by the fairness rules and is being fixed'
  return line
}
