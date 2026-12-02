import { describe, expect, it } from 'vitest'
import { createActivity, createTrip } from '../domain'
import { testDeps, withoutChecklist } from '../test/fixtures'
import {
  CURRENT_SCHEMA_VERSION,
  parseStoredData,
  serializeStoredData,
  type StoredData,
} from './storedData'

function validTrip() {
  const deps = testDeps()
  const trip = createTrip(
    { destination: 'Lisboa', dates: { start: '2026-03-12', end: '2026-03-14' } },
    deps,
  )
  return { ...trip, activities: [createActivity({ title: 'Oceanário', date: null }, deps)] }
}

describe('parseStoredData', () => {
  it('treats nothing saved yet as an empty collection', () => {
    expect(parseStoredData(null)).toEqual({
      ok: true,
      data: { schemaVersion: CURRENT_SCHEMA_VERSION, trips: [] },
    })
  })

  it('reads back valid data unchanged', () => {
    const data: StoredData = { schemaVersion: CURRENT_SCHEMA_VERSION, trips: [validTrip()] }
    expect(parseStoredData(serializeStoredData(data))).toEqual({ ok: true, data })
  })

  it.each([
    ['text that is not JSON', '{"schemaVersion": 1, "trips": [', 'invalid-json'],
    ['JSON that is not an object', '[]', 'invalid-data'],
    ['data without a schema version', '{"trips": []}', 'invalid-data'],
    [
      'a trip missing required fields',
      '{"schemaVersion": 1, "trips": [{"id": "x"}]}',
      'invalid-data',
    ],
    [
      'a trip with an impossible date',
      JSON.stringify({
        schemaVersion: 1,
        trips: [{ ...validTrip(), dates: { start: '2026-02-30', end: '2026-03-02' } }],
      }),
      'invalid-data',
    ],
    [
      'duplicate trip ids',
      JSON.stringify({ schemaVersion: 1, trips: [validTrip(), validTrip()] }),
      'invalid-data',
    ],
    ['data from a newer app version', '{"schemaVersion": 99, "trips": []}', 'unsupported-version'],
    [
      'a version 2 trip without a checklist',
      JSON.stringify({ schemaVersion: 2, trips: [withoutChecklist(validTrip())] }),
      'invalid-data',
    ],
    [
      'a version 4 envelope from a newer app version',
      '{"schemaVersion": 4, "trips": []}',
      'unsupported-version',
    ],
  ])('reports %s as corrupt instead of using it', (_label, raw, reason) => {
    const result = parseStoredData(raw)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).toBe(reason)
  })

  it('reads a version 1 envelope with an empty checklist and keeps the other fields', () => {
    const trip = validTrip()
    const raw = JSON.stringify({ schemaVersion: 1, trips: [withoutChecklist(trip)] })
    expect(parseStoredData(raw)).toEqual({
      ok: true,
      data: { schemaVersion: 3, trips: [{ ...trip, checklist: [] }] },
    })
  })

  it('reads a version 1 trip with a null checklist as an empty checklist', () => {
    const trip = validTrip()
    const raw = JSON.stringify({ schemaVersion: 1, trips: [{ ...trip, checklist: null }] })
    expect(parseStoredData(raw)).toEqual({
      ok: true,
      data: { schemaVersion: 3, trips: [{ ...trip, checklist: [] }] },
    })
  })

  it('drops a checklist carried by a version 1 trip, since version 1 had none', () => {
    const trip = validTrip()
    const id = testDeps().createId()
    const raw = JSON.stringify({
      schemaVersion: 1,
      trips: [{ ...trip, checklist: [{ id, text: 'x', completed: true }] }],
    })
    expect(parseStoredData(raw)).toEqual({
      ok: true,
      data: { schemaVersion: 3, trips: [{ ...trip, checklist: [] }] },
    })
  })

  it('reads a version 2 document as version 3 without changing its trips', () => {
    const trip = validTrip()
    const raw = JSON.stringify({ schemaVersion: 2, trips: [trip] })
    expect(parseStoredData(raw)).toEqual({ ok: true, data: { schemaVersion: 3, trips: [trip] } })
  })

  it('round-trips a checked and an unchecked task in version 2', () => {
    const trip = validTrip()
    const ids = testDeps()
    const checklist = [
      { id: ids.createId(), text: 'Reservar entradas', completed: true },
      { id: ids.createId(), text: 'Pasaporte', completed: false },
    ]
    const data: StoredData = {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      trips: [{ ...trip, checklist }],
    }
    expect(parseStoredData(serializeStoredData(data))).toEqual({ ok: true, data })
  })
})
