// Sentence composers for the conversation console (beta.21). Every
// sentence here is built from real API fields — the same discipline as
// plain.js: a few simple words that say what was asked and what
// happened, and nothing invented. Small counts are spelled out ("three
// things need you"); student counts keep the record's own "34 out of
// 100" phrasing, exactly as the receipts say it.

const SMALL = [
  'no', 'one', 'two', 'three', 'four', 'five', 'six',
  'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
]

export function numWord(n) {
  return n >= 0 && n <= 12 ? SMALL[n] : String(n)
}

export function capWord(n) {
  const w = numWord(n)
  return w.charAt(0).toUpperCase() + w.slice(1)
}

export function greeting(d = new Date()) {
  const h = d.getHours()
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

export function todayLine(d = new Date()) {
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
}

// A failing course, in the record's own words (mirrors the backend's
// plain phrasing: "34 out of 100, past the limit of 20 out of 100").
export function moduleAlertSentence(m) {
  const out = Math.round((m.fail_rate || 0) * 100)
  const limit = Math.round((m.threshold ?? 0.2) * 100)
  return `${out} out of 100 students are failing ${m.id} — past the limit of ${limit} out of 100.`
}

// One finished piece of work, for the "What ZeroTape did" section.
// Built only from the contract's own action, params and status.
export function didItem(c) {
  const p = c.params || {}
  const done = c.status === 'COMMITTED'
  const vetoed = (c.objections || []).some((o) => o.hard_veto)
  let text
  if (c.action === 'request_extension') {
    const what = `${p.days ? `${p.days} more days` : 'more time'}${p.student ? ` for ${p.student}` : ''}${p.module ? ` in ${p.module}` : ''}`
    text = done ? `I gave ${what}.` : `I turned down the ask for ${what}.`
  } else if (c.action === 'request_tas') {
    const n = p.tas ?? p.count
    const what = `${n !== undefined ? `${n} ` : ''}teaching assistant${n === 1 ? '' : 's'}${p.module ? ` for ${p.module}` : ''}${p.weeks ? `, for ${p.weeks} week${p.weeks === 1 ? '' : 's'}` : ''}`
    text = done ? `I arranged ${what}.` : `I turned down the ask for ${what}.`
  } else if (c.action === 'book_mentor') {
    const what = `a mentor meeting${p.student ? ` for ${p.student}` : ''}${p.module ? ` in ${p.module}` : ''}`
    text = done ? `I booked ${what}.` : `I turned down the ask for ${what}.`
  } else if (c.action === 'schedule_intervention') {
    const what = `extra help${p.student ? ` for ${p.student}` : ''}${p.module ? ` in ${p.module}` : ''}`
    text = done ? `I set up ${what}.` : `I turned down the ask for ${what}.`
  } else if (c.action === 'create_cohort_channel') {
    const what = `a class help channel${p.module ? ` for ${p.module}` : ''}`
    text = done ? `I opened ${what}.` : `I turned down the ask for ${what}.`
  } else {
    const asked = `the ask to ${c.action ? c.action.replace(/_/g, ' ') : 'act'}${p.module ? ` for ${p.module}` : ''}${p.student ? ` for ${p.student}` : ''}`
    text = done ? `I carried out ${asked}.` : `I turned down ${asked}.`
  }
  if (!done && vetoed) text += ' The fairness checker blocked it.'
  return { key: c.contract_id, text, tone: done ? 'lime' : 'rose', contractId: c.contract_id }
}

// A finished task, for the same section. "Resolved" is the backend's
// done-and-checked state.
export function taskDidItem(t) {
  return {
    key: t.id,
    text: `The task “${t.title}” is done and checked.`,
    tone: 'lime',
    contractId: null,
  }
}

// A short lesson a person approved after ZeroTape drafted it.
export function lessonDidItem(l) {
  return {
    key: l.id,
    text: `A short lesson I drafted — “${l.title}” — was approved by a teacher. It can now reach students.`,
    tone: 'lime',
    contractId: null,
  }
}

// A rule in plain words — the same sentences the Rule book page uses.
export function plainRule(key, value) {
  switch (key) {
    case 'max_extension_days':
      return `More time for work: up to ${value} extra days`
    case 'ta_budget_cap':
      return `Teaching assistants: up to ${value} for one subject in a term`
    case 'ta_max_weeks':
      return `A teaching assistant can stay for up to ${value} weeks`
    case 'fail_threshold':
      return `ZeroTape steps in when more than ${Math.round(Number(value) * 100)} out of 100 students are failing a subject`
    case 'max_rounds':
      return `The helpers talk for at most ${value} rounds, then a person decides`
    case 'budget_threshold_escalate':
      return `Spending over $${value} goes to a person to decide`
    default:
      return ''
  }
}

// What the system understood from a rule suggestion, in plain words —
// or null when it could not be turned into a numbered limit.
export function understoodLine(proposal) {
  if (proposal.kind === 'limit' && proposal.mapped_rule) {
    const parts = Object.entries(proposal.mapped_rule)
      .map(([k, v]) => plainRule(k, v))
      .filter(Boolean)
    if (parts.length > 0) return parts.join(' · ')
  }
  return null
}

// The evidence queue headline — the same honest counts the Check-work
// page uses (real pairs_checked / pairs_flagged, never invented).
export function jobHeadline(j) {
  const flagged = j.pairs_flagged || 0
  const checked = j.pairs_checked
  const pairs = (n) => `${n} ${n === 1 ? 'pair' : 'pairs'}`
  if (flagged > 0) {
    return checked
      ? `${pairs(checked)} checked — ${flagged} crossed the line, look closely.`
      : `${pairs(flagged)} crossed the line — look closely.`
  }
  if (checked) return `${pairs(checked)} checked — none crossed the line.`
  return 'Nothing looked alike — nothing to decide.'
}
