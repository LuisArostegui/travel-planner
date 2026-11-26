import { describe, expect, it } from 'vitest'
import { lisbonTrip } from '../../test/fixtures'
import { emptyStayValues, stayValues, validateStayForm } from './stayForm'

const dates = { start: '2026-03-12', end: '2026-03-16' }
const valid = { ...emptyStayValues('2026-03-12', '2026-03-15'), name: ' Hotel Alfama ' }

describe('validateStayForm (TP-23)', () => {
  it('builds the stay details, trimming text and dropping empty optional fields', () => {
    const result = validateStayForm(
      {
        ...valid,
        checkInTime: '1500',
        phone: '+351 210 000 000',
        cost: '300',
        note: ' Caja 1234 ',
        location: '38.7139, -9.1334',
      },
      dates,
      'EUR',
    )
    expect(result).toEqual({
      ok: true,
      details: {
        name: 'Hotel Alfama',
        checkIn: '2026-03-12',
        checkOut: '2026-03-15',
        checkInTime: '15:00',
        location: { coordinates: { latitude: 38.7139, longitude: -9.1334 } },
        phone: '+351 210 000 000',
        cost: 30000,
        note: 'Caja 1234',
        links: [],
      },
    })
  })

  it('requires a name and both dates, within the trip, with check-out after check-in', () => {
    expect(validateStayForm(emptyStayValues(), dates, 'EUR')).toEqual({
      ok: false,
      errors: { name: 'nameRequired', checkIn: 'dateRequired', checkOut: 'dateRequired' },
    })
    expect(
      validateStayForm({ ...valid, checkIn: '2026-03-11', checkOut: '2026-03-17' }, dates, 'EUR'),
    ).toEqual({ ok: false, errors: { checkIn: 'outsideTrip', checkOut: 'outsideTrip' } })
    expect(validateStayForm({ ...valid, checkOut: '2026-03-12' }, dates, 'EUR')).toEqual({
      ok: false,
      errors: { checkOut: 'checkOutNotAfter' },
    })
  })

  it('reports invalid times, phone, cost, location and links on their fields', () => {
    const result = validateStayForm(
      {
        ...valid,
        checkOutTime: '25:00',
        phone: 'abc',
        cost: '-1',
        location: 'https://example.com',
        links: [{ id: 'l1', url: 'ftp://x.com', label: '' }],
      },
      dates,
      'EUR',
    )
    expect(result).toEqual({
      ok: false,
      errors: {
        checkOutTime: 'timeInvalid',
        phone: 'phoneInvalid',
        cost: 'costNegative',
        location: 'notMapsLink',
        links: { l1: 'linkProtocol' },
      },
    })
  })

  it('round-trips a stored stay and keeps untouched stored values', () => {
    const [first] = lisbonTrip({ stays: true }).stays
    if (!first) throw new Error('fixture')
    const stay = {
      ...first,
      cost: 123456789012,
      location: { address: 'Rua 1', coordinates: { latitude: 1, longitude: 2 } },
    }
    const result = validateStayForm(stayValues(stay, 'EUR'), dates, 'EUR', stay)
    expect(result.ok && result.details).toMatchObject({ cost: stay.cost, location: stay.location })
  })
})
