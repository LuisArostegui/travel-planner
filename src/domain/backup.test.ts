import { describe, expect, it } from 'vitest'
import { lisbonTrip, testDeps } from '../test/fixtures'
import {
  backupFileName,
  conflictingTrips,
  daysSinceBackup,
  importSummary,
  planImport,
} from './backup'
import { createTrip, localIsoDate } from '.'

/** Deps whose ids cannot collide with the fixture trips' ids. */
const copyName = (name: string) => `${name} (copia)`

function freshDeps(start?: string) {
  const deps = testDeps(start)
  let counter = 0
  return {
    ...deps,
    createId: () => `11111111-1111-4111-8111-${String(++counter).padStart(12, '0')}`,
  }
}

describe('planImport', () => {
  it('keeps a new trip as is', () => {
    const incoming = lisbonTrip()
    expect(planImport([], [incoming], {}, testDeps(), copyName)).toEqual([
      { trip: incoming, expectedUpdatedAt: null },
    ])
  })

  it('copies a conflicting trip with a new id, name and timestamps', () => {
    const original = lisbonTrip({ stays: true })
    const deps = freshDeps('2027-01-01T00:00:00.000Z')
    const [write] = planImport([original], [original], { [original.id]: 'copy' }, deps, copyName)
    const copy = write?.trip
    expect(write?.expectedUpdatedAt).toBeNull()
    expect(copy?.id).not.toBe(original.id)
    expect(copy?.name).toBe('Lisboa (copia)')
    expect(copy?.createdAt).toBe('2027-01-01T00:00:01.000Z')
    expect(copy?.updatedAt).toBe('2027-01-01T00:00:01.000Z')
    expect(copy?.activities).toEqual(original.activities)
    expect(copy?.stays).toEqual(original.stays)
    expect(copy?.notes).toEqual(original.notes)
    expect(copy?.contacts).toEqual(original.contacts)
  })

  it('names the copy after the custom name', () => {
    const named = { ...lisbonTrip(), name: 'Mi escapada' }
    const [write] = planImport([named], [named], { [named.id]: 'copy' }, testDeps(), copyName)
    expect(write?.trip.name).toBe('Mi escapada (copia)')
  })

  it('replaces with a fresh updatedAt and the existing updatedAt as the guard', () => {
    const existing = { ...lisbonTrip(), updatedAt: '2026-05-05T10:00:00.000Z' }
    const incoming = lisbonTrip()
    const deps = { ...testDeps(), now: () => new Date('2027-01-01T00:00:00.000Z') }
    const [write] = planImport([existing], [incoming], { [incoming.id]: 'replace' }, deps, copyName)
    expect(write?.expectedUpdatedAt).toBe('2026-05-05T10:00:00.000Z')
    expect(write?.trip).toEqual({ ...incoming, updatedAt: '2027-01-01T00:00:00.000Z' })
    expect(write?.trip.updatedAt).not.toBe(incoming.updatedAt)
    expect(write?.trip.createdAt).toBe(incoming.createdAt)
  })

  it.each([
    ['equals the stored version', '2027-01-01T00:00:00.000Z'],
    ['is behind the stored version', '2026-01-01T00:00:00.000Z'],
  ])('replaces with a version later than the stored one when the clock %s', (_, clock) => {
    const existing = { ...lisbonTrip(), updatedAt: '2027-01-01T00:00:00.000Z' }
    const deps = { ...testDeps(), now: () => new Date(clock) }
    const [write] = planImport(
      [existing],
      [lisbonTrip()],
      { [existing.id]: 'replace' },
      deps,
      copyName,
    )
    expect(write?.trip.updatedAt).toBe('2027-01-01T00:00:00.001Z')
  })

  it('names a copy with the given formatter', () => {
    const trip = lisbonTrip()
    const [write] = planImport([trip], [trip], {}, freshDeps(), (name) => `Copy of ${name}`)
    expect(write?.trip.name).toBe('Copy of Lisboa')
  })

  it('plans a conflict without a choice as a copy', () => {
    const trip = lisbonTrip()
    const [write] = planImport([trip], [trip], {}, freshDeps(), copyName)
    expect(write?.trip.id).not.toBe(trip.id)
    expect(write?.trip.name).toBe('Lisboa (copia)')
  })

  it('gives different ids when the same trip is copied twice', () => {
    const trip = lisbonTrip()
    const deps = freshDeps()
    const [first] = planImport([trip], [trip], {}, deps, copyName)
    const [second] = planImport([trip], [trip], {}, deps, copyName)
    expect(first?.trip.id).not.toBe(second?.trip.id)
  })

  it('returns one write per incoming trip in file order', () => {
    const existing = lisbonTrip()
    const fresh = createTrip({ destination: 'Oporto' }, freshDeps())
    const writes = planImport(
      [existing],
      [existing, fresh],
      { [existing.id]: 'replace' },
      testDeps(),
      copyName,
    )
    expect(writes.map((w) => w.trip.id)).toEqual([existing.id, fresh.id])
  })
})

describe('conflictingTrips', () => {
  it('returns only incoming trips whose id exists, in file order', () => {
    const a = lisbonTrip()
    const deps = freshDeps()
    const b = createTrip({ destination: 'Oporto' }, deps)
    const c = createTrip({ destination: 'Faro' }, deps)
    expect(conflictingTrips([c, a], [a, b, c])).toEqual([a, c])
  })
})

describe('backupFileName', () => {
  it.each([
    ['Lisboa', 'travel-planner-lisboa-2026-11-27.json'],
    ['São Miguel, Azores', 'travel-planner-sao-miguel-azores-2026-11-27.json'],
    ['東京', 'travel-planner-viaje-2026-11-27.json'],
    ['!!!', 'travel-planner-viaje-2026-11-27.json'],
    [null, 'travel-planner-todos-2026-11-27.json'],
  ])('names %s', (destination, expected) => {
    expect(backupFileName(destination, '2026-11-27')).toBe(expected)
  })
})

describe('importSummary', () => {
  it('counts trips, dated activities, ideas and stays', () => {
    const empty = createTrip({ destination: 'Faro' }, testDeps('2026-02-02T00:00:00.000Z'))
    expect(importSummary([lisbonTrip({ stays: true }), empty])).toEqual({
      trips: 2,
      activities: 4,
      ideas: 1,
      stays: 2,
    })
  })
})

describe('daysSinceBackup', () => {
  const at = (iso: string) => localIsoDate(new Date(iso))
  const today = at('2026-11-27T12:00:00')

  it('is null when no export is recorded', () => {
    expect(daysSinceBackup(null, today)).toBeNull()
  })

  it('is null when the timestamp cannot be read', () => {
    expect(daysSinceBackup('garbage', today)).toBeNull()
  })

  it('counts calendar days in local time', () => {
    expect(daysSinceBackup(new Date('2026-11-27T01:00:00').toISOString(), today)).toBe(0)
    expect(daysSinceBackup(new Date('2026-11-26T23:30:00').toISOString(), today)).toBe(1)
    expect(daysSinceBackup(new Date('2026-10-18T12:00:00').toISOString(), today)).toBe(40)
  })

  it('never goes below 0', () => {
    expect(daysSinceBackup(new Date('2026-12-05T12:00:00').toISOString(), today)).toBe(0)
  })
})
