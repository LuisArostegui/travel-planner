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

  it('flags a half-typed time', () => {
    const result = validateActivityForm(base, { time: true })
    expect(result).toEqual({ ok: false, errors: { time: 'timeInvalid' } })
  })

  it('flags a time that is not HH:mm', () => {
    const result = validateActivityForm({ ...base, time: '25:00' })
    expect(result).toEqual({ ok: false, errors: { time: 'timeInvalid' } })
  })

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
