import { useState } from 'react'
import {
  Activity,
  BookOpen,
  Briefcase,
  Building2,
  ChevronRight,
  Copy,
  ExternalLink,
  Flag,
  Globe,
  Mail,
  PencilLine,
  Receipt,
  Repeat,
  Terminal,
} from 'lucide-react'
import { ROLES, getRole } from '../api'
import { useApi } from '../hooks'
import PageHead from '../components/PageHead'
import { useNav } from '../convo/nav'

// More (beta.24, the approved shell): the drawer as a designed
// screen — grouped rows, one tap from every sheet. The record, the
// work, the department, the system, and you. Role-scoping exactly as
// the doors have always been: the student sees their record doors
// only; the Assistant's desk is office tools; the Dean's setup row
// carries its tag for everyone else (the page itself says whose it
// is); Mentor and Teacher see the same rows (parity).
const ROLE_LABELS = {
  student: 'Student',
  teacher: 'Teacher',
  mentor: 'Mentor',
  assistant: "Dean's Assistant",
  dean: 'Dean',
  developer: 'Developer',
}

function Group({ children }) {
  return (
    <div className="mb-1 mt-[22px] flex items-center gap-3 text-[11px] font-medium uppercase tracking-[0.18em] text-slate-600 after:h-px after:flex-1 after:bg-line first:mt-0">
      {children}
    </div>
  )
}

function Row({ icon: Icon, title, desc, badge, tag, onClick, delay = 0 }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="sh-rise sh-press flex w-full items-center gap-3.5 border-b border-line px-0.5 py-3.5 text-left"
      style={{ '--d': `${delay}s` }}
    >
      <span className="flex h-[39px] w-[39px] shrink-0 items-center justify-center rounded-[11px] border border-line bg-raise text-slate-100">
        <Icon size={19} strokeWidth={1.7} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15.5px] font-medium leading-[1.3] text-slate-50">{title}</span>
        <span className="mt-0.5 block text-[13px] leading-[1.45] text-slate-500">{desc}</span>
      </span>
      {badge && (
        <span className="shrink-0 rounded-full bg-zt-yellow px-[9px] py-[3px] text-[11.5px] font-bold text-ink">
          {badge}
        </span>
      )}
      {tag && (
        <span className="shrink-0 rounded-full border border-line px-[9px] py-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-500">
          {tag}
        </span>
      )}
      <ChevronRight size={16} className="shrink-0 text-slate-600" />
    </button>
  )
}

