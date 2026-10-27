import { useState } from 'react'
import { api, asArray } from '../api'
import { useLoad } from '../hooks/useLoad'
import { useRole } from '../context/RoleContext'
import { Panel, States, StatusBadge, btnPrimary, btnGhost, input, label } from '../components/ui'
import ContractCard from '../components/ContractCard'

const TASK_FLOW = ['Triaged', 'Planned', 'AwaitingApproval', 'InProgress', 'Blocked', 'Escalated', 'ResolvedPendingVerification', 'Resolved', 'Cancelled']

export default function Assistant() {
  const { role } = useRole()
  const contracts = useLoad(() => api.contracts(), [role])
  const policy = useLoad(() => api.policy(), [role])
  const tasks = useLoad(() => api.tasks(), [role])
  const feedback = useLoad(() => api.feedback(), [role])

  const list = asArray(contracts.data, 'contracts')
  const queue = list.filter((c) => ['ESCALATED', 'VOTING', 'PROPOSED', 'OBJECTED', 'COUNTERED'].includes(c.status))
  const taskList = asArray(tasks.data, 'tasks')
  const feedbackList = asArray(feedback.data, 'feedback', 'items')
  const rules = policy.data?.rules || policy.data || {}
  const banned = policy.data?.banned_features || policy.data?.fairness?.banned_features || []

  const [taskBusy, setTaskBusy] = useState('')
  const [taskErr, setTaskErr] = useState('')
  async function transition(task, to) {
    setTaskBusy(task.task_id || task.id); setTaskErr('')
    try { await api.transitionTask(task.task_id || task.id, to, 'Assistant'); tasks.reload() }
    catch (e) { setTaskErr(e.message) } finally { setTaskBusy('') }
  }

  const [fbBusy, setFbBusy] = useState('')
  async function reviewFb(f, disposition) {
    const id = f.feedback_id || f.id
    setFbBusy(id)
    try { await api.reviewFeedback(id, 'Assistant', disposition); feedback.reload() } finally { setFbBusy('') }
  }

  // New task form
  const [title, setTitle] = useState('')
  const [owner, setOwner] = useState('')
  const [taskMsg, setTaskMsg] = useState('')
  async function createTask(e) {
    e.preventDefault(); setTaskMsg('')
    try {
      await api.createTask({ title, owner: owner || 'Assistant' }, `web-${Date.now()}`)
      setTitle(''); setTaskMsg('Task created.'); tasks.reload()
    } catch (err) { setTaskMsg(err.message) }
  }

  return (
    <div className="space-y-4">
      <Panel title="Decision queue" sub="Work this queue so the Dean only sees what truly needs them. Each item shows the policy check and the Auditor's result.">
        <States loading={contracts.loading} error={contracts.error} onRetry={contracts.reload}
          isEmpty={!contracts.loading && !contracts.error && queue.length === 0} emptyText="Queue is clear — no contracts waiting for a decision.">
          <div className="space-y-3">
            {queue.map((c) => (
              <div key={c.contract_id}>
                <div className="mb-1.5 flex flex-wrap gap-2 text-xs">
                  <span className="rounded-md border border-zt-line bg-zt-ink px-2 py-0.5 text-zt-muted">
                    Policy: max extension {rules.max_extension_days ?? 7} days · TA cap {rules.ta_budget_cap ?? 1}/term · max {rules.max_rounds ?? 3} rounds
                  </span>
                  <span className="rounded-md border border-zt-line bg-zt-ink px-2 py-0.5 text-zt-muted">
                    Auditor: {(c.objections || []).some((o) => o.by === 'Auditor')
                      ? (c.objections.find((o) => o.by === 'Auditor')?.hard_veto ? '⛔ HARD VETO' : '⚠ objected — see card')
                      : '✓ no objection'}
                  </span>
                  {c.policy_check && <span className="rounded-md border border-zt-line bg-zt-ink px-2 py-0.5 text-zt-muted">check: {String(c.policy_check)}</span>}
                </div>
                <ContractCard contract={c} canDecide defaultBy="Assistant" onChanged={contracts.reload} />
              </div>
            ))}
          </div>
        </States>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Policy & Fairness Firewall" sub="The rules every contract is checked against. Banned features can never be used in reasoning — the Auditor hard-vetoes them.">
          <States loading={policy.loading} error={policy.error} onRetry={policy.reload}
            isEmpty={!policy.loading && !policy.error && !policy.data} emptyText="No policy returned.">
            <dl className="space-y-1 text-sm">
              {Object.entries(rules).filter(([, v]) => typeof v !== 'object').map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4"><dt className="text-zt-muted">{k}</dt><dd className="font-mono text-white">{String(v)}</dd></div>
              ))}
            </dl>
            {banned.length > 0 && (
              <div className="mt-3">
                <p className="text-xs font-semibold text-zt-danger">⛔ Banned features (never used)</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {banned.map((b) => <span key={b} className="rounded-md border border-zt-danger/40 bg-zt-danger/10 px-2 py-0.5 font-mono text-[11px] text-zt-danger">{b}</span>)}
                </div>
              </div>
            )}
          </States>
        </Panel>

        <Panel title="Create a task" sub="Tasks follow: New → Triaged → Planned → Awaiting approval → In progress → Resolved pending verification → Resolved.">
          <form onSubmit={createTask} className="grid gap-3">
            <div>
              <label className={label} htmlFor="task-title">Title</label>
              <input id="task-title" className={input} value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="e.g. Book room for CS201 revision session" />
            </div>
            <div>
              <label className={label} htmlFor="task-owner">Owner</label>
              <input id="task-owner" className={input} value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="Assistant" />
            </div>
            <button className={btnPrimary + ' py-2'}>Create task</button>
            {taskMsg && <p className="text-xs text-zt-muted">{taskMsg}</p>}
          </form>
        </Panel>
      </div>

      <Panel title="Tasks" sub="Move tasks through the workflow. Invalid transitions are rejected by the backend.">
        {taskErr && <p className="mb-2 text-xs text-zt-danger" role="alert">{taskErr}</p>}
        <States loading={tasks.loading} error={tasks.error} onRetry={tasks.reload}
          isEmpty={!tasks.loading && !tasks.error && taskList.length === 0} emptyText="No tasks yet.">
          <div className="space-y-2">
            {taskList.map((t) => {
              const id = t.task_id || t.id
              const state = t.state || t.status
              return (
                <div key={id} className="rounded-xl border border-zt-line bg-zt-panel2 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium text-white">{t.title || id} <span className="text-xs font-normal text-zt-muted">· {t.owner || 'unassigned'}{t.deadline ? ` · due ${t.deadline}` : ''}</span></p>
                    <StatusBadge status={state} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {TASK_FLOW.filter((s) => s !== state).map((s) => (
                      <button key={s} className={btnGhost} disabled={taskBusy === id} onClick={() => transition(t, s)}>→ {s}</button>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </States>
      </Panel>

      <Panel title="Feedback review queue" sub="Feedback never changes agent behaviour until a human reviews it here. Unreviewed feedback has zero effect on agents.">
        <States loading={feedback.loading} error={feedback.error} onRetry={feedback.reload}
          isEmpty={!feedback.loading && !feedback.error && feedbackList.length === 0} emptyText="No feedback submitted yet.">
          <div className="space-y-2">
            {feedbackList.map((f) => {
              const id = f.feedback_id || f.id
              const reviewed = f.reviewed || f.disposition || f.status === 'reviewed'
              return (
                <div key={id} className="rounded-xl border border-zt-line bg-zt-panel2 px-4 py-3 text-sm">
                  <p className="text-white">{f.text || f.message || f.content || '(no text)'}</p>
                  <p className="mt-1 text-xs text-zt-muted">from {f.by || f.author || '—'}{f.contract_id ? ` · contract ${f.contract_id}` : ''} · {reviewed ? `reviewed: ${f.disposition || f.status}` : '⏳ unreviewed — no effect on agents'}</p>
                  {!reviewed && (
                    <div className="mt-2 flex gap-2">
                      <button className={btnPrimary} disabled={fbBusy === id} onClick={() => reviewFb(f, 'accepted')}>Accept</button>
                      <button className={btnGhost} disabled={fbBusy === id} onClick={() => reviewFb(f, 'rejected')}>Reject</button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </States>
      </Panel>
    </div>
  )
}
