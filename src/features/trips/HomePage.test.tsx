import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RepositoryContext } from '../../app/repositoryContext'
import { createTrip, type Trip, type TripDates } from '../../domain'
import {
  createKeyValueTripRepository,
  DEFAULT_STORAGE_KEY,
  RepositoryError,
  type TripRepository,
} from '../../persistence'
import { strings } from '../../shared/strings'
import { downloadText } from '../backup/download'
import { testDeps } from '../../test/fixtures'
import { memoryStore } from '../../test/memoryStore'
import { HomePage } from './HomePage'
import { RecentlyDeletedProvider } from './recentlyDeleted'
import { useRecentlyDeleted } from './recentlyDeletedContext'

vi.mock('../backup/download')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 2, 12, 10, 0))
})

afterEach(() => {
  vi.useRealTimers()
})

const deps = testDeps()
function trip(destination: string, dates: TripDates | null = null): Trip {
  return createTrip({ destination, dates }, deps)
}

const lisboa = trip('Lisboa', { start: '2026-03-11', end: '2026-03-15' })
const roma = trip('Roma', { start: '2026-04-02', end: '2026-04-05' })
const sevilla = trip('Sevilla', { start: '2026-03-20', end: '2026-03-22' })
const oporto = trip('Oporto')
const berlin = trip('Berlín')
const madrid = trip('Madrid', { start: '2026-01-10', end: '2026-01-12' })
const paris = trip('París', { start: '2026-02-01', end: '2026-02-03' })

async function renderHome(trips: Trip[], repositoryOverride?: TripRepository, raw?: string) {
  const repository = createKeyValueTripRepository(
    memoryStore(raw === undefined ? {} : { [DEFAULT_STORAGE_KEY]: raw }),
  )
  for (const t of trips) await repository.saveTrip(t)
  render(
    <RepositoryContext value={repositoryOverride ?? repository}>
      <RecentlyDeletedProvider>
        <MemoryRouter>
          <main>
            <HomePage />
          </main>
        </MemoryRouter>
      </RecentlyDeletedProvider>
    </RepositoryContext>,
  )
}

function h2s() {
  return screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
}

function h3sIn(region: HTMLElement) {
  return within(region)
    .getAllByRole('heading', { level: 3 })
    .map((h) => h.textContent)
}

