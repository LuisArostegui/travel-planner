import { describe, expect, it } from 'vitest'
import { lisbonTrip, testDeps } from '../test/fixtures'
import { dayMapLine, dayMapPins, dayMapStops, type MapStop } from './dayMap'
import { addStay } from './stays'
import { createActivity } from './trip'
import { tripSchema, type Activity, type Trip } from './schema'

const DAY = '2026-03-14'
const STAY_DAY = '2026-03-15'
const P = { latitude: 38.7139, longitude: -9.1334 }
const Q = { latitude: 38.7, longitude: -9.14 }

/** A Lisbon trip with exactly these activities and no stays. */
function tripWith(activities: Activity[]): Trip {
  return tripSchema.parse({ ...lisbonTrip(), activities, stays: [] })
}

/**
 * The same trip with two stays that share the point P: Hotel Alfama checks out on 15 March at
 * 11:00 and Apartamento Belém checks in at 15:00.
 */
function tripWithStays(activities: Activity[]): Trip {
  const deps = testDeps()
  const withAlfama = addStay(
    tripWith(activities),
    {
      name: 'Hotel Alfama',
      checkIn: '2026-03-12',
      checkOut: '2026-03-15',
      checkOutTime: '11:00',
      location: { coordinates: P },
      links: [],
    },
    deps,
  )
  return addStay(
    withAlfama,
    {
      name: 'Apartamento Belém',
      checkIn: '2026-03-15',
      checkOut: '2026-03-16',
      checkInTime: '15:00',
      location: { coordinates: P },
      links: [],
    },
    deps,
  )
}

function titleOf(stop: MapStop): string {
  return stop.stop.kind === 'activity' ? stop.stop.activity.title : stop.stop.stay.name
}

describe('dayMapStops', () => {
  it('numbers the day from 1 in day order, with ideas and other days left out', () => {
    const deps = testDeps()
    const compras = createActivity({ title: 'Compras', date: DAY }, deps)
    const mirador = createActivity({ title: 'Mirador', date: DAY, time: '16:00' }, deps)
    const comida = {
      ...createActivity({ title: 'Comida', date: DAY }, deps),
      approxTime: '14:00',
      location: { address: 'Rua da Rosa 1, Lisboa' },
    }
    const museo = createActivity({ title: 'Museo', date: DAY, time: '10:00' }, deps)
    const idea = createActivity({ title: 'Sintra', date: null }, deps)
    const other = createActivity({ title: 'Otro día', date: '2026-03-13', time: '09:00' }, deps)
    const stops = dayMapStops(tripWith([compras, mirador, comida, museo, idea, other]), DAY)

    expect(stops.map((s) => s.number)).toEqual([1, 2, 3, 4])
    expect(stops.map(titleOf)).toEqual(['Museo', 'Comida', 'Mirador', 'Compras'])
  })

  it('keeps the number and address of a stop with only an address, and no coordinates key', () => {
    const deps = testDeps()
    const museo = createActivity({ title: 'Museo', date: DAY, time: '10:00' }, deps)
    const comida = {
      ...createActivity({ title: 'Comida', date: DAY }, deps),
      approxTime: '14:00',
      location: { address: 'Rua da Rosa 1, Lisboa' },
    }
    const compras = createActivity({ title: 'Compras', date: DAY }, deps)
    const stops = dayMapStops(tripWith([museo, comida, compras]), DAY)
    const found = stops.find((s) => titleOf(s) === 'Comida')

    expect(found?.number).toBe(2)
    expect(found?.address).toBe('Rua da Rosa 1, Lisboa')
    expect(Object.keys(found ?? {})).not.toContain('coordinates')
  })

  it('takes the coordinates of a stop with only a Google Maps link, and pins it', () => {
    const deps = testDeps()
    const museo = {
      ...createActivity({ title: 'Museo', date: DAY, time: '10:00' }, deps),
      location: { mapsUrl: 'https://www.google.com/maps/search/?api=1&query=38.7139,-9.1334' },
    }
    const stops = dayMapStops(tripWith([museo]), DAY)

    expect(stops[0]?.coordinates).toEqual(P)
    expect(dayMapPins(stops)).toEqual([{ coordinates: P, numbers: [1], stay: false }])
  })

  it('gives a stop without a location neither an address nor coordinates', () => {
    const deps = testDeps()
    const compras = createActivity({ title: 'Compras', date: DAY }, deps)
    const stops = dayMapStops(tripWith([compras]), DAY)

    expect(Object.keys(stops[0] ?? {})).toEqual(['number', 'stop'])
  })

  it('numbers the stays among the activities of the day, with their coordinates', () => {
    const deps = testDeps()
    const museo = createActivity({ title: 'Museo', date: STAY_DAY, time: '10:00' }, deps)
    const stops = dayMapStops(tripWithStays([museo]), STAY_DAY)

    expect(stops.map((s) => s.stop.kind)).toEqual(['activity', 'checkOut', 'checkIn'])
    expect(stops.map((s) => s.number)).toEqual([1, 2, 3])
    expect(stops[1]?.coordinates).toEqual(P)
    expect(stops[2]?.coordinates).toEqual(P)
  })

  it('gives one stop for a day with only a check-in', () => {
    const stops = dayMapStops(tripWithStays([]), '2026-03-12')

    expect(stops).toHaveLength(1)
    expect(stops[0]?.stop.kind).toBe('checkIn')
    expect(stops[0]?.number).toBe(1)
  })

  it('gives no stops for an empty day', () => {
    expect(dayMapStops(tripWith([]), DAY)).toEqual([])
  })
})

