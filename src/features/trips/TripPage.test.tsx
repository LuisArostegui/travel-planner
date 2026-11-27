import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../app/AppRoutes'
import { RepositoryContext } from '../../app/repositoryContext'
import { addDays, createActivity, createTrip, type Trip } from '../../domain'
import { createKeyValueTripRepository, type TripRepository } from '../../persistence'
import { testDeps } from '../../test/fixtures'
import { memoryStore } from '../../test/memoryStore'
import { downloadText } from '../backup/download'
import { RecentlyDeletedProvider } from './recentlyDeleted'

vi.mock('../backup/download')

const scrollIntoView = vi.fn()

function setClock(year: number, month: number, day: number, hour: number, minute: number) {
  vi.setSystemTime(new Date(year, month, day, hour, minute))
}

function stubReducedMotion(reduced: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: reduced && query === '(prefers-reduced-motion: reduce)',
    })),
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  setClock(2026, 5, 1, 10, 0)
  scrollIntoView.mockClear()
  // jsdom has no scrollIntoView; define the stub per test and remove it afterwards.
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    value: scrollIntoView,
    configurable: true,
    writable: true,
  })
  stubReducedMotion(false)
})

afterEach(() => {
  // React may still owe this test its effects: unmounting runs them, so unmount while the
  // stubs below exist. The global cleanup in `src/test/setup.ts` only runs after this hook.
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
})

const deps = testDeps()
const base = createTrip(
  { destination: 'Lisboa', dates: { start: '2026-03-12', end: '2026-03-16' } },
  deps,
)
const lisbon: Trip = {
  ...base,
  activities: [
    createActivity({ title: 'Cena sin plan', date: '2026-03-12' }, deps),
    createActivity({ title: 'Torre de Belém', date: '2026-03-12', time: '09:00' }, deps),
    createActivity({ title: 'Miradouro', date: '2026-03-14' }, deps),
  ],
}
const undated = createTrip({ destination: 'Oporto' }, deps)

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
        </MemoryRouter>
      </RecentlyDeletedProvider>
    </RepositoryContext>,
  )
  return userEvent.setup()
}

const dayHeading = (n: number) =>
  screen.getByRole('heading', { level: 2, name: new RegExp(`^Día ${String(n)}`) })

// Focus and scroll happen in effects, which may run after the content is already on screen,
// so tests wait for them instead of asserting right after a `find*` query.

