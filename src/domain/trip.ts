import { addDays, daysBetween, type IsoDate, type LocalTime } from './dates'
import { createId as defaultCreateId, type Id } from './ids'
import {
  activitySchema,
  DEFAULT_CURRENCY,
  tripSchema,
  type Activity,
  type Trip,
  type TripDates,
} from './schema'

/** Injectable sources of time and identity, so creation is deterministic in tests. */
export interface CreateDeps {
  now?: () => Date
  createId?: () => Id
}

export interface NewTripInput {
  destination: string
  name?: string
  dates?: TripDates | null
  currency?: string
}

/** Builds a valid trip. Throws a `ZodError` when the input breaks a domain rule. */
export function createTrip(input: NewTripInput, deps: CreateDeps = {}): Trip {
  const now = (deps.now ?? (() => new Date()))().toISOString()
  const name = input.name?.trim()
  return tripSchema.parse({
    id: (deps.createId ?? defaultCreateId)(),
    destination: input.destination,
    ...(name ? { name } : {}),
    dates: input.dates ?? null,
    currency: input.currency ?? DEFAULT_CURRENCY,
    activities: [],
    stays: [],
    notes: [],
    contacts: [],
    dismissedNights: [],
    checklist: [],
    createdAt: now,
    updatedAt: now,
  })
}

export interface NewActivityInput {
  title: string
  /** A trip date, or `null` to create an idea. */
  date: IsoDate | null
  time?: LocalTime
}

/** Quick-add: title and optional time; details are added later (D-26). */
export function createActivity(input: NewActivityInput, deps: CreateDeps = {}): Activity {
  return activitySchema.parse({
    id: (deps.createId ?? defaultCreateId)(),
    title: input.title,
    date: input.date,
    ...(input.time ? { time: input.time } : {}),
    links: [],
    createdAt: (deps.now ?? (() => new Date()))().toISOString(),
  })
}

export function tripDisplayName(trip: Trip): string {
  return trip.name ?? trip.destination
}

/** A trip day is derived from the trip dates; it holds no data of its own. */
export interface TripDay {
  date: IsoDate
  /** 1-based position in the trip ("Día 1"). */
  number: number
}

/**
 * One day per date in the trip range; none for an undated trip. `limit` caps how many days
 * are built, so a very long trip does not allocate every date when only a few are shown.
 */
export function tripDays(trip: Pick<Trip, 'dates'>, limit = Infinity): TripDay[] {
  if (!trip.dates) return []
  const { start, end } = trip.dates
  const count = Math.max(0, Math.min(limit, daysBetween(start, end) + 1))
  return Array.from({ length: count }, (_, index) => ({
    date: addDays(start, index),
    number: index + 1,
  }))
}

/** The trip day that falls on `today`, or `undefined` when today is outside the trip or it is undated. */
export function todayInTrip(trip: Pick<Trip, 'dates'>, today: IsoDate): TripDay | undefined {
  if (!trip.dates) return undefined
  const offset = daysBetween(trip.dates.start, today)
  if (offset < 0 || offset > daysBetween(trip.dates.start, trip.dates.end)) return undefined
  return { date: today, number: offset + 1 }
}

/**
 * Compares two creation timestamps by the instant they describe. Stored timestamps may carry
 * a UTC offset, so text order is not time order (10:00+02:00 is before 09:00Z).
 */
function compareCreatedAt(a: Activity, b: Activity): number {
  return Date.parse(a.createdAt) - Date.parse(b.createdAt)
}

/**
 * Default order within a day: by `time ?? approxTime`, then activities without either last.
 * At the same minute a fixed time goes before an approximate one; remaining ties follow
 * creation order, then id.
 */
export function compareByDefaultOrder(a: Activity, b: Activity): number {
  const keyA = a.time ?? a.approxTime
  const keyB = b.time ?? b.approxTime
  if (keyA !== undefined && keyB !== undefined && keyA !== keyB) return keyA < keyB ? -1 : 1
  if (keyA !== undefined && keyB === undefined) return -1
  if (keyA === undefined && keyB !== undefined) return 1
  if (a.time !== undefined && b.time === undefined) return -1
  if (a.time === undefined && b.time !== undefined) return 1
  const byCreation = compareCreatedAt(a, b)
  if (byCreation !== 0) return byCreation
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

export function activitiesOnDay(trip: Pick<Trip, 'activities'>, date: IsoDate): Activity[] {
  return trip.activities.filter((a) => a.date === date).sort(compareByDefaultOrder)
}

/** Ideas are activities without a day; the newest appears first. */
export function tripIdeas(trip: Pick<Trip, 'activities'>): Activity[] {
  return trip.activities.filter((a) => a.date === null).sort((a, b) => compareCreatedAt(b, a))
}
