import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tripSchema } from '../../domain'
import { lisbonTrip, testDeps } from '../../test/fixtures'
import { dayRegion, expandStop, renderAt, repositoryWith, type User } from '../../test/tripScreen'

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

/**
 * Fixture: 12 March has Almuerzo 12:00, Museo 16:00, Mercado (untimed) and Puesto (~14:00);
 * the idea Sintra is ~10:00.
 */
function buildTrip() {
  const base = lisbonTrip()
  const { createId, now } = testDeps('2026-03-02T10:00:00.000Z')
  const activity = (title: string, date: string | null, extra: Record<string, unknown> = {}) => ({
    id: createId().replace('4000-8000', '4000-9000'),
    title,
    date,
    links: [],
    createdAt: now().toISOString(),
    ...extra,
  })
  return tripSchema.parse({
    ...base,
    activities: [
      ...base.activities.filter((a) => a.date !== '2026-03-12' && a.title !== 'Sintra'),
      activity('Almuerzo', '2026-03-12', { time: '12:00' }),
      activity('Museo', '2026-03-12', { time: '16:00' }),
      activity('Mercado', '2026-03-12'),
      activity('Puesto', '2026-03-12', { approxTime: '14:00' }),
      activity('Sintra', null, { approxTime: '10:00' }),
    ],
  })
}

const trip = buildTrip()

async function stored(repository: Awaited<ReturnType<typeof repositoryWith>>, title: string) {
  const t = await repository.getTrip(trip.id)
  return t?.activities.find((a) => a.title === title)
}

const approxField = () => screen.getByRole('textbox', { name: 'Hacia las (opcional)' })
const timeField = () => screen.getByRole('textbox', { name: 'Hora (opcional)' })
const save = (user: User) => user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

async function stopOrder() {
  const day = await dayRegion(1)
  return within(day)
    .getAllByRole('button', { name: /^(Almuerzo|Museo|Mercado|Puesto)/ })
    .map((b) => b.textContent)
}

describe('"Hacia las" (TP-29)', () => {
  it('an approximate time places the stop between fixed ones', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, /^Mercado/)
    await user.type(approxField(), '14:00')
    await save(user)

    await waitFor(async () => {
      expect((await stored(repository, 'Mercado'))?.approxTime).toBe('14:00')
    })
    const mercado = await stored(repository, 'Mercado')
    expect(mercado).not.toHaveProperty('time')
    await waitFor(async () => {
      expect(await stopOrder()).toEqual(['Almuerzo', 'Mercado', 'Puesto', 'Museo'])
    })
  })

  it('the stop reads "hacia las", not "Sin hora"', async () => {
    const repository = await repositoryWith([trip])
    renderAt(`/trips/${trip.id}`, repository)
    const puesto = await screen.findByRole('button', { name: 'Puesto' })
    expect(puesto).toHaveAccessibleDescription(/hacia las 14:00/)
    expect(puesto).not.toHaveAccessibleDescription(/Sin hora/)
    const sintra = await screen.findByRole('button', { name: 'Sintra' })
    expect(sintra).toHaveAccessibleDescription(/hacia las 10:00/)
  })

  it('describes the field with the format and the hint', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    await expandStop(user, /^Puesto/)
    const field = approxField()
    expect(field).toHaveAttribute('inputmode', 'numeric')
    expect(field).toHaveValue('14:00')
    expect(field).toHaveAccessibleDescription(
      'Formato hh:mm, por ejemplo 09:30. Solo coloca la actividad en el día; no es una hora fija.',
    )
  })

  it('refuses both times, focuses "Hacia las" and keeps the stored one', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, /^Almuerzo/)
    await user.type(approxField(), '13:00')
    await save(user)

    await screen.findByText('Elige una hora fija o «hacia las», no las dos.')
    expect(approxField()).toHaveFocus()
    expect(approxField()).toHaveAttribute('aria-invalid', 'true')
    expect(approxField()).toHaveAccessibleDescription(/Elige una hora fija/)
    expect(await stored(repository, 'Almuerzo')).toMatchObject({ time: '12:00' })

    await user.clear(approxField())
    await save(user)
    await waitFor(async () => {
      const almuerzo = await stored(repository, 'Almuerzo')
      expect(almuerzo).toMatchObject({ time: '12:00' })
      expect(almuerzo).not.toHaveProperty('approxTime')
    })
  })

  it('saving other fields keeps "hacia las"', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, /^Puesto/)
    expect(timeField()).toHaveValue('')
    await user.type(screen.getByRole('textbox', { name: /^Coste/ }), '8')
    await save(user)
    await waitFor(async () => {
      expect(await stored(repository, 'Puesto')).toMatchObject({ approxTime: '14:00', cost: 800 })
    })
  })

  it('"Devolver a ideas" and "Colocar en un día…" keep it', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, /^Puesto/)
    await user.click(screen.getByRole('button', { name: 'Devolver a ideas' }))
    await waitFor(async () => {
      expect(await stored(repository, 'Puesto')).toMatchObject({ date: null, approxTime: '14:00' })
    })

    cleanup()
    const { user: user2 } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user2, /^Sintra/)
    await user2.click(screen.getByRole('button', { name: 'Colocar en un día…' }))
    const dialog = screen.getByRole('dialog')
    await user2.click(within(dialog).getByRole('radio', { name: /^Día 3 / }))
    await user2.click(within(dialog).getByRole('button', { name: 'Colocar' }))
    await waitFor(async () => {
      const sintra = await stored(repository, 'Sintra')
      expect(sintra).toMatchObject({ date: '2026-03-14', approxTime: '10:00' })
      expect(sintra).not.toHaveProperty('time')
    })
  })

  it('focuses the first invalid field in screen order: "Coste" before "Hacia las"', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    await expandStop(user, /^Mercado/)
    const cost = screen.getByRole('textbox', { name: /^Coste/ })
    await user.type(cost, 'abc')
    await user.type(approxField(), '25:00')
    await save(user)

    await waitFor(() => {
      expect(cost).toHaveFocus()
    })
  })

  it('shows the time conflict when "Hora" loses focus, without moving focus', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    await expandStop(user, /^Puesto/)
    await user.type(timeField(), '12:00')
    await user.tab()

    expect(await screen.findByText('Elige una hora fija o «hacia las», no las dos.')).toBeVisible()
    expect(approxField()).toHaveAttribute('aria-invalid', 'true')
    expect(approxField()).not.toHaveFocus()
  })

  it('announces the conflict when Enter in "Hacia las" leaves focus there', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    await expandStop(user, /^Almuerzo/)
    await user.type(approxField(), '14:00{Enter}')

    const conflict = 'Elige una hora fija o «hacia las», no las dos.'
    expect(approxField()).toHaveFocus()
    const announced = () =>
      screen.getAllByRole('status').filter((status) => status.textContent === conflict)
    await waitFor(() => {
      expect(announced()).toHaveLength(1)
    })

    // Any edit settles the announcement; the field and its error are then read as usual.
    await user.type(approxField(), '{Backspace}')
    expect(announced()).toHaveLength(0)
  })
})
