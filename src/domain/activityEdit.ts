import type { IsoDate, LocalTime } from './dates'
import type { Id } from './ids'
import {
  tripSchema,
  type Activity,
  type ActivityCategory,
  type Link,
  type Location,
  type Trip,
} from './schema'
import { createActivity, type CreateDeps } from './trip'

export interface ActivityDetails {
  title: string
  time?: LocalTime
  /** "Hacia las": places an untimed activity in the day's order; refused together with `time`. */
  approxTime?: LocalTime
  /** Minor units of the trip currency; absent means no cost, which is not 0. */
  cost?: number
  category?: ActivityCategory
  location?: Location
  bookingCode?: string
  /** Replaces the list when present; kept as it is when absent (quick-add). */
  links?: Link[]
}

function findActivity(trip: Trip, id: Id): Activity {
  const found = trip.activities.find((a) => a.id === id)
  if (!found) throw new Error(`Activity not found: ${id}`)
  return found
}

/** Now, but always strictly later than `previous`, so the trip's version moves on every write. */
export function stampNow(deps: CreateDeps, previous: string): string {
  const now = (deps.now ?? (() => new Date()))().getTime()
  return new Date(Math.max(now, Date.parse(previous) + 1)).toISOString()
}

/**
 * Adds an activity on a trip date, or an idea when `date` is `null` (TP-21). Throws when the
 * date is outside the trip.
 */
export function addActivity(
  trip: Trip,
  date: IsoDate | null,
  details: Pick<ActivityDetails, 'title' | 'time'>,
  deps: CreateDeps = {},
): Trip {
  const stamp = stampNow(deps, trip.updatedAt)
  const activity = createActivity(
    { title: details.title, date, ...(details.time ? { time: details.time } : {}) },
    { ...deps, now: () => new Date(stamp) },
  )
  return tripSchema.parse({
    ...trip,
    activities: [...trip.activities, activity],
    updatedAt: stamp,
  })
}

/** Replaces the editable fields; absent optional fields are removed. Other fields are kept. */
export function updateActivity(
  trip: Trip,
  id: Id,
  details: ActivityDetails,
  deps: CreateDeps = {},
): Trip {
  const current = findActivity(trip, id)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { time, approxTime, cost, category, location, bookingCode, ...kept } = current
  const updated = { ...kept, ...details }
  return tripSchema.parse({
    ...trip,
    activities: trip.activities.map((a) => (a.id === id ? updated : a)),
    updatedAt: stampNow(deps, trip.updatedAt),
  })
}

export function removeActivity(trip: Trip, id: Id, deps: CreateDeps = {}): Trip {
  findActivity(trip, id)
  return tripSchema.parse({
    ...trip,
    activities: trip.activities.filter((a) => a.id !== id),
    updatedAt: stampNow(deps, trip.updatedAt),
  })
}

/**
 * Places an activity (usually an idea) on a trip date with the chosen time, or untimed when
 * `time` is absent (TP-21). A fixed `time` replaces the approximate time (D-108); without one,
 * `approxTime` is kept. Every other field is kept. Throws when the date is outside the trip.
 */
export function placeActivity(
  trip: Trip,
  id: Id,
  date: IsoDate,
  time: LocalTime | undefined,
  deps: CreateDeps = {},
): Trip {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { time: _previous, ...found } = findActivity(trip, id)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { approxTime, ...withoutApprox } = found
  const placed = time ? { ...withoutApprox, date, time } : { ...found, date }
  return tripSchema.parse({
    ...trip,
    activities: trip.activities.map((a) => (a.id === id ? placed : a)),
    updatedAt: stampNow(deps, trip.updatedAt),
  })
}

/** Moves an activity back to ideas: only `date` is cleared, the time and the approximate time are kept (D-19). */
export function returnToIdeas(trip: Trip, id: Id, deps: CreateDeps = {}): Trip {
  const current = findActivity(trip, id)
  return tripSchema.parse({
    ...trip,
    activities: trip.activities.map((a) => (a.id === id ? { ...current, date: null } : a)),
    updatedAt: stampNow(deps, trip.updatedAt),
  })
}

/** Puts back a stored copy of an activity (undo after placing or returning it). */
export function restoreActivity(trip: Trip, activity: Activity, deps: CreateDeps = {}): Trip {
  findActivity(trip, activity.id)
  return tripSchema.parse({
    ...trip,
    activities: trip.activities.map((a) => (a.id === activity.id ? activity : a)),
    updatedAt: stampNow(deps, trip.updatedAt),
  })
}
