import { describe, expect, it } from 'vitest'
import { lisbonTrip, testDeps } from '../test/fixtures'
import { createActivity, createTrip } from './trip'
import { addChecklistItem, setChecklistItemCompleted } from './tripChecklist'
import { planTripEdit, staysSpan, tripContentCounts, type TripEditInput } from './tripEdit'

const now = () => new Date('2026-11-24T10:00:00.000Z')

function input(overrides: Partial<TripEditInput> = {}): TripEditInput {
  return {
    destination: 'Lisboa',
    dates: { start: '2026-03-12', end: '2026-03-16' },
    currency: 'EUR',
    ...overrides,
  }
}

function range(start: string, end: string) {
  return { start: `2026-03-${start}`, end: `2026-03-${end}` }
}

function titles(list: readonly { title: string }[]) {
  return list.map((a) => a.title)
}

function names(list: readonly { name: string }[]) {
  return list.map((s) => s.name)
}

describe('planTripEdit', () => {
  it('replaces the destination and the name', () => {
    const plan = planTripEdit(lisbonTrip(), input({ destination: 'Oporto', name: 'Escapada' }), {
      now,
    })
    expect(plan.trip).toMatchObject({ destination: 'Oporto', name: 'Escapada' })
  })

  it('an absent name removes the stored one', () => {
    const trip = { ...lisbonTrip(), name: 'Escapada' }
    const plan = planTripEdit(trip, input(), { now })
    expect(plan.trip).not.toHaveProperty('name')
  })

  it('extending the dates keeps every activity', () => {
    const lisbon = lisbonTrip()
    const plan = planTripEdit(lisbon, input({ dates: range('11', '17') }), { now })
    expect(plan.movedToIdeas).toEqual([])
    expect(plan.trip?.activities).toStrictEqual(lisbon.activities)
  })

  it('shortening moves the activities of removed dates to Ideas with every field kept', () => {
    const lisbon = lisbonTrip()
    const dinner = lisbon.activities[3]
    const plan = planTripEdit(lisbon, input({ dates: range('12', '15') }), { now })
    expect(plan.movedToIdeas).toStrictEqual([dinner])
    expect(plan.trip?.activities[3]).toStrictEqual({ ...dinner, date: null })
    expect(plan.trip?.activities.slice(0, 3)).toStrictEqual(lisbon.activities.slice(0, 3))
    expect(plan.trip?.activities[4]).toStrictEqual(lisbon.activities[4])
  })

  it('shifting 12–16 to 13–17 moves the activities of the 12th', () => {
    const plan = planTripEdit(lisbonTrip(), input({ dates: range('13', '17') }), { now })
    expect(titles(plan.movedToIdeas)).toEqual(['Castillo de San Jorge', 'Tranvía 28'])
    expect(plan.trip?.activities[0]).toMatchObject({ date: null, time: '09:00' })
  })

  it('lists moved activities by old date, then default order', () => {
    const plan = planTripEdit(lisbonTrip(), input({ dates: range('14', '14') }), { now })
    expect(titles(plan.movedToIdeas)).toEqual([
      'Castillo de San Jorge',
      'Tranvía 28',
      'Cena de despedida',
    ])
  })

  it('removing the dates moves every dated activity and clears the dismissed nights', () => {
    const plan = planTripEdit(lisbonTrip(), input({ dates: null }), { now })
    expect(plan.movedToIdeas).toHaveLength(4)
    expect(plan.trip?.activities.every((a) => a.date === null)).toBe(true)
    expect(plan.trip?.dismissedNights).toEqual([])
    expect(plan.trip?.dates).toBeNull()
  })

  it('adding dates to an undated trip keeps its ideas as ideas', () => {
    const deps = testDeps()
    const trip = createTrip({ destination: 'Oporto' }, deps)
    const undated = {
      ...trip,
      activities: [
        createActivity({ title: 'Ribeira', date: null }, deps),
        createActivity({ title: 'Livraria Lello', date: null }, deps),
      ],
    }
    const plan = planTripEdit(
      undated,
      { destination: 'Oporto', dates: { start: '2026-05-01', end: '2026-05-05' }, currency: 'EUR' },
      { now },
    )
    expect(plan.movedToIdeas).toEqual([])
    expect(plan.trip?.activities).toStrictEqual(undated.activities)
  })

  it('a stay outside the new range blocks the change and is listed', () => {
    const plan = planTripEdit(lisbonTrip({ stays: true }), input({ dates: range('12', '15') }), {
      now,
    })
    expect(names(plan.blockingStays)).toEqual(['Apartamento Belém'])
    expect(plan.trip).toBeNull()
  })

  it('a stay checking out on the new last day does not block', () => {
    const lisbon = lisbonTrip({ stays: true })
    const onlyAlfama = { ...lisbon, stays: lisbon.stays.slice(0, 1) }
    const plan = planTripEdit(onlyAlfama, input({ dates: range('12', '15') }), { now })
    expect(plan.blockingStays).toEqual([])
    expect(plan.trip).not.toBeNull()
  })

  it('removing the dates blocks while the trip has stays, listing all of them', () => {
    const plan = planTripEdit(lisbonTrip({ stays: true }), input({ dates: null }), { now })
    expect(names(plan.blockingStays)).toEqual(['Hotel Alfama', 'Apartamento Belém'])
    expect(plan.trip).toBeNull()
  })

  it('computes moved activities and blocking stays together', () => {
    const plan = planTripEdit(lisbonTrip({ stays: true }), input({ dates: range('12', '15') }), {
      now,
    })
    expect(names(plan.blockingStays)).toEqual(['Apartamento Belém'])
    expect(titles(plan.movedToIdeas)).toEqual(['Cena de despedida'])
    expect(plan.trip).toBeNull()
  })

  it('keeps dismissed nights inside the new range and drops those outside or on the new last day', () => {
    const lisbon = lisbonTrip()
    const narrowed = planTripEdit(lisbon, input({ dates: range('13', '15') }), { now })
    expect(narrowed.trip?.dismissedNights).toEqual(['2026-03-13'])
    const extended = planTripEdit(lisbon, input({ dates: range('11', '17') }), { now })
    expect(extended.trip?.dismissedNights).toEqual(['2026-03-12', '2026-03-13', '2026-03-15'])
  })

  it('flags a currency change and leaves amounts untouched', () => {
    const changed = planTripEdit(lisbonTrip(), input({ currency: 'USD' }), { now })
    expect(changed.currencyChanged).toBe(true)
    expect(changed.trip?.currency).toBe('USD')
    expect(changed.trip?.activities[3]?.cost).toBe(4500)
    expect(planTripEdit(lisbonTrip(), input(), { now }).currencyChanged).toBe(false)
    expect(changed.costsRounded).toBe(false)
  })

  it('keeps the amount people see when the new currency has other decimals', () => {
    // 45 € (4500 cents) becomes 45 ¥ (45), and back to 45 € (4500), not 4500 ¥ or 0,45 €.
    const yen = planTripEdit(lisbonTrip({ stays: true }), input({ currency: 'JPY' }), { now })
    expect(yen.trip?.activities[3]?.cost).toBe(45)
    expect(yen.costsRounded).toBe(false)
    if (!yen.trip) throw new Error('no trip')
    const euro = planTripEdit(yen.trip, input({ currency: 'EUR' }), { now })
    expect(euro.trip?.activities[3]?.cost).toBe(4500)
  })

  it('blocks a currency change whose rescaled costs would not be safe integers', () => {
    const lisbon = lisbonTrip({ stays: true })
    const yenTrip = {
      ...lisbon,
      currency: 'JPY',
      activities: lisbon.activities.map((a, i) =>
        i === 0 ? { ...a, cost: 100_000_000_000_000 } : a,
      ),
    }
    const before = structuredClone(yenTrip)
    let plan: ReturnType<typeof planTripEdit> | undefined
    expect(() => {
      plan = planTripEdit(yenTrip, input({ currency: 'EUR' }), { now })
    }).not.toThrow()
    expect(plan?.trip).toBeNull()
    expect(plan?.costsOverflow).toBe(true)
    expect(yenTrip).toEqual(before)
    expect(planTripEdit(yenTrip, input({ currency: 'JPY' }), { now }).costsOverflow).toBe(false)
  })

  it('rounds cents away, and says so, when the new currency has no decimals', () => {
    const lisbon = lisbonTrip({ stays: true })
    const withCents = {
      ...lisbon,
      activities: lisbon.activities.map((a, i) => (i === 0 ? { ...a, cost: 1250 } : a)),
      stays: lisbon.stays.map((s, i) => (i === 0 ? { ...s, cost: 9999 } : s)),
    }
    const yen = planTripEdit(withCents, input({ currency: 'JPY' }), { now })
    expect(yen.trip?.activities[0]?.cost).toBe(13)
    expect(yen.trip?.stays[0]?.cost).toBe(100)
    expect(yen.costsRounded).toBe(true)
  })

  it('unchanged only when destination, name, dates and currency are all equal', () => {
    const lisbon = lisbonTrip()
    expect(planTripEdit(lisbon, input(), { now }).unchanged).toBe(true)
    const changes: Partial<TripEditInput>[] = [
      { destination: 'Oporto' },
      { name: 'Escapada' },
      { dates: range('12', '15') },
      { dates: null },
      { currency: 'USD' },
    ]
    for (const change of changes) {
      expect(planTripEdit(lisbon, input(change), { now }).unchanged).toBe(false)
    }
  })

  it('keeps id, createdAt, stays, notes and contacts and sets updatedAt', () => {
    const lisbon = lisbonTrip({ stays: true })
    const plan = planTripEdit(lisbon, input({ destination: 'Oporto' }), { now })
    expect(plan.trip?.id).toBe(lisbon.id)
    expect(plan.trip?.createdAt).toBe(lisbon.createdAt)
    expect(plan.trip?.stays).toStrictEqual(lisbon.stays)
    expect(plan.trip?.notes).toStrictEqual(lisbon.notes)
    expect(plan.trip?.contacts).toStrictEqual(lisbon.contacts)
    expect(plan.trip?.updatedAt).toBe('2026-11-24T10:00:00.000Z')
  })

  it('throws instead of returning a trip that breaks an invariant', () => {
    expect(() => planTripEdit(lisbonTrip(), input({ destination: '   ' }), { now })).toThrow()
  })
})

