import { describe, expect, it } from 'vitest'
import type { Activity } from '../../domain'
import { activityValues, emptyActivityValues, validateActivityForm } from './activityForm'

const base = { title: 'Belém', time: '', category: '', bookingCode: '' } as const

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
      category: '',
      bookingCode: '  ',
    })
    expect(result).toEqual({ ok: true, details: { title: 'Belém' } })
    if (result.ok) expect(Object.keys(result.details)).toEqual(['title'])
  })

  it('keeps every filled field', () => {
    const result = validateActivityForm({
      title: 'Almuerzo',
      time: '09:30',
      category: 'food',
      bookingCode: ' AB12 ',
    })
    expect(result).toEqual({
      ok: true,
      details: { title: 'Almuerzo', time: '09:30', category: 'food', bookingCode: 'AB12' },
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
    expect(activityValues(activity)).toEqual({
      title: 'Torre',
      time: '',
      category: '',
      bookingCode: '',
    })
    expect(emptyActivityValues).toEqual({ title: '', time: '', category: '', bookingCode: '' })
  })
})
