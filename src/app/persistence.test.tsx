import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { lisbonTrip } from '../test/fixtures'
import { memoryStore } from '../test/memoryStore'
import {
  createKeyValueTripRepository,
  CURRENT_SCHEMA_VERSION,
  DEFAULT_STORAGE_KEY,
} from '../persistence'
import { strings } from '../shared/strings'
import { App } from './App'

type Store = ReturnType<typeof memoryStore>

const CORRUPT = '{"schemaVersion":1,"trips":[{'
const NEWER = `{"schemaVersion":${String(CURRENT_SCHEMA_VERSION + 1)},"trips":[]}`

/** A stored document at the current version, holding the given trips. */
function document1(...trips: unknown[]) {
  return JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION, trips })
}

/** Mounts the real App at `path` over `store`; unmounting and mounting again is a reload. */
function mountApp(store: Store, path: string) {
  window.history.pushState({}, '', path)
  const user = userEvent.setup()
  const view = render(<App repository={createKeyValueTripRepository(store)} />)
  return { user, ...view }
}

function currentPath() {
  return window.location.pathname
}

async function createTrip(user: ReturnType<typeof userEvent.setup>, destination: string) {
  await user.type(screen.getByRole('textbox', { name: 'Destino' }), destination)
  for (const [label, value] of [
    ['Ida', '2026-03-12'],
    ['Vuelta', '2026-03-16'],
  ] as const) {
    const input = screen.getByLabelText(label)
    await user.click(input)
    await user.clear(input)
    await user.type(input, value)
  }
  await user.click(screen.getByRole('button', { name: 'Crear viaje' }))
  await screen.findByRole('heading', { level: 1, name: destination })
}

