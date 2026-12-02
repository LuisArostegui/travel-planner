import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { App } from '../../app/App'
import {
  createSyncSession,
  createSyncStatusStore,
  serializeBackup,
  type LocalTripImport,
} from '../../persistence'
import { createFakeTripApi } from '../../test/fakeTripApi'
import { memoryStore } from '../../test/memoryStore'
import type { Trip } from '../../domain'
import { createTrip } from '../../domain'
import userEvent from '@testing-library/user-event'
import type { TripRepository } from '../../persistence'
import { lisbonTrip, testDeps } from '../../test/fixtures'
import { dayRegion, repositoryWith, renderAt, expandStop } from '../../test/tripScreen'

const lisbon = lisbonTrip()
const porto: Trip = createTrip({ destination: 'Oporto' }, testDeps('2026-04-01T10:00:00.000Z'))

const fireVisible = () => {
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}
function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  const promise = new Promise<T>((settle) => {
    resolve = settle
  })
  return { promise, resolve }
}

const remoteEdit = (trip: Trip, changes: Partial<Trip>): Trip => ({
  ...trip,
  ...changes,
  updatedAt: '2026-12-01T10:00:00.000Z',
})

describe('refresh on return', () => {
  it('My trips shows a trip added elsewhere when the app becomes visible, without a loading state', async () => {
    const repo = await repositoryWith([lisbon])
    renderAt('/', repo)
    await screen.findByRole('link', { name: /Lisboa/ })
    await repo.saveTrip(porto)
    fireVisible()
    expect(await screen.findByRole('link', { name: /Oporto/ })).toBeVisible()
    expect(screen.queryByText('Cargando tus viajes…')).toBeNull()
  })

  it('My trips refreshes when the connection comes back', async () => {
    const repo = await repositoryWith([lisbon])
    renderAt('/', repo)
    await screen.findByRole('link', { name: /Lisboa/ })
    await repo.saveTrip(porto)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(await screen.findByRole('link', { name: /Oporto/ })).toBeVisible()
  })

  it('the trip page shows a change made elsewhere when it becomes visible', async () => {
    const repo = await repositoryWith([lisbon])
    renderAt(`/trips/${lisbon.id}`, repo)
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    h1.focus()
    await repo.saveTrip(remoteEdit(lisbon, { destination: 'Lisboa remota' }))
    fireVisible()
    expect(await screen.findByRole('heading', { level: 1, name: 'Lisboa remota' })).toBeVisible()
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('an action from the previous render cannot overwrite a remote update during refresh', async () => {
    const real = await repositoryWith([lisbon])
    const snapshot = deferred<Trip>()
    let refreshing = false
    const repo: TripRepository = {
      ...real,
      getTrip: (id) => (refreshing ? snapshot.promise : real.getTrip(id)),
    }
    renderAt(`/trips/${lisbon.id}`, repo)
    const heading = await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    const remove = screen.getByRole('button', { name: 'Borrar nota 1' })

    const updated = remoteEdit(lisbon, { destination: 'Lisboa remota' })
    await real.saveTrip(updated)
    refreshing = true
    fireVisible()
    await act(async () => {
      snapshot.resolve(updated)
      await snapshot.promise
      // The refresh callback has run, while the earlier render still owns the click handler.
      expect(heading).toHaveTextContent('Lisboa')
      expect(heading).not.toHaveTextContent('Lisboa remota')
      fireEvent.click(remove)
    })

    expect(await real.getTrip(lisbon.id)).toEqual(updated)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este viaje ha cambiado en otro dispositivo o pestaña',
    )
  })

  it('the trip page shows the not-found state when the trip was deleted elsewhere', async () => {
    const repo = await repositoryWith([lisbon])
    renderAt(`/trips/${lisbon.id}`, repo)
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    h1.focus()
    await repo.deleteTrip(lisbon.id)
    fireVisible()
    expect(
      await screen.findByRole('heading', { level: 1, name: 'No encontramos este viaje' }),
    ).toHaveFocus()
    expect(screen.getByRole('link', { name: /Volver a Mis viajes/ })).toHaveAttribute('href', '/')
  })

  it('a trip deleted elsewhere stays on screen while a form holds the refresh', async () => {
    const repo = await repositoryWith([lisbon])
    const { user } = renderAt(`/trips/${lisbon.id}`, repo)
    await expandStop(user, 'Oceanário')
    await repo.deleteTrip(lisbon.id)
    fireVisible()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(screen.getByRole('heading', { level: 1, name: 'Lisboa' })).toBeVisible()
  })

  it('a refresh while an activity form is open keeps the loaded version and the save reports stale', async () => {
    const repo = await repositoryWith([lisbon])
    const { user } = renderAt(`/trips/${lisbon.id}`, repo)
    await expandStop(user, 'Oceanário')
    await repo.saveTrip(remoteEdit(lisbon, { destination: 'Lisboa remota' }))
    fireVisible()
    const name = screen.getByRole('textbox', { name: 'Nombre' })
    await user.clear(name)
    await user.type(name, 'Oceanario')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este viaje ha cambiado en otro dispositivo o pestaña',
    )
    expect(screen.getByRole('button', { name: 'Recargar el viaje' })).toBeVisible()
    expect((await repo.getTrip(lisbon.id))?.destination).toBe('Lisboa remota')
  })

  it('a refresh while a note form is open keeps the loaded version and the save reports stale', async () => {
    const repo = await repositoryWith([lisbon])
    const { user } = renderAt(`/trips/${lisbon.id}`, repo)
    await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    await user.click(screen.getByRole('button', { name: 'Editar nota 1' }))
    const save = screen.getByRole('button', { name: 'Guardar nota' })
    save.focus()
    const notes = lisbon.notes.map((note) => ({ ...note, text: 'Nota remota' }))
    await repo.saveTrip(remoteEdit(lisbon, { destination: 'Lisboa remota', notes }))
    fireVisible()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(screen.getByRole('heading', { level: 1, name: 'Lisboa' })).toBeVisible()
    await user.click(save)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este viaje ha cambiado en otro dispositivo o pestaña',
    )
    expect((await repo.getTrip(lisbon.id))?.notes[0]?.text).toBe('Nota remota')
  })

  it('an open contact form holds the refresh even without focus', async () => {
    const repo = await repositoryWith([lisbon])
    const { user } = renderAt(`/trips/${lisbon.id}`, repo)
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    await user.click(screen.getByRole('button', { name: 'Añadir contacto' }))
    h1.focus()
    await repo.saveTrip(remoteEdit(lisbon, { destination: 'Lisboa remota' }))
    fireVisible()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(screen.getByRole('heading', { level: 1, name: 'Lisboa' })).toBeVisible()
  })

  it('Deshacer after a refresh adopted a newer version does not overwrite it', async () => {
    const withStays = lisbonTrip({ stays: true })
    const repo = await repositoryWith([withStays])
    const { user } = renderAt(`/trips/${withStays.id}`, repo)
    const day4 = await dayRegion(4)
    await user.click(within(day4).getByRole('button', { name: /Salida · Hotel Alfama/ }))
    const sheet = screen.getByRole('dialog', { name: 'Hotel Alfama' })
    await user.click(within(sheet).getByRole('button', { name: 'Borrar estancia' }))
    expect(await screen.findByText('Estancia borrada')).toBeVisible()
    const saved = await repo.getTrip(withStays.id)
    if (!saved) throw new Error('trip missing')
    await repo.saveTrip(remoteEdit(saved, { destination: 'Lisboa remota' }))
    fireVisible()
    expect(await screen.findByRole('heading', { level: 1, name: 'Lisboa remota' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido deshacer')
    const stored = await repo.getTrip(withStays.id)
    expect(stored?.destination).toBe('Lisboa remota')
    expect(stored?.stays).toHaveLength(1)
  })

  it('the edit trip form is not refreshed and its save reports stale', async () => {
    const repo = await repositoryWith([lisbon])
    const { user } = renderAt(`/trips/${lisbon.id}/edit`, repo)
    const destination = await screen.findByRole('textbox', { name: 'Destino' })
    await repo.saveTrip(remoteEdit(lisbon, { destination: 'Lisboa remota' }))
    fireVisible()
    await user.clear(destination)
    await user.type(destination, 'Oporto')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este viaje ha cambiado en otro dispositivo o pestaña',
    )
    expect((await repo.getTrip(lisbon.id))?.destination).toBe('Lisboa remota')
  })

  function localImportFor(repo: TripRepository, trip: Trip): LocalTripImport {
    return {
      review: () => Promise.resolve({ pending: [trip], existing: [], retry: false }),
      run: async () => {
        await repo.saveTrip(trip)
        return { status: 'done', written: [trip] }
      },
    }
  }
  function renderHome(repo: TripRepository, localImport: LocalTripImport) {
    window.history.pushState({}, '', '/')
    render(<App repository={repo} sync={{ status: createSyncStatusStore(), localImport }} />)
  }
  function fileInput(container: HTMLElement): HTMLInputElement {
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')
    if (!input) throw new Error('no file input')
    return input
  }
  const statusTexts = () => screen.getAllByRole('status').map((el) => el.textContent)

  it('My trips shows the local import notice and announces the import', async () => {
    const repo = await repositoryWith([lisbon])
    renderHome(repo, localImportFor(repo, porto))
    expect(
      await screen.findByRole('heading', { name: '1 viaje guardado solo en este dispositivo' }),
    ).toBeVisible()
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Añadir a mi cuenta' }))
    expect(await screen.findByRole('link', { name: /Oporto/ })).toBeVisible()
    await waitFor(() => {
      expect(statusTexts()).toContain('1 viaje añadido a tu cuenta')
    })
  })

  it('the reload after a local import keeps the list on screen while it is pending', async () => {
    const real = await repositoryWith([lisbon])
    let release: () => void = () => {}
    let defer = false
    const repo: TripRepository = {
      ...real,
      listTrips: async () => {
        const waits = defer
        const trips = await real.listTrips()
        if (waits) await new Promise<void>((resolve) => (release = resolve))
        return trips
      },
    }
    renderHome(repo, localImportFor(real, porto))
    await screen.findByRole('link', { name: /Lisboa/ })
    defer = true
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Añadir a mi cuenta' }))
    await waitFor(() => {
      expect(statusTexts()).toContain('1 viaje añadido a tu cuenta')
    })
    // The reload is still pending: the old list stays and no loading message replaces it.
    expect(screen.getByRole('link', { name: /Lisboa/ })).toBeVisible()
    expect(screen.queryByText('Cargando tus viajes…')).toBeNull()
    act(() => {
      release()
    })
    expect(await screen.findByRole('link', { name: /Oporto/ })).toBeVisible()
  })

  it('a refresh that brings the first trip keeps the import dialog opened from the empty state', async () => {
    const repo = await repositoryWith([])
    const { user } = renderAt('/', repo)
    await screen.findByRole('button', { name: 'Importar una copia' })
    const backed = createTrip({ destination: 'Sevilla' }, testDeps('2026-05-01T10:00:00.000Z'))
    const file = new File([serializeBackup([backed])], 'copia.json', { type: 'application/json' })
    await user.upload(fileInput(document.body), file)
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(/1 viaje/)
    await repo.saveTrip(porto)
    fireVisible()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(screen.getByRole('dialog')).toBe(dialog)
    expect(dialog).toHaveTextContent(/1 viaje/)
    // Closing the dialog releases the page, which then shows the trip the refresh brought.
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByRole('link', { name: /Oporto/ })).toBeVisible()
    expect(screen.getByRole('heading', { level: 1, name: 'Mis viajes' })).toHaveFocus()
  })

  it('keeps the open file picker connected when refresh changes the home layout', async () => {
    const repo = await repositoryWith([])
    const { user } = renderAt('/', repo)
    const opener = await screen.findByRole('button', { name: 'Importar una copia' })
    const input = fileInput(document.body)
    await user.click(opener)

    await repo.saveTrip(porto)
    fireVisible()
    await screen.findByRole('link', { name: /Oporto/ })

    const file = new File([serializeBackup([lisbon])], 'copia.json', {
      type: 'application/json',
    })
    await user.upload(input, file)
    expect(await screen.findByRole('dialog')).toBeVisible()
  })

  it('keeps reading an empty-state backup when refresh brings in the first trip', async () => {
    const repo = await repositoryWith([])
    const { user } = renderAt('/', repo)
    await screen.findByRole('button', { name: 'Importar una copia' })
    const backup = serializeBackup([lisbon])
    const content = deferred<string>()
    const file = new File([backup], 'copia.json', { type: 'application/json' })
    file.text = () => content.promise
    await user.upload(fileInput(document.body), file)

    await repo.saveTrip(porto)
    // Let the refreshed list settle while the file is still being read.
    await act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
      return Promise.resolve()
    })
    await act(async () => {
      content.resolve(backup)
      await content.promise
    })

    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Importar' }))
    expect(await screen.findByRole('link', { name: /Lisboa/ })).toBeVisible()
    expect(screen.getByRole('link', { name: /Oporto/ })).toBeVisible()
    expect(statusTexts()).toContain('1 viaje importado')
  })

  it('shows a rejected backup when refresh removes the last trip during file reading', async () => {
    const repo = await repositoryWith([lisbon])
    const { user } = renderAt('/', repo)
    await screen.findByRole('button', { name: 'Importar copia' })
    const content = deferred<string>()
    const file = new File(['invalid'], 'copia.json', { type: 'application/json' })
    file.text = () => content.promise
    await user.upload(fileInput(document.body), file)

    await repo.deleteTrip(lisbon.id)
    // Let the refreshed list settle while the file is still being read.
    await act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
      return Promise.resolve()
    })
    await act(async () => {
      content.resolve('invalid')
      await content.promise
    })

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Este archivo no es una copia de Travel Planner.')
    expect(alert).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Importar una copia' })).toBeVisible()
  })

  it('a local import is announced even after a backup import', async () => {
    const repo = await repositoryWith([lisbon])
    const backed = createTrip({ destination: 'Sevilla' }, testDeps('2026-05-01T10:00:00.000Z'))
    const user = userEvent.setup()
    const { container } = render(
      <App
        repository={repo}
        sync={{ status: createSyncStatusStore(), localImport: localImportFor(repo, porto) }}
      />,
    )
    await screen.findByRole('link', { name: /Lisboa/ })
    const file = new File([serializeBackup([backed])], 'copia.json', { type: 'application/json' })
    await user.upload(fileInput(container), file)
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Importar' }))
    await waitFor(() => {
      expect(statusTexts().some((t) => /importad/i.test(t))).toBe(true)
    })

    await user.click(await screen.findByRole('button', { name: 'Añadir a mi cuenta' }))
    await waitFor(() => {
      expect(statusTexts()).toContain('1 viaje añadido a tu cuenta')
    })
    expect(statusTexts().some((t) => /importad/i.test(t))).toBe(false)
  })

  it('a refresh while a delete confirmation is open keeps the version shown', async () => {
    const repo = await repositoryWith([lisbon])
    const { user } = renderAt(`/trips/${lisbon.id}`, repo)
    await expandStop(user, 'Tranvía 28')
    await user.click(screen.getByRole('button', { name: 'Borrar actividad…' }))
    await screen.findByRole('dialog')
    await repo.saveTrip(remoteEdit(lisbon, { destination: 'Lisboa remota' }))
    fireVisible()
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(screen.getByRole('heading', { level: 1, name: 'Lisboa' })).toBeVisible()
  })

  it('a late refresh does not replace a version written meanwhile', async () => {
    const real = await repositoryWith([lisbon])
    let release: () => void = () => {}
    let hold = false
    const repo: TripRepository = {
      ...real,
      getTrip: async (id) => {
        const waits = hold
        const snapshot = await real.getTrip(id)
        if (waits) await new Promise<void>((resolve) => (release = resolve))
        return snapshot
      },
    }
    const { user } = renderAt(`/trips/${lisbon.id}`, repo)
    await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    hold = true
    fireVisible()
    hold = false
    const region = await dayRegion(1)
    await user.click(within(region).getByRole('button', { name: 'Añadir actividad' }))
    await user.type(screen.getByRole('textbox', { name: 'Nombre' }), 'Paseo')
    await user.click(within(region).getByRole('button', { name: 'Añadir' }))
    await screen.findByText('Paseo')
    await user.click(within(region).getByRole('button', { name: 'Cerrar' }))
    // Nothing is being edited now, so only the write counter can reject the old snapshot.
    act(() => {
      release()
    })
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(screen.getByText('Paseo')).toBeVisible()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Lisboa')
  })
})

