import { describe, expect, expectTypeOf, it } from 'vitest'
import type { Activity, ActivityCategory, IsoDate, Stay, Trip, TripDates } from '.'
import { isTripId } from '.'

describe('domain types', () => {
  it('make optional data explicit', () => {
    expectTypeOf<Trip['dates']>().toEqualTypeOf<TripDates | null>()
    expectTypeOf<Activity['date']>().toEqualTypeOf<IsoDate | null>()
    expectTypeOf<Activity['category']>().toEqualTypeOf<ActivityCategory | undefined>()
    expectTypeOf<ActivityCategory>().toEqualTypeOf<'transport' | 'food' | 'visit'>()
  })

  it('keep optional fields absent rather than undefined', () => {
    // With exactOptionalPropertyTypes, an optional field cannot be set to undefined explicitly.
    expectTypeOf<{ cost: undefined }>().not.toExtend<Pick<Activity, 'cost'>>()
    expectTypeOf<{ cost: 1500 }>().toExtend<Pick<Activity, 'cost'>>()
    expectTypeOf<Stay['checkIn']>().toEqualTypeOf<IsoDate>()
  })
})

describe('trip ids', () => {
  it('accept UUIDs', () => {
    expect(isTripId(crypto.randomUUID())).toBe(true)
    expect(isTripId('00000000-0000-4000-8000-999999999999')).toBe(true)
  })

  it('reject empty text and non-UUIDs', () => {
    expect(isTripId('')).toBe(false)
    expect(isTripId('abc')).toBe(false)
  })
})
