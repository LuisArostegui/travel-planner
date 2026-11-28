import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../app/AppRoutes'
import { RepositoryContext } from '../../app/repositoryContext'
import type { Trip } from '../../domain'
import {
  createKeyValueTripRepository,
  DEFAULT_STORAGE_KEY,
  RepositoryError,
  type TripRepository,
} from '../../persistence'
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

function renderNewTrip(repository: TripRepository = createKeyValueTripRepository(memoryStore())) {
  const user = userEvent.setup()
  render(
    <RepositoryContext value={repository}>
      <RecentlyDeletedProvider>
        <MemoryRouter initialEntries={['/trips/new']}>
          <AppRoutes />
          <CurrentPath />
        </MemoryRouter>
      </RecentlyDeletedProvider>
    </RepositoryContext>,
  )
  return { user, repository }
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
    impl ?? ((trip, options) => real.saveTrip(trip, options)),
  )
  const repository: TripRepository = { ...real, saveTrip }
  return { real, repository, saveTrip }
}

function gate() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

const destination = () => screen.getByRole('textbox', { name: 'Destino' })
const submit = () => screen.getByRole('button', { name: 'Crear viaje' })

describe('New trip (/trips/new)', () => {
  it('shows the form with its fields, defaults and help', () => {
    renderNewTrip()

    expect(screen.getByRole('heading', { level: 1, name: 'Nuevo viaje' })).toBeVisible()
    expect(
      screen.getByText('Solo el destino es obligatorio. Lo demás puede esperar.'),
    ).toBeVisible()
    expect(destination()).toBeRequired()
    expect(destination()).not.toHaveAttribute('aria-invalid')
    expect(destination()).not.toHaveAttribute('aria-describedby')
    expect(
      screen.getByRole('textbox', { name: 'Nombre del viaje (opcional)' }),
    ).toHaveAccessibleDescription('Si lo dejas vacío, se usa el destino.')
    expect(screen.getByRole('group', { name: 'Fechas (opcional)' })).toHaveAccessibleDescription(
      'Van juntas: ida y vuelta, o ninguna. Sin fechas, el viaje guarda ideas e información útil.',
    )
    expect(screen.getByLabelText('Ida')).not.toHaveAttribute('min')
    expect(screen.getByLabelText('Vuelta')).not.toHaveAttribute('min')
    const currency = screen.getByRole('combobox', { name: 'Moneda' })
    expect(currency).toHaveValue('EUR')
    expect(
      within(currency)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Euro (€)', 'Dólar estadounidense ($)', 'Yen japonés (¥)', 'Libra esterlina (£)'])
    expect(submit()).toHaveAttribute('type', 'submit')
    expect(screen.queryByRole('link', { name: /Volver a Mis viajes/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/Escribe un destino/)).not.toBeInTheDocument()
    expect(document.title).toBe('Nuevo viaje · Travel Planner')
  })

  it('mirrors the destination in the name placeholder', async () => {
    const { user } = renderNewTrip()

    await user.type(destination(), '  Lisboa ')

    expect(screen.getByRole('textbox', { name: 'Nombre del viaje (opcional)' })).toHaveAttribute(
      'placeholder',
      'Lisboa',
    )
  })

  it('creates a trip without dates and lands on its detail with the trip heading focused', async () => {
    const { user, repository } = renderNewTrip()

    await user.type(destination(), 'Lisboa{Enter}')

    const heading = await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    await waitFor(() => {
      expect(heading).toHaveFocus()
    })
    const [saved] = await repository.listTrips()
    expect(path()).toBe('/trips/' + String(saved?.id))
    expect(screen.getByText('Sin fechas')).toBeVisible()
    expect(await repository.listTrips()).toHaveLength(1)
    expect(saved).toMatchObject({ destination: 'Lisboa', dates: null, currency: 'EUR' })
    expect(saved).not.toHaveProperty('name')
  })

  it('creates a trip with dates, name and currency, and the stored trip matches', async () => {
    const { user, repository } = renderNewTrip()

    await user.type(destination(), 'Lisboa')
    await user.type(
      screen.getByRole('textbox', { name: 'Nombre del viaje (opcional)' }),
      'Escapada',
    )
    await fillDate(user, 'Ida', '2026-03-12')
    await fillDate(user, 'Vuelta', '2026-03-16')
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Moneda' }),
      'Libra esterlina (£)',
    )
    await user.click(submit())

    const heading = await screen.findByRole('heading', { level: 1, name: 'Escapada' })
    await waitFor(() => {
      expect(heading).toHaveFocus()
    })
    expect(screen.getByText('12–16 de marzo de 2026 · 5 días')).toBeVisible()
    const trips = await repository.listTrips()
    expect(trips).toHaveLength(1)
    expect(trips[0]).toMatchObject({
      destination: 'Lisboa',
      name: 'Escapada',
      dates: { start: '2026-03-12', end: '2026-03-16' },
      currency: 'GBP',
    })
  })

  it('an empty destination on submit shows its error, marks the field and focuses it', async () => {
    const { user, repository } = renderNewTrip()

    let invalidAtFocus: string | null = 'unset'
    destination().addEventListener('focus', () => {
      invalidAtFocus = destination().getAttribute('aria-invalid')
    })
    await user.click(submit())

    expect(invalidAtFocus).toBe('true')
    expect(destination()).toHaveFocus()
    expect(destination()).toHaveAttribute('aria-invalid', 'true')
    expect(destination()).toHaveAccessibleDescription('Escribe un destino, por ejemplo «Lisboa».')
    expect(await repository.listTrips()).toEqual([])
    expect(path()).toBe('/trips/new')
  })

  it('only the start date: error on Vuelta, focus there, nothing saved', async () => {
    const { user, repository } = renderNewTrip()

    await user.type(destination(), 'Lisboa')
    await fillDate(user, 'Ida', '2026-11-24')
    await user.click(submit())

    const end = screen.getByLabelText('Vuelta')
    expect(end).toHaveFocus()
    expect(end).toHaveAttribute('aria-invalid', 'true')
    expect(end).toHaveAccessibleDescription('Añade también la fecha de vuelta, o borra la de ida.')
    expect(screen.getByLabelText('Ida')).not.toHaveAttribute('aria-invalid')
    expect(end).toHaveAttribute('min', '2026-11-24')
    expect(await repository.listTrips()).toEqual([])
  })

  it('only the end date: error on Ida', async () => {
    const { user, repository } = renderNewTrip()

    await user.type(destination(), 'Lisboa')
    await fillDate(user, 'Vuelta', '2026-11-24')
    await user.click(submit())

    const start = screen.getByLabelText('Ida')
    expect(start).toHaveFocus()
    expect(start).toHaveAttribute('aria-invalid', 'true')
    expect(start).toHaveAccessibleDescription(
      'Añade también la fecha de ida, o borra la de vuelta.',
    )
    expect(await repository.listTrips()).toEqual([])
  })

  it('an inverted range names both dates and saves nothing', async () => {
    const { user, repository } = renderNewTrip()

    await user.type(destination(), 'Lisboa')
    await fillDate(user, 'Ida', '2026-11-24')
    await fillDate(user, 'Vuelta', '2026-11-22')
    await user.click(submit())

    expect(screen.getByLabelText('Vuelta')).toHaveAccessibleDescription(
      'La vuelta (22 nov) es anterior a la ida (24 nov). Elige una vuelta igual o posterior.',
    )
    expect(await repository.listTrips()).toEqual([])
  })

  it('focuses the first field in error, destination before dates', async () => {
    const { user } = renderNewTrip()

    await fillDate(user, 'Ida', '2026-11-24')
    await user.click(submit())

    expect(destination()).toHaveFocus()
    expect(screen.getByLabelText('Vuelta')).toHaveAttribute('aria-invalid', 'true')
  })

  it('shows the destination error on blur', async () => {
    const { user } = renderNewTrip()

    await user.click(destination())
    await user.tab()

    expect(destination()).toHaveAttribute('aria-invalid', 'true')
    expect(destination()).toHaveAccessibleDescription('Escribe un destino, por ejemplo «Lisboa».')
    expect(screen.getByRole('textbox', { name: 'Nombre del viaje (opcional)' })).toHaveFocus()
  })

  it('does not show date errors while moving from Ida to Vuelta', async () => {
    const { user } = renderNewTrip()

    await fillDate(user, 'Ida', '2026-11-24')
    await user.tab()

    const end = screen.getByLabelText('Vuelta')
    expect(end).toHaveFocus()
    expect(end).not.toHaveAttribute('aria-invalid')
    expect(screen.queryByText(/Añade también/)).not.toBeInTheDocument()

    await user.tab()

    expect(end).toHaveAttribute('aria-invalid', 'true')
    expect(end).toHaveAccessibleDescription('Añade también la fecha de vuelta, o borra la de ida.')
  })

  it('leaving Vuelta without Ida shows the error on Ida', async () => {
    const { user } = renderNewTrip()

    await fillDate(user, 'Vuelta', '2026-11-24')
    await user.tab()

    expect(screen.getByLabelText('Ida')).toHaveAccessibleDescription(
      'Añade también la fecha de ida, o borra la de vuelta.',
    )
  })

  it('an error clears as soon as the value is fixed', async () => {
    const { user } = renderNewTrip()

    await user.click(submit())
    await user.type(destination(), 'L')

    expect(destination()).not.toHaveAttribute('aria-invalid')
    expect(destination()).not.toHaveAttribute('aria-describedby')
    expect(screen.queryByText(/Escribe un destino/)).not.toBeInTheDocument()

    await fillDate(user, 'Ida', '2026-11-24')
    await fillDate(user, 'Vuelta', '2026-11-22')
    await user.click(submit())
    expect(screen.getByText(/La vuelta \(22 nov\)/)).toBeVisible()

    await fillDate(user, 'Vuelta', '2026-11-26')

    expect(screen.queryByText(/La vuelta \(22 nov\)/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('Vuelta')).not.toHaveAttribute('aria-invalid')
  })

  it('Cancelar returns to My trips and saves nothing', async () => {
    const { user, repository } = renderNewTrip()

    const links = screen.getAllByRole('link', { name: 'Cancelar' })
    expect(links).toHaveLength(2)
    for (const link of links) expect(link).toHaveAttribute('href', '/')

    const [firstLink] = links
    if (!firstLink) throw new Error('no Cancelar link')
    await user.click(firstLink)

    expect(path()).toBe('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Mis viajes' })).toBeVisible()
    expect(await repository.listTrips()).toEqual([])
  })

  it('a failed save keeps the values and explains it; a retry clears the alert and navigates', async () => {
    const real = createKeyValueTripRepository(memoryStore())
    const retry = gate()
    let calls = 0
    const saveTrip = vi.fn((trip: Trip) => {
      calls += 1
      if (calls === 1) return Promise.reject(new RepositoryError('invalid-trip', 'rejected'))
      return retry.promise.then(() => real.saveTrip(trip))
    })
    const { user } = renderNewTrip({ ...real, saveTrip })

    await user.type(destination(), 'Lisboa')
    await user.type(
      screen.getByRole('textbox', { name: 'Nombre del viaje (opcional)' }),
      'Escapada',
    )
    await fillDate(user, 'Ida', '2026-03-12')
    await fillDate(user, 'Vuelta', '2026-03-16')
    await user.click(submit())

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No se ha podido guardar el viaje')
    expect(alert).toHaveTextContent(
      'Tus datos siguen en el formulario. Comprueba que el navegador permite guardar datos y vuelve a intentarlo.',
    )
    expect(alert.compareDocumentPosition(submit()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(submit()).toHaveFocus()
    expect(destination()).toHaveValue('Lisboa')
    expect(screen.getByRole('textbox', { name: 'Nombre del viaje (opcional)' })).toHaveValue(
      'Escapada',
    )
    expect(screen.getByLabelText('Ida')).toHaveValue('2026-03-12')
    expect(screen.getByLabelText('Vuelta')).toHaveValue('2026-03-16')
    expect(path()).toBe('/trips/new')

    await user.click(submit())

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(path()).toBe('/trips/new')
    retry.release()

    const heading = await screen.findByRole('heading', { level: 1, name: 'Escapada' })
    await waitFor(() => {
      expect(heading).toHaveFocus()
    })
    expect(await real.listTrips()).toHaveLength(1)
  })

  it('creates with a guard that no trip has the new id', async () => {
    const { repository, saveTrip } = spiedRepository()
    const { user } = renderNewTrip(repository)

    await user.type(destination(), 'Lisboa')
    await user.click(submit())

    await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    expect(saveTrip).toHaveBeenCalledTimes(1)
    expect(saveTrip.mock.calls[0]?.[1]).toStrictEqual({ expectedUpdatedAt: null })
  })

  it('full storage names the cause and keeps the form', async () => {
    const { repository } = spiedRepository(() =>
      Promise.reject(new RepositoryError('write-failed', 'full', { reason: 'quota' })),
    )
    const { user } = renderNewTrip(repository)

    await user.type(destination(), 'Lisboa')
    await user.click(submit())

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No se ha podido guardar el viaje')
    expect(alert).toHaveTextContent(
      'Tus datos siguen en el formulario. El almacenamiento de este navegador está lleno',
    )
    expect(destination()).toHaveValue('Lisboa')
    expect(path()).toBe('/trips/new')
  })

  it('blocked storage and unreadable data have their own text', async () => {
    const blocked = spiedRepository(() =>
      Promise.reject(new RepositoryError('write-failed', 'blocked', { reason: 'blocked' })),
    )
    const first = renderNewTrip(blocked.repository)
    await first.user.type(destination(), 'Lisboa')
    await first.user.click(submit())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El navegador no deja guardar datos de esta web',
    )
    cleanup()

    const raw = '{not json'
    const store = memoryStore({ [DEFAULT_STORAGE_KEY]: raw })
    const second = renderNewTrip(createKeyValueTripRepository(store))
    await second.user.type(destination(), 'Lisboa')
    await second.user.click(submit())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ve a Mis viajes para ver qué ha pasado y cómo recuperarlos.',
    )
    expect(store.entries.get(DEFAULT_STORAGE_KEY)).toBe(raw)
  })

  it('a second submit while saving creates nothing more', async () => {
    const open = gate()
    const { real, repository, saveTrip } = spiedRepository()
    saveTrip.mockImplementation((trip) => open.promise.then(() => real.saveTrip(trip)))
    const { user } = renderNewTrip(repository)

    await user.type(destination(), 'Lisboa')
    await user.click(submit())
    const saving = screen.getByRole('button', { name: 'Guardando…' })
    await user.click(saving)
    await user.type(destination(), '{Enter}')

    expect(saveTrip).toHaveBeenCalledTimes(1)
    expect(saving).not.toBeDisabled()
    open.release()

    await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    expect(await real.listTrips()).toHaveLength(1)
    expect(saveTrip).toHaveBeenCalledTimes(1)
  })

  it('submitting again after a failed save clears the alert, even when the form is invalid', async () => {
    const { repository } = spiedRepository(() =>
      Promise.reject(new RepositoryError('write-failed', 'quota')),
    )
    const { user } = renderNewTrip(repository)

    await user.type(destination(), 'Lisboa')
    await user.click(submit())
    expect(await screen.findByRole('alert')).toBeVisible()

    await user.clear(destination())
    await user.click(submit())

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(destination()).toHaveAttribute('aria-invalid', 'true')
  })

  it('while saving, the button says Guardando… and Cancelar cannot leave', async () => {
    const open = gate()
    const { real, repository, saveTrip } = spiedRepository()
    saveTrip.mockImplementation((trip) => open.promise.then(() => real.saveTrip(trip)))
    const { user } = renderNewTrip(repository)

    await user.type(destination(), 'Lisboa')
    await user.click(submit())

    const saving = screen.getByRole('button', { name: 'Guardando…' })
    expect(saving).toHaveAttribute('aria-disabled', 'true')
    expect(saving).not.toBeDisabled()
    expect(screen.getAllByRole('status').some((el) => el.textContent === 'Guardando…')).toBe(true)
    const cancels = screen.getAllByRole('link', { name: 'Cancelar' })
    expect(cancels).toHaveLength(2)
    for (const cancel of cancels) {
      expect(cancel).toHaveAttribute('aria-disabled', 'true')
      await user.click(cancel)
      expect(path()).toBe('/trips/new')
    }

    open.release()
    await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    expect(await real.listTrips()).toHaveLength(1)
  })

  it('fields cannot change while saving, so the saved trip matches what is on screen', async () => {
    const open = gate()
    const { real, repository, saveTrip } = spiedRepository()
    saveTrip.mockImplementation((trip) => open.promise.then(() => real.saveTrip(trip)))
    const { user } = renderNewTrip(repository)
    const name = () => screen.getByRole('textbox', { name: 'Nombre del viaje (opcional)' })
    const currency = () => screen.getByRole('combobox', { name: 'Moneda' })

    await user.type(destination(), 'Lisboa')
    await user.click(submit())

    expect(destination()).toHaveAttribute('readonly')
    expect(name()).toHaveAttribute('readonly')
    expect(screen.getByLabelText('Ida')).toHaveAttribute('readonly')
    expect(screen.getByLabelText('Vuelta')).toHaveAttribute('readonly')
    expect(currency()).toHaveAttribute('aria-disabled', 'true')
    await user.type(name(), 'Escapada')
    await user.selectOptions(currency(), 'GBP')
    // A picker can still fire a change on a read-only date input in some browsers.
    fireEvent.change(screen.getByLabelText('Ida'), { target: { value: '2026-03-12' } })
    expect(screen.getByLabelText('Ida')).toHaveValue('')
    await user.type(destination(), '{Backspace}{Backspace}{Backspace}Oporto')
    expect(destination()).toHaveValue('Lisboa')
    expect(name()).toHaveValue('')
    expect(currency()).toHaveValue('EUR')
    expect(destination()).toHaveFocus()

    open.release()
    await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    const [saved] = await real.listTrips()
    expect(saved).toMatchObject({ destination: 'Lisboa', currency: 'EUR' })
    expect(saved).not.toHaveProperty('name')
  })

  it('fields are editable again after a failed save', async () => {
    const { repository } = spiedRepository(() =>
      Promise.reject(new RepositoryError('write-failed', 'quota')),
    )
    const { user } = renderNewTrip(repository)

    await user.type(destination(), 'Lisboa')
    await user.click(submit())
    expect(await screen.findByRole('alert')).toBeVisible()

    expect(destination()).not.toHaveAttribute('readonly')
    expect(screen.getByRole('combobox', { name: 'Moneda' })).not.toHaveAttribute('aria-disabled')
    await user.type(destination(), ' centro')
    expect(destination()).toHaveValue('Lisboa centro')
  })

  it('Cancelar works again after a failed save', async () => {
    const { repository } = spiedRepository(() =>
      Promise.reject(new RepositoryError('write-failed', 'quota')),
    )
    const { user } = renderNewTrip(repository)

    await user.type(destination(), 'Lisboa')
    await user.click(submit())
    expect(await screen.findByRole('alert')).toBeVisible()

    expect(submit()).not.toHaveAttribute('aria-disabled')
    const [cancel] = screen.getAllByRole('link', { name: 'Cancelar' })
    if (!cancel) throw new Error('no Cancelar link')
    expect(cancel).not.toHaveAttribute('aria-disabled')
    await user.click(cancel)
    expect(path()).toBe('/')
  })

  it('leaving while a save is pending does not navigate to the trip afterwards', async () => {
    const open = gate()
    const { real, repository, saveTrip } = spiedRepository()
    saveTrip.mockImplementation((trip) => open.promise.then(() => real.saveTrip(trip)))
    const { user } = renderNewTrip(repository)

    await user.type(destination(), 'Lisboa')
    await user.click(submit())
    // Cancelar is locked while saving; global navigation can still leave the page.
    await user.click(screen.getByRole('link', { name: 'Travel Planner, ir a Mis viajes' }))
    open.release()

    await screen.findByRole('heading', { level: 1, name: 'Mis viajes' })
    await waitFor(() => {
      expect(saveTrip).toHaveBeenCalledTimes(1)
    })
    expect(path()).toBe('/')
  })

  it('an incomplete date control is rejected instead of saving an undated trip', async () => {
    const { user, repository } = renderNewTrip()

    await user.type(destination(), 'Lisboa')
    const end = screen.getByLabelText('Vuelta')
    Object.defineProperty(end, 'validity', {
      value: { badInput: true },
      configurable: true,
    })
    await user.click(submit())

    expect(end).toHaveFocus()
    expect(end).toHaveAccessibleDescription('Esta fecha no es válida. Corrígela o bórrala.')
    expect(await repository.listTrips()).toEqual([])
  })

  it('a date with a five-digit year shows an error instead of crashing', async () => {
    const { user } = renderNewTrip()

    await user.type(destination(), 'Lisboa')
    await fillDate(user, 'Ida', '2026-03-12')
    const end = screen.getByLabelText('Vuelta')
    fireEvent.change(end, { target: { value: '10000-01-01' } })
    await user.click(submit())

    expect(end).toHaveAccessibleDescription('Esta fecha no es válida. Corrígela o bórrala.')
  })

  it('keeps focus in the field after a failed save started with Enter', async () => {
    const { repository } = spiedRepository(() =>
      Promise.reject(new RepositoryError('write-failed', 'quota')),
    )
    const { user } = renderNewTrip(repository)

    await user.type(destination(), 'Lisboa{Enter}')

    expect(await screen.findByRole('alert')).toBeVisible()
    expect(destination()).toHaveFocus()
  })
})
