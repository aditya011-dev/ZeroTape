import { ChunkBar } from './ui'

// The fairness part of a what-if test, in plain words: after the change,
// how many students in each class group would be at risk of failing? If
// one group carries much more than the others, that is said plainly at
// the top in rose; otherwise the change is called fair, in lime. Every
// number is shown as "out of 100", never as a bare percentage.
export default function TwinFairness({ slice }) {
  if (!slice) return null
  const groups = slice.groups || {}
  const average = Number(slice.average_negative_impact_rate || 0)
  const worstRate = Number(slice.worst_group_rate || 0)
  const flagged = !!slice.disparity_flag

  return (
    <div>
      {flagged ? (
        <p className="text-base font-semibold leading-relaxed text-zt-rose">
          One group carries too much: {slice.worst_group} — {Math.round(worstRate * 100)} out of
          100 students at risk of failing after this change, against an average of{' '}
          {Math.round(average * 100)} out of 100.
        </p>
      ) : (
        <p className="text-base font-semibold leading-relaxed text-zt-teal">
          This change looks fair. No group carries much more than the others — on average{' '}
          {Math.round(average * 100)} out of 100 students at risk.
        </p>
      )}

      <div className="mt-3 space-y-3">
        {Object.entries(groups).map(([cohort, group]) => {
          const rate = Number(group.negative_impact_rate || 0)
          const isWorst = flagged && cohort === slice.worst_group
          return (
            <div key={cohort}>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-sm text-slate-200">
                  {cohort} · {group.n} students tested
                </span>
                <span className={`ml-auto text-sm font-medium ${isWorst ? 'text-zt-rose' : 'text-slate-300'}`}>
                  {Math.round(rate * 100)} out of 100 at risk
                </span>
              </div>
              <ChunkBar pct={rate * 100} tone={isWorst ? 'rose' : 'blue'} className="mt-1.5" />
            </div>
          )
        })}
      </div>

      {slice.note && <p className="mt-3 text-xs leading-relaxed text-slate-500">{slice.note}</p>}
      {slice.banned_feature_guard && (
        <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{slice.banned_feature_guard}</p>
      )}
    </div>
  )
}
