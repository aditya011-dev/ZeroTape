import {
  ArrowUpRight,
  Building2,
  ChevronRight,
  Eye,
  FileText,
  Flag,
  Mail,
  SlidersHorizontal,
  Terminal,
  Activity,
} from 'lucide-react'
import { getRole } from '../api'
import { useApi } from '../hooks'
import PageHead from '../components/PageHead'
import { useNav } from '../convo/nav'

// More (beta.29 — the de-complexity rebuild; beta.35 — the glass
// language; beta.43 — the legacy work rows retired): one grouped
// inset list, organised by the JOB, not by how the software is
// built — The record / Mail / Your department / You. Each row is a settings-style row: a small glass
// tile, the name, one plain line about what is behind it, a
// chevron, and an orange waiting pill only where something actually
// waits. Role-scoping: the student sees their record doors and the
// "You" doors only; Department setup is the Dean's (and the
// Developer's) row alone — other roles do not see a door they cannot
// use; the machinery rows (Controller, Live stream) live only in the
// Developer's More, with one honest footnote for everyone else.
// Mentor and Teacher see exactly the same rows (parity). The role
// switcher lives in the top bar only — it is not repeated here.
const ROLE_LABELS = {
  student: 'Student',
  teacher: 'Teacher',
  mentor: 'Mentor',
  assistant: "Dean's Assistant",
  dean: 'Dean',
  developer: 'Developer',
}

function Group({ label, children }) {
  return (
    <section className="mb-[22px]">
      <h2 className="mb-[7px] ml-5 text-[13px] font-semibold uppercase tracking-[0.035em] text-slate-500">
        {label}
      </h2>
      <div className="ios-shadow divide-y divide-line overflow-hidden rounded-[12px] border border-line bg-panel">
        {children}
      </div>
    </section>
  )
}

function Row({ icon: Icon, title, desc, badge, onClick, delay = 0 }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="sh-rise sh-press flex w-full items-center gap-[11px] px-3 py-[10px] text-left"
      style={{ '--d': `${delay}s` }}
    >
      <span
        className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[9px] border border-line bg-panel2 text-slate-100"
      >
        <Icon size={17} strokeWidth={1.9} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-medium leading-[1.3] tracking-[-0.01em] text-slate-50">
          {title}
        </span>
        <span className="mt-[1px] block text-[13px] leading-[1.38] text-slate-500">{desc}</span>
      </span>
      {badge && (
        <span className="shrink-0 rounded-full bg-zt-yellow px-[9px] py-[3px] text-[12px] font-semibold leading-[1.25] text-slate-50">
          {badge}
        </span>
      )}
      <ChevronRight size={15} className="shrink-0 text-slate-700" />
    </button>
  )
}

export default function MoreMenu({ onHome }) {
  const { go } = useNav()
  const role = getRole()
  const isStudent = role === 'student'
  const isStaff = !isStudent
  const isDeveloper = role === 'developer'
  const isOversight = role === 'dean' || role === 'assistant' || role === 'developer'
  const mailQ = useApi(isOversight ? '/mail/outbox' : null)
  const heldMail = (mailQ.data?.outbox || []).filter((r) => r.status === 'held').length

  let d = 0
  const next = () => (d += 0.04)

  return (
    <div>
      <PageHead
        title="More"
        note={ROLE_LABELS[role]}
        intro="Everything else, in one place — or just ask ZeroTape at home."
      />
      <div className="sh-sheet">
        {/* beta.43: the legacy "Your work" group is gone. Its
            "Tasks" row pointed at the retired standalone task board
            (Jobs, on the navigation pill, is the one work surface),
            and its "Check work" row framed the evidence page as a
            checking queue with a waiting badge — the page itself
            stays, reached the decided way, from the pair cards in
            the conversation and at home. The "All decisions" row
            went with them: Decisions is a pill stop, one tap away,
            and More is for what the pill does not hold. */}
        <Group label="The record">
          <Row
            icon={SlidersHorizontal}
            
            title="Rules"
            desc={
              isStudent
                ? 'The rules, in plain words.'
                : 'The rules — and where to suggest a new one.'
            }
            onClick={() => go({ name: 'rules' })}
            delay={next()}
          />
          {isStaff && (
            <Row
              icon={Flag}
              
              title="Questioned decisions"
              desc="Questioned cases, and the Dean's directions."
              onClick={() => go({ name: 'challenges' })}
              delay={next()}
            />
          )}
          <Row
            icon={FileText}
            
            title="Check a receipt"
            desc="Proof of a decision, from its code."
            onClick={() => go({ name: 'receipt-check' })}
            delay={next()}
          />
        </Group>

        {isOversight && (
          <Group label="Mail">
            <Row
              icon={Mail}
              
              title="Mail ZeroTape has sent"
              desc="Letters sent, replies, and what is waiting. Settings at the bottom."
              badge={heldMail > 0 ? `${heldMail} waiting` : null}
              onClick={() => go({ name: 'mail' })}
              delay={next()}
            />
          </Group>
        )}

        {(role === 'dean' || isDeveloper) && (
          <Group label="Your department">
            <Row
              icon={Building2}
              
              title="Department setup"
              desc="Name, classes, mentors, and the helpers' limits. Only you can change these."
              onClick={() => go({ name: 'setup' })}
              delay={next()}
            />
          </Group>
        )}

        {isDeveloper && (
          <Group label="The system">
            <Row
              icon={Terminal}
              
              title="Controller"
              desc="Records, checks and switches, in full."
              onClick={() => go({ name: 'controller' })}
              delay={next()}
            />
            <Row
              icon={Activity}
              
              title="Live stream"
              desc="What the helpers are doing, as it happens."
              onClick={() => go({ name: 'stream' })}
              delay={next()}
            />
          </Group>
        )}

        <Group label="You">
          <Row
            icon={Eye}
            
            title="What ZeroTape does for you"
            desc="What it watches, and everything it can do."
            onClick={() => go({ name: 'does' })}
            delay={next()}
          />
          <Row
            icon={ArrowUpRight}
            
            title="Back to the website"
            desc="Open the ZeroTape website."
            onClick={onHome}
            delay={next()}
          />
        </Group>

        {isStaff && !isDeveloper && (
          <p className="max-w-[560px] px-5 text-[12.5px] leading-[1.55] text-slate-500">
            The machinery lives in the Developer view — switch role at the top to see it.
          </p>
        )}
      </div>
    </div>
  )
}
