import { useState } from 'react'
import { getRole } from '../api'
import AgentsAtWork from '../components/AgentsAtWork'
import BrainSummary from '../components/BrainSummary'
import DigestPanel from '../components/DigestPanel'
import AtRiskPanel from '../components/AtRiskPanel'
import MisconceptionsPanel from '../components/MisconceptionsPanel'
import FeedbackForm from '../components/FeedbackForm'
import TasksPanel from '../components/TasksPanel'
import { CountsStrip, TwinPanel } from '../components/UniversityPanels'
import PageHead from '../components/PageHead'

// The role's desk (beta.21): everything the old consoles carried that
// is not the conversation itself — the Dean's counts, what-if test,
// brain and helpers; the Assistant's office tasks; the teacher's and
// mentor's digest, lessons, at-risk list and feedback form. All of it
// kept whole, on one designed page per role.
export default function MorePage({ health, healthError, refreshHealth }) {
  const role = getRole()
  const [lessonsNonce, setLessonsNonce] = useState(0)

  if (role === 'dean') {
    return (
      <div>
        <PageHead
          kicker="The Dean's desk"
          title="The university, in full."
          intro="The counts, the what-if test, the brain's own report card and the six helpers — the heavier instruments, kept together here so the conversation can stay calm."
        />
        <div className="space-y-5">
          <CountsStrip health={health} healthError={healthError} refreshHealth={refreshHealth} />
          <TwinPanel />
          <BrainSummary />
          <AgentsAtWork />
          <TasksPanel title="Tasks across the university" />
        </div>
      </div>
    )
  }

  if (role === 'assistant') {
    return (
      <div>
        <PageHead
          kicker="The office desk"
          title="Office tools."
          intro="The tasks that keep the Dean's office running. Decisions themselves are made on the Decisions page, with their full records."
        />
        <div className="space-y-5">
          <TasksPanel title="Your office tasks" ownerFilter="assistant" />
          <AgentsAtWork />
        </div>
      </div>
    )
  }

  // Teacher and Mentor share this desk completely — parity.
  return (
    <div>
      <PageHead
        kicker="The teaching desk"
        title="Your week, your lessons, your students."
        intro="The weekly digest, the shared mistakes and the short lessons drafted from them, the students who need a look, and your tasks — everything the conversation pointed at, in full."
      />
      <div className="space-y-5">
        <DigestPanel kicker="Your week" />
        <MisconceptionsPanel
          key={lessonsNonce}
          onLessonsChanged={() => setLessonsNonce((n) => n + 1)}
        />
        <AtRiskPanel />
        <TasksPanel title="Teaching tasks" />
        <FeedbackForm />
      </div>
    </div>
  )
}
