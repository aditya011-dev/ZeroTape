import { ChevronRight } from 'lucide-react'
import { getRole } from '../api'
import JobsPanel from '../components/JobsPanel'
import OversightPanel from '../components/OversightPanel'
import PageHead from '../components/PageHead'
import { ClaimApprovals } from './AuthScreens'
import { useNav } from '../convo/nav'

// The navigation pill has four stops (beta.35); everything that is
// not one of them — mail, the rules, receipts, department setup,
// what ZeroTape does for you — is one tap from here, on the More
// page this card opens.
function MoreLink() {
  const { go } = useNav()
  return (
    <button
      type="button"
      onClick={() => go({ name: 'more' })}
      className="ios-shadow lift mt-10 flex w-full items-center gap-3 rounded-[20px] border border-line bg-panel px-5 py-4 text-left"
    >
      <span className="flex-1">
        <span className="block text-[15.5px] font-medium text-slate-50">More of ZeroTape</span>
        <span className="block text-[13.5px] leading-relaxed text-slate-500">
          Mail, the rules, receipts, your department&rsquo;s setup, and what ZeroTape does
          for you.
        </span>
      </span>
      <ChevronRight size={16} className="shrink-0 text-slate-400" />
    </button>
  )
}

// Jobs (beta.38): one page, one name — the name the navigation
// already used. What stands here is the person's OWN work, grouped
// Needs you / Waiting / Done: the jobs their ZeroTape is carrying
// (meetings, assignments) and their own tasks. The old shared
// "Tasks across the department" board is gone — it showed every
// seat the same list, with buttons nobody could read and a check
// at the end that was never the Dean's to make. The Dean's page
// adds exactly one more thing: "Across your department", a
// read-only oversight of every open job with its holder's name,
// and one action — Remind. Work is created by asking ZeroTape in
// the conversation, never by a form on this page.
export default function JobsPage() {
  const role = getRole()

  if (role === 'dean') {
    return (
      <div>
        <PageHead
          title="Jobs"
          intro="Your jobs first — what you hold, what you are waiting on, what is done — then the whole department at a glance."
        />
        <JobsPanel />
        <OversightPanel />
        <ClaimApprovals />
        <MoreLink />
      </div>
    )
  }

  if (role === 'assistant') {
    return (
      <div>
        <PageHead
          title="Jobs"
          intro="Your office jobs — what you hold, what you are waiting on, and what is done. Decisions are made in the conversation and kept in Decisions."
        />
        <JobsPanel />
        <ClaimApprovals />
        <MoreLink />
      </div>
    )
  }

  if (role === 'student') {
    return (
      <div>
        <PageHead
          title="Jobs"
          intro="Your jobs — what you hold, what you are waiting on, and what is done."
        />
        <JobsPanel />
        <ClaimApprovals />
        <MoreLink />
      </div>
    )
  }

  // Teacher and Mentor share this page completely — parity.
  return (
    <div>
      <PageHead
        title="Jobs"
        intro="Your jobs — what you hold, what you are waiting on, and what is done. Deadlines and notes live in each course."
      />
      <JobsPanel />
      <ClaimApprovals />
      <MoreLink />
    </div>
  )
}
