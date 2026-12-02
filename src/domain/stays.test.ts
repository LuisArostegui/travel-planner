import { describe, expect, it } from 'vitest'
import { lisbonTrip, testDeps } from '../test/fixtures'
import { tripBudget, dayCost } from './budget'
import type { Activity, Stay, Trip } from './schema'
import {
  addStay,
  dayStops,
  dismissNight,
  isNightToCover,
  nightsToCoverCount,
  removeStay,
  restoreStay,
  stayNightCount,
  stayLanes,
  stayOverlaps,
  staysOnNight,
  updateStay,
} from './stays'

const STAMP = '2026-04-01T08:00:00.000Z'

function byName(trip: Trip, name: string): Stay {
  const found = trip.stays.find((s) => s.name === name)
  if (!found) throw new Error(`Missing stay ${name}`)
  return found
}

/** Fixture with stays: Hotel Alfama 12 → 15 and Apartamento Belém 15 → 16 March. */
const withStays = () => lisbonTrip({ stays: true })

describe('stays (TP-23)', () => {
  it('covers the nights from check-in to the night before check-out', () => {
    const alfama = byName(withStays(), 'Hotel Alfama')
    expect(stayNightCount(alfama)).toBe(3)
    expect(staysOnNight(withStays(), '2026-03-15').map((s) => s.name)).toEqual([
      'Apartamento Belém',
    ])
    expect(staysOnNight(withStays(), '2026-03-16')).toEqual([])
  })

  it('adds, updates and removes stays, keeping the rest of the trip', () => {
    const trip = lisbonTrip()
    const added = addStay(
      trip,
      {
        name: 'Hotel Alfama',
        checkIn: '2026-03-12',
        checkOut: '2026-03-14',
        checkInTime: '15:00',
        phone: '+351 210 000 000',
        bookingCode: 'HX9',
        cost: 30000,
        note: 'Caja de llaves 1234',
        links: [],
      },
      testDeps(STAMP),
    )
    const stay = byName(added, 'Hotel Alfama')
    expect(stay).toMatchObject({ checkInTime: '15:00', cost: 30000, note: 'Caja de llaves 1234' })
    expect(added.updatedAt > trip.updatedAt).toBe(true)
    expect(added.activities).toEqual(trip.activities)

    const updated = updateStay(added, stay.id, {
      name: 'Hotel Alfama',
      checkIn: '2026-03-12',
      checkOut: '2026-03-15',
      links: [],
    })
    const changed = byName(updated, 'Hotel Alfama')
    expect(changed.checkOut).toBe('2026-03-15')
    expect('phone' in changed).toBe(false)
    expect(changed.createdAt).toBe(stay.createdAt)

    const removed = removeStay(updated, stay.id)
    expect(removed.stays).toEqual([])
    expect(restoreStay(removed, changed).stays).toEqual([changed])
    const two = withStays()
    const first = two.stays[0]
    if (!first) throw new Error('fixture')
    expect(restoreStay(removeStay(two, first.id), first, 0).stays).toEqual(two.stays)
  })

  it('refuses dates outside the trip or a check-out that is not after check-in', () => {
    const trip = lisbonTrip()
    const base = { name: 'X', links: [] }
    expect(() =>
      addStay(trip, { ...base, checkIn: '2026-03-11', checkOut: '2026-03-13' }),
    ).toThrow()
    expect(() =>
      addStay(trip, { ...base, checkIn: '2026-03-13', checkOut: '2026-03-13' }),
    ).toThrow()
  })

  it('counts the stay cost whole in the trip total and never in a day', () => {
    const trip = addStay(lisbonTrip(), {
      name: 'Hotel Alfama',
      checkIn: '2026-03-12',
      checkOut: '2026-03-15',
      cost: 30000,
      links: [],
    })
    expect(tripBudget(trip)).toMatchObject({ stays: 30000, total: 34500 })
    expect(dayCost(trip, '2026-03-12')).toBeNull()
  })

  it('finds the nights two stays share, ignoring the stay being edited', () => {
    const trip = withStays()
    expect(stayOverlaps(trip.stays, { checkIn: '2026-03-13', checkOut: '2026-03-16' })).toEqual([
      { stay: byName(trip, 'Hotel Alfama'), first: '2026-03-13', last: '2026-03-14', count: 2 },
      {
        stay: byName(trip, 'Apartamento Belém'),
        first: '2026-03-15',
        last: '2026-03-15',
        count: 1,
      },
    ])
    // A shared changeover day is not an overlap.
    const alfama = byName(trip, 'Hotel Alfama')
    expect(stayOverlaps(trip.stays, { ...alfama })).toEqual([])
  })

  it('counts nights to cover: no stay, not dismissed, never the last day', () => {
    const trip = lisbonTrip() // dismissed: 12, 13 and 15 March
    const toCover = (t: Trip) =>
      ['2026-03-12', '2026-03-13', '2026-03-14', '2026-03-15', '2026-03-16'].filter((d) =>
        isNightToCover(t, d),
      )
    expect(toCover(trip)).toEqual(['2026-03-14'])
    expect(nightsToCoverCount(trip)).toBe(1)
    const clean = { ...trip, dismissedNights: [] }
    expect(toCover(clean)).toEqual(['2026-03-12', '2026-03-13', '2026-03-14', '2026-03-15'])
    expect(nightsToCoverCount(clean)).toBe(4)
    expect(nightsToCoverCount({ ...withStays(), dismissedNights: [] })).toBe(0)
    // A dismissed night under a stay is not subtracted twice.
    expect(nightsToCoverCount(withStays())).toBe(0)
    const dismissed = dismissNight(clean, '2026-03-14')
    expect(dismissed.dismissedNights).toEqual(['2026-03-14'])
    expect(nightsToCoverCount(dismissed)).toBe(3)
    expect(nightsToCoverCount({ ...clean, dates: null })).toBe(0)
  })

  it('counts nights to cover of a trip of millions of days without listing them', () => {
    const huge = {
      dates: { start: '0100-01-01', end: '9999-12-31' },
      stays: [],
      dismissedNights: [],
    }
    expect(nightsToCoverCount(huge)).toBe(3615899)
  })

  it('orders check-out and check-in stops among the day activities', () => {
    const trip = withStays()
    const timed = (title: string, time?: string) =>
      ({
        id: title,
        title,
        date: '2026-03-15',
        links: [],
        createdAt: STAMP,
        ...(time ? { time } : {}),
      }) as Activity
    const activities = [timed('Desayuno', '09:00'), timed('Cena', '21:00'), timed('Paseo')]
    const names = (items: ReturnType<typeof dayStops>) =>
      items.map((item) =>
        item.kind === 'activity' ? item.activity.title : `${item.kind}:${item.stay.name}`,
      )

    // Untimed: check-out first, check-in last.
    expect(names(dayStops(trip, '2026-03-15', activities))).toEqual([
      'checkOut:Hotel Alfama',
      'Desayuno',
      'Cena',
      'Paseo',
      'checkIn:Apartamento Belém',
    ])
    const timedStays = {
      ...trip,
      stays: trip.stays.map((s) =>
        s.name === 'Hotel Alfama'
          ? { ...s, checkOutTime: '11:00' }
          : { ...s, checkInTime: '21:00' },
      ),
    }
    expect(names(dayStops(timedStays, '2026-03-15', activities))).toEqual([
      'Desayuno',
      'checkOut:Hotel Alfama',
      'Cena',
      'checkIn:Apartamento Belém',
      'Paseo',
    ])
  })

  describe('approximate-time activities among stay stops', () => {
    const timedStays = () => {
      const trip = withStays()
      return {
        ...trip,
        stays: trip.stays.map((s) =>
          s.name === 'Hotel Alfama'
            ? { ...s, checkOutTime: '11:00' }
            : { ...s, checkInTime: '15:00' },
        ),
      }
    }
    const act = (title: string, extra: Partial<Activity> = {}) => ({
      id: title,
      title,
      date: '2026-03-15',
      links: [],
      createdAt: STAMP,
      ...extra,
    })
    const names = (items: ReturnType<typeof dayStops>) =>
      items.map((item) =>
        item.kind === 'activity' ? item.activity.title : `${item.kind}:${item.stay.name}`,
      )

    it('merges an approximate-time activity among timed stay stops', () => {
      const activities = [act('A', { time: '10:00' }), act('B', { approxTime: '13:00' }), act('C')]
      expect(names(dayStops(timedStays(), '2026-03-15', activities))).toEqual([
        'A',
        'checkOut:Hotel Alfama',
        'B',
        'checkIn:Apartamento Belém',
        'C',
      ])
    })

    it('an approximate stop at the check-out minute follows the check-out', () => {
      const activities = [act('B', { approxTime: '11:00' })]
      expect(names(dayStops(timedStays(), '2026-03-15', activities))).toEqual([
        'checkOut:Hotel Alfama',
        'B',
        'checkIn:Apartamento Belém',
      ])
    })
  })

  it('counts adjacent and overlapping stays once (review)', () => {
    const base = { ...lisbonTrip(), dismissedNights: [] }
    const stay = (checkIn: string, checkOut: string) =>
      ({ id: checkIn, name: checkIn, checkIn, checkOut, links: [], createdAt: STAMP }) as Stay
    expect(
      nightsToCoverCount({
        ...base,
        stays: [stay('2026-03-12', '2026-03-13'), stay('2026-03-13', '2026-03-15')],
      }),
    ).toBe(1)
    expect(
      nightsToCoverCount({
        ...base,
        stays: [stay('2026-03-12', '2026-03-15'), stay('2026-03-13', '2026-03-14')],
      }),
    ).toBe(1)
    expect(
      nightsToCoverCount({
        ...base,
        stays: [stay('2026-03-12', '2026-03-14')],
        dismissedNights: ['2026-03-13', '2026-03-15'],
      }),
    ).toBe(1)
  })

  it('finds no overlap for dates that are not calendar dates (Codex)', () => {
    const trip = withStays()
    expect(stayOverlaps(trip.stays, { checkIn: '20260-03-12', checkOut: '2026-03-14' })).toEqual([])
    expect(stayOverlaps(trip.stays, { checkIn: '', checkOut: '2026-03-14' })).toEqual([])
  })

  it('keeps each overlapping stay in one lane for its whole span (PR review)', () => {
    const stay = (id: string, checkIn: string, checkOut: string) =>
      ({ id, name: id, checkIn, checkOut, links: [], createdAt: STAMP }) as Stay
    const a = stay('a', '2026-03-12', '2026-03-15')
    const b = stay('b', '2026-03-13', '2026-03-16')
    const c = stay('c', '2026-03-15', '2026-03-16')
    expect(stayLanes([b, a, c])).toEqual({
      lanes: new Map([
        ['a', 0],
        ['b', 1],
        ['c', 0],
      ]),
      count: 2,
    })
    expect(stayLanes([a]).count).toBe(1)
    expect(stayLanes([]).count).toBe(0)
  })

  it('keeps check-out first and check-in last with a non-time sort (PR review 2)', () => {
    const trip = withStays()
    const a = { id: 'a', title: 'A', date: '2026-03-15', links: [], createdAt: STAMP } as Activity
    const names = dayStops(trip, '2026-03-15', [a], { byTime: false }).map((item) =>
      item.kind === 'activity' ? item.activity.title : `${item.kind}:${item.stay.name}`,
    )
    expect(names).toEqual(['checkOut:Hotel Alfama', 'A', 'checkIn:Apartamento Belém'])
  })
})
