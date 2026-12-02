import { addDays, daysBetween, isIsoDate, type IsoDate, type LocalTime } from './dates'
import { createId as defaultCreateId, type Id } from './ids'
import { tripSchema, type Activity, type Link, type Location, type Stay, type Trip } from './schema'
import type { CreateDeps } from './trip'

/** Editable fields of a stay (TP-23); absent optional fields are removed on update. */
export interface StayDetails {
  name: string
  checkIn: IsoDate
  checkOut: IsoDate
  checkInTime?: LocalTime
  checkOutTime?: LocalTime
  location?: Location
  phone?: string
  bookingCode?: string
  links: Link[]
  /** Minor units of the trip currency, counted whole in the trip total (D-25). */
  cost?: number
  note?: string
}

/** Now, but always strictly later than `previous`, so the trip's version moves on every write. */
function stampNow(deps: CreateDeps, previous: string): string {
  const now = (deps.now ?? (() => new Date()))().getTime()
  return new Date(Math.max(now, Date.parse(previous) + 1)).toISOString()
}

function findStay(trip: Trip, id: Id): Stay {
  const found = trip.stays.find((s) => s.id === id)
  if (!found) throw new Error(`Stay not found: ${id}`)
  return found
}

function byCheckIn(a: Stay, b: Stay): number {
  if (a.checkIn !== b.checkIn) return a.checkIn < b.checkIn ? -1 : 1
  return Date.parse(a.createdAt) - Date.parse(b.createdAt) || (a.id < b.id ? -1 : 1)
}

/** Adds a stay. Throws when it is not within the trip or checks out on or before check-in. */
export function addStay(trip: Trip, details: StayDetails, deps: CreateDeps = {}): Trip {
  const stamp = stampNow(deps, trip.updatedAt)
  const stay = { id: (deps.createId ?? defaultCreateId)(), ...details, createdAt: stamp }
  return tripSchema.parse({ ...trip, stays: [...trip.stays, stay], updatedAt: stamp })
}

/** Replaces the editable fields; `id` and `createdAt` are kept. */
export function updateStay(trip: Trip, id: Id, details: StayDetails, deps: CreateDeps = {}): Trip {
  const { createdAt } = findStay(trip, id)
  return tripSchema.parse({
    ...trip,
    stays: trip.stays.map((s) => (s.id === id ? { id, ...details, createdAt } : s)),
    updatedAt: stampNow(deps, trip.updatedAt),
  })
}

export function removeStay(trip: Trip, id: Id, deps: CreateDeps = {}): Trip {
  findStay(trip, id)
  return tripSchema.parse({
    ...trip,
    stays: trip.stays.filter((s) => s.id !== id),
    updatedAt: stampNow(deps, trip.updatedAt),
  })
}

/** Puts a deleted stay back at its old position (undo); the end when `index` is absent. */
export function restoreStay(trip: Trip, stay: Stay, index = Infinity, deps: CreateDeps = {}): Trip {
  const stays = trip.stays.filter((s) => s.id !== stay.id)
  stays.splice(Math.min(Math.max(index, 0), stays.length), 0, stay)
  return tripSchema.parse({
    ...trip,
    stays,
    updatedAt: stampNow(deps, trip.updatedAt),
  })
}

/**
 * How many nights a stay covers: from check-in to the night before check-out (D-20). Counted,
 * never listed, because a trip (and so a stay) can span millions of days.
 */
export function stayNightCount(stay: Pick<Stay, 'checkIn' | 'checkOut'>): number {
  return Math.max(0, daysBetween(stay.checkIn, stay.checkOut))
}

/** Stays that cover the night of `date`, by check-in. */
export function staysOnNight(trip: Pick<Trip, 'stays'>, date: IsoDate): Stay[] {
  return trip.stays.filter((s) => s.checkIn <= date && date < s.checkOut).sort(byCheckIn)
}

/**
 * A lane per stay for the band beside the route (D-41): overlapping stays sit side by side and
 * each keeps its lane for its whole span, so every band is continuous. Greedy by check-in;
 * `count` is the number of lanes the trip needs (0 without stays).
 */
export function stayLanes(stays: readonly Stay[]): { lanes: Map<Id, number>; count: number } {
  const ends: IsoDate[] = []
  const lanes = new Map<Id, number>()
  for (const stay of [...stays].sort(byCheckIn)) {
    let lane = ends.findIndex((end) => end <= stay.checkIn)
    if (lane < 0) lane = ends.length
    ends[lane] = stay.checkOut
    lanes.set(stay.id, lane)
  }
  return { lanes, count: ends.length }
}

export interface StayOverlap {
  stay: Stay
  /** First and last shared night, and how many there are. */
  first: IsoDate
  last: IsoDate
  count: number
}

/**
 * Other stays sharing a night with `candidate` (D-41): a warning, never a block. A changeover
 * day (one checks out, the other checks in) is not an overlap. The stay with the same id is
 * ignored, so editing a stay never overlaps itself.
 */
