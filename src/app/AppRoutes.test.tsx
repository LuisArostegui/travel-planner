import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTrip, type Trip } from '../domain'
import { createKeyValueTripRepository, type TripRepository } from '../persistence'
import { RecentlyDeletedProvider } from '../features/trips/recentlyDeleted'
import { testDeps } from '../test/fixtures'
import { memoryStore } from '../test/memoryStore'
import { AppRoutes } from './AppRoutes'
import { RepositoryContext } from './repositoryContext'

function CurrentPath() {
  return <p data-testid="path">{useLocation().pathname}</p>
}

async function repositoryWith(trips: Trip[]): Promise<TripRepository> {
  const repository = createKeyValueTripRepository(memoryStore())
  for (const trip of trips) await repository.saveTrip(trip)
  return repository
}

function renderAt(path: string, repository: TripRepository) {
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
  return userEvent.setup()
}

// A fixed clock (1 June 2026), so the Lisboa fixture is always a past trip and these tests
// never depend on the day they run.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 10, 0))
})

afterEach(() => {
  vi.useRealTimers()
})

const deps = testDeps()
const lisbon = createTrip(
  { destination: 'Lisboa', dates: { start: '2026-03-12', end: '2026-03-16' } },
  deps,
)
const porto = createTrip({ destination: 'Oporto' }, deps)

describe('My trips (/)', () => {
  it('shows a loading message, then the empty state', async () => {
    renderAt('/', await repositoryWith([]))

    expect(screen.getByText('Cargando tus viajes…')).toHaveAttribute('role', 'status')
    expect(
      await screen.findByRole('heading', { name: 'Tu primera ruta empieza aquí' }),
    ).toBeVisible()
    expect(screen.getByRole('heading', { level: 1, name: 'Mis viajes' })).toBeVisible()
    expect(document.title).toBe('Mis viajes · Travel Planner')
  })

  it('lists saved trips with their dates', async () => {
    renderAt('/', await repositoryWith([lisbon, porto]))

    expect(await screen.findByRole('link', { name: /Lisboa/ })).toHaveTextContent(
      '12–16 de marzo de 2026',
    )
    expect(screen.getByRole('link', { name: /Oporto/ })).toHaveTextContent('Sin fechas')
  })

  it('explains a read failure instead of showing a blank screen', async () => {
    const failing: TripRepository = {
      listTrips: () => Promise.reject(new Error('boom')),
      getTrip: () => Promise.reject(new Error('boom')),
      saveTrip: () => Promise.resolve(),
      deleteTrip: () => Promise.resolve(),
      setAsideDamagedData: () => Promise.resolve(null),
      importTrips: () => Promise.resolve(),
      lastExportAt: () => Promise.resolve(null),
      recordExport: () => Promise.resolve(),
    }
    renderAt('/', failing)

    expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar tus viajes')
  })
})

describe('navigation', () => {
  it('opens a trip from the list and moves focus to its destination', async () => {
    const user = renderAt('/', await repositoryWith([lisbon]))

    await user.click(await screen.findByRole('link', { name: /Lisboa/ }))

    const heading = await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    expect(screen.getByTestId('path')).toHaveTextContent(`/trips/${lisbon.id}`)
    // Focus and the title are set in effects, which may run after the heading appears.
    await waitFor(() => {
      expect(heading).toHaveFocus()
    })
    expect(screen.getByText('12–16 de marzo de 2026 · 5 días')).toBeVisible()
    expect(document.title).toBe('Lisboa · Travel Planner')
  })

  it('reaches New trip from the header and marks it as the current page', async () => {
    const user = renderAt('/', await repositoryWith([]))
    const nav = screen.getByRole('navigation', { name: 'Principal' })

    await user.click(within(nav).getByRole('link', { name: 'Nuevo viaje' }))

    expect(screen.getByTestId('path')).toHaveTextContent('/trips/new')
    expect(screen.getByRole('heading', { level: 1, name: 'Nuevo viaje' })).toHaveFocus()
    expect(within(nav).getByRole('link', { name: 'Nuevo viaje' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('returns to My trips with the logo link', async () => {
    const user = renderAt('/trips/new', await repositoryWith([]))

    await user.click(screen.getByRole('link', { name: 'Travel Planner, ir a Mis viajes' }))

    expect(screen.getByTestId('path')).toHaveTextContent(/^\/$/)
    expect(await screen.findByRole('heading', { level: 1, name: 'Mis viajes' })).toHaveFocus()
  })

  it('offers a skip link as the first keyboard stop', async () => {
    const user = renderAt('/', await repositoryWith([]))

    await user.tab()

    expect(screen.getByRole('link', { name: 'Saltar al contenido' })).toHaveFocus()
    expect(screen.getByRole('link', { name: 'Saltar al contenido' })).toHaveAttribute(
      'href',
      '#main',
    )
  })
})

describe('Trip (/trips/:tripId)', () => {
  it('shows a loading message, then the trip', async () => {
    renderAt(`/trips/${porto.id}`, await repositoryWith([porto]))

    expect(screen.getByText('Cargando el viaje…')).toHaveAttribute('role', 'status')
    expect(await screen.findByRole('heading', { level: 1, name: 'Oporto' })).toBeVisible()
    expect(screen.getByText('Sin fechas')).toBeVisible()
  })

  it('updates the title when loading a trip from the list fails', async () => {
    const working = await repositoryWith([lisbon])
    const failingTrip: TripRepository = {
      ...working,
      getTrip: () => Promise.reject(new Error('boom')),
    }
    const user = renderAt('/', failingTrip)
    await screen.findByRole('link', { name: /Lisboa/ })
    expect(document.title).toBe('Mis viajes · Travel Planner')

    await user.click(screen.getByRole('link', { name: /Lisboa/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido cargar el viaje')
    expect(screen.getByTestId('path')).toHaveTextContent(`/trips/${lisbon.id}`)
    // The title is set in its own effect, which may run after the alert appears.
    await waitFor(() => {
      expect(document.title).toBe('No se ha podido cargar el viaje · Travel Planner')
    })
  })

  it('caps the route of a very long trip at 366 days', async () => {
    // The form accepts any valid range. The cap itself is pinned by the section count; render
    // time depends on the machine, so this functional test sets no time limit.
    const longTrip = createTrip(
      { destination: 'Vuelta al mundo', dates: { start: '0100-01-01', end: '9999-12-31' } },
      deps,
    )
    renderAt(`/trips/${longTrip.id}`, await repositoryWith([longTrip]))

    expect(await screen.findAllByRole('region', { name: /^Día/ })).toHaveLength(366)
    expect(
      screen.getByText('Este viaje dura 3615900 días; la ruta muestra los primeros 366.'),
    ).toBeVisible()
    expect(screen.getByRole('link', { name: 'Editar viaje' })).toBeVisible()
  })

  it('says when the trip does not exist', async () => {
    renderAt('/trips/00000000-0000-4000-8000-999999999999', await repositoryWith([lisbon]))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'No encontramos este viaje' }),
    ).toBeVisible()
    expect(screen.getByRole('link', { name: 'Volver a Mis viajes' })).toHaveAttribute('href', '/')
  })
})

it('shows a not-found page for unknown addresses', async () => {
  renderAt('/nowhere', await repositoryWith([]))

  expect(screen.getByRole('heading', { level: 1, name: 'Página no encontrada' })).toBeVisible()
})
