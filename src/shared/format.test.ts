import { afterEach, describe, expect, it, vi } from 'vitest'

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