export function stayOverlaps(
  stays: readonly Stay[],
  candidate: Pick<Stay, 'checkIn' | 'checkOut'> & { id?: Id },
): StayOverlap[] {
  // A draft from the form may hold anything a date input gives (`''`, a five-digit year).
  if (!isIsoDate(candidate.checkIn) || !isIsoDate(candidate.checkOut)) return []
  if (candidate.checkOut <= candidate.checkIn) return []
  return stays
    .filter((s) => s.id !== candidate.id)
    .map((stay) => {
      const start = stay.checkIn > candidate.checkIn ? stay.checkIn : candidate.checkIn
      const end = stay.checkOut < candidate.checkOut ? stay.checkOut : candidate.checkOut
      const count = start < end ? daysBetween(start, end) : 0
      return { stay, first: start, last: count > 0 ? addDays(end, -1) : start, count }
    })
    .filter((overlap) => overlap.count > 0)
    .sort((a, b) => byCheckIn(a.stay, b.stay))
}

type NightsTrip = Pick<Trip, 'dates' | 'stays' | 'dismissedNights'>

/**
 * Whether `date` is a night to cover (D-33): a night of the trip (any date but the last) with
 * no stay and whose "¿Dónde duermes esta noche?" hint was not dismissed.
 */
export function isNightToCover(trip: NightsTrip, date: IsoDate): boolean {
  const { dates } = trip
  if (!dates || date < dates.start || date >= dates.end) return false
  return !trip.dismissedNights.includes(date) && staysOnNight(trip, date).length === 0
}

/**
 * How many nights to cover ("Faltan N noches por cubrir"). Counted from intervals, so a trip of
 * millions of days costs as much as its stays and dismissed nights.
 */
export function nightsToCoverCount(trip: NightsTrip): number {
  const { dates } = trip
  if (!dates) return 0
  // Merge the stays' nights [checkIn, checkOut) into disjoint intervals.
  const intervals = trip.stays
    .map((s) => [s.checkIn, s.checkOut] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
  const merged: [IsoDate, IsoDate][] = []
  for (const [start, end] of intervals) {
    const lastInterval = merged.at(-1)
    if (lastInterval && start <= lastInterval[1]) {
      if (end > lastInterval[1]) lastInterval[1] = end
    } else merged.push([start, end])
  }
  const covered = merged.reduce((sum, [start, end]) => sum + daysBetween(start, end), 0)
  const coveredDate = (date: IsoDate) => merged.some(([start, end]) => start <= date && date < end)
  const dismissed = new Set(trip.dismissedNights)
  const dismissedFree = [...dismissed].filter(
    (night) => night >= dates.start && night < dates.end && !coveredDate(night),
  ).length
  return Math.max(0, daysBetween(dates.start, dates.end) - covered - dismissedFree)
}

/** "No hace falta": the night's "¿Dónde duermes esta noche?" hint is dismissed. */
export function dismissNight(trip: Trip, night: IsoDate, deps: CreateDeps = {}): Trip {
  if (trip.dismissedNights.includes(night)) return trip
  return tripSchema.parse({
    ...trip,
    dismissedNights: [...trip.dismissedNights, night].sort(),
    updatedAt: stampNow(deps, trip.updatedAt),
  })
}

export type DayStop =
  { kind: 'activity'; activity: Activity } | { kind: 'checkIn' | 'checkOut'; stay: Stay }

/**
 * A day's list (D-32): `activities` (already in the default order) with the automatic check-out
 * and check-in stops of the stays. An activity with only an approximate time merges by it (D-109),
 * ranked like a fixed one. Timed stops go in time order (a check-out before activities
 * at the same time, a check-in after them); an untimed check-out opens the day and an untimed
 * check-in closes it. With `byTime: false` (another sort) every check-out opens the day and
 * every check-in closes it.
 */
export function dayStops(
  trip: Pick<Trip, 'stays'>,
  date: IsoDate,
  activities: readonly Activity[],
  { byTime = true }: { byTime?: boolean } = {},
): DayStop[] {
  const stays = [...trip.stays].sort(byCheckIn)
  const outs = stays.filter((s) => s.checkOut === date)
  const ins = stays.filter((s) => s.checkIn === date)
  // Another sort (cost, category) has no times to merge by: check-out opens, check-in closes.
  if (!byTime) {
    return [
      ...outs.map((stay): DayStop => ({ kind: 'checkOut', stay })),
      ...activities.map((activity): DayStop => ({ kind: 'activity', activity })),
      ...ins.map((stay): DayStop => ({ kind: 'checkIn', stay })),
    ]
  }
  type Keyed = { stop: DayStop; time: string; rank: number; order: number }
  const timed: Keyed[] = []
  const untimedActivities: DayStop[] = []
  activities.forEach((activity, order) => {
    const key = activity.time ?? activity.approxTime
    if (key) timed.push({ stop: { kind: 'activity', activity }, time: key, rank: 1, order })
    else untimedActivities.push({ kind: 'activity', activity })
  })
  outs.forEach((stay, order) => {
    if (stay.checkOutTime)
      timed.push({ stop: { kind: 'checkOut', stay }, time: stay.checkOutTime, rank: 0, order })
  })
  ins.forEach((stay, order) => {
    if (stay.checkInTime)
      timed.push({ stop: { kind: 'checkIn', stay }, time: stay.checkInTime, rank: 2, order })
  })
  timed.sort((a, b) =>
    a.time !== b.time ? (a.time < b.time ? -1 : 1) : a.rank - b.rank || a.order - b.order,
  )
  return [
    ...outs.filter((s) => !s.checkOutTime).map((stay): DayStop => ({ kind: 'checkOut', stay })),
    ...timed.map((item) => item.stop),
    ...untimedActivities,
    ...ins.filter((s) => !s.checkInTime).map((stay): DayStop => ({ kind: 'checkIn', stay })),
  ]
}