describe('dayMapPins', () => {
  it('groups the stops on one point, in order, and keeps the others apart', () => {
    const deps = testDeps()
    const museo = createActivity({ title: 'Museo', date: DAY, time: '10:00' }, deps)
    const comida = {
      ...createActivity({ title: 'Comida', date: DAY }, deps),
      approxTime: '14:00',
      location: { coordinates: Q },
    }
    const mirador = createActivity({ title: 'Mirador', date: DAY, time: '16:00' }, deps)
    const withPoints = [
      { ...museo, location: { coordinates: P } },
      comida,
      { ...mirador, location: { coordinates: P } },
    ]
    const pins = dayMapPins(dayMapStops(tripWith(withPoints), DAY))

    expect(pins).toEqual([
      { coordinates: P, numbers: [1, 3], stay: false },
      { coordinates: Q, numbers: [2], stay: false },
    ])
  })

  it('marks a pin as a stay only when every stop on it is a check-in or check-out', () => {
    const deps = testDeps()
    const museo = createActivity({ title: 'Museo', date: STAY_DAY, time: '10:00' }, deps)
    const pins = dayMapPins(dayMapStops(tripWithStays([museo]), STAY_DAY))

    expect(pins).toEqual([{ coordinates: P, numbers: [2, 3], stay: true }])
  })

  it('does not mark a pin with an activity on it as a stay', () => {
    const deps = testDeps()
    const museo = {
      ...createActivity({ title: 'Museo', date: STAY_DAY, time: '10:00' }, deps),
      location: { coordinates: P },
    }
    const pins = dayMapPins(dayMapStops(tripWithStays([museo]), STAY_DAY))

    expect(pins).toEqual([{ coordinates: P, numbers: [1, 2, 3], stay: false }])
  })

  it('groups stops on the antimeridian, where 180 and -180 are the same point', () => {
    const deps = testDeps()
    const at = (longitude: number) => ({ coordinates: { latitude: 0, longitude } })
    const east = createActivity({ title: 'Este', date: DAY, time: '10:00' }, deps)
    const west = createActivity({ title: 'Oeste', date: DAY, time: '12:00' }, deps)
    const trip = tripWith([
      { ...east, location: at(180) },
      { ...west, location: at(-180) },
    ])

    expect(dayMapPins(dayMapStops(trip, DAY)).map((pin) => pin.numbers)).toEqual([[1, 2]])
  })

  it('has no pins without coordinates', () => {
    const deps = testDeps()
    const compras = createActivity({ title: 'Compras', date: DAY }, deps)
    expect(dayMapPins(dayMapStops(tripWith([compras]), DAY))).toEqual([])
  })
})

describe('dayMapLine', () => {
  it('joins the located stops in order, skipping the one without coordinates', () => {
    const deps = testDeps()
    const museo = {
      ...createActivity({ title: 'Museo', date: DAY, time: '10:00' }, deps),
      location: { coordinates: P },
    }
    const comida = {
      ...createActivity({ title: 'Comida', date: DAY }, deps),
      approxTime: '14:00',
      location: { address: 'Rua da Rosa 1, Lisboa' },
    }
    const mirador = {
      ...createActivity({ title: 'Mirador', date: DAY, time: '16:00' }, deps),
      location: { coordinates: Q },
    }
    const line = dayMapLine(dayMapStops(tripWith([museo, comida, mirador]), DAY))

    expect(line).toEqual([P, Q])
  })
})
