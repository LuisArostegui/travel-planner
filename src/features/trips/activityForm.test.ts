import { describe, expect, it } from 'vitest'
import type { Activity } from '../../domain'
import {
  activityValues,
  emptyActivityValues,
  validateActivityForm,
  validateLinks,
  type ActivityFormValues,
} from './activityForm'

const base: ActivityFormValues = {
  title: 'Belém',
  time: '',
  approxTime: '',
  cost: '',
  category: '',
  location: '',
  bookingCode: '',
  links: [],
}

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
      details: { title: 'Belém', ...(stored ? { time: stored } : {}), links: [] },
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
      approxTime: '',
      cost: ' ',
      category: '',
      location: '  ',
      bookingCode: '  ',
      links: [{ id: 'l1', url: ' ', label: ' ' }],
    })
    expect(result).toEqual({ ok: true, details: { title: 'Belém', links: [] } })
    if (result.ok) expect(Object.keys(result.details)).toEqual(['title', 'links'])
  })

  it('keeps every filled field', () => {
    const result = validateActivityForm({
      title: 'Almuerzo',
      time: '09:30',
      approxTime: '',
      cost: '12,50',
      category: 'food',
      location: '38.7139, -9.1334',
      bookingCode: ' AB12 ',
      links: [{ id: 'l1', url: 'civitatis.com/lisboa', label: ' Free tour ' }],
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
        links: [{ id: 'l1', url: 'https://civitatis.com/lisboa', label: 'Free tour' }],
      },
    })
  })

  it('keeps a cost of 0, which is not the same as no cost', () => {
    expect(validateActivityForm({ ...base, cost: '0' })).toEqual({
      ok: true,
      details: { title: 'Belém', cost: 0, links: [] },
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
      details: { title: 'Belém', cost: 1500, links: [] },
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

describe('keeping a saved location', () => {
  const saved = {
    address: 'Torre de Belém',
    coordinates: { latitude: 38.6916, longitude: -9.216 },
  }

  it('keeps every field of the saved location when its text is untouched', () => {
    const values = { ...base, location: '38.6916, -9.216' }
    expect(validateActivityForm(values, 'EUR', { location: saved })).toEqual({
      ok: true,
      details: { title: 'Belém', location: saved, links: [] },
    })
  })

  it('keeps a saved link the parser would now reject, while untouched', () => {
    const short = { mapsUrl: 'https://maps.app.goo.gl/x' }
    expect(
      validateActivityForm({ ...base, location: 'https://maps.app.goo.gl/x' }, 'EUR', {
        location: short,
      }),
    ).toEqual({ ok: true, details: { title: 'Belém', location: short, links: [] } })
  })

  it('keeps an untouched saved link even if it breaks a newer rule', () => {
    const long = { id: 'l1', url: `https://example.com/${'a'.repeat(2100)}` }
    const values = { ...base, links: [{ id: 'l1', url: long.url, label: '' }] }
    expect(validateActivityForm(values, 'EUR', { links: [long] })).toEqual({
      ok: true,
      details: { title: 'Belém', links: [long] },
    })
    const changed = { ...base, links: [{ id: 'l1', url: `${long.url}b`, label: '' }] }
    expect(validateActivityForm(changed, 'EUR', { links: [long] })).toEqual({
      ok: false,
      errors: { links: { l1: 'linkInvalid' } },
    })
  })

  it('keeps an untouched saved cost above the input limit, and applies it once changed', () => {
    const cost = 1_000_000_000_000
    const untouched = { ...base, cost: '10000000000' }
    expect(validateActivityForm(untouched, 'EUR', { cost })).toEqual({
      ok: true,
      details: { title: 'Belém', cost, links: [] },
    })
    expect(validateActivityForm({ ...base, cost: '10000000001' }, 'EUR', { cost })).toEqual({
      ok: false,
      errors: { cost: 'costTooHigh' },
    })
  })

  it('reads the field again once it changes', () => {
    expect(
      validateActivityForm({ ...base, location: 'Lisboa' }, 'EUR', { location: saved }),
    ).toEqual({
      ok: true,
      details: { title: 'Belém', location: { address: 'Lisboa' }, links: [] },
    })
  })
})

describe('validateLinks', () => {
  const row = (id: string, url: string, label = '') => ({ id, url, label })

  it('keeps order and ids, normalises the URL and drops empty labels', () => {
    expect(
      validateLinks([row('a', 'https://b.example/x', ' Entradas '), row('b', 'civitatis.com')]),
    ).toEqual({
      links: [
        { id: 'a', url: 'https://b.example/x', label: 'Entradas' },
        { id: 'b', url: 'https://civitatis.com/' },
      ],
      errors: {},
    })
  })

  it('drops a row left empty and asks for the address of a labelled one', () => {
    expect(validateLinks([row('a', ' '), row('b', '', 'Reserva')])).toEqual({
      links: [],
      errors: { b: 'linkRequired' },
    })
  })

  it('reports invalid URLs and other protocols per row', () => {
    expect(
      validateLinks([row('a', 'javascript:alert(1)'), row('b', 'reserva'), row('c', 'x.com')]),
    ).toEqual({
      links: [{ id: 'c', url: 'https://x.com/' }],
      errors: { a: 'linkProtocol', b: 'linkInvalid' },
    })
  })

  it('blocks the whole form while a link has an error', () => {
    expect(validateActivityForm({ ...base, links: [row('a', 'ftp://x.com')] })).toEqual({
      ok: false,
      errors: { links: { a: 'linkProtocol' } },
    })
  })
})

describe('activityValues', () => {
  it('gives a repeated stored link id a new one, so every row has its own identity', () => {
    const shared = '00000000-0000-4000-8000-0000000000ff'
    const activity = {
      id: 'a1',
      title: 'Torre',
      date: null,
      links: [
        { id: shared, url: 'https://a.example/' },
        { id: shared, url: 'https://b.example/' },
      ],
    } as unknown as Activity
    const rows = activityValues(activity, 'EUR').links
    expect(rows[0]?.id).toBe(shared)
    expect(rows[1]?.id).not.toBe(shared)
    expect(rows.map((r) => r.url)).toEqual(['https://a.example/', 'https://b.example/'])
  })

  it('maps stored links to editor rows', () => {
    const activity = {
      id: 'a1',
      title: 'Torre',
      date: null,
      links: [
        { id: 'l1', url: 'https://a.example/', label: 'A' },
        { id: 'l2', url: 'https://b.example/' },
      ],
    } as unknown as Activity
    expect(activityValues(activity, 'EUR').links).toEqual([
      { id: 'l1', url: 'https://a.example/', label: 'A' },
      { id: 'l2', url: 'https://b.example/', label: '' },
    ])
  })

  it('reads an approximate time like a fixed one', () => {
    expect(validateActivityForm({ ...base, approxTime: '1400' })).toEqual({
      ok: true,
      details: { title: 'Belém', approxTime: '14:00', links: [] },
    })
  })

  it('refuses a fixed and an approximate time together', () => {
    expect(validateActivityForm({ ...base, time: '09:30', approxTime: '14:00' })).toEqual({
      ok: false,
      errors: { approxTime: 'timeAndApprox' },
    })
  })

  it('reports an invalid approximate time', () => {
    expect(validateActivityForm({ ...base, approxTime: '99' })).toEqual({
      ok: false,
      errors: { approxTime: 'timeInvalid' },
    })
  })

  it('an invalid fixed time is reported alone', () => {
    expect(validateActivityForm({ ...base, time: '99', approxTime: '14:00' })).toEqual({
      ok: false,
      errors: { time: 'timeInvalid' },
    })
  })

  it('fills the approximate time of a stored activity', () => {
    const activity = {
      id: 'a1',
      title: 'Torre',
      date: '2026-05-01',
      approxTime: '14:00',
      links: [],
    } as unknown as Activity
    expect(activityValues(activity, 'EUR').approxTime).toBe('14:00')
  })

  it('maps absent optional fields to empty strings', () => {
    const activity = {
      id: 'a1',
      title: 'Torre',
      date: '2026-05-01',
      links: [],
    } as unknown as Activity
    expect(activityValues(activity, 'EUR')).toEqual({
      title: 'Torre',
      time: '',
      approxTime: '',
      cost: '',
      category: '',
      location: '',
      bookingCode: '',
      links: [],
    })
    expect(emptyActivityValues).toEqual({
      title: '',
      time: '',
      approxTime: '',
      cost: '',
      category: '',
      location: '',
      bookingCode: '',
      links: [],
    })
  })

  it('writes the cost back in the trip currency', () => {
    const activity = {
      id: 'a1',
      title: 'Torre',
      date: null,
      cost: 1250,
      links: [],
    } as unknown as Activity
    expect(activityValues(activity, 'EUR').cost).toBe('12,50')
    expect(activityValues(activity, 'JPY').cost).toBe('1250')
  })
})
