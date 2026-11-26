import { describe, expect, it } from 'vitest'
import { lisbonTrip, testDeps } from '../test/fixtures'
import { addActivity, removeActivity, updateActivity } from './activityEdit'
import type { Activity, Trip } from './schema'

const STAMP = '2026-04-01T08:00:00.000Z'

function byTitle(trip: Trip, title: string): Activity {
  const found = trip.activities.find((a) => a.title === title)
  if (!found) throw new Error(`Missing activity ${title}`)
  return found
}

describe('addActivity', () => {
  it('adds a dated activity with matching timestamps and leaves the input untouched', () => {
    const trip = lisbonTrip()
    const before = structuredClone(trip)
    const next = addActivity(trip, '2026-03-13', { title: 'Belém', time: '10:00' }, testDeps(STAMP))

    expect(next.activities).toHaveLength(trip.activities.length + 1)
    const added = byTitle(next, 'Belém')
    expect(added.date).toBe('2026-03-13')
    expect(added.time).toBe('10:00')
    expect(added.links).toEqual([])
    expect(next.updatedAt).toBe(added.createdAt)
    expect(next.updatedAt > trip.updatedAt).toBe(true)
    expect(trip).toEqual(before)
  })

  it('throws when the date is outside the trip', () => {
    expect(() => addActivity(lisbonTrip(), '2026-03-20', { title: 'X' })).toThrow()
  })
})

describe('updateActivity', () => {
  it('replaces title and time and drops the optional fields that are absent', () => {
    const trip = lisbonTrip()
    const before = byTitle(trip, 'Cena de despedida')
    const next = updateActivity(trip, before.id, { title: 'Cena', time: '20:30' }, testDeps(STAMP))
    const result = byTitle(next, 'Cena')

    expect(result.time).toBe('20:30')
    expect('category' in result).toBe(false)
    expect('bookingCode' in result).toBe(false)
    expect('cost' in result).toBe(false)
    expect('location' in result).toBe(false)
    expect(result.links).toEqual(before.links)
    expect(result.note).toBe(before.note)
    expect(result.date).toBe(before.date)
    expect(result.createdAt).toBe(before.createdAt)
    expect(next.updatedAt > trip.updatedAt).toBe(true)
  })

  it('sets category and booking code', () => {
    const trip = lisbonTrip()
    const tram = byTitle(trip, 'Tranvía 28')
    const next = updateActivity(
      trip,
      tram.id,
      { title: 'Tranvía 28', category: 'transport', bookingCode: 'TR-9' },
      testDeps(STAMP),
    )
    const result = byTitle(next, 'Tranvía 28')
    expect(result.category).toBe('transport')
    expect(result.bookingCode).toBe('TR-9')
  })

  it('sets a cost, keeping 0 as a cost', () => {
    const trip = lisbonTrip()
    const tram = byTitle(trip, 'Tranvía 28')
    const paid = updateActivity(trip, tram.id, { title: 'Tranvía 28', cost: 300 }, testDeps(STAMP))
    expect(byTitle(paid, 'Tranvía 28').cost).toBe(300)
    const free = updateActivity(paid, tram.id, { title: 'Tranvía 28', cost: 0 }, testDeps(STAMP))
    expect(byTitle(free, 'Tranvía 28').cost).toBe(0)
  })

  it('sets a location and rejects coordinates out of range', () => {
    const trip = lisbonTrip()
    const tram = byTitle(trip, 'Tranvía 28')
    const location = { coordinates: { latitude: 38.71, longitude: -9.13 } }
    const next = updateActivity(trip, tram.id, { title: 'Tranvía 28', location }, testDeps(STAMP))
    expect(byTitle(next, 'Tranvía 28').location).toEqual(location)
    const far = { coordinates: { latitude: 91, longitude: 0 } }
    expect(() => updateActivity(trip, tram.id, { title: 'T', location: far })).toThrow()
  })

  it('rejects a negative or fractional cost', () => {
    const trip = lisbonTrip()
    const tram = byTitle(trip, 'Tranvía 28')
    expect(() => updateActivity(trip, tram.id, { title: 'T', cost: -1 })).toThrow()
    expect(() => updateActivity(trip, tram.id, { title: 'T', cost: 1.5 })).toThrow()
  })

  it('throws for an unknown id', () => {
    expect(() => updateActivity(lisbonTrip(), 'missing', { title: 'X' })).toThrow()
  })
})

describe('removeActivity', () => {
  it('removes only the chosen activity', () => {
    const trip = lisbonTrip()
    const castle = byTitle(trip, 'Castillo de San Jorge')
    const next = removeActivity(trip, castle.id, testDeps(STAMP))

    expect(next.activities.map((a) => a.title).sort()).toEqual(
      ['Cena de despedida', 'Oceanário', 'Sintra', 'Tranvía 28'].sort(),
    )
    expect(next.updatedAt > trip.updatedAt).toBe(true)
  })

  it('throws for an unknown id', () => {
    expect(() => removeActivity(lisbonTrip(), 'missing')).toThrow()
  })
})

describe('updatedAt', () => {
  it('is strictly later than the trip even when the clock reads the same instant', () => {
    const trip = lisbonTrip()
    const same = { ...testDeps(), now: () => new Date(trip.updatedAt) }
    const id = byTitle(trip, 'Tranvía 28').id

    const added = addActivity(trip, '2026-03-13', { title: 'X' }, same)
    const updated = updateActivity(trip, id, { title: 'Tranvía' }, same)
    const removed = removeActivity(trip, id, same)

    for (const next of [added, updated, removed]) {
      expect(Date.parse(next.updatedAt)).toBeGreaterThan(Date.parse(trip.updatedAt))
    }
    expect(added.updatedAt).toBe(byTitle(added, 'X').createdAt)
  })
})
