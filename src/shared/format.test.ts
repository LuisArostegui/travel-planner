import { afterEach, describe, expect, it, vi } from 'vitest'
import { strings } from './strings'
import {
  formatDayLabel,
  formatDeleteSummary,
  formatList,
  currencySymbol,
  formatMoney,
  formatRangeEnds,
  formatShortRange,
  formatCopyTime,
} from './format'

describe('formatShortDate', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('gives the day and short month', async () => {
    const { formatShortDate } = await import('./format')
    expect(formatShortDate('2026-11-22')).toBe('22 nov')
    expect(formatShortDate('2026-01-01')).toBe('1 ene')
  })

  it('keeps the calendar day in a zone behind UTC', async () => {
    vi.stubEnv('TZ', 'America/Los_Angeles')
    vi.resetModules()
    const { formatShortDate } = await import('./format')
    expect(formatShortDate('2026-03-12')).toBe('12 mar')
  })
})

describe('formatDayLabel', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('gives weekday, day and short month without locale dots', () => {
    expect(formatDayLabel('2026-11-22')).toBe('dom 22 nov')
    expect(formatDayLabel('2026-03-01')).toBe('dom 1 mar')
  })

  it('keeps the calendar day in a zone behind UTC', async () => {
    vi.stubEnv('TZ', 'America/Los_Angeles')
    vi.resetModules()
    const { formatDayLabel: label } = await import('./format')
    expect(label('2026-11-22')).toBe('dom 22 nov')
  })
})

describe('formatList', () => {
  it('joins in Spanish with commas and y', () => {
    expect(formatList(['9 actividades', '2 estancias', '4 ideas'])).toBe(
      '9 actividades, 2 estancias y 4 ideas',
    )
    expect(formatList(['a', 'b'])).toBe('a y b')
    expect(formatList(['a'])).toBe('a')
  })
})

describe('formatShortRange', () => {
  it('gives a compact range', () => {
    expect(formatShortRange({ start: '2026-03-12', end: '2026-03-15' })).toBe('12–15 mar')
    // ICU puts thin spaces (U+2009) around the dash when the months differ.
    expect(formatShortRange({ start: '2026-03-30', end: '2026-04-02' })).toBe(
      '30 mar\u2009–\u20092 abr',
    )
  })
})

describe('formatRangeEnds', () => {
  it('words the ends of a range', () => {
    expect(formatRangeEnds({ start: '2026-03-12', end: '2026-03-16' })).toStrictEqual([
      '12',
      '16 de marzo',
    ])
    expect(formatRangeEnds({ start: '2026-03-30', end: '2026-04-02' })).toStrictEqual([
      '30 de marzo',
      '2 de abril',
    ])
    expect(formatRangeEnds({ start: '2026-12-30', end: '2027-01-02' })).toStrictEqual([
      '30 de diciembre de 2026',
      '2 de enero de 2027',
    ])
  })
})

describe('formatDeleteSummary', () => {
  const none = { activities: 0, stays: 0, ideas: 0, notes: 0, contacts: 0, checklist: 0 }

  it('lists non-zero counts in order', () => {
    expect(formatDeleteSummary({ ...none, activities: 9, stays: 2, ideas: 4 })).toBe(
      'Se borrarán 9 actividades, 2 estancias y 4 ideas.',
    )
    expect(
      formatDeleteSummary({
        ...none,
        activities: 9,
        stays: 2,
        ideas: 4,
        notes: 2,
        contacts: 1,
        checklist: 3,
      }),
    ).toBe('Se borrarán 9 actividades, 2 estancias, 4 ideas, 2 notas, 1 contacto y 3 tareas.')
  })

  it('uses singular forms and leaves zeros out', () => {
    expect(formatDeleteSummary({ ...none, activities: 1, stays: 1, ideas: 1 })).toBe(
      'Se borrarán 1 actividad, 1 estancia y 1 idea.',
    )
    expect(formatDeleteSummary({ ...none, ideas: 1 })).toBe('Se borrará 1 idea.')
    expect(formatDeleteSummary({ ...none, checklist: 1 })).toBe('Se borrará 1 tarea.')
  })

  it('says when the trip has nothing inside', () => {
    expect(formatDeleteSummary(none)).toBe(strings.deleteTrip.empty)
  })
})

describe('formatMoney', () => {
  // Intl separates the amount and the symbol with a no-break space.
  const plain = (text: string) => text.replace(/\s/g, ' ')

  it('formats minor units in the trip currency, the Spanish way', () => {
    expect(plain(formatMoney(4500, 'EUR'))).toBe('45 €')
    expect(plain(formatMoney(1250, 'EUR'))).toBe('12,50 €')
    expect(plain(formatMoney(0, 'EUR'))).toBe('0 €')
    expect(plain(formatMoney(12345678, 'EUR'))).toBe('123.456,78 €')
  })

  it('uses the minor unit of each currency', () => {
    expect(plain(formatMoney(1500, 'JPY'))).toBe('1500 ¥')
    expect(plain(formatMoney(999, 'USD'))).toBe('9,99 $')
    expect(plain(formatMoney(999, 'GBP'))).toBe('9,99 £')
  })
})

describe('currencySymbol', () => {
  it('gives the narrow symbol', () => {
    expect(currencySymbol('EUR')).toBe('€')
    expect(currencySymbol('JPY')).toBe('¥')
    expect(currencySymbol('GBP')).toBe('£')
  })
})

describe('formatCopyTime', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('gives day, month and time in the device time zone', () => {
    vi.stubEnv('TZ', 'Pacific/Auckland')
    expect(formatCopyTime('2026-11-30T09:42:00.000Z')).toBe('30 nov, 22:42')
  })
})
