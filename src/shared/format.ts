import { currencyFractionDigits, type IsoDate, type TripDates } from '../domain'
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

const dayLabel = new Intl.DateTimeFormat(strings.locale, {
  weekday: 'short',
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

/** "dom 22 nov"; weekday, day and short month, without the dots the locale adds. Formatted in UTC. */
export function formatDayLabel(date: IsoDate): string {
  return dayLabel
    .formatToParts(toUtcDate(date))
    .filter((part) => part.type === 'weekday' || part.type === 'day' || part.type === 'month')
    .map((part) => part.value.replace(/[.,]$/, ''))
    .join(' ')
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

const deleteKinds = ['activities', 'stays', 'ideas', 'notes', 'contacts', 'checklist'] as const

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

const moneyFormats = new Map<string, Intl.NumberFormat>()

/**
 * "12,50 €" or "45 €": minor units (cents for EUR) of `currency`, with the narrow symbol
 * (£, ¥, $) the trip form shows; whole amounts drop ",00" as in the approved design.
 */
export function formatMoney(minor: number, currency: string): string {
  let format = moneyFormats.get(currency)
  if (!format) {
    format = new Intl.NumberFormat(strings.locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      trailingZeroDisplay: 'stripIfInteger',
    })
    moneyFormats.set(currency, format)
  }
  return format.format(minor / 10 ** currencyFractionDigits(currency))
}

/** "€", "¥": the narrow symbol of `currency`, for the cost field label. */
export function currencySymbol(currency: string): string {
  return (
    new Intl.NumberFormat(strings.locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
    })
      .formatToParts(0)
      .find((part) => part.type === 'currency')?.value ?? currency
  )
}

/** "30 nov, 10:42"; when the offline copy was saved, in the device's time zone. */
export function formatCopyTime(iso: string): string {
  // Built per call so it reads the device time zone as it is now.
  return new Intl.DateTimeFormat(strings.locale, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
    .format(new Date(iso))
    .replace(/\./g, '')
}
