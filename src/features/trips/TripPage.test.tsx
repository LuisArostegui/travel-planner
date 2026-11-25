import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../app/AppRoutes'
import { RepositoryContext } from '../../app/repositoryContext'
import { createActivity, createTrip, type Trip } from '../../domain'
import { createKeyValueTripRepository, type TripRepository } from '../../persistence'
import { testDeps } from '../../test/fixtures'
import { memoryStore } from '../../test/memoryStore'
import { RecentlyDeletedProvider } from './recentlyDeleted'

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
  Element.prototype.scrollIntoView = scrollIntoView
  stubReducedMotion(false)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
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
      within(second as HTMLElement).getByText('Aquí aparecerán las actividades que añadas.'),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: /añadir/i })).not.toBeInTheDocument()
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
    expect(dayHeading(3)).toHaveFocus()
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
    expect(dayHeading(3)).toHaveFocus()
  })

  it('keeps focus on the destination for trips not in progress', async () => {
    const user = renderAt('/', await repositoryWith([lisbon]))

    await user.click(await screen.findByRole('link', { name: /Lisboa/ }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Lisboa' })).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Hoy' })).not.toBeInTheDocument()
    expect(screen.queryByText('Hoy')).not.toBeInTheDocument()
  })
})