describe('Trip itinerary', () => {
  it('lists every day of the trip in order', async () => {
    renderAt(`/trips/${lisbon.id}`, await repositoryWith([lisbon]))

    const regions = await screen.findAllByRole('region', { name: /^Día [1-5]/ })

    expect(regions).toHaveLength(5)
    regions.forEach((region, index) => {
      expect(region).toHaveAccessibleName(new RegExp(`^Día ${String(index + 1)}`))
    })
    expect(regions[0]).toHaveTextContent('jue 12 mar')
  })

  it('shows activities in default order and an empty state elsewhere', async () => {
    renderAt(`/trips/${lisbon.id}`, await repositoryWith([lisbon]))
    const [first, second] = await screen.findAllByRole('region', { name: /^Día [1-5]/ })

    const text = first?.textContent ?? ''
    expect(text.indexOf('09:00')).toBeGreaterThan(-1)
    expect(text.indexOf('09:00')).toBeLessThan(text.indexOf('Sin hora'))
    expect(
      within(second as HTMLElement).getByText('Aún no hay actividades este día.'),
    ).toBeVisible()
    expect(
      within(second as HTMLElement).getByRole('button', { name: 'Añadir la primera actividad' }),
    ).toBeVisible()
    expect(
      within(first as HTMLElement).getByRole('button', { name: 'Añadir actividad' }),
    ).toBeVisible()
  })

  it('explains that an undated trip needs dates', async () => {
    renderAt(`/trips/${undated.id}`, await repositoryWith([undated]))

    expect(await screen.findByRole('heading', { name: 'Aún no hay ruta' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Añadir fechas' })).toHaveAttribute(
      'href',
      `/trips/${undated.id}/edit`,
    )
    expect(screen.queryByRole('region', { name: /^Día/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Hoy')).not.toBeInTheDocument()
  })

  it('treats a malformed id as not found without reading storage', async () => {
    const getTrip = vi.fn()
    const repository: TripRepository = {
      ...(await repositoryWith([])),
      getTrip,
    }

    renderAt('/trips/abc', repository)

    expect(screen.getByRole('heading', { name: 'No encontramos este viaje' })).toBeVisible()
    expect(screen.queryByText('Cargando el viaje…')).not.toBeInTheDocument()
    expect(getTrip).not.toHaveBeenCalled()
  })

  it('marks today and opens on it', async () => {
    setClock(2026, 2, 14, 10, 0)
    const user = renderAt('/', await repositoryWith([lisbon]))

    // A trip in progress is also featured at the top of My trips: two links, same target.
    const [link] = await screen.findAllByRole('link', { name: /Lisboa/ })
    await user.click(link as HTMLElement)

    const region = await screen.findByRole('region', { name: /^Día 3/ })
    expect(within(region).getByText('Hoy')).toBeVisible()
    await waitFor(() => {
      expect(dayHeading(3)).toHaveFocus()
    })
    expect(dayHeading(3)).toHaveAccessibleName(/Hoy/)
    expect(region).toHaveAccessibleName(/Hoy/)
    expect(screen.getByText(/día 3 de 5/)).toBeVisible()
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'auto' })
  })

  it('uses the local date late in the evening', async () => {
    setClock(2026, 2, 14, 23, 30)
    renderAt(`/trips/${lisbon.id}`, await repositoryWith([lisbon]))

    const region = await screen.findByRole('region', { name: /^Día 3/ })
    expect(within(region).getByText('Hoy')).toBeVisible()
  })

  it('marks the last day when the trip ends today', async () => {
    setClock(2026, 2, 16, 12, 0)
    renderAt(`/trips/${lisbon.id}`, await repositoryWith([lisbon]))

    const region = await screen.findByRole('region', { name: /^Día 5/ })
    expect(within(region).getByText('Hoy')).toBeVisible()
  })

  it('brings today back with the Hoy button', async () => {
    setClock(2026, 2, 14, 10, 0)
    const user = renderAt(`/trips/${lisbon.id}`, await repositoryWith([lisbon]))
    const edit = await screen.findByRole('link', { name: /Editar viaje/ })
    // The opening scroll runs in an effect: let it happen before clearing, or it can land
    // after the button's scroll.
    await waitFor(() => {
      expect(scrollIntoView).toHaveBeenCalled()
    })
    edit.focus()
    scrollIntoView.mockClear()

    await user.click(screen.getByRole('button', { name: 'Hoy' }))

    expect(dayHeading(3)).toHaveFocus()
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'start', behavior: 'smooth' })

    stubReducedMotion(true)
    edit.focus()
    await user.click(screen.getByRole('button', { name: 'Hoy' }))

    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'start', behavior: 'auto' })
  })

  it('focuses today again after coming back from Edit trip', async () => {
    setClock(2026, 2, 14, 10, 0)
    const user = renderAt(`/trips/${lisbon.id}`, await repositoryWith([lisbon]))

    await user.click(await screen.findByRole('link', { name: /Editar viaje/ }))
    // The form has a mobile and a desktop "Cancelar"; CSS (not applied in jsdom) shows one.
    const [cancel] = await screen.findAllByRole('link', { name: 'Cancelar' })
    await user.click(cancel as HTMLElement)

    await screen.findByRole('region', { name: /^Día 3/ })
    await waitFor(() => {
      expect(dayHeading(3)).toHaveFocus()
    })
  })

  it('keeps focus on the destination for trips not in progress', async () => {
    const user = renderAt('/', await repositoryWith([lisbon]))

    await user.click(await screen.findByRole('link', { name: /Lisboa/ }))

    const destination = await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    await waitFor(() => {
      expect(destination).toHaveFocus()
    })
    expect(screen.queryByRole('button', { name: 'Hoy' })).not.toBeInTheDocument()
    expect(screen.queryByText('Hoy')).not.toBeInTheDocument()
  })

  it('shows no Hoy once today is past the 366 days the route draws', async () => {
    const long = createTrip(
      {
        destination: 'Vuelta al mundo',
        dates: { start: addDays('2026-06-01', -400), end: addDays('2026-06-01', 10) },
      },
      deps,
    )
    renderAt(`/trips/${long.id}`, await repositoryWith([long]))

    await screen.findByRole('heading', { level: 1, name: 'Vuelta al mundo' })
    expect(screen.queryByRole('button', { name: 'Hoy' })).not.toBeInTheDocument()
    expect(screen.queryByText('Hoy')).not.toBeInTheDocument()
    expect(screen.getByText(/la ruta muestra los primeros 366/)).toBeVisible()
  })

  it('shows no Hoy before the trip starts and focuses the destination', async () => {
    setClock(2026, 1, 1, 10, 0)
    const user = renderAt('/', await repositoryWith([lisbon]))

    await user.click(await screen.findByRole('link', { name: /Lisboa/ }))

    const destination = await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    await waitFor(() => {
      expect(destination).toHaveFocus()
    })
    expect(screen.queryByRole('button', { name: 'Hoy' })).not.toBeInTheDocument()
    expect(screen.queryByText('Hoy')).not.toBeInTheDocument()
  })

  it('scrolls to today on a fresh load without moving focus', async () => {
    setClock(2026, 2, 14, 10, 0)
    renderAt(`/trips/${lisbon.id}`, await repositoryWith([lisbon]))

    await screen.findByRole('region', { name: /^Día 3/ })

    await waitFor(() => {
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'auto' })
    })
    expect(document.body).toHaveFocus()
  })
})