describe('My trips dashboard', () => {
  it('empty state explains and offers one next step', async () => {
    await renderHome([])

    const region = await screen.findByRole('region', { name: 'Tu primera ruta empieza aquí' })
    expect(within(region).getByText(/Crea un viaje con su destino/)).toBeVisible()
    expect(
      within(region).getByText(
        'Tus viajes se guardan en tu cuenta: los verás en el móvil y en el ordenador.',
      ),
    ).toBeVisible()
    const links = within(region).getAllByRole('link')
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAccessibleName('Nuevo viaje')
    expect(links[0]).toHaveAttribute('href', '/trips/new')
  })

  it('shows only non-empty sections, in order', async () => {
    await renderHome([madrid, oporto, paris, berlin, roma, sevilla, lisboa])
    await screen.findByRole('heading', { level: 2, name: 'En curso' })
    expect(h2s()).toEqual(['En curso', 'Próximos', 'Sin fecha', 'Pasados'])
  })

  it('omits empty sections', async () => {
    await renderHome([oporto, madrid])
    await screen.findByRole('heading', { level: 2, name: 'Sin fecha' })
    expect(h2s()).toEqual(['Sin fecha', 'Pasados'])
  })

  it('puts the in-progress trip first with its day and a Ver hoy link', async () => {
    await renderHome([roma, madrid, lisboa])

    await screen.findByRole('heading', { level: 2, name: 'En curso' })
    expect(h2s()[0]).toBe('En curso')
    const region = screen.getByRole('region', { name: 'En curso' })
    expect(within(region).getByText('Hoy, día 2 de 5')).toBeVisible()
    expect(within(region).getByRole('heading', { level: 3, name: 'Lisboa' })).toBeVisible()
    expect(within(region).getByRole('link', { name: 'Ver hoy en Lisboa' })).toHaveAttribute(
      'href',
      `/trips/${lisboa.id}`,
    )
    expect(screen.getAllByRole('link', { name: /^Ver hoy/ })).toHaveLength(1)
  })

  it('gives each trip in progress its own Ver hoy link, stacked in one column', async () => {
    const faro = trip('Faro', { start: '2026-03-12', end: '2026-03-13' })
    await renderHome([lisboa, faro])

    const region = await screen.findByRole('region', { name: 'En curso' })
    expect(h3sIn(region)).toEqual(['Lisboa', 'Faro'])
    expect(within(region).getByText('Hoy, día 1 de 2')).toBeVisible()
    expect(within(region).getByRole('link', { name: 'Ver hoy en Faro' })).toHaveAttribute(
      'href',
      `/trips/${faro.id}`,
    )
    expect(
      within(region)
        .getAllByRole('link', { name: /^Ver hoy/ })
        .map((link) => link.textContent),
    ).toEqual(['Ver hoy en Lisboa', 'Ver hoy en Faro'])
  })

  it('links every trip to its detail', async () => {
    const all = [lisboa, roma, sevilla, oporto, madrid]
    await renderHome(all)
    await screen.findByRole('heading', { level: 2, name: 'En curso' })

    for (const t of all) {
      const links = screen.getAllByRole('link', { name: new RegExp(t.destination) })
      for (const link of links) expect(link).toHaveAttribute('href', `/trips/${t.id}`)
    }
    expect(screen.getByRole('link', { name: /Sevilla/ })).toHaveTextContent(
      '20–22 de marzo de 2026',
    )
    expect(screen.getByRole('link', { name: /Madrid/ })).toHaveTextContent('10–12 de enero de 2026')
  })

  it('orders upcoming by start and undated newest first', async () => {
    await renderHome([roma, sevilla, oporto, berlin])

    const upcoming = await screen.findByRole('region', { name: 'Próximos' })
    expect(h3sIn(upcoming)).toEqual(['Sevilla', 'Roma'])
    expect(h3sIn(screen.getByRole('region', { name: 'Sin fecha' }))).toEqual(['Berlín', 'Oporto'])
  })

  it('shows undated trips with Sin fechas', async () => {
    await renderHome([oporto])

    const region = await screen.findByRole('region', { name: 'Sin fecha' })
    expect(within(region).getByRole('link', { name: /Oporto/ })).toHaveTextContent('Sin fechas')
  })

  it('orders past trips by most recent end first', async () => {
    await renderHome([madrid, paris])

    const region = await screen.findByRole('region', { name: 'Pasados' })
    expect(h3sIn(region)).toEqual(['París', 'Madrid'])
  })

  it('keeps the loading message and the read error', async () => {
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
    await renderHome([], failing)

    expect(screen.getByText('Cargando tus viajes…')).toHaveAttribute('role', 'status')
    expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar tus viajes')
  })

  it('corrupt data shows the recovery panel, never a blank list', async () => {
    await renderHome([], undefined, '{not json')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No podemos leer tus viajes guardados',
    )
    expect(screen.queryByText('Tu primera ruta empieza aquí')).not.toBeInTheDocument()
  })

  it('Empezar de nuevo on My trips sets the data aside, shows the empty state, announces it and focuses Mis viajes', async () => {
    const user = userEvent.setup()
    await renderHome([], undefined, '{not json')

    await user.click(await screen.findByRole('button', { name: 'Empezar de nuevo…' }))
    await user.click(screen.getByRole('button', { name: 'Empezar de nuevo' }))

    expect(
      await screen.findByRole('heading', { name: 'Tu primera ruta empieza aquí' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'Hemos apartado los datos dañados en este navegador. Mis viajes empieza vacío.',
      ),
    ).toHaveAttribute('role', 'status')
    // Focus moves in an effect, which may run after the content appears.
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Mis viajes' })).toHaveFocus()
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('after a reset, Deshacer still focuses the restored trip', async () => {
    const user = userEvent.setup()
    const repository = createKeyValueTripRepository(memoryStore())
    function Remember() {
      const { remember } = useRecentlyDeleted()
      return (
        <button
          type="button"
          onClick={() => {
            remember(madrid)
          }}
        >
          Recordar Madrid
        </button>
      )
    }
    render(
      <RepositoryContext value={repository}>
        <RecentlyDeletedProvider>
          <Remember />
          <MemoryRouter initialEntries={[{ pathname: '/', state: { storageReset: true } }]}>
            <main>
              <HomePage />
            </main>
          </MemoryRouter>
        </RecentlyDeletedProvider>
      </RepositoryContext>,
    )
    await screen.findByRole('heading', { name: 'Tu primera ruta empieza aquí' })
    // Focus moves in an effect, which may run after the content appears.
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Mis viajes' })).toHaveFocus()
    })

    await user.click(screen.getByRole('button', { name: 'Recordar Madrid' }))
    await user.click(await screen.findByRole('button', { name: 'Deshacer' }))

    const restored = await screen.findByRole('link', { name: /Madrid/ })
    await waitFor(() => {
      expect(restored).toHaveFocus()
    })
  })

  it('does not announce a reset when My trips now lists stored trips', async () => {
    const repository = createKeyValueTripRepository(memoryStore())
    await repository.saveTrip(lisboa)
    render(
      <RepositoryContext value={repository}>
        <RecentlyDeletedProvider>
          <MemoryRouter initialEntries={[{ pathname: '/', state: { storageReset: true } }]}>
            <main>
              <HomePage />
            </main>
          </MemoryRouter>
        </RecentlyDeletedProvider>
      </RepositoryContext>,
    )

    expect(await screen.findAllByRole('link', { name: /Lisboa/ })).not.toHaveLength(0)
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Mis viajes' })).toHaveFocus()
    })
    for (const status of screen.queryAllByRole('status')) {
      expect(status).not.toHaveTextContent('Mis viajes empieza vacío')
    }
  })

  it('mounts the reset announcement empty, then fills it one commit later', async () => {
    const repository = createKeyValueTripRepository(memoryStore())
    const tree = (
      <RepositoryContext value={repository}>
        <RecentlyDeletedProvider>
          <MemoryRouter initialEntries={[{ pathname: '/', state: { storageReset: true } }]}>
            <main>
              <HomePage />
            </main>
          </MemoryRouter>
        </RecentlyDeletedProvider>
      </RepositoryContext>
    )
    // A server render commits once and runs no effects: the first commit of a fresh mount.
    const first = new DOMParser().parseFromString(renderToString(tree), 'text/html')
    // The loading message is also a status; the announcement region is the visually hidden one.
    const region = first.querySelector('p.sr-only[role="status"]')
    expect(region).not.toBeNull()
    expect(region?.textContent).toBe('')

    render(tree)
    await screen.findByRole('heading', { name: 'Tu primera ruta empieza aquí' })
    expect(screen.getByText(strings.storage.reset.done)).toBeInTheDocument()
  })

  it('a reset that set nothing aside focuses the heading and announces nothing', async () => {
    const user = userEvent.setup()
    let damaged = true
    const repository: TripRepository = {
      listTrips: () =>
        damaged ? Promise.reject(new RepositoryError('corrupt-data', 'x')) : Promise.resolve([]),
      getTrip: () => Promise.resolve(undefined),
      saveTrip: () => Promise.resolve(),
      deleteTrip: () => Promise.resolve(),
      setAsideDamagedData: () => {
        damaged = false
        return Promise.resolve(null)
      },
      importTrips: () => Promise.resolve(),
      lastExportAt: () => Promise.resolve(null),
      recordExport: () => Promise.resolve(),
    }
    render(
      <RepositoryContext value={repository}>
        <RecentlyDeletedProvider>
          <MemoryRouter>
            <main>
              <HomePage />
            </main>
          </MemoryRouter>
        </RecentlyDeletedProvider>
      </RepositoryContext>,
    )
    await user.click(await screen.findByRole('button', { name: 'Empezar de nuevo…' }))
    await user.click(screen.getByRole('button', { name: 'Empezar de nuevo' }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Mis viajes' })).toHaveFocus()
    })
    expect(screen.queryByText(strings.storage.reset.done)).not.toBeInTheDocument()
  })

  it('a stale reset flag is not announced when the list fails to load', async () => {
    const repository = createKeyValueTripRepository(
      memoryStore({ [DEFAULT_STORAGE_KEY]: JSON.stringify({ schemaVersion: 999, trips: [] }) }),
    )
    render(
      <RepositoryContext value={repository}>
        <RecentlyDeletedProvider>
          <MemoryRouter initialEntries={[{ pathname: '/', state: { storageReset: true } }]}>
            <main>
              <HomePage />
            </main>
          </MemoryRouter>
        </RecentlyDeletedProvider>
      </RepositoryContext>,
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Tus viajes son de una versión más nueva',
    )
    expect(screen.queryByText(strings.storage.reset.done)).not.toBeInTheDocument()
  })

  function rejecting(error: unknown): TripRepository {
    return {
      listTrips: () => Promise.reject(error instanceof Error ? error : new Error('x')),
      getTrip: () => Promise.resolve(undefined),
      saveTrip: () => Promise.resolve(),
      deleteTrip: () => Promise.resolve(),
      setAsideDamagedData: () => Promise.resolve(null),
      importTrips: () => Promise.resolve(),
      lastExportAt: () => Promise.resolve(null),
      recordExport: () => Promise.resolve(),
    }
  }

  it('newer-version data shows its own message without a reset', async () => {
    await renderHome([], rejecting(new RepositoryError('unsupported-version', 'x')))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Tus viajes son de una versión más nueva',
    )
    expect(screen.queryByRole('button', { name: 'Empezar de nuevo…' })).not.toBeInTheDocument()
  })

  it('unreadable storage shows its own message', async () => {
    await renderHome([], rejecting(new RepositoryError('unavailable', 'x')))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El navegador no deja leer tus viajes',
    )
    expect(screen.queryByRole('button', { name: 'Empezar de nuevo…' })).not.toBeInTheDocument()
  })

  it('shows no undo toast when nothing was deleted', async () => {
    await renderHome([lisboa])

    await screen.findByRole('heading', { level: 3, name: 'Lisboa' })
    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()
  })

  describe('room under the toast', () => {
    function Remember() {
      const { remember } = useRecentlyDeleted()
      return (
        <button
          type="button"
          onClick={() => {
            remember(madrid)
          }}
        >
          Recordar Madrid
        </button>
      )
    }

    async function renderWithOffer() {
      const repository = createKeyValueTripRepository(memoryStore())
      await repository.saveTrip(lisboa)
      render(
        <RepositoryContext value={repository}>
          <RecentlyDeletedProvider>
            <Remember />
            <MemoryRouter>
              <HomePage />
            </MemoryRouter>
          </RecentlyDeletedProvider>
        </RepositoryContext>,
      )
      await screen.findByRole('heading', { level: 3, name: 'Lisboa' })
    }

    it('reserves space after the trip list only while an offer exists', async () => {
      await renderWithOffer()
      // The spacer is aria-hidden and has no text, so role and text queries cannot reach it.
      expect(screen.queryByTestId('toast-clearance')).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Recordar Madrid' }))
      const spacer = await screen.findByTestId('toast-clearance')
      expect(spacer).toHaveAttribute('aria-hidden', 'true')

      const lisbon = screen.getByRole('heading', { level: 3, name: 'Lisboa' })
      expect(lisbon.compareDocumentPosition(spacer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      const deshacer = screen.getByRole('button', { name: 'Deshacer' })
      expect(
        deshacer.compareDocumentPosition(lisbon) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
    })
  })
})

describe('backup', () => {
  it('shows the last-backup line and Exportar todo, then updates after exporting', async () => {
    await renderHome([lisboa, roma])

    expect(await screen.findByText('Aún no has hecho ninguna copia')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Exportar todo' }))

    expect(await screen.findByText('Última copia: hoy')).toBeVisible()
    expect(downloadText).toHaveBeenCalledWith(
      'travel-planner-todos-2026-03-12.json',
      expect.any(String),
    )
  })

  it('offers Importar copia beside Exportar todo, and Importar una copia when empty', async () => {
    await renderHome([lisboa])
    expect(await screen.findByRole('button', { name: 'Importar copia' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Exportar todo' })).toBeVisible()
    cleanup()

    await renderHome([])
    expect(await screen.findByRole('button', { name: 'Importar una copia' })).toBeVisible()
  })

  it('offers neither with no trips', async () => {
    await renderHome([])

    await screen.findByRole('heading', { name: strings.home.emptyTitle })
    expect(screen.queryByRole('button', { name: 'Exportar todo' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Última copia|Aún no has hecho/)).not.toBeInTheDocument()
  })
})
