import { eachDateInRange, type IsoDate, type LocalTime } from './dates'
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

/** One day per date in the trip range; none for an undated trip. */
export function tripDays(trip: Pick<Trip, 'dates'>): TripDay[] {
  if (!trip.dates) return []
  return eachDateInRange(trip.dates.start, trip.dates.end).map((date, index) => ({
    date,
    number: index + 1,
  }))
}

/**
 * Compares two creation timestamps by the instant they describe. Stored timestamps may carry
 * a UTC offset, so text order is not time order (10:00+02:00 is before 09:00Z).
 */
function compareCreatedAt(a: Activity, b: Activity): number {
  return Date.parse(a.createdAt) - Date.parse(b.createdAt)
}

/**
 * Default order within a day: by time, then untimed activities last, each group in
 * creation order. Manual ordering within a day is an open decision (see docs/domain-model.md).
 */
export function compareByDefaultOrder(a: Activity, b: Activity): number {
  if (a.time !== undefined && b.time !== undefined && a.time !== b.time) {
    return a.time < b.time ? -1 : 1
  }
  if (a.time !== undefined && b.time === undefined) return -1
  if (a.time === undefined && b.time !== undefined) return 1
  return compareCreatedAt(a, b)
}

export function activitiesOnDay(trip: Pick<Trip, 'activities'>, date: IsoDate): Activity[] {
  return trip.activities.filter((a) => a.date === date).sort(compareByDefaultOrder)
}

/** Ideas are activities without a day; the newest appears first. */
export function tripIdeas(trip: Pick<Trip, 'activities'>): Activity[] {
  return trip.activities.filter((a) => a.date === null).sort((a, b) => compareCreatedAt(b, a))
}
