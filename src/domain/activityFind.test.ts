import { describe, expect, it } from 'vitest'
import {
  compareActivities,
  EMPTY_FIND,
  findActivitiesOnDay,
  isFindActive,
  matchesFind,
  normalizeSearchText,
  type ActivityFind,
} from './activityFind'
import type { Activity } from './schema'

let counter = 0
function activity(extra: Partial<Activity> = {}): Activity {
  counter += 1
  return {
    id: `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`,
    title: 'Actividad',
    date: '2026-03-12',
    links: [],
    createdAt: `2026-03-01T10:00:${String(counter % 60).padStart(2, '0')}.000Z`,
    ...extra,
  }
}

const find = (extra: Partial<ActivityFind> = {}): ActivityFind => ({ ...EMPTY_FIND, ...extra })

describe('normalizeSearchText', () => {
  it('strips accents, lowercases and collapses whitespace', () => {
    expect(normalizeSearchText('  Tranvía   28 ')).toBe('tranvia 28')
  })
})

describe('isFindActive', () => {
  it('ignores sort and whitespace-only queries', () => {
    expect(isFindActive(EMPTY_FIND)).toBe(false)
    expect(isFindActive(find({ sort: 'category' }))).toBe(false)
    expect(isFindActive(find({ query: '   ' }))).toBe(false)
    expect(isFindActive(find({ query: 'a' }))).toBe(true)
    expect(isFindActive(find({ categories: ['food'] }))).toBe(true)
  })
})

describe('matchesFind', () => {
  it('matches by title, ignoring case and accents', () => {
    expect(matchesFind(activity({ title: 'Tranvía 28' }), find({ query: 'TRANVIA' }))).toBe(true)
    expect(matchesFind(activity({ title: 'Oceanário' }), find({ query: 'tranvia' }))).toBe(false)
  })

  it('matches by booking code', () => {
    const a = activity({ title: 'Cena', bookingCode: 'AB12' })
    expect(matchesFind(a, find({ query: 'ab12' }))).toBe(true)
    expect(matchesFind(activity({ title: 'Cena' }), find({ query: 'ab12' }))).toBe(false)
  })

  it('needs every term, each in the title or the booking code', () => {
    const a = activity({ title: 'Torre de Belém', bookingCode: 'XY99' })
    expect(matchesFind(a, find({ query: 'torre belem' }))).toBe(true)
    expect(matchesFind(a, find({ query: 'torre xy99' }))).toBe(true)
    expect(matchesFind(a, find({ query: 'torre oceano' }))).toBe(false)
  })

  it('matches by address, ignoring accents', () => {
    const a = activity({ title: 'Cena', location: { address: 'Rua da Rosa 1, Lisboa' } })
    expect(matchesFind(a, find({ query: 'rosa lisboa' }))).toBe(true)
    expect(matchesFind(a, find({ query: 'porto' }))).toBe(false)
  })

  it("matches a link's label or domain", () => {
    const a = activity({
      title: 'Free tour',
      links: [
        { id: '00000000-0000-4000-8000-0000000000aa', url: 'https://www.civitatis.com/es/x' },
        {
          id: '00000000-0000-4000-8000-0000000000ab',
          url: 'https://b.example/',
          label: 'Entradas',
        },
      ],
    })
    expect(matchesFind(a, find({ query: 'civitatis' }))).toBe(true)
    expect(matchesFind(a, find({ query: 'entradas' }))).toBe(true)
    expect(matchesFind(a, find({ query: 'es/x' }))).toBe(false)
  })

  it('does not let a term span the title and the booking code', () => {
    const a = activity({ title: 'Cena', bookingCode: 'AB12' })
    expect(matchesFind(a, find({ query: 'cenaab12' }))).toBe(false)
    expect(matchesFind(a, find({ query: 'cena ab12' }))).toBe(true)
  })

  it('matches everything for a blank query', () => {
    expect(matchesFind(activity(), find({ query: '  ' }))).toBe(true)
  })

  it('combines categories with OR and hides uncategorised ones', () => {
    const f = find({ categories: ['food', 'visit'] })
    expect(matchesFind(activity({ category: 'food' }), f)).toBe(true)
    expect(matchesFind(activity({ category: 'visit' }), f)).toBe(true)
    expect(matchesFind(activity({ category: 'transport' }), f)).toBe(false)
    expect(matchesFind(activity(), f)).toBe(false)
  })

  it('combines search and categories with AND', () => {
    const f = find({ query: 'cena', categories: ['food'] })
    expect(matchesFind(activity({ title: 'Cena', category: 'food' }), f)).toBe(true)
    expect(matchesFind(activity({ title: 'Cena', category: 'visit' }), f)).toBe(false)
    expect(matchesFind(activity({ title: 'Museo', category: 'food' }), f)).toBe(false)
  })
})

