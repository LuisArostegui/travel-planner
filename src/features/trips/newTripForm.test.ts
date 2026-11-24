import { describe, expect, it } from 'vitest'
import { createTrip } from '../../domain'
import { testDeps } from '../../test/fixtures'
import { TRIP_CURRENCIES, validateNewTrip, type NewTripFormValues } from './newTripForm'

function values(overrides: Partial<NewTripFormValues> = {}): NewTripFormValues {
  return { destination: 'Lisboa', name: '', start: '', end: '', currency: 'EUR', ...overrides }
}

describe('validateNewTrip', () => {
  it('destination only gives an undated trip in euros without a name', () => {
    expect(validateNewTrip(values())).toStrictEqual({
      ok: true,
      input: { destination: 'Lisboa', dates: null, currency: 'EUR' },
    })
  })

  it('trims the destination and the name', () => {
    const result = validateNewTrip(values({ destination: '  Lisboa  ', name: '  Escapada  ' }))
    expect(result).toMatchObject({
      ok: true,
      input: { destination: 'Lisboa', name: 'Escapada' },
    })
  })

  it('omits a name that is only spaces', () => {
    const result = validateNewTrip(values({ name: '   ' }))
    expect(result).toStrictEqual({
      ok: true,
      input: { destination: 'Lisboa', dates: null, currency: 'EUR' },
    })
  })

  it('accepts a valid range and the chosen currency', () => {
    expect(
      validateNewTrip(values({ start: '2026-03-12', end: '2026-03-16', currency: 'GBP' })),
    ).toStrictEqual({
      ok: true,
      input: {
        destination: 'Lisboa',
        dates: { start: '2026-03-12', end: '2026-03-16' },
        currency: 'GBP',
      },
    })
  })

  it('accepts a same-day range', () => {
    expect(validateNewTrip(values({ start: '2026-03-12', end: '2026-03-12' }))).toMatchObject({
      ok: true,
      input: { dates: { start: '2026-03-12', end: '2026-03-12' } },
    })
  })

  it('requires a destination, also when it is only spaces', () => {
    expect(validateNewTrip(values({ destination: '' }))).toStrictEqual({
      ok: false,
      errors: { destination: 'destinationRequired' },
    })
    expect(validateNewTrip(values({ destination: '   ' }))).toStrictEqual({
      ok: false,
      errors: { destination: 'destinationRequired' },
    })
  })

  it('asks for the end when only the start is set', () => {
    expect(validateNewTrip(values({ start: '2026-03-12' }))).toStrictEqual({
      ok: false,
      errors: { end: 'endMissing' },
    })
  })

  it('asks for the start when only the end is set', () => {
    expect(validateNewTrip(values({ end: '2026-03-16' }))).toStrictEqual({
      ok: false,
      errors: { start: 'startMissing' },
    })
  })

  it('rejects an end before the start', () => {
    expect(validateNewTrip(values({ start: '2026-11-24', end: '2026-11-22' }))).toStrictEqual({
      ok: false,
      errors: { end: 'endBeforeStart' },
    })
  })

  it('reports an empty destination and a date error together', () => {
    expect(validateNewTrip(values({ destination: '', start: '2026-03-12' }))).toStrictEqual({
      ok: false,
      errors: { destination: 'destinationRequired', end: 'endMissing' },
    })
  })

  it('lists currencies in canvas order', () => {
    expect([...TRIP_CURRENCIES]).toStrictEqual(['EUR', 'USD', 'JPY', 'GBP'])
  })

  it('its result is accepted by createTrip', () => {
    const result = validateNewTrip(values({ currency: 'USD' }))
    if (!result.ok) throw new Error('expected a valid form')
    const trip = createTrip(result.input, testDeps())
    expect(trip).toMatchObject({ destination: 'Lisboa', dates: null, currency: 'USD' })
    expect(trip).not.toHaveProperty('name')
  })

  it('rejects a date with more than four year digits instead of comparing it', () => {
    expect(validateNewTrip(values({ start: '2026-03-12', end: '10000-01-01' }))).toStrictEqual({
      ok: false,
      errors: { end: 'dateInvalid' },
    })
  })

  it('rejects a date that does not exist, on its own field', () => {
    expect(validateNewTrip(values({ start: '2026-02-30' }))).toStrictEqual({
      ok: false,
      errors: { start: 'dateInvalid' },
    })
  })

  it('an incomplete date control is invalid, not empty', () => {
    expect(validateNewTrip(values({ end: '' }), { end: true })).toStrictEqual({
      ok: false,
      errors: { end: 'dateInvalid' },
    })
    expect(
      validateNewTrip(values({ start: '2026-03-12', end: '' }), { start: false, end: true }),
    ).toStrictEqual({ ok: false, errors: { end: 'dateInvalid' } })
  })
})
