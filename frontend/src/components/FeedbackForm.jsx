import { useState } from 'react'
import { Send } from 'lucide-react'
import { api, getRole } from '../api'
import { ActionButton, Panel } from './ui'
import { humanize } from '../plain'

const FEEDBACK_CATEGORIES = [
  'general',
  'workflow',
  'fairness',
  'deadline',
  'grading',
  'technical',
]

export default function FeedbackForm() {
  const [text, setText] = useState('')
  const [category, setCategory] = useState('general')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      const out = await api.post('/feedback', {
        text: text.trim(),
        submitter: getRole(),
        role: getRole(),
        category,
      })
      setMessage({
        ok: true,
        text: `Thanks — your note was saved (${out.feedback_id}). A person reads it. ${out.note_for_agents || ''}`,
      })
      setText('')
    } catch (err) {
      setMessage({ ok: false, text: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Say what is not working" kicker="Feedback">
      <p className="mb-3 text-xs leading-relaxed text-slate-500">
        For a person — your note never changes the helpers on its own. A person reads it and
        decides what to do.
      </p>
      <form onSubmit={submit} className="space-y-2.5">
        <textarea
          required
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="What should a person look at?"
          className="w-full rounded-md border border-line bg-ink px-3 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60"
        />
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-slate-400">
            Kind{' '}
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="ml-1 rounded-md border border-line bg-ink px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-zt-cyan/60"
            >
              {FEEDBACK_CATEGORIES.map((k) => (
                <option key={k} value={k}>
                  {humanize(k)}
                </option>
              ))}
            </select>
          </label>
          <ActionButton type="submit" busy={busy} className="ml-auto">
            <Send size={13} /> Send feedback
          </ActionButton>
        </div>
        {message && (
          <p className={`text-sm leading-relaxed ${message.ok ? 'text-zt-teal' : 'text-zt-rose'}`}>{message.text}</p>
        )}
      </form>
    </Panel>
  )
}
