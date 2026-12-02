import { describe, expect, it } from 'vitest'
import { lisbonTrip, withoutChecklist } from '../test/fixtures'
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
    expect(
      rejection(`{"schemaVersion": ${String(CURRENT_SCHEMA_VERSION + 1)}, "trips": []}`),
    ).toEqual({
      kind: 'newer-version',
    })
  })

  it('reads a valid version 1 backup with an empty checklist for each trip', () => {
    const lisbon = lisbonTrip()
    const text = JSON.stringify({ schemaVersion: 1, trips: [withoutChecklist(lisbon)] })
    expect(parseBackup(text)).toEqual({ ok: true, trips: [{ ...lisbon, checklist: [] }] })
  })

  it('names Oporto when a version 1 backup has a valid Lisboa before an invalid Oporto', () => {
    const bad = {
      ...withoutChecklist(lisbonTrip()),
      destination: 'Oporto',
      dates: { start: '2026-03-16', end: '2026-03-12' },
    }
    const text = JSON.stringify({ schemaVersion: 1, trips: [withoutChecklist(lisbonTrip()), bad] })
    expect(rejection(text)).toEqual({ kind: 'invalid', tripName: 'Oporto' })
  })

  it('imports a version 2 backup with its trips unchanged', () => {
    const lisbon = lisbonTrip()
    const text = JSON.stringify({ schemaVersion: 2, trips: [lisbon] })
    expect(parseBackup(text)).toEqual({ ok: true, trips: [lisbon] })
  })

  it('rejects a version 2 trip without a checklist, naming it', () => {
    const text = JSON.stringify({ schemaVersion: 2, trips: [withoutChecklist(lisbonTrip())] })
    expect(rejection(text)).toEqual({ kind: 'invalid', tripName: 'Lisboa' })
  })

  it('round-trips the tasks and their completion states', () => {
    const trip = {
      ...lisbonTrip(),
      checklist: [
        { id: '00000000-0000-4000-8000-000000000101', text: 'Reservar entradas', completed: true },
        { id: '00000000-0000-4000-8000-000000000102', text: 'Pasaporte', completed: false },
      ],
    }
    expect(parseBackup(serializeBackup([trip]))).toEqual({ ok: true, trips: [trip] })
  })

  it('names Oporto when its dates overflow in the JSON text, even though re-serializing would hide it', () => {
    // `1e999` parses to Infinity, which JSON.stringify turns into null: a valid undated trip.
    const oporto = {
      ...lisbonTrip(),
      id: '00000000-0000-4000-8000-000000000999',
      destination: 'Oporto',
      activities: [],
      stays: [],
      dismissedNights: [],
    }
    const text = envelope([lisbonTrip(), { ...oporto, dates: 'OVERFLOW' }]).replace(
      '"OVERFLOW"',
      '1e999',
    )
    expect(rejection(text)).toEqual({ kind: 'invalid', tripName: 'Oporto' })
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
