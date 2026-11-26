import { describe, expect, it } from 'vitest'
import type { Activity } from '../../domain'
import { activityValues, emptyActivityValues, validateActivityForm } from './activityForm'

const base = {
  title: 'Belém',
  time: '',
  cost: '',
  category: '',
  location: '',
  bookingCode: '',
} as const

describe('validateActivityForm', () => {
  it('requires a name, ignoring whitespace', () => {
    for (const title of ['', '   ']) {
      const result = validateActivityForm({ ...base, title })
      expect(result).toEqual({ ok: false, errors: { title: 'titleRequired' } })
    }
  })

  it.each([
    ['', undefined],
    ['09:30', '09:30'],
    ['9:30', '09:30'],
    [' 9:30 ', '09:30'],
    ['930', '09:30'],
    ['1430', '14:30'],
    ['0905', '09:05'],
  ])('accepts the time %j', (time, stored) => {
    const result = validateActivityForm({ ...base, time })
    expect(result).toEqual({
      ok: true,
      details: { title: 'Belém', ...(stored ? { time: stored } : {}) },
    })
  })

  it.each(['1', '12', '12:6', '09:', '9:5', '09:60', '25:00', '2460', '960', 'ab:cd', '12345'])(
    'rejects the time %j',
    (time) => {
      const result = validateActivityForm({ ...base, time })
      expect(result).toEqual({ ok: false, errors: { time: 'timeInvalid' } })
    },
  )

  it('drops empty optional fields and trims', () => {
    const result = validateActivityForm({
      title: ' Belém ',
      time: '',
      cost: ' ',
      category: '',
      location: '  ',
      bookingCode: '  ',
    })
    expect(result).toEqual({ ok: true, details: { title: 'Belém' } })
    if (result.ok) expect(Object.keys(result.details)).toEqual(['title'])
  })

  it('keeps every filled field', () => {
    const result = validateActivityForm({
      title: 'Almuerzo',
      time: '09:30',
      cost: '12,50',
      category: 'food',
      location: '38.7139, -9.1334',
      bookingCode: ' AB12 ',
    })
    expect(result).toEqual({
      ok: true,
      details: {
        title: 'Almuerzo',
        time: '09:30',
        cost: 1250,
        category: 'food',
        location: { coordinates: { latitude: 38.7139, longitude: -9.1334 } },
        bookingCode: 'AB12',
      },
    })
  })

  it('keeps a cost of 0, which is not the same as no cost', () => {
    expect(validateActivityForm({ ...base, cost: '0' })).toEqual({
      ok: true,
      details: { title: 'Belém', cost: 0 },
    })
  })

  it.each([
    ['-3', 'costNegative'],
    ['doce', 'costInvalid'],
    ['1,234', 'costDecimals'],
  ] as const)('rejects the cost %j with %s on the cost field', (cost, error) => {
    expect(validateActivityForm({ ...base, cost })).toEqual({ ok: false, errors: { cost: error } })
  })

  it('reads the cost in the minor unit of the trip currency', () => {
    expect(validateActivityForm({ ...base, cost: '1500' }, 'JPY')).toEqual({
      ok: true,
      details: { title: 'Belém', cost: 1500 },
    })
    expect(validateActivityForm({ ...base, cost: '15,5' }, 'JPY')).toEqual({
      ok: false,
      errors: { cost: 'costDecimals' },
    })
  })

  it.each([
    ['91, 0', 'coordinatesOutOfRange'],
    ['38,7139, -9,1334', 'coordinatesUnreadable'],
    ['https://example.com/x', 'notMapsLink'],
  ] as const)('rejects the location %j with %s on the location field', (location, error) => {
    expect(validateActivityForm({ ...base, location })).toEqual({
      ok: false,
      errors: { location: error },
    })
  })

  it('reports every field error at once', () => {
    expect(
      validateActivityForm({ ...base, title: '', time: '99', cost: '-1', location: '99, 0' }),
    ).toEqual({
      ok: false,
      errors: {
        title: 'titleRequired',
        time: 'timeInvalid',
        cost: 'costNegative',
        location: 'coordinatesOutOfRange',
      },
    })
  })
})

describe('activityValues', () => {
  it('maps absent optional fields to empty strings', () => {
    const activity = {
      id: 'a1',
      title: 'Torre',
      date: '2026-05-01',
      sourceIdeaId: null,
    } as unknown as Activity
    expect(activityValues(activity, 'EUR')).toEqual({
      title: 'Torre',
      time: '',
      cost: '',
      category: '',
      location: '',
      bookingCode: '',
    })
    expect(emptyActivityValues).toEqual({
      title: '',
      time: '',
      cost: '',
      category: '',
      location: '',
      bookingCode: '',
    })
  })

  it('writes the cost back in the trip currency', () => {
    const activity = { id: 'a1', title: 'Torre', date: null, cost: 1250 } as unknown as Activity
    expect(activityValues(activity, 'EUR').cost).toBe('12,50')
    expect(activityValues(activity, 'JPY').cost).toBe('1250')
  })
})
