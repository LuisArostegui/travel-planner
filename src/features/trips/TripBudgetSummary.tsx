import type { TripBudget } from '../../domain'
import { formatMoney } from '../../shared/format'
import { strings } from '../../shared/strings'

const copy = strings.budget

/**
 * "Coste previsto del viaje": placed activities plus stays, with the parts below when stays or
 * ideas have costs (ideas are shown apart and never added, D-25). Nothing when no cost exists.
 */
export function TripBudgetSummary({ budget, currency }: { budget: TripBudget; currency: string }) {
  const { activities, stays, total, ideas } = budget
  if (total === null && ideas === null) return null
  const money = (minor: number) => formatMoney(minor, currency)
  const parts =
    stays !== null || ideas !== null
      ? [
          activities !== null && copy.inActivities(money(activities)),
          stays !== null && copy.inStays(money(stays)),
          ideas !== null && copy.inIdeas(money(ideas)),
        ].filter((part) => part !== false)
      : []

  return (
    <div className="mt-6">
      <p className="text-meta text-pizarra">{copy.tripTitle}</p>
      {total === null ? (
        <p className="font-bold">{copy.noTotal}</p>
      ) : (
        <p className="font-display text-card tabular-nums">{money(total)}</p>
      )}
      {parts.length > 0 && (
        <p className="mt-1 text-meta text-pizarra tabular-nums">{parts.join(' · ')}</p>
      )}
    </div>
  )
}
