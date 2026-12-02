import { describe, expect, it } from 'vitest'
import { lisbonTrip, testDeps } from '../test/fixtures'
import { addActivity, placeActivity, restoreActivity, returnToIdeas } from './activityEdit'
import { EMPTY_FIND, findIdeas } from './activityFind'
import { tripBudget, dayCost } from './budget'
import type { Activity, Trip } from './schema'
import { createTrip } from './trip'

const STAMP = '2026-04-01T08:00:00.000Z'

function byTitle(trip: Trip, title: string): Activity {
  const found = trip.activities.find((a) => a.title === title)
  if (!found) throw new Error(`Missing activity ${title}`)
  return found
}

describe('ideas (TP-21)', () => {
  it('adds an idea without a day, also to an undated trip', () => {
    const undated = createTrip({ destination: 'Oporto' }, testDeps())
    const next = addActivity(undated, null, { title: 'Livraria Lello' }, testDeps(STAMP))
    expect(byTitle(next, 'Livraria Lello').date).toBeNull()
    expect(next.updatedAt > undated.updatedAt).toBe(true)
  })

  it('places an idea on a day keeping every other field, with the chosen time or untimed', () => {
    const trip = lisbonTrip()
    const idea = { ...byTitle(trip, 'Sintra'), cost: 1200, bookingCode: 'S1', time: '08:00' }
    const withDetails = {
      ...trip,
      activities: trip.activities.map((a) => (a.id === idea.id ? idea : a)),
    }

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { time, ...untimed } = idea
    const kept = placeActivity(withDetails, idea.id, '2026-03-13', undefined, testDeps(STAMP))
    expect(byTitle(kept, 'Sintra')).toEqual({ ...untimed, date: '2026-03-13' })

    const timed = placeActivity(withDetails, idea.id, '2026-03-13', '16:00', testDeps(STAMP))
    expect(byTitle(timed, 'Sintra')).toEqual({ ...idea, date: '2026-03-13', time: '16:00' })
    expect(timed.updatedAt > trip.updatedAt).toBe(true)
  })

  it('moves the cost from the ideas subtotal to the day and the trip total', () => {
    const trip = lisbonTrip()
    const sintra = byTitle(trip, 'Sintra')
    const priced = {
      ...trip,
      activities: trip.activities.map((a) => (a.id === sintra.id ? { ...a, cost: 1000 } : a)),
    }
    expect(tripBudget(priced)).toMatchObject({ ideas: 1000, total: 4500 })
    expect(dayCost(priced, '2026-03-13')).toBeNull()

    const placed = placeActivity(priced, sintra.id, '2026-03-13', undefined)
    expect(tripBudget(placed)).toMatchObject({ ideas: null, total: 5500 })
    expect(dayCost(placed, '2026-03-13')).toBe(1000)
  })

  it('refuses a day outside the trip or an undated trip', () => {
    const trip = lisbonTrip()
    const sintra = byTitle(trip, 'Sintra')
    expect(() => placeActivity(trip, sintra.id, '2026-03-20', undefined)).toThrow()
    const undated = addActivity(createTrip({ destination: 'Oporto' }), null, { title: 'Ribeira' })
    expect(() =>
      placeActivity(undated, byTitle(undated, 'Ribeira').id, '2026-03-13', undefined),
    ).toThrow()
  })

  it('returns an activity to ideas keeping every field, including its time', () => {
    const trip = lisbonTrip()
    const dinner = byTitle(trip, 'Cena de despedida')
    const next = returnToIdeas(trip, dinner.id, testDeps(STAMP))
    expect(byTitle(next, 'Cena de despedida')).toEqual({ ...dinner, date: null })
    expect(tripBudget(next)).toMatchObject({ ideas: 4500, total: null })
  })

  it('returns an approximate-time activity to ideas and places it back with it', () => {
    const trip = lisbonTrip()
    const dinner = byTitle(trip, 'Cena de despedida')
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { time, ...untimed } = dinner
    const approx = {
      ...trip,
      activities: trip.activities.map((a) =>
        a.id === dinner.id ? { ...untimed, approxTime: '14:00' } : a,
      ),
    }
    const idea = returnToIdeas(approx, dinner.id, testDeps(STAMP))
    expect(byTitle(idea, 'Cena de despedida')).toMatchObject({ date: null, approxTime: '14:00' })
    const back = placeActivity(idea, dinner.id, '2026-03-13', undefined, testDeps(STAMP))
    const placed = byTitle(back, 'Cena de despedida')
    expect(placed.approxTime).toBe('14:00')
    expect(placed.time).toBeUndefined()
  })

  it('placing with a fixed time drops the approximate one', () => {
    const trip = lisbonTrip()
    const sintra = byTitle(trip, 'Sintra')
    const approx = {
      ...trip,
      activities: trip.activities.map((a) =>
        a.id === sintra.id ? { ...a, approxTime: '14:00' } : a,
      ),
    }
    const next = placeActivity(approx, sintra.id, '2026-03-13', '10:00', testDeps(STAMP))
    expect(byTitle(next, 'Sintra').time).toBe('10:00')
    expect(byTitle(next, 'Sintra').approxTime).toBeUndefined()
  })

  it('restores a stored copy of an activity (undo)', () => {
    const trip = lisbonTrip()
    const sintra = byTitle(trip, 'Sintra')
    const placed = placeActivity(trip, sintra.id, '2026-03-13', '10:00')
    expect(byTitle(restoreActivity(placed, sintra), 'Sintra')).toEqual(sintra)
  })

  it('finds ideas: newest first by default, and filtered by search and categories', () => {
    let trip = lisbonTrip()
    trip = addActivity(trip, null, { title: 'Museo del Azulejo' }, testDeps(STAMP))
    expect(findIdeas(trip, EMPTY_FIND).map((a) => a.title)).toEqual(['Museo del Azulejo', 'Sintra'])
    expect(findIdeas(trip, { ...EMPTY_FIND, query: 'azulejo' }).map((a) => a.title)).toEqual([
      'Museo del Azulejo',
    ])
    expect(findIdeas(trip, { ...EMPTY_FIND, categories: ['food'] })).toEqual([])
    const sintra = byTitle(trip, 'Sintra')
    const priced = {
      ...trip,
      activities: trip.activities.map((a) => (a.id === sintra.id ? { ...a, cost: 900 } : a)),
    }
    expect(findIdeas(priced, { ...EMPTY_FIND, sort: 'cost' }).map((a) => a.title)).toEqual([
      'Sintra',
      'Museo del Azulejo',
    ])
  })
})
