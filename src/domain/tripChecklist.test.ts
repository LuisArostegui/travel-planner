import { describe, expect, it } from 'vitest'
import { ZodError } from 'zod'
import { testDeps } from '../test/fixtures'
import { tripSchema } from './schema'
import { createTrip } from './trip'
import { addChecklistItem, setChecklistItemCompleted } from './tripChecklist'

const fixedClock = new Date('2026-03-01T10:00:00.000Z')

function deps() {
  return { ...testDeps(), now: () => fixedClock }
}

function emptyTrip() {
  return createTrip(
    { destination: 'Lisboa', dates: { start: '2026-03-12', end: '2026-03-14' } },
    deps(),
  )
}

describe('trip checklist', () => {
  it('a fresh trip has an empty checklist', () => {
    expect(emptyTrip().checklist).toStrictEqual([])
  })

  it('appends a trimmed, pending task with an id and a later trip version on an unmoved clock', () => {
    const trip = emptyTrip()
    const next = addChecklistItem(trip, '  Reservar entradas  ', deps())

    expect(next.checklist).toStrictEqual([
      expect.objectContaining({ text: 'Reservar entradas', completed: false }),
    ])
    expect(next.checklist[0]?.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(Date.parse(next.updatedAt)).toBeGreaterThan(Date.parse(trip.updatedAt))
  })

  it('checks and unchecks a task, keeping ids, order and other fields', () => {
    const d = deps()
    const first = addChecklistItem(emptyTrip(), 'Pasaporte', d)
    const second = addChecklistItem(first, 'Reservar entradas', d)
    const secondId = second.checklist[1]?.id ?? ''

    const checked = setChecklistItemCompleted(second, secondId, true, d)
    const unchecked = setChecklistItemCompleted(checked, secondId, false, d)

    expect(checked.checklist.map((item) => [item.id, item.text, item.completed])).toStrictEqual(
      second.checklist.map((item, index) => [item.id, item.text, index === 1]),
    )
    expect(unchecked.checklist).toStrictEqual(second.checklist)
    expect({ ...unchecked, updatedAt: second.updatedAt }).toStrictEqual(second)
    expect(Date.parse(checked.updatedAt)).toBeGreaterThan(Date.parse(second.updatedAt))
    expect(Date.parse(unchecked.updatedAt)).toBeGreaterThan(Date.parse(checked.updatedAt))
  })

  it('rejects a blank task text', () => {
    expect(() => addChecklistItem(emptyTrip(), '   ', deps())).toThrow(ZodError)
  })

  it('rejects a task whose id is already used in the trip', () => {
    const d = deps()
    const trip = addChecklistItem(emptyTrip(), 'Pasaporte', d)
    const existingId = trip.checklist[0]?.id ?? ''
    expect(() => addChecklistItem(trip, 'Otra', { ...d, createId: () => existingId })).toThrow(
      ZodError,
    )
    const [item] = trip.checklist
    expect(() =>
      tripSchema.parse({ ...trip, checklist: [item, { ...item, text: 'Copia' }] }),
    ).toThrow(ZodError)
  })

  it('rejects a state that is not a boolean', () => {
    const d = deps()
    const trip = addChecklistItem(emptyTrip(), 'Pasaporte', d)
    const id = trip.checklist[0]?.id ?? ''
    expect(() => setChecklistItemCompleted(trip, id, 'yes' as unknown as boolean, d)).toThrow(
      ZodError,
    )
  })

  it('throws for a task that is not in the trip', () => {
    expect(() =>
      setChecklistItemCompleted(emptyTrip(), '00000000-0000-4000-8000-000000000999', true, deps()),
    ).toThrow('Checklist item not found')
  })
})
