import { useState } from 'react'
import { BookOpen } from 'lucide-react'
import { api } from '../api'
import { useApi } from '../hooks'
import { ActionButton, Panel, PanelState } from './ui'
import LessonCard from './LessonCard'

export default function MisconceptionsPanel({ onLessonsChanged }) {
  const clustersQ = useApi('/misconceptions')
  const lessonsQ = useApi('/misconceptions/lessons')
  const clusters = clustersQ.data?.clusters || []
  const lessons = Array.isArray(lessonsQ.data) ? lessonsQ.data : []
  const [drafting, setDrafting] = useState('')
  const [note, setNote] = useState(null)

  async function draft(clusterId) {
    setDrafting(clusterId)
    setNote(null)
    try {
      const lesson = await api.post(`/misconceptions/${clusterId}/micro-lesson`)
      setNote({ ok: true, text: `Draft created: “${lesson.title}” — it is waiting at the top of this page for a teacher or mentor to say yes.` })
      lessonsQ.refresh()
      onLessonsChanged?.()
    } catch (e) {
      setNote({ ok: false, text: e.message })
    } finally {
      setDrafting('')
    }
  }

  function reviewed() {
    lessonsQ.refresh()
    onLessonsChanged?.()
  }

  return (
    <Panel title="Shared mistakes & short lessons" kicker="Shared mistakes">
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        {clustersQ.data?.method ||
          'Students are grouped by the exact question or topic they got wrong, biggest group first.'}{' '}
        Drafting a short lesson never sends anything to students — a teacher or mentor reviews
        and approves it first.
      </p>
      <PanelState
        loading={clustersQ.loading}
        error={clustersQ.error}
        empty={!clustersQ.loading && !clustersQ.error && clusters.length === 0}
        emptyText="No shared mistakes right now — when students keep missing the same question, it shows up here so you can draft a short lesson."
        onRetry={clustersQ.refresh}
      />
      {clusters.length > 0 && (
        <div className="space-y-2.5">
          {clusters.map((c) => (
            <article key={c.cluster_id} className="rounded-lg border border-line bg-panel2 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-ink px-2 py-0.5 font-mono text-[11px] text-zt-cyan">{c.module}</span>
                <span className="text-sm font-medium text-slate-100">{c.topic}</span>
                <span className="ml-auto text-xs text-slate-500">
                  {c.wrong} of {c.attempts} attempts wrong · {c.size} student(s)
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Question: <span className="text-slate-200">{c.question}</span>
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Students who missed it: {(c.students_wrong || []).join(', ') || '—'}
              </p>
              <div className="mt-2.5">
                <ActionButton onClick={() => draft(c.cluster_id)} busy={drafting === c.cluster_id}>
                  <BookOpen size={13} /> Draft a 5-minute lesson
                </ActionButton>
              </div>
            </article>
          ))}
        </div>
      )}
      {note && (
        <p className={`mt-3 text-sm leading-relaxed ${note.ok ? 'text-zt-teal' : 'text-zt-rose'}`}>{note.text}</p>
      )}

      <div className="mt-5 border-t border-line/60 pt-4">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
          All short lessons — drafts and finished reviews
        </h3>
        <PanelState
          loading={lessonsQ.loading}
          error={lessonsQ.error}
          empty={!lessonsQ.loading && !lessonsQ.error && lessons.length === 0}
          emptyText="No short lessons drafted yet. Draft one from a group above."
          onRetry={lessonsQ.refresh}
        />
        {lessons.length > 0 && (
          <div className="space-y-2.5">
            {[...lessons].reverse().map((l) => (
              <LessonCard key={l.id} lesson={l} onReviewed={reviewed} />
            ))}
          </div>
        )}
      </div>
    </Panel>
  )
}
