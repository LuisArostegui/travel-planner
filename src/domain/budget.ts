import type { IsoDate } from './dates'
import type { Trip } from './schema'

/**
 * Budget rules (D-25). Costs are integers in minor units of the trip currency, so sums never
 * round. A sum is `null` when no item has a cost: "no cost" is not the same as a cost of 0.
 */
export function sumCosts(items: readonly { cost?: number }[]): number | null {
  return items.reduce<number | null>(
    (sum, item) => (item.cost === undefined ? sum : (sum ?? 0) + item.cost),
    null,
  )
}

function addCosts(...sums: (number | null)[]): number | null {
  return sums.reduce<number | null>(
    (total, sum) => (sum === null ? total : (total ?? 0) + sum),
    null,
  )
}

/** Cost of a day: the activities placed on it. Stays and ideas never count here. */
export function dayCost(trip: Pick<Trip, 'activities'>, date: IsoDate): number | null {
  return sumCosts(trip.activities.filter((a) => a.date === date))
}

export interface TripBudget {
  /** Every activity placed on a day. */
  activities: number | null
  /** Every stay, counted whole (never split by nights). */
  stays: number | null
  /** Placed activities plus stays. */
  total: number | null
  /** Ideas (no day), shown apart and never in the total. */
  ideas: number | null
}

export function tripBudget(trip: Pick<Trip, 'activities' | 'stays'>): TripBudget {
  const activities = sumCosts(trip.activities.filter((a) => a.date !== null))
  const stays = sumCosts(trip.stays)
  return {
    activities,
    stays,
    total: addCosts(activities, stays),
    ideas: sumCosts(trip.activities.filter((a) => a.date === null)),
  }
}

/** Digits of the currency's minor unit: 2 for EUR (cents), 0 for JPY. */
export function currencyFractionDigits(currency: string): number {
  return (
    new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
      .maximumFractionDigits ?? 2
  )
}
