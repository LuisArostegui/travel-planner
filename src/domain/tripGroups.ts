import { daysBetween, type IsoDate } from './dates'
import { tripDisplayName } from './trip'
import type { Trip } from './schema'

export interface TripGroups {
  inProgress: Trip[]
  upcoming: Trip[]
  undated: Trip[]
  past: Trip[]
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b)
}

/** Start ascending, then end ascending, then name. */
function compareAscending(a: Trip, b: Trip): number {
  if (a.dates && b.dates) {
    if (a.dates.start !== b.dates.start) return a.dates.start < b.dates.start ? -1 : 1
    if (a.dates.end !== b.dates.end) return a.dates.end < b.dates.end ? -1 : 1
  }
  return compareText(tripDisplayName(a), tripDisplayName(b))
}

/** End descending, then start descending, then name. */
function comparePast(a: Trip, b: Trip): number {
  if (a.dates && b.dates) {
    if (a.dates.end !== b.dates.end) return a.dates.end < b.dates.end ? 1 : -1
    if (a.dates.start !== b.dates.start) return a.dates.start < b.dates.start ? 1 : -1
  }
  return compareText(tripDisplayName(a), tripDisplayName(b))
}

/** Creation instant descending: the newest trip first. */
function compareNewestFirst(a: Trip, b: Trip): number {
  return Date.parse(b.createdAt) - Date.parse(a.createdAt)
}

/** Splits trips into the dashboard groups (D-29). Ranges are inclusive; the input is not mutated. */
export function groupTrips(trips: readonly Trip[], today: IsoDate): TripGroups {
  const groups: TripGroups = { inProgress: [], upcoming: [], undated: [], past: [] }
  for (const trip of trips) {
    if (!trip.dates) groups.undated.push(trip)
    else if (trip.dates.start <= today && today <= trip.dates.end) groups.inProgress.push(trip)
    else if (today < trip.dates.start) groups.upcoming.push(trip)
    else groups.past.push(trip)
  }
  groups.inProgress.sort(compareAscending)
  groups.upcoming.sort(compareAscending)
  groups.undated.sort(compareNewestFirst)
  groups.past.sort(comparePast)
  return groups
}

/**
 * 1-based day of `today` within the trip, or null when undated or outside the range.
 * Computed arithmetically: stored ranges have no length cap, so dates are never listed here.
 */
export function tripDayNumber(trip: Pick<Trip, 'dates'>, today: IsoDate): number | null {
  const { dates } = trip
  if (!dates || today < dates.start || today > dates.end) return null
  return daysBetween(dates.start, today) + 1
}

/** Number of days in the trip, both ends included; 0 for an undated trip. */
export function tripDayCount(trip: Pick<Trip, 'dates'>): number {
  return trip.dates ? daysBetween(trip.dates.start, trip.dates.end) + 1 : 0
}
