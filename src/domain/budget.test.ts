import { describe, expect, it } from 'vitest'
import { lisbonTrip } from '../test/fixtures'
import { currencyFractionDigits, dayCost, sumCosts, tripBudget } from './budget'
import { tripSchema, type Trip } from './schema'

/** Lisbon with costs: day 12 = 1200 + 300, day 16 = 4500 (fixture), idea 900, stays 30000 + 8000. */
function costedTrip(): Trip {
  const trip = lisbonTrip({ stays: true })
  const costs = new Map([
    ['Castillo de San Jorge', 1200],
    ['Tranvía 28', 300],
    ['Sintra', 900],
  ])
  return tripSchema.parse({
    ...trip,
    activities: trip.activities.map((a) => {
      const cost = costs.get(a.title)
      return cost === undefined ? a : { ...a, cost }
    }),
    stays: trip.stays.map((s, i) => ({ ...s, cost: i === 0 ? 30000 : 8000 })),
  })
}

function moveTo(trip: Trip, title: string, date: string | null): Trip {
  return tripSchema.parse({
    ...trip,
    activities: trip.activities.map((a) => (a.title === title ? { ...a, date } : a)),
  })
}

describe('sumCosts', () => {
  it('is null when nothing has a cost, so "no cost" differs from 0', () => {
    expect(sumCosts([])).toBeNull()
    expect(sumCosts([{}, {}])).toBeNull()
    expect(sumCosts([{ cost: 0 }, {}])).toBe(0)
    expect(sumCosts([{ cost: 250 }, {}, { cost: 1000 }])).toBe(1250)
  })
})

describe('dayCost (D-25)', () => {
  it('adds only the activities placed on that day', () => {
    const trip = costedTrip()
    expect(dayCost(trip, '2026-03-12')).toBe(1500)
    expect(dayCost(trip, '2026-03-16')).toBe(4500)
  })

  it('leaves out stays and ideas, so a day without costed activities has none', () => {
    const trip = costedTrip()
    // Hotel Alfama (30000) covers the 13th and the idea Sintra (900) has no day.
    expect(dayCost(trip, '2026-03-13')).toBeNull()
    expect(dayCost(trip, '2026-03-14')).toBeNull()
  })
})

describe('tripBudget (D-25)', () => {
  it('totals placed activities and every stay, and keeps ideas apart', () => {
    expect(tripBudget(costedTrip())).toEqual({
      activities: 6000,
      stays: 38000,
      total: 44000,
      ideas: 900,
    })
  })

  it('counts a stay whole, not split by nights', () => {
    const trip = costedTrip()
    const budget = tripBudget({ ...trip, activities: [] })
    expect(budget.total).toBe(38000)
    expect(budget.activities).toBeNull()
  })

  it('placing an idea moves its cost from ideas to the day and the total', () => {
    const placed = moveTo(costedTrip(), 'Sintra', '2026-03-14')
    expect(dayCost(placed, '2026-03-14')).toBe(900)
    expect(tripBudget(placed)).toEqual({
      activities: 6900,
      stays: 38000,
      total: 44900,
      ideas: null,
    })
  })

  it('returning an activity to ideas moves its cost back', () => {
    const returned = moveTo(costedTrip(), 'Castillo de San Jorge', null)
    expect(dayCost(returned, '2026-03-12')).toBe(300)
    expect(tripBudget(returned)).toEqual({
      activities: 4800,
      stays: 38000,
      total: 42800,
      ideas: 2100,
    })
  })

  it('is all null for a trip without costs', () => {
    const trip = lisbonTrip()
    const free = tripSchema.parse({
      ...trip,
      activities: trip.activities.map((a) => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { cost, ...rest } = a
        return rest
      }),
    })
    expect(tripBudget(free)).toEqual({ activities: null, stays: null, total: null, ideas: null })
  })
})

describe('currencyFractionDigits', () => {
  it('follows the currency minor unit', () => {
    expect(currencyFractionDigits('EUR')).toBe(2)
    expect(currencyFractionDigits('USD')).toBe(2)
    expect(currencyFractionDigits('JPY')).toBe(0)
  })
})
