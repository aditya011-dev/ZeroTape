// Plain-language presentation helpers for the USER-facing views (Dean,
// Assistant, Student, Teacher). Pure functions — no imports, no data fetching.
//
// Rule: a few simple words that say what was asked and what happened. Every
// sentence here is derived from real contract fields; nothing is invented.
// Anything that can't be translated falls back to a humanized form of the raw
// value. The raw detail is NOT deleted — it lives behind the "Details" toggle
// on each card and on the developer surfaces (Controller / Telemetry).

const TRAITS = {
  mental_health: 'mental-health status',
  race: 'race',
  ethnicity: 'ethnicity',
  religion: 'religion',
  gender: 'gender',
  disability: 'disability',
  caste: 'caste',
  nationality: 'nationality',
  sexual_orientation: 'sexual orientation',
  zip: 'home area (PIN/ZIP)',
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

// A hard veto, in one short sentence. Accepts the objection object or its
// raw reason text. Fairness vetoes name the trait when the raw text does.
export function plainVeto(objection) {
  const text = typeof objection === 'string' ? objection : objection?.reason || ''
  const match = text.match(/banned feature\s*['"]([^'"]+)['"]/i)
  if (match) {
    return `Blocked by the fairness check — this decision used a student's ${plainTrait(match[1])}, which is never allowed.`
  }
  const lower = text.toLowerCase()
  const fairnessRelated =
    lower.includes('fairness') ||
    lower.includes('banned feature') ||
    lower.includes('provider review') ||
    lower.includes('second referee') ||
    lower.includes('protected')
  if (fairnessRelated) {
    return 'Blocked by the fairness check — this decision used information about a student that is never allowed.'
  }
  return 'Blocked by a safety check.'
}

const POLICIES = {
  max_extension_days: 'Extension limit',
  max_rounds: 'Negotiation round limit',
  ta_budget_cap: 'TA budget limit',
  ta_max_weeks: 'TA duration limit',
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
    let s = p.days !== undefined ? `Asked for a ${p.days}-day extension` : 'Asked for an extension'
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
    let s = 'Proposed a support intervention'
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
      return hasVeto ? 'blocked by the fairness check' : 'not approved'
    case 'ESCALATED':
      return 'waiting for a human decision'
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

// Card headline: "{what was asked} — {what happened}".
export function contractHeadline(c) {
  return `${plainAction(c)} — ${plainOutcome(c)}`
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
  const final =
    status === 'REJECTED'
      ? { label: 'Blocked', tone: 'blocked' }
      : status === 'ESCALATED'
        ? { label: 'Sent to a human', tone: 'human' }
        : { label: 'Done', tone: 'done' }
  let states
  switch (status) {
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
  if (approved) parts.push(`${approved} approved`)
  if (objected) parts.push(`${objected} objected`)
  if (abstained) parts.push(`${abstained} abstained`)
  let line = `Agents: ${parts.length > 0 ? parts.join(' · ') : 'no votes recorded'}`
  if (vetoBy) line += ` · ${vetoBy} blocked it`
  return line
}
