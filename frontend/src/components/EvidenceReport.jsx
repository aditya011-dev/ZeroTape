import { Eye, ShieldQuestion } from 'lucide-react'
import { ChunkBar } from './ui'
import { humanize } from '../plain'

// Shared renderer for Evidence Engine output (POST /evidence/jobs response
// and GET /evidence/jobs/{jid}/report share the same core fields).
//
// WORDING RULE (non-negotiable): the engine reports SIMILARITY EVIDENCE per
// method. Scores are shown per method, as raw 0–1 similarity values, never
// combined into a single figure, never as a "% of copying", and never as a
// verdict about any student. A teacher reviews and decides.
const METHOD_LABELS = {
  text_similarity: 'Wording match',
  code_similarity: 'Code match',
  ast_similarity: 'Code shape match (structure, ignoring names)',
  notebook_similarity: 'Notebook match',
}

function scoreTone(v) {
  if (v >= 0.6) return 'text-zt-rose'
  if (v >= 0.3) return 'text-zt-yellow'
  return 'text-slate-300'
}

function scoreBarTone(v) {
  if (v >= 0.6) return 'rose'
  if (v >= 0.3) return 'amber'
  return 'blue'
}

export default function EvidenceReport({ report }) {
  if (!report) return null
  const inventory = report.inventory || []
  const pairs = report.pairs || []
  const methods = report.methods_reported_separately || report.methods_available || []
  const excluded = report.excluded_starter || []

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-zt-cyan/30 bg-zt-cyan/5 px-3 py-2.5 text-xs leading-relaxed text-slate-300">
        <span className="font-semibold text-zt-cyan">Similarity evidence — not a verdict.</span>{' '}
        {report.disclaimer ||
          'Each method is reported separately and the scores must never be combined into a single percentage. A teacher reviews this evidence and decides what it means.'}
      </div>

      {methods.length > 0 && (
        <p className="text-xs text-slate-500">
          Checks reported separately:{' '}
          <span className="text-slate-400">{methods.join(' · ')}</span>
        </p>
      )}

      {inventory.length > 0 && (
        <div>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Submissions in this job
          </h3>
          <div className="zt-scroll overflow-x-auto">
            <table className="w-full min-w-[380px] text-left text-xs">
              <thead>
                <tr className="border-b border-line text-slate-500">
                  <th className="py-1.5 pr-3 font-medium">Student</th>
                  <th className="py-1.5 pr-3 font-medium">File type</th>
                  <th className="py-1.5 pr-3 font-medium">Starter/template?</th>
                  <th className="py-1.5 font-medium">Could we read it?</th>
                </tr>
              </thead>
              <tbody>
                {inventory.map((s, i) => (
                  <tr key={i} className="border-b border-line/60 text-slate-300 last:border-0">
                    <td className="py-1.5 pr-3 font-mono">{s.student_alias}</td>
                    <td className="py-1.5 pr-3">{s.kind}</td>
                    <td className="py-1.5 pr-3">{s.is_starter ? 'yes — excluded' : 'no'}</td>
                    <td className="py-1.5">{s.parse_status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {report.excluded_boilerplate_note && (
        <p className="text-xs leading-relaxed text-slate-500">
          <span className="font-medium text-slate-400">Starter files:</span>{' '}
          {report.excluded_boilerplate_note}
          {excluded.length > 0 && <> Left out: {excluded.join(', ')}.</>}
        </p>
      )}

      <div>
        <h3 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <Eye size={13} /> How similar each pair looks
        </h3>
        {pairs.length === 0 ? (
          <p className="py-2 text-sm text-slate-500">
            No pair scored high enough on any single check to be flagged. That is evidence too — it
            does not clear or accuse anyone; it simply means nothing here needs a closer look.
          </p>
        ) : (
          <div className="space-y-2.5">
            {pairs.map((p, i) => {
              const scores = Object.entries(p).filter(([k]) => k.endsWith('_similarity'))
              return (
                <article key={i} className="rounded-lg border border-line bg-panel2 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-zt-cyan">
                      {p.a} ↔ {p.b}
                    </span>
                    <span className="rounded bg-ink px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-slate-400">
                      {p.kind}
                    </span>
                    {p.review_priority && (
                      <span
                        className={`ml-auto rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          p.review_priority === 'high'
                            ? 'bg-zt-rose/15 text-zt-rose'
                            : 'bg-zt-yellow/15 text-zt-yellow'
                        }`}
                      >
                        {p.review_priority === 'high' ? 'look at this first' : 'worth a look'}
                      </span>
                    )}
                  </div>
                  <dl className="mt-2.5 space-y-3">
                    {scores.map(([k, v]) => (
                      <div key={k}>
                        <div className="flex items-baseline justify-between gap-3 text-xs">
                          <dt className="text-slate-400">{METHOD_LABELS[k] || k}</dt>
                          <dd className={`font-mono text-sm font-semibold ${scoreTone(v)}`}>
                            {Number(v).toFixed(3)}
                            <span className="ml-1 text-[11px] font-normal text-slate-500">match score (0–1)</span>
                          </dd>
                        </div>
                        <ChunkBar pct={Number(v) * 100} tone={scoreBarTone(Number(v))} mini className="mt-1.5" />
                      </div>
                    ))}
                  </dl>
                  {p.matched_excerpt && (
                    <p className="mt-2 text-xs text-slate-500">
                      One shared fragment:{' '}
                      <span className="rounded bg-ink px-1.5 py-0.5 font-mono text-[11px] text-slate-300">
                        {p.matched_excerpt}
                      </span>
                    </p>
                  )}
                  <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
                    {p.methods_note ||
                      'Each score stands on its own — these numbers are never added together, and looking similar does not show how the work was made.'}
                  </p>
                </article>
              )
            })}
          </div>
        )}
      </div>

      {report.suggested_next_step && (
        <div className="flex items-start gap-2 rounded-lg border border-zt-teal/30 bg-zt-teal/5 px-3 py-2.5 text-xs leading-relaxed text-slate-300">
          <ShieldQuestion size={15} className="mt-0.5 shrink-0 text-zt-teal" />
          <p>
            <span className="font-semibold text-zt-teal">What to do next:</span>{' '}
            {report.suggested_next_step}
          </p>
        </div>
      )}

      {report.disposition && (
        <p className="text-xs leading-relaxed text-slate-400">
          <span className="font-medium text-slate-300">What the teacher decided:</span>{' '}
          {humanize(report.disposition.disposition)} by{' '}
          {report.disposition.reviewer}
          {report.disposition.note && <> — “{report.disposition.note}”</>}
        </p>
      )}
    </div>
  )
}
