import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tripSchema, type Trip } from '../../domain'
import { lisbonTrip } from '../../test/fixtures'
import {
  dayRegion,
  expandStop,
  plain,
  renderAt,
  repositoryWith,
  statusTexts,
} from '../../test/tripScreen'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 10, 0))
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    value: vi.fn(),
    configurable: true,
    writable: true,
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
})

/** Fixture: Cena de despedida (day 5) costs 45 €; nothing else has a cost. */
const trip = lisbonTrip()

const heading = async (n: number) =>
  plain(within(await dayRegion(n)).getByRole('heading', { level: 2 }).textContent)

function tripSummary() {
  const title = screen.getByText('Coste previsto del viaje')
  return plain(title.parentElement?.textContent)
}

function withCosts(t: Trip, costs: Record<string, number>, stayCost?: number): Trip {
  return tripSchema.parse({
    ...t,
    activities: t.activities.map((a) => (a.title in costs ? { ...a, cost: costs[a.title] } : a)),
    stays: t.stays.map((s) => (stayCost === undefined ? s : { ...s, cost: stayCost })),
  })
}

describe('Costs and budget (TP-19)', () => {
  it('shows the cost on the stop, the day total and the trip total', async () => {
    renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const stop = await screen.findByRole('button', { name: 'Cena de despedida' })
    expect(stop).toHaveAccessibleDescription(/coste 45\s€/)
    expect(await heading(5)).toContain('coste del día 45 €')
    expect(await heading(1)).not.toContain('coste')
    expect(tripSummary()).toBe('Coste previsto del viaje45 €')
  })

  it('shows no budget when nothing has a cost', async () => {
    const free = tripSchema.parse({
      ...trip,
      activities: trip.activities.map((a) => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { cost, ...rest } = a
        return rest
      }),
    })
    renderAt(`/trips/${free.id}`, await repositoryWith([free]))
    await dayRegion(1)
    expect(screen.queryByText('Coste previsto del viaje')).toBeNull()
  })

  it('splits stays and ideas out, keeping ideas apart from the total', async () => {
    const costed = withCosts(lisbonTrip({ stays: true }), { Sintra: 900 }, 10000)
    renderAt(`/trips/${costed.id}`, await repositoryWith([costed]))
    await dayRegion(1)
    expect(tripSummary()).toBe(
      'Coste previsto del viaje245 €45 € en actividades · 200 € en estancias · 9 € en ideas (aparte)',
    )
    // A stay never adds to a day.
    expect(await heading(2)).not.toContain('coste')
  })

  it('never shows 0 € as the total when only ideas have costs', async () => {
    const ideasOnly = tripSchema.parse({
      ...withCosts(trip, { Sintra: 900 }),
      activities: withCosts(trip, { Sintra: 900 }).activities.map((a) => {
        if (a.date === null) return a
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { cost, ...rest } = a
        return rest
      }),
    })
    renderAt(`/trips/${ideasOnly.id}`, await repositoryWith([ideasOnly]))
    await dayRegion(1)
    expect(tripSummary()).toBe(
      'Coste previsto del viajeAún sin costes en la ruta ni en estancias9 € en ideas (aparte)',
    )
  })

  it('saves a cost, updates the totals and keeps them after a reload', async () => {
    const repository = await repositoryWith([trip])
    const { user, unmount } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Tranvía 28')
    await user.type(screen.getByRole('textbox', { name: 'Coste en € (opcional)' }), '3,50')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => {
      expect(statusTexts()).toContain('Cambios guardados')
    })
    expect(await heading(1)).toContain('coste del día 3,50 €')
    expect(tripSummary()).toBe('Coste previsto del viaje48,50 €')
    const stored = await repository.getTrip(trip.id)
    expect(stored?.activities.find((a) => a.title === 'Tranvía 28')?.cost).toBe(350)

    unmount()
    const reloaded = renderAt(`/trips/${trip.id}`, repository)
    expect(await heading(1)).toContain('coste del día 3,50 €')
    await expandStop(reloaded.user, /Tranvía 28/)
    expect(screen.getByRole('textbox', { name: 'Coste en € (opcional)' })).toHaveValue('3,50')
  })

  it('tells "no cost" (empty) from 0', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Cena de despedida')
    const cost = screen.getByRole('textbox', { name: 'Coste en € (opcional)' })
    expect(cost).toHaveValue('45')
    await user.clear(cost)
    await user.type(cost, '0')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await heading(5)).toContain('coste del día 0 €')

    await expandStop(user, /Cena de despedida/)
    await user.clear(screen.getByRole('textbox', { name: 'Coste en € (opcional)' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(async () => {
      expect(await heading(5)).not.toContain('coste')
    })
    const stored = await repository.getTrip(trip.id)
    expect(stored?.activities.find((a) => a.title === 'Cena de despedida')).not.toHaveProperty(
      'cost',
    )
    expect(screen.queryByText('Coste previsto del viaje')).toBeNull()
  })

  it('saves a renamed activity whose stored cost is above the input limit', async () => {
    const huge = withCosts(trip, { 'Tranvía 28': 1_000_000_000_000 })
    const repository = await repositoryWith([huge])
    const { user } = renderAt(`/trips/${huge.id}`, repository)
    await expandStop(user, /Tranvía 28/)
    const name = screen.getByRole('textbox', { name: 'Nombre' })
    await user.clear(name)
    await user.type(name, 'Tranvía 28 E')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => {
      expect(statusTexts()).toContain('Cambios guardados')
    })
    const stored = await repository.getTrip(huge.id)
    expect(stored?.activities.find((a) => a.title === 'Tranvía 28 E')?.cost).toBe(1_000_000_000_000)
  })

  it.each([
    ['-5', 'El coste no puede ser negativo.'],
    ['doce', 'Escribe solo el importe, por ejemplo 12,50.'],
    ['1,999', 'Este importe tiene más decimales de los que admite la moneda del viaje.'],
  ])('rejects %j on the field, focuses it and stores nothing', async (typed, message) => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Tranvía 28')
    const cost = screen.getByRole('textbox', { name: 'Coste en € (opcional)' })
    await user.type(cost, typed)
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => {
      expect(cost).toHaveFocus()
    })
    expect(cost).toHaveAttribute('aria-invalid', 'true')
    const error = screen.getByText(message).closest('p')
    expect(error?.id).toBeTruthy()
    expect(cost.getAttribute('aria-describedby')?.split(' ')).toContain(error?.id)
    const stored = await repository.getTrip(trip.id)
    expect(stored?.activities.find((a) => a.title === 'Tranvía 28')).not.toHaveProperty('cost')
  })

  it('uses the trip currency', async () => {
    const yen = tripSchema.parse({ ...withCosts(trip, { 'Tranvía 28': 500 }), currency: 'JPY' })
    const { user } = renderAt(`/trips/${yen.id}`, await repositoryWith([yen]))
    expect(await heading(1)).toContain('coste del día 500 ¥')
    await expandStop(user, /Tranvía 28/)
    expect(screen.getByRole('textbox', { name: 'Coste en ¥ (opcional)' })).toHaveValue('500')
  })

  it('sorts by cost, highest first and no cost last, from "Ordenar"', async () => {
    const costed = withCosts(trip, { 'Castillo de San Jorge': 1200, 'Tranvía 28': 3000 })
    const { user } = renderAt(`/trips/${costed.id}`, await repositoryWith([costed]))
    const region = await dayRegion(1)
    const titles = () =>
      within(region)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent)
    expect(titles()).toEqual(['Castillo de San Jorge', 'Tranvía 28'])
    await user.selectOptions(screen.getByRole('combobox', { name: 'Ordenar' }), 'Por coste')
    expect(titles()).toEqual(['Tranvía 28', 'Castillo de San Jorge'])
  })
})
