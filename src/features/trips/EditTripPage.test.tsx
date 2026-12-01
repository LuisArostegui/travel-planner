import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../app/AppRoutes'
import { RepositoryContext } from '../../app/repositoryContext'
import { tripSchema, type Trip } from '../../domain'
import {
  createKeyValueTripRepository,
  DEFAULT_STORAGE_KEY,
  RepositoryError,
  type TripRepository,
} from '../../persistence'
import { lisbonTrip } from '../../test/fixtures'
import { memoryStore } from '../../test/memoryStore'
import { RecentlyDeletedProvider } from './recentlyDeleted'

// The 12-16 March 2026 fixture must never contain "today", whatever the real date is.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 10, 0))
})

afterEach(() => {
  vi.useRealTimers()
})

type User = ReturnType<typeof userEvent.setup>

function CurrentPath() {
  return <p data-testid="path">{useLocation().pathname}</p>
}

function renderEdit(repository: TripRepository, path: string) {
  const user = userEvent.setup()
  render(
    <RepositoryContext value={repository}>
      <RecentlyDeletedProvider>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
          <CurrentPath />
        </MemoryRouter>
      </RecentlyDeletedProvider>
    </RepositoryContext>,
  )
  return { user }
}

async function fillDate(user: User, label: string, value: string) {
  const input = screen.getByLabelText(label)
  await user.click(input)
  await user.clear(input)
  await user.type(input, value)
}

function path() {
  return screen.getByTestId('path').textContent
}

/** A real repository whose `saveTrip` is a spy; `impl` can reject or hold the save open. */
function spiedRepository(impl?: (trip: Trip) => Promise<void>) {
  const real = createKeyValueTripRepository(memoryStore())
  const saveTrip = vi.fn<TripRepository['saveTrip']>(
    impl ? (trip) => impl(trip) : (trip, options) => real.saveTrip(trip, options),
  )
  const getTrip = vi.fn<TripRepository['getTrip']>((id) => real.getTrip(id))
  const repository: TripRepository = { ...real, saveTrip, getTrip }
  return { real, repository, saveTrip, getTrip }
}

function gate() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

/** Stores `trip` and opens its edit screen. */
async function openEdit(trip: Trip, impl?: (trip: Trip) => Promise<void>) {
  const { real, repository, saveTrip, getTrip } = spiedRepository(impl)
  await real.saveTrip(trip)
  const { user } = renderEdit(repository, `/trips/${trip.id}/edit`)
  await screen.findByRole('heading', { level: 1, name: 'Editar viaje' })
  return { user, real, saveTrip, getTrip, trip }
}

const destination = () => screen.getByRole('textbox', { name: 'Destino' })
const save = () => screen.getByRole('button', { name: 'Guardar cambios' })
const currency = () => screen.getByRole('combobox', { name: 'Moneda' })
const ida = () => screen.getByLabelText('Ida')
const vuelta = () => screen.getByLabelText('Vuelta')

const stayMessage =
  '«Apartamento Belém» (15–16 mar) queda fuera de las nuevas fechas. Ajústala o bórrala en el viaje, o elige unas fechas que incluyan del 12 al 16 de marzo.'

async function stored(real: TripRepository, id: string): Promise<Trip> {
  const trip = await real.getTrip(id)
  if (!trip) throw new Error('trip not stored')
  return trip
}