describe('reload keeps the data', () => {
  it('a created trip is there after a reload', async () => {
    const store = memoryStore()
    const first = mountApp(store, '/trips/new')
    await createTrip(first.user, 'Lisboa')
    first.unmount()

    mountApp(store, '/')

    const link = await screen.findByRole('link', { name: /Lisboa/ })
    expect(link).toHaveTextContent('12–16 de marzo de 2026')
  })

  it('an edit survives a reload', async () => {
    const trip = lisbonTrip()
    const store = memoryStore({ [DEFAULT_STORAGE_KEY]: document1(trip) })
    const first = mountApp(store, `/trips/${trip.id}/edit`)
    const destination = await screen.findByRole('textbox', { name: 'Destino' })
    await first.user.clear(destination)
    await first.user.type(destination, 'Oporto')
    await first.user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await screen.findByRole('heading', { level: 1, name: 'Oporto' })
    first.unmount()

    mountApp(store, `/trips/${trip.id}`)

    expect(await screen.findByRole('heading', { level: 1, name: 'Oporto' })).toBeVisible()
  })

  it('a deleted trip stays gone after a reload', async () => {
    const trip = lisbonTrip()
    const store = memoryStore({ [DEFAULT_STORAGE_KEY]: document1(trip) })
    const first = mountApp(store, `/trips/${trip.id}/edit`)
    await first.user.click(await screen.findByRole('button', { name: strings.editTrip.deleteOpen }))
    const dialog = screen.getByRole('dialog', { name: '¿Borrar «Lisboa»?' })
    await first.user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))
    await screen.findByText('Has borrado «Lisboa».')
    first.unmount()

    const second = mountApp(store, '/')
    expect(await screen.findByText(strings.home.emptyTitle)).toBeVisible()
    second.unmount()

    mountApp(store, `/trips/${trip.id}`)
    expect(await screen.findByText(strings.trip.notFoundTitle)).toBeVisible()
  })

  it('an undone deletion is back, identical, after a reload', async () => {
    const trip = lisbonTrip()
    const store = memoryStore({ [DEFAULT_STORAGE_KEY]: document1(trip) })
    const before = JSON.parse(store.entries.get(DEFAULT_STORAGE_KEY) ?? 'null') as unknown
    const first = mountApp(store, `/trips/${trip.id}/edit`)
    await first.user.click(await screen.findByRole('button', { name: strings.editTrip.deleteOpen }))
    const dialog = screen.getByRole('dialog', { name: '¿Borrar «Lisboa»?' })
    await first.user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))
    await first.user.click(await screen.findByRole('button', { name: strings.undoDelete.undo }))
    await screen.findByText(strings.undoDelete.restored('Lisboa'))
    first.unmount()

    mountApp(store, '/')

    expect(await screen.findByRole('link', { name: /Lisboa/ })).toBeVisible()
    expect(JSON.parse(store.entries.get(DEFAULT_STORAGE_KEY) ?? 'null')).toEqual(before)
  })

  it('a failed undo on damaged storage can be recovered and retried without reloading', async () => {
    const trip = lisbonTrip()
    const store = memoryStore({ [DEFAULT_STORAGE_KEY]: document1(trip) })
    const { user } = mountApp(store, `/trips/${trip.id}/edit`)
    await user.click(await screen.findByRole('button', { name: strings.editTrip.deleteOpen }))
    const dialog = screen.getByRole('dialog', { name: '¿Borrar «Lisboa»?' })
    await user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))
    await screen.findByText('Has borrado «Lisboa».')

    store.entries.set(DEFAULT_STORAGE_KEY, CORRUPT)
    await user.click(screen.getByRole('button', { name: strings.undoDelete.undo }))

    await waitFor(() => {
      expect(
        screen.getAllByRole('alert').some((alert) => alert.textContent.includes('No recargues')),
      ).toBe(true)
    })
    expect(await screen.findByText(strings.storage.problems.corruptData.title)).toBeVisible()
    expect(screen.getByRole('button', { name: strings.undoDelete.retry })).toBeVisible()

    await user.click(screen.getByRole('button', { name: strings.storage.reset.open }))
    const reset = await screen.findByRole('dialog')
    await user.click(within(reset).getByRole('button', { name: strings.storage.reset.confirm }))
    await user.click(await screen.findByRole('button', { name: strings.undoDelete.retry }))

    expect(await screen.findByRole('link', { name: /Lisboa/ })).toBeVisible()
    expect(JSON.parse(store.entries.get(DEFAULT_STORAGE_KEY) ?? 'null')).toMatchObject({
      trips: [{ id: trip.id }],
    })
  })

  it('Deshacer is gone after a reload', async () => {
    const trip = lisbonTrip()
    const store = memoryStore({ [DEFAULT_STORAGE_KEY]: document1(trip) })
    const first = mountApp(store, `/trips/${trip.id}/edit`)
    await first.user.click(await screen.findByRole('button', { name: strings.editTrip.deleteOpen }))
    const dialog = screen.getByRole('dialog', { name: '¿Borrar «Lisboa»?' })
    await first.user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))
    await screen.findByRole('button', { name: strings.undoDelete.undo })
    first.unmount()

    mountApp(store, '/')

    expect(await screen.findByText(strings.home.emptyTitle)).toBeVisible()
    expect(screen.queryByRole('button', { name: strings.undoDelete.undo })).not.toBeInTheDocument()
  })
})

describe('the six storage states', () => {
  it('empty: no saved data shows the first-trip invitation', async () => {
    mountApp(memoryStore(), '/')

    expect(await screen.findByText('Tu primera ruta empieza aquí')).toBeVisible()
  })

  it('valid: saved trips are listed', async () => {
    const lisbon = lisbonTrip()
    const porto = { ...lisbonTrip(), id: crypto.randomUUID(), destination: 'Oporto' }
    mountApp(memoryStore({ [DEFAULT_STORAGE_KEY]: document1(lisbon, porto) }), '/')

    expect(await screen.findByRole('link', { name: /Lisboa/ })).toBeVisible()
    expect(screen.getByRole('link', { name: /Oporto/ })).toBeVisible()
  })

  it('corrupt: every screen explains it and nothing is changed by visiting them', async () => {
    const id = lisbonTrip().id
    const store = memoryStore({ [DEFAULT_STORAGE_KEY]: CORRUPT })
    for (const path of ['/', `/trips/${id}`, `/trips/${id}/edit`]) {
      const view = mountApp(store, path)
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent(strings.storage.problems.corruptData.title)
      view.unmount()
    }

    expect(store.entries.get(DEFAULT_STORAGE_KEY)).toBe(CORRUPT)
    expect([...store.entries.keys()]).toEqual([DEFAULT_STORAGE_KEY])
  })

  it('newer version: says the data comes from a newer version', async () => {
    const store = memoryStore({ [DEFAULT_STORAGE_KEY]: NEWER })
    mountApp(store, '/')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      strings.storage.problems.unsupportedVersion.title,
    )
    expect(store.entries.get(DEFAULT_STORAGE_KEY)).toBe(NEWER)
  })

  it('blocked read: says the browser does not let the app read', async () => {
    const store = memoryStore()
    store.getItem = () => {
      throw new DOMException('denied', 'SecurityError')
    }
    mountApp(store, '/')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      strings.storage.problems.unavailable.title,
    )
  })

  it('full on write: the new trip form keeps its data and says storage is full', async () => {
    const store = memoryStore()
    store.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
    const { user } = mountApp(store, '/trips/new')

    await user.type(screen.getByRole('textbox', { name: 'Destino' }), 'Lisboa{Enter}')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(strings.storage.writeFailure.full)
    expect(screen.getByRole('textbox', { name: 'Destino' })).toHaveValue('Lisboa')
    expect(store.entries.size).toBe(0)
    expect(currentPath()).toBe('/trips/new')
  })
})

