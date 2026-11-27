import { getRole } from '../api'
import TasksPanel from '../components/TasksPanel'
import JobsPanel from '../components/JobsPanel'
import PageHead from '../components/PageHead'
import { ClaimApprovals } from './AuthScreens'

// Tasks (beta.29): the old role desks — "The university", "Teaching
// desk", "Office tools", one route wearing three names — dissolved
// into this one page with one name for every role, reached from
// More. What each role sees is the same task record through its own
// filter: the Dean sees the department's tasks, the Dean's Assistant
// her office tasks, teachers and mentors the teaching tasks. The
// heavier instruments that shared the old desks (the what-if test,
// the brain's report card, the helpers panel) live in the Developer
// view now, where the machinery belongs. Since beta.30 the page also
// carries the Jobs list — the job spine's one surface (Needs you /
// Waiting / Done) — for every role, the caller's own jobs only. The
// interface law: as job kinds grow, this list is where they land;
// no kind gets a page of its own (docs/JOB_SPINE.md).
export default function TasksPage() {
  const role = getRole()

  if (role === 'dean') {
    return (
      <div>
        <PageHead
          title="Tasks"
          intro="Hand-done work across the department — opened by the helpers, checked before it counts as done."
        />
        <TasksPanel title="Tasks across the department" />
        <ClaimApprovals />
        <JobsPanel />
      </div>
    )
  }

  if (role === 'assistant') {
    return (
      <div>
        <PageHead
          title="Tasks"
          intro="Your office tasks. Decisions are made in the conversation and kept in Decisions."
        />
        <TasksPanel title="Your office tasks" ownerFilter="assistant" />
        <ClaimApprovals />
        <JobsPanel />
      </div>
    )
  }

  // Teacher and Mentor share this page completely — parity.
  return (
    <div>
      <PageHead
        title="Tasks"
        intro="Teaching tasks the helpers opened, finished by hand. Deadlines and notes live in each course."
      />
      <TasksPanel title="Teaching tasks" />
      <ClaimApprovals />
      <JobsPanel />
    </div>
  )
}
