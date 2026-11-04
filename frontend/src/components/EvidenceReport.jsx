import { Eye, ShieldQuestion } from 'lucide-react'

// Shared renderer for Evidence Engine output (POST /evidence/jobs response
// and GET /evidence/jobs/{jid}/report share the same core fields).
//
// WORDING RULE (non-negotiable): the engine reports SIMILARITY EVIDENCE per
// method. Scores are shown per method, as raw 0–1 similarity values, never
// combined into a single figure, never as a "% of copying", and never as a
// verdict about any student. A teacher reviews and decides.
const METHOD_LABELS = {
  text_similarity: 'Text similarity',
  code_similarity: 'Code similarity',
  ast_similarity: 'AST (code structure) similarity',
  notebook_similarity: 'Notebook similarity',
}

function scoreTone(v) {
  if (v >= 0.6) return 'text-red-300'
  if (v >= 0.3) return 'text-zt-yellow'
  return 'text-slate-300'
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
          Methods reported separately:{' '}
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
                  <th className="py-1.5 pr-3 font-medium">Student alias</th>
                  <th className="py-1.5 pr-3 font-medium">Kind</th>
                  <th className="py-1.5 pr-3 font-medium">Starter code?</th>
                  <th className="py-1.5 font-medium">Parse status</th>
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
          <span className="font-medium text-slate-400">Starter-code coverage:</span>{' '}
          {report.excluded_boilerplate_note}
          {excluded.length > 0 && <> Excluded aliases: {excluded.join(', ')}.</>}
        </p>
      )}

      <div>
        <h3 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <Eye size={13} /> Pairwise similarity evidence
        </h3>
        {pairs.length === 0 ? (
          <p className="py-2 text-sm text-slate-500">
            No pair crossed the reporting threshold on any single method. That is evidence too — it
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
                            ? 'bg-red-500/15 text-red-300'
                            : 'bg-zt-yellow/15 text-zt-yellow'
                        }`}
                      >
                        review priority: {p.review_priority}
                      </span>
                    )}
                  </div>
                  <dl className="mt-2 space-y-1">
                    {scores.map(([k, v]) => (
                      <div key={k} className="flex items-baseline justify-between gap-3 text-xs">
                        <dt className="text-slate-400">{METHOD_LABELS[k] || k}</dt>
                        <dd className={`font-mono font-semibold ${scoreTone(v)}`}>
                          {Number(v).toFixed(3)}
                          <span className="ml-1 font-normal text-slate-500">similarity (0–1)</span>
                        </dd>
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
                      'Per-method evidence only — these numbers are never combined, and similarity alone does not establish how the work was produced.'}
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
            <span className="font-semibold text-zt-teal">Suggested next step (a viva):</span>{' '}
            {report.suggested_next_step}
          </p>
        </div>
      )}

      {report.disposition && (
        <p className="text-xs leading-relaxed text-slate-400">
          <span className="font-medium text-slate-300">Human disposition recorded:</span>{' '}
          <span className="font-mono">{report.disposition.disposition}</span> by{' '}
          {report.disposition.reviewer}
          {report.disposition.note && <> — “{report.disposition.note}”</>}
        </p>
      )}
    </div>
  )
}
