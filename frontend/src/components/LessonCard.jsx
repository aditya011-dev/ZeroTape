import { useState } from 'react'
import { PencilLine, ThumbsDown, ThumbsUp } from 'lucide-react'
import { api, getRole } from '../api'
import { ActionButton, fmtTs } from './ui'
import { humanize } from '../plain'

// One short lesson (micro-lesson) and its review controls — moved out of
// the old Teacher view unchanged (beta.21 extraction): a draft lesson is
// approved, edited-then-approved, or turned down by a teacher or mentor.
// Nothing reaches students until a person says yes.

const LESSON_STATUS = {
  DRAFT: 'border-zt-yellow/40 bg-zt-yellow/10 text-zt-yellow',
  APPROVED: 'border-zt-teal/40 bg-zt-teal/10 text-zt-teal',
  REJECTED: 'border-red-400/40 bg-red-400/10 text-red-300',
}

const LESSON_WORDS = { DRAFT: 'Waiting for a yes', APPROVED: 'Approved', REJECTED: 'Turned down' }

export default function LessonCard({ lesson: l, onReviewed }) {
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [title, setTitle] = useState(l.title)
  const [keyPoints, setKeyPoints] = useState((l.key_points || []).join('\n'))
  const [worked, setWorked] = useState(l.worked_example || '')
  const [checks, setChecks] = useState(
    (l.check_questions || []).map((cq) => (typeof cq === 'string' ? cq : cq.q || '')).join('\n')
  )

  async function review(disposition) {
    setBusy(disposition)
    setFeedback(null)
    try {
      const body = { reviewer: getRole(), disposition }
      if (disposition === 'approved_with_edits') {
        body.edits = {
          title: title.trim() || l.title,
          key_points: keyPoints.split('\n').map((s) => s.trim()).filter(Boolean),
          worked_example: worked,
          check_questions: checks.split('\n').map((s) => s.trim()).filter(Boolean),
        }
      }
      const out = await api.patch(`/misconceptions/lessons/${l.id}`, body)
      setFeedback({ ok: true, text: `Saved. The lesson is now: ${LESSON_WORDS[out.status] || out.status}.` })
      setEditing(false)
      onReviewed()
    } catch (e) {
      setFeedback({ ok: false, text: e.message })
    } finally {
      setBusy('')
    }
  }

  const inputCls =
    'w-full rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60'
  const labelCls = 'mb-1 block text-[11px] uppercase tracking-wide text-slate-500'

  return (
    <article className="rounded-lg border border-line bg-panel2 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${LESSON_STATUS[l.status] || LESSON_STATUS.DRAFT}`}
        >
          {LESSON_WORDS[l.status] || l.status}
        </span>
        <span className="font-mono text-[11px] text-slate-500">
          {l.id} · {l.module}
        </span>
        <span className="ml-auto text-[11px] text-slate-500">{fmtTs(l.created_at)}</span>
      </div>
      <h4 className="mt-2 text-sm font-semibold text-slate-100">{l.title}</h4>
      <p className="mt-0.5 text-xs text-slate-500">
        For question “{l.question}” · for students: {(l.audience || []).join(', ') || '—'}
      </p>
      {Array.isArray(l.key_points) && l.key_points.length > 0 && (
        <ul className="mt-2 list-inside list-disc space-y-0.5 text-sm text-slate-300">
          {l.key_points.map((k, i) => (
            <li key={i}>{k}</li>
          ))}
        </ul>
      )}
      {l.worked_example && (
        <p className="mt-2 whitespace-pre-wrap rounded-md bg-ink px-2.5 py-2 text-xs leading-relaxed text-slate-300">
          {l.worked_example}
        </p>
      )}
      {Array.isArray(l.check_questions) && l.check_questions.length > 0 && (
        <div className="mt-2 text-xs text-slate-400">
          <p className="font-medium text-slate-300">Check questions</p>
          <ul className="mt-1 list-inside list-disc space-y-0.5">
            {l.check_questions.map((cq, i) => (
              <li key={i}>
                {typeof cq === 'string' ? cq : cq.q}
                {cq && typeof cq === 'object' && cq.answer && (
                  <span className="text-slate-500"> — answer: {cq.answer}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {l.review && (
        <p className="mt-2 text-xs text-slate-500">
          Reviewed by {l.review.reviewer}: {humanize(l.review.disposition)}
        </p>
      )}

      {l.status === 'DRAFT' && !editing && (
        <div className="mt-3 flex flex-wrap gap-2">
          <ActionButton tone="approve" onClick={() => review('approved')} busy={busy === 'approved'}>
            <ThumbsUp size={13} /> Approve
          </ActionButton>
          <ActionButton onClick={() => setEditing(true)}>
            <PencilLine size={13} /> Change it
          </ActionButton>
          <ActionButton tone="reject" onClick={() => review('rejected')} busy={busy === 'rejected'}>
            <ThumbsDown size={13} /> Say no
          </ActionButton>
        </div>
      )}

      {l.status === 'DRAFT' && editing && (
        <div className="mt-3 space-y-2.5 border-t border-line/60 pt-3">
          <label className="block">
            <span className={labelCls}>Title</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
          </label>
          <label className="block">
            <span className={labelCls}>Key points (one per line)</span>
            <textarea value={keyPoints} onChange={(e) => setKeyPoints(e.target.value)} rows={3} className={inputCls} />
          </label>
          <label className="block">
            <span className={labelCls}>Worked example</span>
            <textarea value={worked} onChange={(e) => setWorked(e.target.value)} rows={3} className={inputCls} />
          </label>
          <label className="block">
            <span className={labelCls}>Check questions (one per line)</span>
            <textarea value={checks} onChange={(e) => setChecks(e.target.value)} rows={2} className={inputCls} />
          </label>
          <div className="flex flex-wrap gap-2">
            <ActionButton tone="approve" onClick={() => review('approved_with_edits')} busy={busy === 'approved_with_edits'}>
              <ThumbsUp size={13} /> Save changes & approve
            </ActionButton>
            <ActionButton onClick={() => setEditing(false)}>Cancel</ActionButton>
          </div>
        </div>
      )}
      {feedback && (
        <p className={`mt-2 text-xs leading-relaxed ${feedback.ok ? 'text-zt-teal' : 'text-red-400'}`}>
          {feedback.text}
        </p>
      )}
    </article>
  )
}

// ---------------- evidence queue + detail ----------------