describe('connection states on My trips', () => {
  function renderSynced(api: ReturnType<typeof createFakeTripApi>) {
    const { repository, status } = createSyncSession({ fetch: api.fetch, store: memoryStore() })
    window.history.pushState({}, '', '/')
    render(<App repository={repository} sync={{ status, localImport: null }} />)
  }

  it('an expired session with no cached copy explains it and links to sign in again', async () => {
    const api = createFakeTripApi()
    api.expireSession(true)
    renderSynced(api)
    expect(await screen.findByRole('alert')).toHaveTextContent('Tu sesión ha caducado')
    expect(await screen.findByRole('link', { name: 'Iniciar sesión de nuevo' })).toHaveAttribute(
      'href',
      '/sign-in',
    )
  })

  it('offline with no cached copy says it needs a connection', async () => {
    const api = createFakeTripApi()
    api.setOffline(true)
    renderSynced(api)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Necesitas conexión para ver tus viajes',
    )
    expect(screen.queryByRole('link', { name: 'Iniciar sesión de nuevo' })).toBeNull()
  })

  it('the session notice goes away once the session works again', async () => {
    const api = createFakeTripApi()
    renderSynced(api)
    await screen.findByRole('heading', { level: 1 })
    api.expireSession(true)
    fireVisible()
    expect(await screen.findByRole('link', { name: 'Iniciar sesión de nuevo' })).toBeVisible()
    api.expireSession(false)
    fireVisible()
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Iniciar sesión de nuevo' })).toBeNull()
    })
  })
})