describe('Reload focus', () => {
  it('focuses today after reloading a trip in progress', async () => {
    setClock(2026, 2, 14, 10, 0)
    const repository = await repositoryWith([lisbon])
    const user = renderAt(`/trips/${lisbon.id}`, repository)
    const first = await screen.findByRole('region', { name: /^Día 1/ })
    await user.click(within(first).getByRole('button', { name: 'Añadir actividad' }))
    await repository.saveTrip({ ...lisbon, updatedAt: '2026-04-01T10:00:00.000Z' })
    await user.type(within(first).getByRole('textbox', { name: 'Nombre' }), 'Fado{Enter}')

    await user.click(await screen.findByRole('button', { name: 'Recargar el viaje' }))

    const today = await screen.findByRole('heading', { level: 2, name: /^Día 3.*Hoy/ })
    await waitFor(() => {
      expect(today).toHaveFocus()
    })
  })

  it('keeps focus in the page when the reload fails', async () => {
    const real = await repositoryWith([lisbon])
    let reads = 0
    const repository: TripRepository = {
      ...real,
      getTrip: (id) => (++reads > 1 ? Promise.reject(new Error('boom')) : real.getTrip(id)),
    }
    const user = renderAt(`/trips/${lisbon.id}`, repository)
    const first = await screen.findByRole('region', { name: /^Día 1/ })
    await user.click(within(first).getByRole('button', { name: 'Añadir actividad' }))
    await real.saveTrip({ ...lisbon, updatedAt: '2026-04-01T10:00:00.000Z' })
    await user.type(within(first).getByRole('textbox', { name: 'Nombre' }), 'Fado{Enter}')

    await user.click(await screen.findByRole('button', { name: 'Recargar el viaje' }))

    await screen.findByRole('alert')
    await waitFor(() => {
      expect(screen.getByRole('main')).toHaveFocus()
    })
    expect(document.body).not.toHaveFocus()
  })
})

describe('Trip backup', () => {
  it('exports this trip from the trip actions', async () => {
    const user = renderAt(`/trips/${lisbon.id}`, await repositoryWith([lisbon]))

    await user.click(await screen.findByRole('button', { name: 'Exportar copia' }))

    expect(downloadText).toHaveBeenCalledWith(
      'travel-planner-lisboa-2026-06-01.json',
      expect.stringContaining(lisbon.id),
    )
    expect(await screen.findByText('Copia descargada')).toBeVisible()
  })
})
