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
function stampNow(deps: CreateDeps, previous: string): string {
  const now = (deps.now ?? (() => new Date()))().getTime()
  return new Date(Math.max(now, Date.parse(previous) + 1)).toISOString()
}

/** Adds an activity on a trip date. Throws when the date is outside the trip. */
export function addActivity(
  trip: Trip,
  date: IsoDate,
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
  const { time, cost, category, location, bookingCode, ...kept } = current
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
