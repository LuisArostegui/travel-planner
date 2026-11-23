import type { TripDates } from '../domain'
import { strings } from './strings'

const dateRange = new Intl.DateTimeFormat(strings.locale, {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

function toUtcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00Z`)
}

/** "12–16 de marzo de 2026"; calendar dates are formatted in UTC so they never shift a day. */
export function formatTripDates(dates: TripDates): string {
  return dateRange.formatRange(toUtcDate(dates.start), toUtcDate(dates.end))
}