export default function MoreMenu({ onHome, onSwitchRole }) {
  const { go } = useNav()
  const role = getRole()
  const [switching, setSwitching] = useState(false)
  const isStaff = role !== 'student'
  const isTeacherSide = role === 'teacher' || role === 'mentor'
  const jobsQ = useApi(isTeacherSide ? '/evidence/jobs' : null)
  const openJobs = (Array.isArray(jobsQ.data) ? jobsQ.data : []).filter(
    (j) => j.status === 'open' && !j.disposition,
  ).length
  const isOversight = role === 'dean' || role === 'assistant' || role === 'developer'
  const mailQ = useApi(isOversight ? '/mail/outbox' : null)
  const heldMail = (mailQ.data?.outbox || []).filter((r) => r.status === 'held').length

  let d = 0
  const next = () => (d += 0.04)

  return (
    <div>
      <PageHead title="More" note={ROLE_LABELS[role]} />
      <div className="sh-sheet">
        {isOversight && (
          <>
            <Group>Mail</Group>
            <Row
              icon={Mail}
              title="Mail — what ZeroTape has sent"
              desc="Every letter sent by email, the replies that came back, and what is waiting. People's own mail lives in their email inbox."
              badge={heldMail > 0 ? `${heldMail} waiting` : null}
              onClick={() => go({ name: 'mail' })}
              delay={next()}
            />
          </>
        )}
        <Group>The record</Group>
        <Row
          icon={BookOpen}
          title="Rule book"
          desc="The rules the helpers must keep, and the ones waiting for the Dean."
          onClick={() => go({ name: 'rules' })}
          delay={next()}
        />
        {isStaff && (
          <Row
            icon={Flag}
            title="Challenges and directions"
            desc="Cases a person questioned, and the directions the Dean gave."
            onClick={() => go({ name: 'challenges' })}
            delay={next()}
          />
        )}
        <Row
          icon={Receipt}
          title="Check a receipt"
          desc="See the proof of any decision, from its code."
          onClick={() => go({ name: 'receipt-check' })}
          delay={next()}
        />

        {isStaff && (
          <>
            <Group>The work</Group>
            <Row
              icon={Copy}
              title="Check work"
              desc="Pairs of work that look alike — a person looks, and decides."
              badge={isTeacherSide && openJobs > 0 ? `${openJobs} waiting` : null}
              onClick={() => go({ name: 'evidence' })}
              delay={next()}
            />
            {role === 'assistant' && (
              <Row
                icon={Briefcase}
                title="Office tools"
                desc="Your office tasks and the rest of your tools."
                onClick={() => go({ name: 'desk' })}
                delay={next()}
              />
            )}
            {isTeacherSide && (
              <Row
                icon={PencilLine}
                title="Teaching desk"
                desc="Your deadlines, notes and warnings, in one place."
                onClick={() => go({ name: 'desk' })}
                delay={next()}
              />
            )}
          </>
        )}

        {isStaff && (
          <>
            <Group>The department</Group>
            <Row
              icon={Building2}
              title="Department setup"
              desc="Classes, mentors and the limits for this department."
              tag={role === 'dean' ? null : "Dean's"}
              onClick={() => go({ name: 'setup' })}
              delay={next()}
            />
            {role === 'dean' && (
              <Row
                icon={Globe}
                title="The university"
                desc="The counts, the what-if test, the brain and the helpers, in full."
                onClick={() => go({ name: 'desk' })}
                delay={next()}
              />
            )}
          </>
        )}

        {isStaff && (
          <>
            <Group>The system</Group>
            <Row
              icon={Activity}
              title="Live stream"
              desc="What the helpers are doing, as it happens."
              onClick={() => go({ name: 'stream' })}
              delay={next()}
            />
            <Row
              icon={Terminal}
              title="Controller"
              desc="The machinery room — records, checks and switches."
              tag={role === 'developer' ? null : 'Developer'}
              onClick={() => go({ name: 'controller' })}
              delay={next()}
            />
          </>
        )}

        <Group>You</Group>
        <Row
          icon={Repeat}
          title="Switch role"
          desc={`You are looking as ${ROLE_LABELS[role]}.`}
          onClick={() => setSwitching((v) => !v)}
          delay={next()}
        />
        {switching && (
          <div className="cv-fade-quick flex flex-wrap gap-2 border-b border-line px-0.5 py-3.5">
            {ROLES.map((r) => (
              <button
                key={r}
                type="button"
                disabled={r === role}
                onClick={() => onSwitchRole(r)}
                className={`rounded-full border px-4 py-2 text-[13px] font-medium transition ${
                  r === role
                    ? 'border-zt-teal/60 bg-zt-teal/10 text-zt-teal'
                    : 'border-line text-slate-300 hover:border-slate-400 hover:text-slate-50'
                }`}
              >
                {ROLE_LABELS[r]}
              </button>
            ))}
          </div>
        )}
        <Row
          icon={ExternalLink}
          title="Back to the website"
          desc="Leave the app and open the ZeroTape website."
          onClick={onHome}
          delay={next()}
        />

        <p className="mt-[18px] max-w-[560px] text-[13.5px] leading-[1.6] text-slate-600">
          Everything else ZeroTape can do lives here — nothing is more than two taps away.
        </p>
      </div>
    </div>
  )
}