describe('compareActivities', () => {
  it('sorts by time with approximate times among fixed ones', () => {
    const pasteis = activity({ title: 'Pastéis' })
    const museo = activity({ title: 'Museo', time: '16:00' })
    const mercado = activity({ title: 'Mercado', approxTime: '14:00' })
    const almuerzo = activity({ title: 'Almuerzo', time: '12:00' })
    const sorted = [pasteis, museo, mercado, almuerzo].sort(compareActivities('time'))
    expect(sorted.map((a) => a.title)).toEqual(['Almuerzo', 'Mercado', 'Museo', 'Pastéis'])

    const late = activity({ title: 'late', category: 'visit', approxTime: '11:00' })
    const early = activity({ title: 'early', category: 'visit', approxTime: '10:00' })
    expect([late, early].sort(compareActivities('category')).map((a) => a.title)).toEqual([
      'early',
      'late',
    ])
  })

  it('sorts by category (transport, food, visit, none) then default order', () => {
    const none = activity({ title: 'none' })
    const visit = activity({ title: 'visit', category: 'visit' })
    const food = activity({ title: 'food', category: 'food' })
    const transport = activity({ title: 'transport', category: 'transport' })
    const earlyVisit = activity({ title: 'early visit', category: 'visit', time: '08:00' })
    const sorted = [none, visit, food, transport, earlyVisit].sort(compareActivities('category'))
    expect(sorted.map((a) => a.title)).toEqual([
      'transport',
      'food',
      'early visit',
      'visit',
      'none',
    ])
  })

  it('sorts by cost, highest first, free (0) before no cost, then default order', () => {
    const none = activity({ title: 'none' })
    const free = activity({ title: 'free', cost: 0 })
    const cheap = activity({ title: 'cheap', cost: 300 })
    const dear = activity({ title: 'dear', cost: 4500 })
    const lateCheap = activity({ title: 'late cheap', cost: 300, time: '20:00' })
    const earlyCheap = activity({ title: 'early cheap', cost: 300, time: '08:00' })
    const sorted = [none, free, cheap, lateCheap, dear, earlyCheap].sort(compareActivities('cost'))
    expect(sorted.map((a) => a.title)).toEqual([
      'dear',
      'early cheap',
      'late cheap',
      'cheap',
      'free',
      'none',
    ])
  })
})

describe('findActivitiesOnDay', () => {
  const day = '2026-03-12'
  const activities = [
    activity({ title: 'Cena', category: 'food', time: '21:00' }),
    activity({ title: 'Museo', category: 'visit' }),
    activity({ title: 'Tren', category: 'transport', time: '09:00' }),
    activity({ title: 'Otro día', date: '2026-03-13', category: 'food' }),
    activity({ title: 'Idea', date: null }),
  ]

  it('filters by day and find, sorted', () => {
    const result = findActivitiesOnDay({ activities }, day, find({ sort: 'category' }))
    expect(result.map((a) => a.title)).toEqual(['Tren', 'Cena', 'Museo'])
    const filtered = findActivitiesOnDay({ activities }, day, find({ categories: ['food'] }))
    expect(filtered.map((a) => a.title)).toEqual(['Cena'])
  })

  it('gives the same result for shuffled input and does not mutate the trip', () => {
    const shuffled = [...activities].reverse()
    const snapshot = [...shuffled]
    const a = findActivitiesOnDay({ activities }, day, EMPTY_FIND).map((x) => x.id)
    const b = findActivitiesOnDay({ activities: shuffled }, day, EMPTY_FIND).map((x) => x.id)
    expect(b).toEqual(a)
    expect(shuffled).toEqual(snapshot)
  })
})
