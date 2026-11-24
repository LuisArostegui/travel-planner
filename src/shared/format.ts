import type { IsoDate, TripDates } from '../domain'
import { strings } from './strings'

const dateRange = new Intl.DateTimeFormat(strings.locale, {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

const listFormat = new Intl.ListFormat(strings.locale, { type: 'conjunction' })

const dayOnly = new Intl.DateTimeFormat(strings.locale, { day: 'numeric', timeZone: 'UTC' })

const dayAndMonth = new Intl.DateTimeFormat(strings.locale, {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})

const shortDate = new Intl.DateTimeFormat(strings.locale, {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
})

function toUtcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00Z`)
}

/** "12–16 de marzo de 2026"; calendar dates are formatted in UTC so they never shift a day. */
export function formatTripDates(dates: TripDates): string {
  return dateRange.formatRange(toUtcDate(dates.start), toUtcDate(dates.end))
}

/** "22 nov"; a short day and month for compact labels. Formatted in UTC like formatTripDates. */
export function formatShortDate(date: IsoDate): string {
  return shortDate.format(toUtcDate(date))
}

/** "12–15 mar"; a compact range for stay labels. Formatted in UTC. */
export function formatShortRange(dates: TripDates): string {
  return shortDate.formatRange(toUtcDate(dates.start), toUtcDate(dates.end))
}

/** "a, b y c"; joins a list the Spanish way. */
export function formatList(items: readonly string[]): string {
  return listFormat.format(items)
}

/** Ends for «del {from} al {to}»: ["12", "16 de marzo"], ["30 de marzo", "2 de abril"] or both with year. */
export function formatRangeEnds(dates: TripDates): readonly [from: string, to: string] {
  const start = toUtcDate(dates.start)
  const end = toUtcDate(dates.end)
  if (dates.start.slice(0, 7) === dates.end.slice(0, 7)) {
    return [dayOnly.format(start), dayAndMonth.format(end)]
  }
  if (dates.start.slice(0, 4) === dates.end.slice(0, 4)) {
    return [dayAndMonth.format(start), dayAndMonth.format(end)]
  }
  return [dateRange.format(start), dateRange.format(end)]
}

const deleteKinds = ['activities', 'stays', 'ideas', 'notes', 'contacts'] as const

/** "Se borrarán 9 actividades, 2 estancias y 4 ideas."; zero counts are left out. */
export function formatDeleteSummary(
  counts: Readonly<Record<(typeof deleteKinds)[number], number>>,
): string {
  const parts: string[] = []
  let total = 0
  for (const kind of deleteKinds) {
    const n = counts[kind]
    if (n > 0) {
      parts.push(strings.deleteTrip.counts[kind](n))
      total += n
    }
  }
  if (total === 0) return strings.deleteTrip.empty
  return strings.deleteTrip.summary(formatList(parts), total)
}
