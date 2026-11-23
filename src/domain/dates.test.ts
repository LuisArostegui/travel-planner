import { describe, expect, it } from 'vitest'
import { addDays, eachDateInRange, isIsoDate, isLocalTime } from './dates'

describe('calendar dates', () => {
  it('accepts real dates and rejects impossible or malformed ones', () => {
    expect(isIsoDate('2028-02-29')).toBe(true)
    expect(isIsoDate('2026-02-29')).toBe(false)
    expect(isIsoDate('2026-13-01')).toBe(false)
    expect(isIsoDate('2026-3-1')).toBe(false)
    expect(isIsoDate('2026-03-01T00:00')).toBe(false)
  })

  it('lists every date in a range, across month ends and the DST change', () => {
    expect(eachDateInRange('2026-03-28', '2026-04-02')).toEqual([
      '2026-03-28',
      '2026-03-29',
      '2026-03-30',
      '2026-03-31',
      '2026-04-01',
      '2026-04-02',
    ])
    expect(eachDateInRange('2026-03-12', '2026-03-12')).toEqual(['2026-03-12'])
    expect(eachDateInRange('2026-03-12', '2026-03-11')).toEqual([])
  })

  it('adds days without time-zone drift', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('validates 24-hour HH:mm times', () => {
    expect(isLocalTime('09:30')).toBe(true)
    expect(isLocalTime('23:59')).toBe(true)
    expect(isLocalTime('24:00')).toBe(false)
    expect(isLocalTime('9:30')).toBe(false)
  })
})
