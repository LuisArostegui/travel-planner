import { describe, expect, it } from 'vitest'
import { testDeps } from '../test/fixtures'
import { groupTrips, tripDayCount, tripDayNumber } from './tripGroups'
import { createTrip, tripDisplayName } from './trip'
import type { Trip } from './schema'

const TODAY = '2026-03-12'

function trip(
  destination: string,
  dates: { start: string; end: string } | null,
  deps = testDeps(),
) {
  return createTrip({ destination, dates }, deps)
}

function names(trips: readonly Trip[]): string[] {
  return trips.map(tripDisplayName)
}

describe('groupTrips', () => {
  it('start day is in progress', () => {
    const groups = groupTrips([trip('Lisboa', { start: '2026-03-12', end: '2026-03-15' })], TODAY)
    expect(names(groups.inProgress)).toEqual(['Lisboa'])
  })

  it('end day is in progress', () => {
    const groups = groupTrips([trip('Lisboa', { start: '2026-03-08', end: '2026-03-12' })], TODAY)
    expect(names(groups.inProgress)).toEqual(['Lisboa'])
  })

  it('single-day trip is in progress on its day', () => {
    const groups = groupTrips([trip('Lisboa', { start: TODAY, end: TODAY })], TODAY)
    expect(names(groups.inProgress)).toEqual(['Lisboa'])
  })

  it('the day before start is upcoming', () => {
    const groups = groupTrips([trip('Lisboa', { start: '2026-03-13', end: '2026-03-14' })], TODAY)
    expect(names(groups.upcoming)).toEqual(['Lisboa'])
    expect(groups.inProgress).toEqual([])
  })

  it('the day after end is past', () => {
    const groups = groupTrips([trip('Lisboa', { start: '2026-03-09', end: '2026-03-11' })], TODAY)
    expect(names(groups.past)).toEqual(['Lisboa'])
    expect(groups.inProgress).toEqual([])
  })

  it('a trip without dates is undated', () => {
    const groups = groupTrips([trip('Oporto', null)], TODAY)
    expect(names(groups.undated)).toEqual(['Oporto'])
  })

  it('orders in-progress and upcoming by start, then end, then name', () => {
    const deps = testDeps()
    const groups = groupTrips(
      [
        trip('Zaragoza', { start: '2026-03-10', end: '2026-03-14' }, deps),
        trip('Lisboa', { start: '2026-03-10', end: '2026-03-12' }, deps),
        trip('Bilbao', { start: '2026-03-10', end: '2026-03-14' }, deps),
        trip('Avila', { start: '2026-03-01', end: '2026-03-20' }, deps),
        trip('Roma', { start: '2026-04-10', end: '2026-04-12' }, deps),
        trip('Berlin', { start: '2026-04-10', end: '2026-04-12' }, deps),
        trip('Sevilla', { start: '2026-03-20', end: '2026-03-22' }, deps),
      ],
      TODAY,
    )

    expect(names(groups.inProgress)).toEqual(['Avila', 'Lisboa', 'Bilbao', 'Zaragoza'])
    expect(names(groups.upcoming)).toEqual(['Sevilla', 'Berlin', 'Roma'])
  })

  it('orders undated trips newest first', () => {
    const deps = testDeps()
    const groups = groupTrips([trip('Oporto', null, deps), trip('Berlín', null, deps)], TODAY)
    expect(names(groups.undated)).toEqual(['Berlín', 'Oporto'])
  })

  it('orders past trips by most recent end first', () => {
    const deps = testDeps()
    const groups = groupTrips(
      [
        trip('Madrid', { start: '2026-01-10', end: '2026-01-12' }, deps),
        trip('Paris', { start: '2026-02-01', end: '2026-02-03' }, deps),
      ],
      TODAY,
    )
    expect(names(groups.past)).toEqual(['Paris', 'Madrid'])
  })

  it('does not reorder the input array', () => {
    const deps = testDeps()
    const trips = [
      trip('Roma', { start: '2026-04-02', end: '2026-04-05' }, deps),
      trip('Lisboa', { start: '2026-03-11', end: '2026-03-15' }, deps),
    ]
    const before = trips.map((t) => t.id)

    groupTrips(trips, TODAY)

    expect(trips.map((t) => t.id)).toEqual(before)
  })

  it('returns empty groups for no trips', () => {
    expect(groupTrips([], TODAY)).toEqual({ inProgress: [], upcoming: [], undated: [], past: [] })
  })
})

describe('tripDayNumber', () => {
  it('gives the 1-based day, or null outside or without dates', () => {
    expect(tripDayNumber({ dates: { start: '2026-03-11', end: '2026-03-15' } }, TODAY)).toBe(2)
    expect(tripDayNumber({ dates: { start: '2026-03-13', end: '2026-03-14' } }, TODAY)).toBeNull()
    expect(tripDayNumber({ dates: { start: '2026-03-09', end: '2026-03-11' } }, TODAY)).toBeNull()
    expect(tripDayNumber({ dates: null }, TODAY)).toBeNull()
  })

  it('works out the day without listing every date of a very long trip', () => {
    const startedAt = performance.now()
    expect(tripDayNumber({ dates: { start: '2026-01-01', end: '9999-12-31' } }, TODAY)).toBe(71)
    expect(performance.now() - startedAt).toBeLessThan(50)
  })
})

describe('tripDayCount', () => {
  it('counts both ends, across a leap year, and zero without dates', () => {
    expect(tripDayCount({ dates: { start: '2026-03-11', end: '2026-03-15' } })).toBe(5)
    expect(tripDayCount({ dates: { start: '2026-03-12', end: '2026-03-12' } })).toBe(1)
    expect(tripDayCount({ dates: { start: '2028-01-01', end: '2028-12-31' } })).toBe(366)
    expect(tripDayCount({ dates: null })).toBe(0)
  })
})