describe('Edit trip (/trips/:tripId/edit)', () => {
  it('shows the stored trip prefilled', async () => {
    const trip = lisbonTrip()
    await openEdit(trip)

    expect(screen.getByText('Cambia lo que necesites de «Lisboa».')).toBeVisible()
    expect(destination()).toHaveValue('Lisboa')
    const name = screen.getByRole('textbox', { name: 'Nombre del viaje (opcional)' })
    expect(name).toHaveValue('')
    expect(name).toHaveAttribute('placeholder', 'Lisboa')
    expect(ida()).toHaveValue('2026-03-12')
    expect(vuelta()).toHaveValue('2026-03-16')
    expect(currency()).toHaveValue('EUR')
    expect(save()).toHaveAttribute('type', 'submit')
    const cancels = screen.getAllByRole('link', { name: 'Cancelar' })
    expect(cancels).toHaveLength(2)
    for (const link of cancels) expect(link).toHaveAttribute('href', `/trips/${trip.id}`)
    expect(screen.queryByText(/pasarán? a Ideas/)).not.toBeInTheDocument()
    expect(document.title).toBe('Editar «Lisboa» · Travel Planner')
  })

  it('an undated trip with a name shows empty dates and the name', async () => {
    const lisbon = lisbonTrip()
    const trip = tripSchema.parse({
      id: lisbon.id,
      destination: 'Oporto',
      name: 'Escapada',
      dates: null,
      currency: 'EUR',
      activities: [],
      stays: [],
      notes: [],
      contacts: [],
      dismissedNights: [],
      checklist: [],
      createdAt: lisbon.createdAt,
      updatedAt: lisbon.updatedAt,
    })
    await openEdit(trip)

    expect(screen.getByRole('textbox', { name: 'Nombre del viaje (opcional)' })).toHaveValue(
      'Escapada',
    )
    expect(destination()).toHaveValue('Oporto')
    expect(ida()).toHaveValue('')
    expect(vuelta()).toHaveValue('')
  })

  it('the detail’s Editar viaje opens the edit screen', async () => {
    const trip = lisbonTrip()
    const { real, repository } = spiedRepository()
    await real.saveTrip(trip)
    const { user } = renderEdit(repository, `/trips/${trip.id}`)

    await user.click(await screen.findByRole('link', { name: 'Editar viaje Lisboa' }))

    const heading = await screen.findByRole('heading', { level: 1, name: 'Editar viaje' })
    expect(path()).toBe(`/trips/${trip.id}/edit`)
    await waitFor(() => {
      expect(heading).toHaveFocus()
    })
  })

  it('saving a new destination lands on the detail with the new name and focus on its heading', async () => {
    const trip = lisbonTrip()
    const { user, real } = await openEdit(trip)

    await user.clear(destination())
    await user.type(destination(), 'Oporto')
    await user.click(save())

    const heading = await screen.findByRole('heading', { level: 1, name: 'Oporto' })
    await waitFor(() => {
      expect(heading).toHaveFocus()
    })
    expect(path()).toBe(`/trips/${trip.id}`)
    const next = await stored(real, trip.id)
    expect(next.destination).toBe('Oporto')
    expect(next.id).toBe(trip.id)
    expect(next.createdAt).toBe(trip.createdAt)
    expect(next.updatedAt).not.toBe(trip.updatedAt)
  })

  it('validation works as in New trip', async () => {
    const { user, saveTrip } = await openEdit(lisbonTrip())

    await user.clear(destination())
    await user.click(save())
    expect(screen.getByText('Escribe un destino, por ejemplo «Lisboa».')).toBeVisible()
    expect(destination()).toHaveFocus()

    await user.type(destination(), 'Lisboa')
    await user.clear(vuelta())
    await user.click(save())
    expect(screen.getByText('Añade también la fecha de vuelta, o borra la de ida.')).toBeVisible()
    expect(saveTrip).not.toHaveBeenCalled()
  })

  it('shortening warns before saving and the saved activities become ideas with their data', async () => {
    const trip = lisbonTrip()
    const { user, real, saveTrip } = await openEdit(trip)

    await fillDate(user, 'Ida', '2026-03-13')
    await fillDate(user, 'Vuelta', '2026-03-15')

    const lines = screen.getAllByText(/pasarán? a Ideas\.$/).map((el) => el.textContent)
    expect(lines).toEqual([
      '2 actividades del 12 mar pasarán a Ideas.',
      '1 actividad del 16 mar pasará a Ideas.',
    ])
    const keep = screen.getByText('Conservan todos sus datos.')
    expect(keep.closest('[role="status"]')).toContainElement(
      screen.getByText('1 actividad del 16 mar pasará a Ideas.'),
    )
    expect(saveTrip).not.toHaveBeenCalled()

    await user.click(save())
    await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    const next = await stored(real, trip.id)
    const byTitle = (title: string) => next.activities.find((a) => a.title === title)
    expect(byTitle('Castillo de San Jorge')?.date).toBeNull()
    expect(byTitle('Tranvía 28')?.date).toBeNull()
    const dinner = trip.activities.find((a) => a.title === 'Cena de despedida')
    expect(byTitle('Cena de despedida')).toStrictEqual({ ...dinner, date: null })
    expect(byTitle('Oceanário')?.date).toBe('2026-03-14')
  })

  it('removing the dates warns that every activity moves, and saving makes them ideas', async () => {
    const trip = lisbonTrip()
    const { user, real } = await openEdit(trip)

    await user.clear(ida())
    await user.clear(vuelta())

    expect(screen.getByText('Las 4 actividades pasarán a Ideas.')).toBeVisible()
    expect(screen.getByText('Conservan todos sus datos.')).toBeVisible()

    await user.click(save())
    await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    const next = await stored(real, trip.id)
    expect(next.dates).toBeNull()
    expect(next.activities.every((a) => a.date === null)).toBe(true)
    expect(next.dismissedNights).toEqual([])
  })

  it('changing the currency warns that amounts are not converted', async () => {
    const trip = lisbonTrip()
    const { user, real } = await openEdit(trip)

    await user.selectOptions(currency(), 'Dólar estadounidense ($)')

    expect(
      screen.getByText('Los importes guardados no se convierten: solo cambia la moneda.'),
    ).toBeVisible()

    await user.click(save())
    await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    const next = await stored(real, trip.id)
    expect(next.currency).toBe('USD')
    expect(next.activities.find((a) => a.title === 'Cena de despedida')?.cost).toBe(4500)
  })

  it('a currency whose rescaled costs overflow shows an error on Moneda and saves nothing', async () => {
    const lisbon = lisbonTrip()
    const trip = tripSchema.parse({
      ...lisbon,
      currency: 'JPY',
      activities: lisbon.activities.map((a) =>
        a.title === 'Tranvía 28' ? { ...a, cost: 100_000_000_000_000 } : a,
      ),
    })
    const { user, real, saveTrip } = await openEdit(trip)

    await user.selectOptions(currency(), 'Euro (€)')
    const message =
      'Con esta moneda, algún importe sería demasiado grande para guardarlo. Elige otra moneda o revisa los importes.'
    expect(currency()).toHaveAttribute('aria-invalid', 'true')
    expect(currency()).toHaveAccessibleDescription(message)

    await user.click(save())
    expect(currency()).toHaveFocus()
    expect(saveTrip).not.toHaveBeenCalled()
    expect((await stored(real, trip.id)).currency).toBe('JPY')

    // The form still works: back to yen, the error leaves and a save goes through.
    await user.selectOptions(currency(), 'Yen japonés (¥)')
    expect(currency()).not.toHaveAttribute('aria-invalid')
    await user.clear(screen.getByLabelText('Destino'))
    await user.type(screen.getByLabelText('Destino'), 'Oporto')
    await user.click(save())
    await screen.findByRole('heading', { level: 1, name: 'Oporto' })
    expect(
      (await stored(real, trip.id)).activities.find((a) => a.title === 'Tranvía 28')?.cost,
    ).toBe(100_000_000_000_000)
  })

  it('changing to a currency without decimals keeps the amounts and warns about rounding', async () => {
    const lisbon = lisbonTrip()
    const trip = tripSchema.parse({
      ...lisbon,
      activities: lisbon.activities.map((a) =>
        a.title === 'Tranvía 28' ? { ...a, cost: 350 } : a,
      ),
    })
    const { user, real } = await openEdit(trip)

    await user.selectOptions(currency(), 'Yen japonés (¥)')

    expect(
      screen.getByText(
        'La nueva moneda no tiene decimales, así que los importes con céntimos se redondean.',
      ),
    ).toBeVisible()
    await user.click(save())
    await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    const next = await stored(real, trip.id)
    expect(next.activities.find((a) => a.title === 'Cena de despedida')?.cost).toBe(45)
    expect(next.activities.find((a) => a.title === 'Tranvía 28')?.cost).toBe(4)
  })

  it('no warning when nothing moves and the currency is the same', async () => {
    const { user } = await openEdit(lisbonTrip())

    await fillDate(user, 'Ida', '2026-03-11')
    await fillDate(user, 'Vuelta', '2026-03-17')

    expect(screen.queryByText(/a Ideas/)).not.toBeInTheDocument()
    expect(screen.queryByText(/no se convierten/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Conserva/)).not.toBeInTheDocument()
  })

  it('a currency outside the list is offered and kept', async () => {
    const trip = tripSchema.parse({ ...lisbonTrip(), currency: 'CHF' })
    const { user, real } = await openEdit(trip)

    expect(currency()).toHaveValue('CHF')
    const options = within(currency()).getAllByRole('option')
    expect(options.at(-1)).toHaveAccessibleName('CHF')

    await user.clear(destination())
    await user.type(destination(), 'Zúrich')
    expect(screen.queryByText(/no se convierten/)).not.toBeInTheDocument()
    await user.click(save())

    await screen.findByRole('heading', { level: 1, name: 'Zúrich' })
    expect((await stored(real, trip.id)).currency).toBe('CHF')
  })

  it('a stay outside the new dates blocks saving: error on submit, focus on Ida, nothing saved', async () => {
    const trip = lisbonTrip({ stays: true })
    const { user, saveTrip } = await openEdit(trip)

    await fillDate(user, 'Vuelta', '2026-03-15')
    await user.click(save())

    expect(ida()).toHaveFocus()
    for (const input of [ida(), vuelta()]) {
      expect(input).toHaveAttribute('aria-invalid', 'true')
      expect(input).toHaveAccessibleDescription(stayMessage)
    }
    expect(screen.getByText('1 actividad del 16 mar pasará a Ideas.')).toBeVisible()
    expect(saveTrip).not.toHaveBeenCalled()
    expect(path()).toBe(`/trips/${trip.id}/edit`)
  })

  it('several stays outside are listed in one sentence', async () => {
    const { user } = await openEdit(lisbonTrip({ stays: true }))

    await fillDate(user, 'Ida', '2026-03-13')
    await fillDate(user, 'Vuelta', '2026-03-15')
    await user.tab()

    expect(
      screen.getByText(
        '«Hotel Alfama» (12–15 mar) y «Apartamento Belém» (15–16 mar) quedan fuera de las nuevas fechas. Ajústalas o bórralas en el viaje, o elige unas fechas que incluyan del 12 al 16 de marzo.',
      ),
    ).toBeVisible()
  })

  it('the stay error appears after leaving Vuelta, not while changing Ida', async () => {
    const { user } = await openEdit(lisbonTrip({ stays: true }))

    await fillDate(user, 'Ida', '2026-03-13')
    expect(screen.queryByText(/fuera de las nuevas fechas/)).not.toBeInTheDocument()

    await user.click(vuelta())
    await user.tab()
    expect(screen.getByText(/fuera de las nuevas fechas/)).toBeVisible()
  })

  it('Volver a las fechas actuales restores the stored dates and focuses Ida', async () => {
    const { user } = await openEdit(lisbonTrip({ stays: true }))

    await fillDate(user, 'Vuelta', '2026-03-15')
    await user.click(save())
    await user.click(screen.getByRole('button', { name: 'Volver a las fechas actuales' }))

    expect(ida()).toHaveValue('2026-03-12')
    expect(vuelta()).toHaveValue('2026-03-16')
    expect(screen.queryByText(/fuera de las nuevas fechas/)).not.toBeInTheDocument()
    expect(ida()).toHaveFocus()
  })

  it('removing the dates of a trip with stays is blocked', async () => {
    const { user, saveTrip } = await openEdit(lisbonTrip({ stays: true }))

    await user.clear(ida())
    await user.clear(vuelta())
    await user.click(save())

    expect(
      screen.getByText(
        'Este viaje tiene 2 estancias y necesitan fechas. Bórralas en el viaje o mantén unas fechas que las incluyan.',
      ),
    ).toBeVisible()
    expect(ida()).toHaveFocus()
    expect(saveTrip).not.toHaveBeenCalled()
  })

  it('a date error takes precedence over the stay error', async () => {
    const { user } = await openEdit(lisbonTrip({ stays: true }))

    await user.clear(vuelta())
    await user.click(save())

    expect(screen.getByText('Añade también la fecha de vuelta, o borra la de ida.')).toBeVisible()
    expect(
      screen.queryByText(/fuera de las nuevas fechas|necesitan fechas/),
    ).not.toBeInTheDocument()
  })

  it('Cancelar returns to the detail without saving', async () => {
    const trip = lisbonTrip()
    const { user, real } = await openEdit(trip)

    await user.type(destination(), ' y Sintra')
    await user.click(screen.getAllByRole('link', { name: 'Cancelar' })[0] as HTMLElement)

    await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    expect(path()).toBe(`/trips/${trip.id}`)
    expect(await stored(real, trip.id)).toStrictEqual(trip)
  })

  it('an unchanged form writes nothing and returns to the detail', async () => {
    const trip = lisbonTrip()
    const { user, saveTrip } = await openEdit(trip)

    await user.click(save())

    const heading = await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    expect(saveTrip).not.toHaveBeenCalled()
    expect(path()).toBe(`/trips/${trip.id}`)
    await waitFor(() => {
      expect(heading).toHaveFocus()
    })
  })

  it('spaces around the destination still count as unchanged', async () => {
    const trip = lisbonTrip()
    const { user, saveTrip } = await openEdit(trip)

    await user.clear(destination())
    await user.type(destination(), '  Lisboa ')
    await user.click(save())

    await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    expect(saveTrip).not.toHaveBeenCalled()
  })

  it('a failed save keeps the values and the stored trip; a retry clears the alert', async () => {
    const trip = lisbonTrip()
    const retry = gate()
    let calls = 0
    const { user, real } = await openEdit(trip, (next) => {
      calls += 1
      if (calls === 1) return Promise.reject(new Error('unexpected'))
      return retry.promise.then(() => real.saveTrip(next))
    })

    await user.clear(destination())
    await user.type(destination(), 'Oporto')
    await user.click(save())

    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText('No se han podido guardar los cambios')).toBeVisible()
    expect(
      within(alert).getByText(
        'Tus cambios siguen en el formulario. Comprueba que el navegador permite guardar datos y vuelve a intentarlo.',
      ),
    ).toBeVisible()
    expect(destination()).toHaveValue('Oporto')
    expect(path()).toBe(`/trips/${trip.id}/edit`)
    expect(await stored(real, trip.id)).toStrictEqual(trip)

    await user.click(save())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    retry.release()
    await screen.findByRole('heading', { level: 1, name: 'Oporto' })
    expect(path()).toBe(`/trips/${trip.id}`)
  })

  it('while saving: Guardando…, read-only fields, locked Cancelar, one write', async () => {
    const trip = lisbonTrip()
    const open = gate()
    const { user, real, saveTrip } = await openEdit(trip, (next) =>
      open.promise.then(() => real.saveTrip(next)),
    )

    await user.clear(destination())
    await user.type(destination(), 'Oporto')
    await user.click(save())

    const saving = screen.getByRole('button', { name: 'Guardando…' })
    expect(saving).toHaveAttribute('aria-disabled', 'true')
    expect(destination()).toHaveAttribute('readonly')
    await user.click(screen.getAllByRole('link', { name: 'Cancelar' })[0] as HTMLElement)
    expect(path()).toBe(`/trips/${trip.id}/edit`)
    await user.click(saving)
    expect(saveTrip).toHaveBeenCalledTimes(1)

    open.release()
    await screen.findByRole('heading', { level: 1, name: 'Oporto' })
  })

  it('saves with the loaded version as guard and reads the trip only once', async () => {
    const trip = lisbonTrip()
    const { user, real, saveTrip, getTrip } = await openEdit(trip)
    expect(getTrip).toHaveBeenCalledTimes(1)

    await user.clear(destination())
    await user.type(destination(), 'Oporto')
    let readsAtSave = -1
    saveTrip.mockImplementationOnce((next, options) => {
      readsAtSave = getTrip.mock.calls.length
      return real.saveTrip(next, options)
    })
    await user.click(save())
    await screen.findByRole('heading', { level: 1, name: 'Oporto' })

    expect(readsAtSave).toBe(1)
    expect(saveTrip).toHaveBeenCalledWith(expect.objectContaining({ destination: 'Oporto' }), {
      expectedUpdatedAt: trip.updatedAt,
    })
  })

  it('Borrar viaje… is locked while saving and opens nothing', async () => {
    const trip = lisbonTrip()
    const open = gate()
    const { user, real } = await openEdit(trip, (next) =>
      open.promise.then(() => real.saveTrip(next)),
    )

    await user.clear(destination())
    await user.type(destination(), 'Oporto')
    await user.click(save())

    const del = screen.getByRole('button', { name: 'Borrar viaje…' })
    expect(del).toHaveAttribute('aria-disabled', 'true')
    await user.click(del)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    open.release()
    await screen.findByRole('heading', { level: 1, name: 'Oporto' })
    expect(path()).toBe(`/trips/${trip.id}`)
  })

  it('full storage names the cause and keeps the changes', async () => {
    const trip = lisbonTrip()
    const { user } = await openEdit(trip, () =>
      Promise.reject(new RepositoryError('write-failed', 'full', { reason: 'quota' })),
    )

    await user.clear(destination())
    await user.type(destination(), 'Oporto')
    await user.click(save())

    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText('No se han podido guardar los cambios')).toBeVisible()
    expect(alert).toHaveTextContent(
      'Tus cambios siguen en el formulario. El almacenamiento de este navegador está lleno',
    )
    expect(destination()).toHaveValue('Oporto')
  })

  it('a newer-version store loads its own message', async () => {
    const store = memoryStore({
      [DEFAULT_STORAGE_KEY]: JSON.stringify({ schemaVersion: 3, trips: [] }),
    })
    const repository = createKeyValueTripRepository(store)
    renderEdit(repository, '/trips/00000000-0000-4000-8000-999999999999/edit')

    // The title is set in its own effect, which may run after the alert appears.
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Tus viajes son de una versión más nueva')
      expect(document.title).toBe('Tus viajes son de una versión más nueva · Travel Planner')
    })
  })

  it('loading, then not found', async () => {
    const { repository } = spiedRepository()
    renderEdit(repository, '/trips/00000000-0000-4000-8000-999999999999/edit')

    expect(screen.getByText('Cargando el viaje…')).toHaveAttribute('role', 'status')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'No encontramos este viaje' }),
    ).toBeVisible()
  })

  it('a read error is explained', async () => {
    const { real } = spiedRepository()
    const repository: TripRepository = {
      ...real,
      getTrip: () => Promise.reject(new RepositoryError('unavailable', 'boom')),
    }
    renderEdit(repository, '/trips/00000000-0000-4000-8000-999999999999/edit')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El navegador no deja leer tus viajes',
    )
  })

  it('the delete area at the end deletes the trip and My trips offers Deshacer', async () => {
    const { user } = await openEdit(lisbonTrip())

    await user.click(screen.getByRole('button', { name: 'Borrar viaje…' }))
    const dialog = await screen.findByRole('dialog', { name: '¿Borrar «Lisboa»?' })
    await user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))

    await waitFor(() => {
      expect(path()).toBe('/')
    })
    expect(await screen.findByText('Has borrado «Lisboa».')).toBeVisible()
  })
})

