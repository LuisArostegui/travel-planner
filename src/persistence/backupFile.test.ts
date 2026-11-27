import { describe, expect, it } from 'vitest'
import { lisbonTrip } from '../test/fixtures'
import { parseBackup, serializeBackup } from './backupFile'
import { CURRENT_SCHEMA_VERSION } from './storedData'

function envelope(trips: unknown[]): string {
  return JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION, trips })
}

function rejection(text: string) {
  const result = parseBackup(text)
  if (result.ok) throw new Error('Expected a rejection')
  return result.rejection
}

describe('parseBackup', () => {
  it('round-trips what serializeBackup writes', () => {
    const lisbon = lisbonTrip()
    expect(parseBackup(serializeBackup([lisbon]))).toEqual({ ok: true, trips: [lisbon] })
  })

  it.each([
    ['not json', 'not json'],
    ['an array', '[]'],
    ['an empty object', '{}'],
    ['a string version', '{"schemaVersion":"1","trips":[]}'],
    ['no trips array', '{"schemaVersion":1}'],
  ])('rejects %s as not a backup', (_label, text) => {
    expect(rejection(text)).toEqual({ kind: 'not-a-backup' })
  })

  it('rejects a newer schema version', () => {
    expect(rejection('{"schemaVersion": 99, "trips": []}')).toEqual({ kind: 'newer-version' })
  })

  it('rejects a file without trips as empty', () => {
    expect(rejection(envelope([]))).toEqual({ kind: 'empty' })
  })

  it('names the first invalid trip', () => {
    const bad = {
      ...lisbonTrip(),
      destination: 'Oporto',
      dates: { start: '2026-03-16', end: '2026-03-12' },
    }
    expect(rejection(envelope([lisbonTrip(), bad]))).toEqual({
      kind: 'invalid',
      tripName: 'Oporto',
    })
  })

  it('prefers the trip name over the destination', () => {
    const bad = {
      ...lisbonTrip(),
      name: 'Escapada',
      dates: { start: '2026-03-16', end: '2026-03-12' },
    }
    expect(rejection(envelope([bad]))).toEqual({ kind: 'invalid', tripName: 'Escapada' })
  })

  it('uses a null name when the failing trip has neither as text', () => {
    expect(rejection(envelope([{ name: 3, destination: '' }]))).toEqual({
      kind: 'invalid',
      tripName: null,
    })
  })

  it('rejects two trips with the same id, naming the first trip with that id', () => {
    const first = lisbonTrip()
    const second = { ...lisbonTrip(), id: first.id, destination: 'Oporto' }
    expect(rejection(envelope([first, second]))).toEqual({
      kind: 'invalid',
      tripName: first.destination,
    })
  })

  it('rejects a trip with two activities sharing an id, naming that trip', () => {
    const trip = lisbonTrip()
    const [first, second] = trip.activities
    if (!first || !second) throw new Error('Fixture needs two activities')
    const bad = { ...trip, activities: [first, { ...second, id: first.id }] }
    expect(rejection(envelope([bad]))).toEqual({ kind: 'invalid', tripName: trip.destination })
  })
})