describe('reset from a trip page', () => {
  it('sets the damaged data aside, lands on an empty Mis viajes and survives a reload', async () => {
    const id = lisbonTrip().id
    const store = memoryStore({ [DEFAULT_STORAGE_KEY]: CORRUPT })
    const first = mountApp(store, `/trips/${id}`)

    await first.user.click(await screen.findByRole('button', { name: strings.storage.reset.open }))
    const dialog = screen.getByRole('dialog', { name: strings.storage.reset.title })
    await first.user.click(
      within(dialog).getByRole('button', { name: strings.storage.reset.confirm }),
    )

    expect(await screen.findByText(strings.home.emptyTitle)).toBeVisible()
    expect(currentPath()).toBe('/')
    const statuses = await screen.findAllByRole('status')
    expect(statuses.map((el) => el.textContent)).toContain(strings.storage.reset.done)
    first.unmount()

    mountApp(store, '/')
    expect(await screen.findByText(strings.home.emptyTitle)).toBeVisible()
    const damaged = [...store.entries].filter(([key]) =>
      key.startsWith(`${DEFAULT_STORAGE_KEY}:damaged-`),
    )
    expect(damaged).toHaveLength(1)
    expect(damaged[0]?.[1]).toBe(CORRUPT)
    expect(store.entries.get(DEFAULT_STORAGE_KEY)).toBe(CORRUPT)
  })
})

describe('reset from Mis viajes itself', () => {
  it('reloads the list when the reset lands on the same path', async () => {
    const store = memoryStore({ [DEFAULT_STORAGE_KEY]: CORRUPT })
    const { user } = mountApp(store, '/')

    await user.click(await screen.findByRole('button', { name: strings.storage.reset.open }))
    const dialog = screen.getByRole('dialog', { name: strings.storage.reset.title })
    await user.click(within(dialog).getByRole('button', { name: strings.storage.reset.confirm }))

    expect(await screen.findByText(strings.home.emptyTitle)).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('two tabs over one store', () => {
  it('a save from a stale tab is refused and the other tab keeps its name', async () => {
    const trip = lisbonTrip()
    const store = memoryStore({ [DEFAULT_STORAGE_KEY]: document1(trip) })
    const a = mountApp(store, `/trips/${trip.id}/edit`)
    const tabA = within(a.container)
    const nameA = await tabA.findByRole('textbox', { name: 'Destino' })

    const b = mountApp(store, `/trips/${trip.id}/edit`)
    const tabB = within(b.container)
    const nameB = await tabB.findByRole('textbox', { name: 'Destino' })
    await b.user.clear(nameB)
    await b.user.type(nameB, 'Oporto')
    await b.user.click(tabB.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => {
      expect(store.entries.get(DEFAULT_STORAGE_KEY)).toContain('Oporto')
    })

    await a.user.clear(nameA)
    await a.user.type(nameA, 'Sevilla')
    await a.user.click(tabA.getByRole('button', { name: 'Guardar cambios' }))

    expect(await tabA.findByRole('alert')).toHaveTextContent(strings.editTrip.staleTitle)
    const saved = JSON.parse(store.entries.get(DEFAULT_STORAGE_KEY) ?? '{}') as {
      trips: { id: string; destination: string }[]
    }
    expect(saved.trips.find((t) => t.id === trip.id)?.destination).toBe('Oporto')
  })
})
