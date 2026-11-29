import { currencyFractionDigits } from './budget'
import { tripSchema, type Activity, type Stay, type Trip, type TripDates } from './schema'
import { compareByDefaultOrder } from './trip'

export interface TripEditInput {
  destination: string
  /** Absent: the display name falls back to the destination. */
  name?: string
  dates: TripDates | null
  currency: string
}

export interface TripEditPlan {
  /** The trip to save, or `null` while stays block the change. */
  trip: Trip | null
  /** Activities that will become ideas, with their current (old) dates, in date and default order. */
  movedToIdeas: Activity[]
  /** Stays outside the new range (or every stay when the dates are removed). */
  blockingStays: Stay[]
  currencyChanged: boolean
  /**
   * The new currency has fewer decimals and some cost had a fraction that was rounded away
   * (12,50 € becomes 13 ¥). Amounts are never converted: the number people see stays.
   */
  costsRounded: boolean
  /**
   * Some cost would no longer be a safe integer in the new currency's minor units (for example
   * a huge yen amount moved to euros). The change is blocked: `trip` is `null`.
   */
  costsOverflow: boolean
  /** True when the input changes nothing (destination, name, dates and currency all equal). */
  unchanged: boolean
}

export interface TripContentCounts {
  /** Dated activities. */
  activities: number
  /** Activities with `date: null`. */
  ideas: number
  stays: number
  notes: number
  contacts: number
  /** Trip tasks, pending and completed alike. */
  checklist: number
}

function sameDates(a: TripDates | null, b: TripDates | null): boolean {
  if (a === null || b === null) return a === b
  return a.start === b.start && a.end === b.end
}

function compareMoved(a: Activity, b: Activity): number {
  if (a.date !== b.date) return (a.date ?? '') < (b.date ?? '') ? -1 : 1
  return compareByDefaultOrder(a, b)
}

/**
 * Applies an edit of destination, name, dates and currency. Activities that leave the new
 * range become ideas (only `date` is cleared); stays outside it block the change. The rebuilt
 * trip is parsed with `tripSchema`, so a bug here throws instead of saving an invalid trip.
 */
export function planTripEdit(
  trip: Trip,
  input: TripEditInput,
  deps: { now?: () => Date } = {},
): TripEditPlan {
  const now = deps.now ?? (() => new Date())
  const { dates } = input
  const inRange = (date: string) => dates !== null && date >= dates.start && date <= dates.end

  const movedToIdeas = trip.activities
    .filter((a) => a.date !== null && !inRange(a.date))
    .sort(compareMoved)
  const blockingStays = trip.stays
    .filter((s) => !inRange(s.checkIn) || !inRange(s.checkOut))
    .sort((a, b) => (a.checkIn < b.checkIn ? -1 : a.checkIn > b.checkIn ? 1 : 0))

  const name = input.name
  const unchanged =
    input.destination === trip.destination &&
    name === trip.name &&
    sameDates(dates, trip.dates) &&
    input.currency === trip.currency

  // Costs are minor units, so a currency with other decimals rescales them to keep the amount
  // people see ("no se convierten: solo cambia la moneda"): 45 € (4500) is 45 ¥ (45).
  const shift = currencyFractionDigits(input.currency) - currencyFractionDigits(trip.currency)
  // Set by `rescale` below; an object, so the checks after the maps see the updates.
  const scaled = { rounded: false, overflow: false }
  const rescale = <T extends { cost?: number }>(item: T): T => {
    if (shift === 0 || item.cost === undefined) return item
    const cost = Math.round(item.cost * 10 ** shift)
    if (!Number.isSafeInteger(cost)) {
      scaled.overflow = true
      return item
    }
    if (cost * 10 ** -shift !== item.cost) scaled.rounded = true
    return { ...item, cost }
  }
  const activities = trip.activities.map(rescale)
  const stays = trip.stays.map(rescale)

  const base = {
    movedToIdeas,
    blockingStays,
    currencyChanged: input.currency !== trip.currency,
    costsRounded: scaled.rounded,
    costsOverflow: scaled.overflow,
    unchanged,
  }
  if (blockingStays.length > 0 || scaled.overflow) return { trip: null, ...base }

  const moved = new Set(movedToIdeas)
  const next = tripSchema.parse({
    id: trip.id,
    destination: input.destination,
    ...(name === undefined ? {} : { name }),
    dates,
    currency: input.currency,
    activities: trip.activities.map((a, i) => {
      const rescaled = activities[i] ?? a
      return moved.has(a) ? { ...rescaled, date: null } : rescaled
    }),
    dismissedNights: trip.dismissedNights.filter(
      (night) => dates !== null && night >= dates.start && night < dates.end,
    ),
    stays,
    notes: trip.notes,
    contacts: trip.contacts,
    checklist: trip.checklist,
    createdAt: trip.createdAt,
    updatedAt: now().toISOString(),
  })
  return { trip: next, ...base }
}

export function tripContentCounts(trip: Trip): TripContentCounts {
  const ideas = trip.activities.filter((a) => a.date === null).length
  return {
    activities: trip.activities.length - ideas,
    ideas,
    stays: trip.stays.length,
    notes: trip.notes.length,
    contacts: trip.contacts.length,
    checklist: trip.checklist.length,
  }
}

/** Earliest check-in to latest check-out among `stays`; null when there are none. */
export function staysSpan(stays: readonly Stay[]): TripDates | null {
  const [first, ...others] = stays
  if (first === undefined) return null
  let start = first.checkIn
  let end = first.checkOut
  for (const stay of others) {
    if (stay.checkIn < start) start = stay.checkIn
    if (stay.checkOut > end) end = stay.checkOut
  }
  return { start, end }
}