describe('refresh while reading the cached copy', () => {
  it('an offline refresh does not replace the trip on screen with an older cached copy', async () => {
    const api = createFakeTripApi()
    const store = memoryStore()
    const device = createSyncSession({ fetch: api.fetch, store })
    await device.repository.saveTrip(lisbon)
    await device.repository.listTrips()
    const olderCache = store.entries.get('travel-planner:cache:acct-a')
    if (olderCache === undefined) throw new Error('no cache')
    // Another device saves a newer version, which this device then loads from the server.
    const other = createSyncSession({ fetch: api.fetch, store: memoryStore() })
    await other.repository.saveTrip(remoteEdit(lisbon, { destination: 'Lisboa remota' }), {
      expectedUpdatedAt: lisbon.updatedAt,
    })
    window.history.pushState({}, '', `/trips/${lisbon.id}`)
    render(
      <App repository={device.repository} sync={{ status: device.status, localImport: null }} />,
    )
    expect(await screen.findByRole('heading', { level: 1, name: 'Lisboa remota' })).toBeVisible()

    // The cache still holds the older copy (its update was lost) and the connection drops.
    store.entries.set('travel-planner:cache:acct-a', olderCache)
    api.setOffline(true)
    fireVisible()
    await waitFor(() => {
      expect(device.status.get().cachedAt).not.toBeNull()
    })
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Lisboa remota')
  })
})

describe('a save refused for an outdated app', () => {
  it('a save refused for an outdated app explains it and keeps the form', async () => {
    const api = createFakeTripApi()
    const { repository, status } = createSyncSession({ fetch: api.fetch, store: memoryStore() })
    await repository.saveTrip(lisbon)
    window.history.pushState({}, '', `/trips/${lisbon.id}`)
    render(<App repository={repository} sync={{ status, localImport: null }} />)
    const user = userEvent.setup()
    await expandStop(user, 'Oceanário')
    const name = screen.getByRole('textbox', { name: 'Nombre' })
    await user.clear(name)
    await user.type(name, 'Castelo')
    api.failNext(426)
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Esta versión de Travel Planner ya no puede guardar en tu cuenta. No hemos guardado nada',
    )
    expect(screen.getByRole('textbox', { name: 'Nombre' })).toHaveValue('Castelo')
    const saved = await repository.getTrip(lisbon.id)
    expect(saved?.activities.some((a) => a.title === 'Castelo')).toBe(false)
  })
})
