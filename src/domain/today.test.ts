import { describe, expect, it } from 'vitest'
import { nextTimedActivity } from './today'
import type { Activity } from './schema'

const day = '2026-03-12'

function activity(overrides: Partial<Activity> & Pick<Activity, 'id' | 'title'>): Activity {
  return {
    date: day,
    links: [],
    createdAt: '2026-03-01T10:00:00Z',
    ...overrides,
  }
}

describe('nextTimedActivity', () => {
  it('ignores approximate times', () => {
    const mercado = activity({ id: '1', title: 'Mercado', approxTime: '11:00' })
    const museo = activity({ id: '2', title: 'Museo', time: '13:00' })

    expect(nextTimedActivity({ activities: [mercado, museo] }, day, '10:15')?.title).toBe('Museo')
    expect(nextTimedActivity({ activities: [mercado] }, day, '10:15')).toBeUndefined()
  })

  it('picks the first timed activity at or after the minute', () => {
    const trip = {
      activities: [
        activity({ id: '1', title: 'Nueve', time: '09:00' }),
        activity({ id: '2', title: 'Once', time: '11:00' }),
        activity({ id: '3', title: 'Una', time: '13:00' }),
      ],
    }

    expect(nextTimedActivity(trip, day, '10:15')?.title).toBe('Once')
  })

  it('includes an activity at the current minute', () => {
    const trip = {
      activities: [activity({ id: '1', title: 'Ahora', time: '10:30' })],
    }

    expect(nextTimedActivity(trip, day, '10:30')?.title).toBe('Ahora')
  })

  it('keeps itinerary order for ties', () => {
    const trip = {
      activities: [
        activity({ id: 'b', title: 'B', time: '12:00', createdAt: '2026-03-01T10:00:00Z' }),
        activity({ id: 'a', title: 'A', time: '12:00', createdAt: '2026-03-01T09:00:00Z' }),
      ],
    }

    expect(nextTimedActivity(trip, day, '11:00')?.title).toBe('A')
  })

  it('ignores untimed activities', () => {
    const trip = {
      activities: [
        activity({ id: '1', title: 'Sin hora' }),
        activity({ id: '2', title: 'Temprano', time: '08:00' }),
      ],
    }

    expect(nextTimedActivity(trip, day, '09:00')).toBeUndefined()
  })

  it('ignores other days and ideas', () => {
    const trip = {
      activities: [
        activity({ id: '1', title: 'Otro día', date: '2026-03-13', time: '15:00' }),
        activity({ id: '2', title: 'Idea', date: null, time: '15:00' }),
      ],
    }

    expect(nextTimedActivity(trip, day, '09:00')).toBeUndefined()
  })
})
