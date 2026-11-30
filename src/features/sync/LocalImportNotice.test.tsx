import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RepositoryContext } from '../../app/repositoryContext'
import { SyncContext } from '../../app/syncContext'
import { createTrip, type Trip } from '../../domain'
import {
  DEFAULT_STORAGE_KEY,
  createSyncSession,
  serializeStoredData,
  type LocalTripImport,
  type SyncSession,
} from '../../persistence'
import { strings } from '../../shared/strings'
import { createFakeTripApi } from '../../test/fakeTripApi'
import { testDeps } from '../../test/fixtures'
import { memoryStore } from '../../test/memoryStore'
import { LocalImportNotice } from './LocalImportNotice'

const heading2 = '2 viajes guardados solo en este dispositivo'
const add = { name: 'Añadir a mi cuenta' }

describe('LocalImportNotice', () => {
  let fakeApi: ReturnType<typeof createFakeTripApi>
  let store: ReturnType<typeof memoryStore>
  let session: SyncSession
  let lisbon: Trip
  let porto: Trip
  const onImported = vi.fn()

  function seedLegacy(trips: Trip[]) {
    store.setItem(DEFAULT_STORAGE_KEY, serializeStoredData({ schemaVersion: 2, trips }))
  }

  function renderNotice() {
    render(
      <RepositoryContext value={session.repository}>
        <SyncContext value={{ status: session.status, localImport: session.localImport }}>
          <LocalImportNotice onImported={onImported} />
        </SyncContext>
      </RepositoryContext>,
    )
  }

  beforeEach(() => {
    onImported.mockReset()
    fakeApi = createFakeTripApi({ accountId: 'acct-a' })
    store = memoryStore()
    const deps = testDeps()
    lisbon = createTrip({ destination: 'Lisboa' }, deps)
    porto = createTrip({ destination: 'Oporto' }, deps)
    seedLegacy([lisbon, porto])
    session = createSyncSession({ fetch: fakeApi.fetch, store })
  })

  const newer = (trip: Trip): Trip => ({ ...trip, updatedAt: '2030-01-01T00:00:00.000Z' })

  it('offers local trips and adds them on request', async () => {
    const user = userEvent.setup()
    renderNotice()
    expect(await screen.findByRole('heading', { name: heading2 })).toBeVisible()
    await user.click(screen.getByRole('button', add))
    await waitFor(() => {
      expect(onImported).toHaveBeenCalledWith([lisbon, porto])
    })
    expect(screen.queryByRole('heading', { name: /solo en este dispositivo/ })).toBeNull()
  })

  it('keeps the notice with the error and retries without duplicates', async () => {
    const user = userEvent.setup()
    // The fake's one-shot fault hits the first request, so aim it at the import POST.
    let armed = true
    session = createSyncSession({
      fetch: (input, init) => {
        const method = input instanceof Request ? input.method : (init?.method ?? 'GET')
        if (method === 'POST' && armed) {
          armed = false
          fakeApi.loseNextResponse()
        }
        return fakeApi.fetch(input, init)
      },
      store,
    })
    renderNotice()
    await user.click(await screen.findByRole('button', add))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sin conexión no se pueden guardar cambios.',
    )
    expect(screen.getByRole('heading', { name: heading2 })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Volver a intentarlo' }))
    await waitFor(() => {
      expect(onImported).toHaveBeenCalled()
    })
    expect((await session.repository.listTrips()).length).toBe(2)
  })

  it('asks copy or replace for a conflicting id and follows the choice', async () => {
    const user = userEvent.setup()
    await session.repository.saveTrip(newer(lisbon))
    renderNotice()
    expect(
      await screen.findByRole('heading', { name: '2 viajes guardados solo en este dispositivo' }),
    ).toBeVisible()
    await user.click(screen.getByRole('button', add))
    const dialog = await screen.findByRole('dialog', add)
    await user.click(within(dialog).getByRole('radio', { name: 'Reemplazar el actual' }))
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      'Se perderán los datos actuales de «Lisboa» en tu cuenta.',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Añadir' }))
    await waitFor(() => {
      expect(onImported).toHaveBeenCalled()
    })
    const trips = await session.repository.listTrips()
    expect(trips).toHaveLength(2)
    expect(trips.map((t) => t.destination).sort()).toEqual(['Lisboa', 'Oporto'])
  })

  it('shows the changed message when the account moved on and offers the choices again', async () => {
    const user = userEvent.setup()
    await session.repository.saveTrip(newer(lisbon))
    const first = await session.localImport.review()
    // The account changes between the review and the write: the import answers with a replan.
    const run = vi
      .fn<LocalTripImport['run']>()
      .mockResolvedValueOnce({ status: 'replan', review: first })
      .mockImplementation((choices, copyName) => session.localImport.run(choices, copyName))
    render(
      <RepositoryContext value={session.repository}>
        <SyncContext
          value={{
            status: session.status,
            localImport: { review: () => session.localImport.review(), run },
          }}
        >
          <LocalImportNotice onImported={onImported} />
        </SyncContext>
      </RepositoryContext>,
    )
    await user.click(await screen.findByRole('button', add))
    const dialog = await screen.findByRole('dialog', add)
    await user.click(within(dialog).getByRole('button', { name: 'Añadir' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(strings.sync.import.changed)
    expect(within(dialog).getByRole('radio', { name: 'Reemplazar el actual' })).toBeVisible()
    await user.click(within(dialog).getByRole('button', { name: 'Añadir' }))
    await waitFor(() => {
      expect(onImported).toHaveBeenCalled()
    })
  })

  it('renders nothing when every local trip is already in the account', async () => {
    await session.repository.saveTrip(lisbon)
    await session.repository.saveTrip(porto)
    const { container } = render(
      <SyncContext value={{ status: session.status, localImport: session.localImport }}>
        <LocalImportNotice onImported={onImported} />
      </SyncContext>,
    )
    await waitFor(() => {
      expect(fakeApi.requests.length).toBeGreaterThan(0)
    })
    expect(container).toBeEmptyDOMElement()
  })
})
