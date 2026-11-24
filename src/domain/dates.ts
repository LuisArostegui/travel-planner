/**
 * Calendar dates as `YYYY-MM-DD` strings with no time zone: a trip day is the same
 * calendar date wherever the app is opened. Arithmetic runs in UTC to avoid DST shifts.
 */
export type IsoDate = string

/** Local wall-clock time as `HH:mm` (24-hour). */
export type LocalTime = string

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const LOCAL_TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const DAY_MS = 86_400_000

function toUtcMs(date: IsoDate): number {
  const match = ISO_DATE.exec(date)
  if (!match) return Number.NaN
  const [, year, month, day] = match.map(Number) as [number, number, number, number]
  const ms = Date.UTC(year, month - 1, day)
  const check = new Date(ms)
  const sameDate =
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  return sameDate ? ms : Number.NaN
}

function fromUtcMs(ms: number): IsoDate {
  return new Date(ms).toISOString().slice(0, 10)
}

/** Device-local calendar date of `now`, zero-padded `YYYY-MM-DD`. Not UTC. */
export function localIsoDate(now: Date): IsoDate {
  const year = String(now.getFullYear()).padStart(4, '0')
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** True for a real calendar date in `YYYY-MM-DD` form (rejects 2026-02-30). */
export function isIsoDate(value: string): boolean {
  return !Number.isNaN(toUtcMs(value))
}

export function isLocalTime(value: string): boolean {
  return LOCAL_TIME.test(value)
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const ms = toUtcMs(date)
  if (Number.isNaN(ms)) throw new RangeError(`Invalid ISO date: ${date}`)
  return fromUtcMs(ms + days * DAY_MS)
}

/** Whole days from `start` to `end` (negative when `end` is earlier), without listing dates. */
export function daysBetween(start: IsoDate, end: IsoDate): number {
  const startMs = toUtcMs(start)
  const endMs = toUtcMs(end)
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    throw new RangeError(`Invalid ISO date range: ${start}..${end}`)
  }
  return Math.round((endMs - startMs) / DAY_MS)
}

/** Every date from `start` to `end`, both included. Empty when `end` is before `start`. */
export function eachDateInRange(start: IsoDate, end: IsoDate): IsoDate[] {
  const startMs = toUtcMs(start)
  const endMs = toUtcMs(end)
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    throw new RangeError(`Invalid ISO date range: ${start}..${end}`)
  }
  const dates: IsoDate[] = []
  for (let ms = startMs; ms <= endMs; ms += DAY_MS) dates.push(fromUtcMs(ms))
  return dates
}
