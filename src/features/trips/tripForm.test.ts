import { describe, expect, it } from 'vitest'
import { createTrip } from '../../domain'
import { testDeps } from '../../test/fixtures'
import { TRIP_CURRENCIES, currencyOptions, validateTripForm, type TripFormValues } from './tripForm'

function values(overrides: Partial<TripFormValues> = {}): TripFormValues {
  return { destination: 'Lisboa', name: '', start: '', end: '', currency: 'EUR', ...overrides }
}

describe('validateTripForm', () => {
  it('destination only gives an undated trip in euros without a name', () => {
    expect(validateTripForm(values())).toStrictEqual({
      ok: true,
      input: { destination: 'Lisboa', dates: null, currency: 'EUR' },
    })
  })

  it('trims the destination and the name', () => {
    const result = validateTripForm(values({ destination: '  Lisboa  ', name: '  Escapada  ' }))
    expect(result).toMatchObject({
      ok: true,
      input: { destination: 'Lisboa', name: 'Escapada' },
    })
  })

  it('omits a name that is only spaces', () => {
    const result = validateTripForm(values({ name: '   ' }))
    expect(result).toStrictEqual({
      ok: true,
      input: { destination: 'Lisboa', dates: null, currency: 'EUR' },
    })
  })

  it('accepts a valid range and the chosen currency', () => {
    expect(
      validateTripForm(values({ start: '2026-03-12', end: '2026-03-16', currency: 'GBP' })),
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
    expect(validateTripForm(values({ start: '2026-03-12', end: '2026-03-12' }))).toMatchObject({
      ok: true,
      input: { dates: { start: '2026-03-12', end: '2026-03-12' } },
    })
  })

  it('requires a destination, also when it is only spaces', () => {
    expect(validateTripForm(values({ destination: '' }))).toStrictEqual({
      ok: false,
      errors: { destination: 'destinationRequired' },
    })
    expect(validateTripForm(values({ destination: '   ' }))).toStrictEqual({
      ok: false,
      errors: { destination: 'destinationRequired' },
    })
  })

  it('asks for the end when only the start is set', () => {
    expect(validateTripForm(values({ start: '2026-03-12' }))).toStrictEqual({
      ok: false,
      errors: { end: 'endMissing' },
    })
  })

  it('asks for the start when only the end is set', () => {
    expect(validateTripForm(values({ end: '2026-03-16' }))).toStrictEqual({
      ok: false,
      errors: { start: 'startMissing' },
    })
  })

  it('rejects an end before the start', () => {
    expect(validateTripForm(values({ start: '2026-11-24', end: '2026-11-22' }))).toStrictEqual({
      ok: false,
      errors: { end: 'endBeforeStart' },
    })
  })

  it('reports an empty destination and a date error together', () => {
    expect(validateTripForm(values({ destination: '', start: '2026-03-12' }))).toStrictEqual({
      ok: false,
      errors: { destination: 'destinationRequired', end: 'endMissing' },
    })
  })

  it('lists currencies in canvas order', () => {
    expect([...TRIP_CURRENCIES]).toStrictEqual(['EUR', 'USD', 'JPY', 'GBP'])
  })

  it('accepts a currency outside the list', () => {
    expect(validateTripForm(values({ currency: 'CHF' }))).toStrictEqual({
      ok: true,
      input: { destination: 'Lisboa', dates: null, currency: 'CHF' },
    })
  })

  it('currencyOptions adds a stored code that is not in the list, last', () => {
    expect(currencyOptions('CHF')).toStrictEqual(['EUR', 'USD', 'JPY', 'GBP', 'CHF'])
    expect(currencyOptions('GBP')).toStrictEqual(['EUR', 'USD', 'JPY', 'GBP'])
    expect(currencyOptions()).toStrictEqual(['EUR', 'USD', 'JPY', 'GBP'])
  })

  it('its result is accepted by createTrip', () => {
    const result = validateTripForm(values({ currency: 'USD' }))
    if (!result.ok) throw new Error('expected a valid form')
    const trip = createTrip(result.input, testDeps())
    expect(trip).toMatchObject({ destination: 'Lisboa', dates: null, currency: 'USD' })
    expect(trip).not.toHaveProperty('name')
  })

  it('rejects a date with more than four year digits instead of comparing it', () => {
    expect(validateTripForm(values({ start: '2026-03-12', end: '10000-01-01' }))).toStrictEqual({
      ok: false,
      errors: { end: 'dateInvalid' },
    })
  })

  it('rejects a date that does not exist, on its own field', () => {
    expect(validateTripForm(values({ start: '2026-02-30' }))).toStrictEqual({
      ok: false,
      errors: { start: 'dateInvalid' },
    })
  })

  it('an incomplete date control is invalid, not empty', () => {
    expect(validateTripForm(values({ end: '' }), { end: true })).toStrictEqual({
      ok: false,
      errors: { end: 'dateInvalid' },
    })
    expect(
      validateTripForm(values({ start: '2026-03-12', end: '' }), { start: false, end: true }),
    ).toStrictEqual({ ok: false, errors: { end: 'dateInvalid' } })
  })
})