describe('another tab changed the trip', () => {
  const otherTab = (trip: Trip): Trip => ({
    ...trip,
    name: 'Escapada de la otra pestaña',
    updatedAt: '2026-12-01T10:00:00.000Z',
  })

  it('a stale save is refused, nothing is written, and Recargar el viaje shows the other tab version', async () => {
    const trip = lisbonTrip()
    const { user, real, saveTrip } = await openEdit(trip)
    const theirs = otherTab(trip)
    await real.saveTrip(theirs)

    await user.clear(destination())
    await user.type(destination(), 'Oporto')
    await user.click(save())

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Este viaje ha cambiado en otro dispositivo o pestaña')
    expect(alert).toHaveTextContent(
      'No hemos guardado tus cambios para no pisar los que se hicieron allí. Recarga el viaje para ver la versión actual y vuelve a hacerlos.',
    )
    expect(saveTrip).toHaveBeenCalledTimes(1)
    expect(await stored(real, trip.id)).toStrictEqual(theirs)
    expect(destination()).toHaveValue('Oporto')
    expect(path()).toBe(`/trips/${trip.id}/edit`)

    await user.click(screen.getByRole('button', { name: 'Recargar el viaje' }))

    const heading = await screen.findByRole('heading', { level: 1, name: 'Editar viaje' })
    await waitFor(() => {
      expect(heading).toHaveFocus()
    })
    expect(destination()).toHaveValue('Lisboa')
    expect(screen.getByRole('textbox', { name: 'Nombre del viaje (opcional)' })).toHaveValue(
      'Escapada de la otra pestaña',
    )
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('a trip deleted elsewhere is not recreated', async () => {
    const trip = lisbonTrip()
    const { user, real, saveTrip } = await openEdit(trip)
    await real.deleteTrip(trip.id)

    await user.clear(destination())
    await user.type(destination(), 'Oporto')
    await user.click(save())

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Este viaje ya no existe')
    expect(alert).toHaveTextContent(
      'Se ha borrado en otro dispositivo o pestaña. No hemos guardado tus cambios.',
    )
    expect(within(alert).getByRole('link', { name: 'Ir a Mis viajes' })).toHaveAttribute(
      'href',
      '/',
    )
    expect(saveTrip).toHaveBeenCalledTimes(1)
    expect(await real.getTrip(trip.id)).toBeUndefined()
    expect(path()).toBe(`/trips/${trip.id}/edit`)
  })

  it('unreadable data on save points to My trips', async () => {
    const trip = lisbonTrip()
    const { user } = await openEdit(trip, () =>
      Promise.reject(new RepositoryError('corrupt-data', 'broken')),
    )

    await user.clear(destination())
    await user.type(destination(), 'Oporto')
    await user.click(save())

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No se han podido guardar los cambios')
    expect(alert).toHaveTextContent('Ve a Mis viajes para ver qué ha pasado y cómo recuperarlos.')
    expect(destination()).toHaveValue('Oporto')
  })
})
