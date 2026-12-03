// Sentence composers for the conversation console (beta.21). Every
// sentence here is built from real API fields — the same discipline as
// plain.js: a few simple words that say what was asked and what
// happened, and nothing invented. Small counts are spelled out ("three
// things need you"); a course's failing students are the real count in
// words out of the real class size ("seven of thirty students are
// under the pass mark") — never a share dressed up as "34 out of 100".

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

// Counts in full words up to ninety-nine ("seven of thirty students
// are under the pass mark") — the status sentence's voice (beta.36,
// the approved glass mock). Past ninety-nine the digits stand; a
// class count never legitimately gets there in these sentences.
const TEENS = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

export function countWords(n) {
  const v = Math.round(Number(n) || 0)
  if (v < 0 || v > 99) return String(v)
  if (v <= 12) return SMALL[v]
  if (v < 20) return TEENS[v - 10]
  const ten = Math.floor(v / 10)
  const rest = v % 10
  return rest ? `${TENS[ten]}-${SMALL[rest]}` : TENS[ten]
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

// A failing course, in the record's own words: the real count of
// students under the pass mark out of the real class size, in words
// (beta.37) — the same voice as the home status sentence.
export function moduleAlertSentence(m) {
  const total = m.students || 0
  if (!total) return `${m.id} is past its failing line.`
  const below = Math.round((m.fail_rate || 0) * total)
  const line = `${countWords(below)} of ${countWords(total)} students are under the pass mark in ${m.id} — past the failing line.`
  return line.charAt(0).toUpperCase() + line.slice(1)
}

// A share as a simple fraction in words ("one in five"), for the
// lines that must name a limit without dressing a rate up as a
// score out of 100 (beta.43). Returns null when the share is not a
// simple fraction with a denominator up to ten — the caller then
// falls back to naming the line itself, never to "/ 100".
export function shareWords(rate) {
  const v = Number(rate)
  if (!v || v <= 0 || v >= 1) return null
  const NUM = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
  for (let d = 2; d <= 10; d++) {
    const n = Math.round(v * d)
    if (n >= 1 && n < d && Math.abs(v - n / d) < 0.011) {
      return `${NUM[n - 1]} in ${countWords(d)}`
    }
  }
  return null
}

// One finished piece of work, for the "What ZeroTape did" section.
// Built from the backend's plain block (fixing pass): the case line
// already speaks in aliases, and a fairness-caught case is told as
// ZeroTape fixing it — never as a cold "turned down / checker
// blocked it" verdict, and never with a raw student id.
const DID_VERBS = {
  request_extension: 'I gave',
  request_tas: 'I arranged',
  book_mentor: 'I booked',
  schedule_intervention: 'I set up',
  create_cohort_channel: 'I opened',
}

export function didItem(c) {
  const done = c.status === 'COMMITTED'
  const vetoed = (c.objections || []).some((o) => o.hard_veto)
  if (c.plain?.fixing) {
    return { key: c.contract_id, text: c.plain.fixing.say, tone: 'amber', contractId: c.contract_id }
  }
  if (c.plain?.case) {
    const what = c.plain.case.charAt(0).toLowerCase() + c.plain.case.slice(1)
    const verb = DID_VERBS[c.action] || 'I carried out'
    const text = done ? `${verb} ${what}.` : `I turned down the ask for ${what}.`
    return { key: c.contract_id, text, tone: done ? 'lime' : 'rose', contractId: c.contract_id }
  }
  const p = c.params || {}
  const what = `${p.days ? `${p.days} more days` : 'more time'}${p.module ? ` in ${p.module}` : ''}`
  let text = done ? `I gave ${what}.` : `I turned down the ask for ${what}.`
  if (!done && vetoed) text += ' It was caught by the fairness rules and is being fixed.'
  return { key: c.contract_id, text, tone: done ? 'lime' : 'rose', contractId: c.contract_id }
}

// A finished task, for the same section. Done is done because the
// person who held the work said so — nobody checks it afterwards
// (the jobs mechanism, beta.38).
export function taskDidItem(t) {
  return {
    key: t.id,
    text: `The task “${t.title}” is done.`,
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
    case 'fail_threshold': {
      const share = shareWords(value)
      return share
        ? `ZeroTape steps in when more than ${share} students are failing a subject`
        : 'ZeroTape steps in when the share of failing students passes the line set for a subject'
    }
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
