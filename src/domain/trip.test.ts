import { describe, expect, it } from 'vitest'
import { ZodError } from 'zod'
import { testDeps } from '../test/fixtures'
import { tripSchema, type Trip } from './schema'
import {
  activitiesOnDay,
  compareByDefaultOrder,
  createActivity,
  createTrip,
  todayInTrip,
  tripDays,
  tripDisplayName,
  tripIdeas,
} from './trip'

const lisbon = { start: '2026-03-12', end: '2026-03-16' }

function lisbonTrip(overrides: Partial<Trip> = {}): Trip {
  return { ...createTrip({ destination: 'Lisboa', dates: lisbon }, testDeps()), ...overrides }
}

describe('createTrip', () => {
  it('needs only a destination; dates are optional and currency defaults to euro', () => {
    const trip = createTrip({ destination: '  Oporto ' }, testDeps())

    expect(trip.destination).toBe('Oporto')
    expect(trip.dates).toBeNull()
    expect(trip.currency).toBe('EUR')
    expect(tripDisplayName(trip)).toBe('Oporto')
    expect(trip.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(trip).not.toHaveProperty('name')
  })

  it('uses a custom name when given', () => {
    const trip = createTrip({ destination: 'Lisboa', name: 'Puente de marzo' }, testDeps())
    expect(tripDisplayName(trip)).toBe('Puente de marzo')
  })

  it('generates real UUIDs by default', () => {
    const a = createTrip({ destination: 'Lisboa' })
    const b = createTrip({ destination: 'Lisboa' })
    expect(a.id).not.toBe(b.id)
  })

  it('rejects a missing destination and an end before the start', () => {
    expect(() => createTrip({ destination: '   ' })).toThrow(ZodError)
    expect(() =>
      createTrip({ destination: 'Lisboa', dates: { start: '2026-03-16', end: '2026-03-12' } }),
    ).toThrow(ZodError)
  })
})

describe('trip days', () => {
  it('derives one numbered day per date in the range', () => {
    const days = tripDays(lisbonTrip())
    expect(days).toHaveLength(5)
    expect(days[0]).toEqual({ date: '2026-03-12', number: 1 })
    expect(days[4]).toEqual({ date: '2026-03-16', number: 5 })
  })

  it('has no days for an undated trip', () => {
    expect(tripDays({ dates: null })).toEqual([])
  })

  it('caps the listing at limit without changing the uncapped result', () => {
    const days = tripDays(lisbonTrip(), 2)
    expect(days).toEqual([
      { date: '2026-03-12', number: 1 },
      { date: '2026-03-13', number: 2 },
    ])
    expect(tripDays(lisbonTrip(), 50)).toHaveLength(5)
    expect(tripDays(lisbonTrip())).toHaveLength(5)
  })

  it('lists a very long trip under the limit quickly, with correct leap-year dates', () => {
    const longTrip = { dates: { start: '0100-01-01', end: '9999-12-31' } }
    const started = performance.now()
    const days = tripDays(longTrip, 366)
    expect(performance.now() - started).toBeLessThan(50)
    expect(days).toHaveLength(366)
    expect(days[365]).toEqual({ date: '0101-01-01', number: 366 })
  })

  it('crosses a month boundary', () => {
    const days = tripDays({ dates: { start: '2026-02-27', end: '2026-03-02' } })
    expect(days.map((d) => d.date)).toEqual([
      '2026-02-27',
      '2026-02-28',
      '2026-03-01',
      '2026-03-02',
    ])
  })
})

describe('todayInTrip', () => {
  const trip = lisbonTrip()

  it('is undefined before the trip starts and after it ends', () => {
    expect(todayInTrip(trip, '2026-03-11')).toBeUndefined()
    expect(todayInTrip(trip, '2026-03-17')).toBeUndefined()
  })

  it('returns the day with its 1-based number on any day of the trip', () => {
    expect(todayInTrip(trip, '2026-03-12')).toEqual({ date: '2026-03-12', number: 1 })
    expect(todayInTrip(trip, '2026-03-14')).toEqual({ date: '2026-03-14', number: 3 })
    expect(todayInTrip(trip, '2026-03-16')).toEqual({ date: '2026-03-16', number: 5 })
  })

  it('is undefined for an undated trip', () => {
    expect(todayInTrip({ dates: null }, '2026-03-12')).toBeUndefined()
  })

  it('is day 1 on the date of a one-day trip', () => {
    const oneDay = { dates: { start: '2026-03-12', end: '2026-03-12' } }
    expect(todayInTrip(oneDay, '2026-03-12')).toEqual({ date: '2026-03-12', number: 1 })
  })
})

describe('default order within a day', () => {
  it('orders by time, then untimed activities last in creation order', () => {
    const deps = testDeps()
    const day = '2026-03-12'
    const late = createActivity({ title: 'Cena', date: day, time: '21:00' }, deps)
    const untimedFirst = createActivity({ title: 'Pastéis', date: day }, deps)
    const early = createActivity({ title: 'Torre de Belém', date: day, time: '09:30' }, deps)
    const untimedSecond = createActivity({ title: 'Miradouro', date: day }, deps)
    const otherDay = createActivity({ title: 'Sintra', date: '2026-03-13' }, deps)
    const trip = lisbonTrip({ activities: [late, untimedFirst, early, untimedSecond, otherDay] })

    expect(activitiesOnDay(trip, day).map((a) => a.title)).toEqual([
      'Torre de Belém',
      'Cena',
      'Pastéis',
      'Miradouro',
    ])
  })

  it('places an approximate time among fixed times', () => {
    const deps = testDeps()
    const day = '2026-03-12'
    const mercado = {
      ...createActivity({ title: 'Mercado', date: day }, deps),
      approxTime: '14:00',
    }
    const almuerzo = createActivity({ title: 'Almuerzo', date: day, time: '12:00' }, deps)
    const museo = createActivity({ title: 'Museo', date: day, time: '16:00' }, deps)
    const pasteis = createActivity({ title: 'Pastéis', date: day }, deps)
    const trip = lisbonTrip({ activities: [pasteis, museo, mercado, almuerzo] })

    expect(activitiesOnDay(trip, day).map((a) => a.title)).toEqual([
      'Almuerzo',
      'Mercado',
      'Museo',
      'Pastéis',
    ])
  })

  it('puts the fixed time first at the same minute', () => {
    const deps = testDeps()
    const day = '2026-03-12'
    const mercado = {
      ...createActivity({ title: 'Mercado', date: day }, deps),
      approxTime: '14:00',
    }
    const tren = createActivity({ title: 'Tren', date: day, time: '14:00' }, deps)
    const trip = lisbonTrip({ activities: [mercado, tren] })

    expect(activitiesOnDay(trip, day).map((a) => a.title)).toEqual(['Tren', 'Mercado'])
  })

  it('orders equal approximate times by creation, then id', () => {
    const base = {
      ...createActivity({ title: 'A', date: '2026-03-12' }, testDeps()),
      approxTime: '14:00',
    }
    const one = { ...base, id: '00000000-0000-4000-8000-000000000001' }
    const two = { ...base, id: '00000000-0000-4000-8000-000000000002' }

    expect([one, two].sort(compareByDefaultOrder).map((a) => a.id)).toEqual([one.id, two.id])
    expect([two, one].sort(compareByDefaultOrder).map((a) => a.id)).toEqual([one.id, two.id])

    const earlier = { ...two, createdAt: '2026-03-01T09:00:00Z' }
    const later = { ...one, createdAt: '2026-03-01T10:00:00Z' }
    expect([later, earlier].sort(compareByDefaultOrder).map((a) => a.id)).toEqual([
      earlier.id,
      later.id,
    ])
  })
})

describe('ideas', () => {
  it('are activities without a day, newest first, and keep their time', () => {
    const deps = testDeps()
    const older = createActivity({ title: 'Oceanário', date: null, time: '16:00' }, deps)
    const placed = createActivity({ title: 'Tranvía 28', date: '2026-03-14' }, deps)
    const newer = createActivity({ title: 'LX Factory', date: null }, deps)
    const trip = lisbonTrip({ activities: [older, placed, newer] })

    expect(tripIdeas(trip).map((a) => a.title)).toEqual(['LX Factory', 'Oceanário'])
    expect(tripIdeas(trip)[1]?.time).toBe('16:00')
  })
})

describe('creation order with UTC offsets', () => {
  // 10:00+02:00 is 08:00 UTC, an hour before 09:00Z, although it sorts later as text.
  const earlierWithOffset = '2026-11-23T10:00:00+02:00'
  const laterInUtc = '2026-11-23T09:00:00Z'

  function idea(id: number, createdAt: string, date: string | null = null) {
    return {
      ...createActivity({ title: `Idea ${String(id)}`, date }, testDeps()),
      id: `00000000-0000-4000-8000-00000000000${String(id)}`,
      createdAt,
    }
  }

  it('orders untimed activities in a day by instant, not by text', () => {
    const day = '2026-03-12'
    const trip = lisbonTrip({
      activities: [idea(1, laterInUtc, day), idea(2, earlierWithOffset, day)],
    })

    expect(activitiesOnDay(trip, day).map((a) => a.createdAt)).toEqual([
      earlierWithOffset,
      laterInUtc,
    ])
  })

  it('lists the newest idea first by instant, not by text', () => {
    const trip = lisbonTrip({
      activities: [idea(1, earlierWithOffset), idea(2, laterInUtc)],
    })

    expect(tripIdeas(trip).map((a) => a.createdAt)).toEqual([laterInUtc, earlierWithOffset])
  })
})

describe('trip rules', () => {
  const deps = testDeps()
  const now = '2026-03-01T10:00:00.000Z'
  const stay = {
    id: deps.createId(),
    name: 'Hotel Alfama',
    checkIn: '2026-03-12',
    checkOut: '2026-03-15',
    links: [],
    createdAt: now,
  }

  it('accepts optional costs, links, locations, stays and trip info', () => {
    const activity = {
      ...createActivity({ title: 'Free tour', date: '2026-03-13', time: '10:00' }, deps),
      category: 'visit' as const,
      cost: 1500,
      bookingCode: 'CIV-123',
      note: 'Punto de encuentro en la plaza',
      location: { address: 'Praça do Comércio', coordinates: { latitude: 38.7, longitude: -9.1 } },
      links: [
        { id: deps.createId(), url: 'https://www.civitatis.com/es/lisboa/', label: 'Reserva' },
      ],
    }
    const trip = lisbonTrip({
      activities: [activity],
      stays: [{ ...stay, cost: 42000, phone: '+351 210 000 000', checkInTime: '15:00' }],
      notes: [{ id: deps.createId(), text: 'Código de la caja: 4821', createdAt: now }],
      contacts: [{ id: deps.createId(), name: 'Seguro', phone: '+34 900 000 000', createdAt: now }],
      dismissedNights: ['2026-03-15'],
    })

    expect(tripSchema.safeParse(trip).success).toBe(true)
  })

  it('keeps an approximate time on a dated activity and on an idea', () => {
    const dated = {
      ...createActivity({ title: 'Mercado', date: '2026-03-13' }, deps),
      approxTime: '14:00',
    }
    const idea = { ...createActivity({ title: 'Idea', date: null }, deps), approxTime: '14:00' }
    const parsed = tripSchema.parse(lisbonTrip({ activities: [dated, idea] }))

    expect(parsed.activities.map((a) => a.approxTime)).toEqual(['14:00', '14:00'])
  })

  it('rejects a fixed and an approximate time together', () => {
    const both = {
      ...createActivity({ title: 'X', date: '2026-03-13', time: '10:00' }, deps),
      approxTime: '14:00',
    }
    const result = tripSchema.safeParse(lisbonTrip({ activities: [both] }))

    expect(result.success).toBe(false)
    expect(result.error?.issues.some((i) => i.path.join('.') === 'activities.0.approxTime')).toBe(
      true,
    )
  })

  it('rejects an invalid approximate time', () => {
    const bad = { ...createActivity({ title: 'X', date: '2026-03-13' }, deps), approxTime: '25:00' }

    expect(tripSchema.safeParse(lisbonTrip({ activities: [bad] })).success).toBe(false)
  })

  it.each([
    [
      'an activity outside the trip dates',
      { activities: [createActivity({ title: 'X', date: '2026-03-20' }, deps)] },
    ],
    ['a stay outside the trip dates', { stays: [{ ...stay, checkOut: '2026-03-17' }] }],
    [
      'a stay that checks out before it checks in',
      { stays: [{ ...stay, checkOut: '2026-03-12' }] },
    ],
    ['a fractional cost', { stays: [{ ...stay, cost: 10.5 }] }],
    [
      'a non-http link',
      { stays: [{ ...stay, links: [{ id: deps.createId(), url: 'javascript:alert(1)' }] }] },
    ],
    ['an empty location', { stays: [{ ...stay, location: {} }] }],
    ['a dismissed night on the last day', { dismissedNights: ['2026-03-16'] }],
    [
      'duplicate activity ids',
      {
        activities: [
          createActivity({ title: 'A', date: null }, testDeps()),
          createActivity({ title: 'B', date: null }, testDeps()),
        ],
      },
    ],
  ])('rejects %s', (_label, overrides) => {
    expect(tripSchema.safeParse(lisbonTrip(overrides as Partial<Trip>)).success).toBe(false)
  })

  it('rejects stays and dated activities in an undated trip', () => {
    const undated = createTrip({ destination: 'Oporto' }, testDeps())
    expect(tripSchema.safeParse({ ...undated, stays: [stay] }).success).toBe(false)
    expect(
      tripSchema.safeParse({
        ...undated,
        activities: [createActivity({ title: 'X', date: '2026-03-12' }, testDeps())],
      }).success,
    ).toBe(false)
  })
})

describe('compareByDefaultOrder tie-break', () => {
  it('breaks equal creation instants by id, whatever the input order', () => {
    const base = createActivity({ title: 'A', date: '2026-03-12' }, testDeps())
    const first = {
      ...base,
      id: '00000000-0000-4000-8000-000000000001',
      createdAt: '2026-03-01T10:00:00Z',
    }
    const second = {
      ...first,
      id: '00000000-0000-4000-8000-000000000002',
      createdAt: '2026-03-01T12:00:00+02:00',
    }
    const trip = lisbonTrip({ activities: [second, first] })

    expect(activitiesOnDay(trip, '2026-03-12').map((a) => a.id)).toEqual([first.id, second.id])
    expect(compareByDefaultOrder(first, second)).toBeLessThan(0)
    expect(compareByDefaultOrder(second, first)).toBeGreaterThan(0)
    expect(compareByDefaultOrder(first, first)).toBe(0)
  })
})