describe('tripContentCounts', () => {
  it('counts dated activities, ideas, stays, notes and contacts', () => {
    expect(tripContentCounts(lisbonTrip({ stays: true }))).toStrictEqual({
      activities: 4,
      ideas: 1,
      stays: 2,
      notes: 1,
      contacts: 1,
      checklist: 0,
    })
    expect(tripContentCounts(createTrip({ destination: 'Oporto' }, testDeps()))).toStrictEqual({
      activities: 0,
      ideas: 0,
      stays: 0,
      notes: 0,
      contacts: 0,
      checklist: 0,
    })
  })

  it('counts pending and completed checklist tasks', () => {
    const d = testDeps()
    const withTwo = addChecklistItem(
      addChecklistItem(lisbonTrip(), 'Reservar entradas', d),
      'Pasaporte',
      d,
    )
    const doneId = withTwo.checklist[1]?.id ?? ''
    const trip = setChecklistItemCompleted(withTwo, doneId, true, d)
    expect(tripContentCounts(trip).checklist).toBe(2)
  })
})

describe('planTripEdit keeps the checklist', () => {
  it('keeps checked and unchecked tasks when dates are removed and added again', () => {
    const d = testDeps()
    const withTwo = addChecklistItem(
      addChecklistItem(lisbonTrip(), 'Reservar entradas', d),
      'Pasaporte',
      d,
    )
    const doneId = withTwo.checklist[1]?.id ?? ''
    const trip = setChecklistItemCompleted(withTwo, doneId, true, d)

    const undated = planTripEdit(trip, input({ dates: null }), { now })
    expect(undated.trip?.checklist).toStrictEqual(trip.checklist)

    const redated = planTripEdit(undated.trip ?? trip, input(), { now })
    expect(redated.trip?.checklist).toStrictEqual(trip.checklist)
  })

  it('keeps checked and unchecked tasks when only the destination changes', () => {
    const d = testDeps()
    const withTwo = addChecklistItem(
      addChecklistItem(lisbonTrip(), 'Reservar entradas', d),
      'Pasaporte',
      d,
    )
    const trip = setChecklistItemCompleted(withTwo, withTwo.checklist[1]?.id ?? '', true, d)

    const renamed = planTripEdit(trip, input({ destination: 'Oporto', name: 'Escapada' }), { now })
    expect(renamed.trip?.destination).toBe('Oporto')
    expect(renamed.trip?.checklist).toStrictEqual(trip.checklist)
  })
})

describe('staysSpan', () => {
  it('covers every stay', () => {
    const reversed = [...lisbonTrip({ stays: true }).stays].reverse()
    expect(staysSpan(reversed)).toStrictEqual({ start: '2026-03-12', end: '2026-03-16' })
    expect(staysSpan([])).toBeNull()
  })
})
