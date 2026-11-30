import { act, render, screen, waitFor, within } from '@testing-library/react'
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
          <main>
            <h1 tabIndex={-1}>Mis viajes</h1>
            <LocalImportNotice onImported={onImported} />
          </main>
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
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('hands focus to the page heading after a dialog import too', async () => {
    const user = userEvent.setup()
    await session.repository.saveTrip(newer(lisbon))
    renderNotice()
    await user.click(await screen.findByRole('button', add))
    const dialog = await screen.findByRole('dialog', add)
    await user.click(within(dialog).getByRole('button', { name: 'Añadir' }))
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
    })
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
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No se han podido añadir los viajes')
    expect(alert).toHaveTextContent('Sin conexión no se pueden guardar cambios.')
    expect(screen.getByRole('heading', { name: heading2 })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Volver a intentarlo' }))
    await waitFor(() => {
      expect(onImported).toHaveBeenCalled()
    })
    expect((await session.repository.listTrips()).length).toBe(2)
  })

  it('shows the title alone for an unexpected failure and keeps the button', async () => {
    const user = userEvent.setup()
    const review = await session.localImport.review()
    render(
      <RepositoryContext value={session.repository}>
        <SyncContext
          value={{
            status: session.status,
            localImport: {
              review: () => Promise.resolve(review),
              run: () => Promise.reject(new Error('boom')),
            },
          }}
        >
          <main>
            <h1 tabIndex={-1}>Mis viajes</h1>
            <LocalImportNotice onImported={onImported} />
          </main>
        </SyncContext>
      </RepositoryContext>,
    )
    await user.click(await screen.findByRole('button', add))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^No se han podido añadir los viajes$/,
    )
    expect(screen.getByRole('button', add)).toBeEnabled()
    expect(onImported).not.toHaveBeenCalled()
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

  it('shows the changed message and refreshes the choices from the new review', async () => {
    const user = userEvent.setup()
    // Lisboa conflicts at first; the account then drops Lisboa and gains Oporto.
    await session.repository.saveTrip(newer(lisbon))
    const first = await session.localImport.review()
    const second = {
      pending: [lisbon, porto],
      existing: [newer(porto)],
      retry: false,
    }
    const sent: Record<string, string>[] = []
    const run = vi
      .fn<LocalTripImport['run']>()
      .mockResolvedValueOnce({ status: 'replan', review: second })
      .mockImplementation((choices, copyName) => {
        sent.push({ ...choices })
        return session.localImport.run(choices, copyName)
      })
    render(
      <RepositoryContext value={session.repository}>
        <SyncContext
          value={{
            status: session.status,
            localImport: { review: () => Promise.resolve(first), run },
          }}
        >
          <main>
            <h1 tabIndex={-1}>Mis viajes</h1>
            <LocalImportNotice onImported={onImported} />
          </main>
        </SyncContext>
      </RepositoryContext>,
    )
    await user.click(await screen.findByRole('button', add))
    const dialog = await screen.findByRole('dialog', add)
    // A pick for Lisboa, which will stop conflicting.
    await user.click(within(dialog).getByRole('radio', { name: 'Reemplazar el actual' }))
    await user.click(within(dialog).getByRole('button', { name: 'Añadir' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(strings.sync.import.changed)
    const groups = within(dialog).getAllByRole('group')
    expect(groups).toHaveLength(1)
    expect(groups[0]).toHaveAccessibleName(/Oporto/)
    await user.click(within(dialog).getByRole('button', { name: 'Añadir' }))
    await waitFor(() => {
      expect(onImported).toHaveBeenCalled()
    })
    expect(sent).toEqual([{}])
  })

  it('replace is refused when the other device edited the trip while the dialog was open', async () => {
    const user = userEvent.setup()
    await session.repository.saveTrip(newer(lisbon))
    renderNotice()
    await user.click(await screen.findByRole('button', add))
    const dialog = await screen.findByRole('dialog', add)
    await user.click(within(dialog).getByRole('radio', { name: 'Reemplazar el actual' }))
    const theirs = { ...newer(lisbon), updatedAt: '2031-01-01T00:00:00.000Z', name: 'Otro' }
    await session.repository.saveTrip(theirs, { expectedUpdatedAt: newer(lisbon).updatedAt })
    await user.click(within(dialog).getByRole('button', { name: 'Añadir' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(strings.sync.import.changed)
    expect(onImported).not.toHaveBeenCalled()
    expect(await session.repository.getTrip(lisbon.id)).toMatchObject({ name: 'Otro' })
  })

  describe('a failed import from the choices dialog', () => {
    const accountLisbon = (): Trip => ({ ...newer(lisbon), destination: 'Lisboa cuenta' })

    /** A session whose next import POST fails as `fault` says. */
    function failingImportSession(fault: () => void) {
      let armed = true
      return createSyncSession({
        fetch: (input, init) => {
          const method = input instanceof Request ? input.method : (init?.method ?? 'GET')
          if (method === 'POST' && armed) {
            armed = false
            fault()
          }
          return fakeApi.fetch(input, init)
        },
        store,
      })
    }

    async function chooseAndFail(user: ReturnType<typeof userEvent.setup>, choice: string) {
      await user.click(await screen.findByRole('button', add))
      const dialog = await screen.findByRole('dialog', add)
      await user.click(within(dialog).getByRole('radio', { name: choice }))
      await user.click(within(dialog).getByRole('button', { name: 'Añadir' }))
    }

    it('closes the choices, says the retry resends them and retries the saved replace', async () => {
      const user = userEvent.setup()
      await session.repository.saveTrip(accountLisbon())
      session = failingImportSession(() => {
        fakeApi.failNext(500)
      })
      renderNotice()
      await chooseAndFail(user, 'Reemplazar el actual')

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('No se han podido añadir los viajes')
      expect(alert).toHaveTextContent(strings.sync.writeFailure.server)
      expect(alert).toHaveTextContent(strings.sync.import.retrySameChoices)
      // The choices can no longer change: no dialog and no radio to switch to a copy.
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(screen.queryByRole('radio')).toBeNull()
      const retry = screen.getByRole('button', { name: 'Volver a intentarlo' })
      expect(retry).toHaveFocus()

      await user.click(retry)
      await waitFor(() => {
        expect(onImported).toHaveBeenCalled()
      })
      expect(screen.queryByRole('dialog')).toBeNull()
      const trips = await session.repository.listTrips()
      expect(trips.map((t) => t.destination).sort()).toEqual(['Lisboa', 'Oporto'])
    })

    it('retries a saved copy as a copy', async () => {
      const user = userEvent.setup()
      await session.repository.saveTrip(accountLisbon())
      session = failingImportSession(() => {
        fakeApi.failNext(500)
      })
      renderNotice()
      await chooseAndFail(user, 'Importar como copia')
      expect(await screen.findByRole('alert')).toHaveTextContent(
        strings.sync.import.retrySameChoices,
      )
      await user.click(screen.getByRole('button', { name: 'Volver a intentarlo' }))
      await waitFor(() => {
        expect(onImported).toHaveBeenCalled()
      })
      const trips = await session.repository.listTrips()
      expect(trips.map((t) => t.destination).sort()).toEqual(['Lisboa', 'Lisboa cuenta', 'Oporto'])
    })

    it('decides from a fresh review before reopening anything after a failure', async () => {
      const user = userEvent.setup()
      await session.repository.saveTrip(accountLisbon())
      // The import fails, and so does every read after it, so the review cannot refresh either.
      let readsDown = false
      let armed = true
      session = createSyncSession({
        fetch: (input, init) => {
          const method = input instanceof Request ? input.method : (init?.method ?? 'GET')
          if (method === 'POST' && armed) {
            armed = false
            readsDown = true
            fakeApi.failNext(500)
          } else if (method === 'GET' && readsDown) {
            return Promise.resolve(new Response(null, { status: 500 }))
          }
          return fakeApi.fetch(input, init)
        },
        store,
      })
      renderNotice()
      await chooseAndFail(user, 'Reemplazar el actual')
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'No se han podido añadir los viajes',
      )
      expect(screen.queryByRole('dialog')).toBeNull()

      // Reads still fail: the button cannot know the saved plan, so it opens no choices.
      await user.click(screen.getByRole('button', add))
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'No se han podido añadir los viajes',
      )
      expect(screen.queryByRole('dialog')).toBeNull()

      readsDown = false
      await user.click(screen.getByRole('button', add))
      await waitFor(() => {
        expect(onImported).toHaveBeenCalled()
      })
      expect(screen.queryByRole('dialog')).toBeNull()
      const trips = await session.repository.listTrips()
      expect(trips.map((t) => t.destination).sort()).toEqual(['Lisboa', 'Oporto'])
    })
  })

  it('appears once the connection comes back after a failed first review', async () => {
    fakeApi.setOffline(true)
    renderNotice()
    await waitFor(() => {
      expect(fakeApi.requests.length).toBeGreaterThan(0)
    })
    expect(screen.queryByRole('heading', { name: heading2 })).toBeNull()
    fakeApi.setOffline(false)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(await screen.findByRole('heading', { name: heading2 })).toBeVisible()
    expect(screen.getByRole('button', add)).toBeVisible()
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
