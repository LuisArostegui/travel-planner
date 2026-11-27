import { renderToString } from 'react-dom/server'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RepositoryContext } from '../../app/repositoryContext'
import { createTrip, tripSchema, type Trip } from '../../domain'
import { RepositoryError, type TripRepository } from '../../persistence'
import { testDeps } from '../../test/fixtures'
import { RecentlyDeletedProvider, UndoToast } from './recentlyDeleted'
import { RecentlyDeletedContext, useRecentlyDeleted } from './recentlyDeletedContext'

// Fake setTimeout hangs Testing Library's async helpers, so this file only uses fireEvent and act.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
})

afterEach(() => {
  vi.useRealTimers()
})

const deps = testDeps()
const lisboa = createTrip({ destination: 'Lisboa' }, deps)
const oporto = createTrip({ destination: 'Oporto' }, deps)

function memoryRepository(overrides: Partial<TripRepository> = {}) {
  const stored = new Map<string, Trip>()
  const repository: TripRepository = {
    listTrips: () => Promise.resolve([...stored.values()]),
    getTrip: (id) => Promise.resolve(stored.get(id)),
    saveTrip: (trip) => {
      stored.set(trip.id, trip)
      return Promise.resolve()
    },
    deleteTrip: (id) => {
      stored.delete(id)
      return Promise.resolve()
    },
    setAsideDamagedData: () => Promise.resolve(null),
    importTrips: () => Promise.resolve(),
    lastExportAt: () => Promise.resolve(null),
    recordExport: () => Promise.resolve(),
    ...overrides,
  }
  return { repository, stored }
}

function gate() {
  let release = () => {}
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

function Remember() {
  const { remember } = useRecentlyDeleted()
  return (
    <>
      <button
        type="button"
        onClick={() => {
          remember(lisboa)
        }}
      >
        Recordar Lisboa
      </button>
      <button
        type="button"
        onClick={() => {
          remember(oporto)
        }}
      >
        Recordar Oporto
      </button>
      <button
        type="button"
        onClick={() => {
          remember(lisboa, { timeLimit: false })
        }}
      >
        Recordar Lisboa sin límite
      </button>
    </>
  )
}

function renderToast(repository: TripRepository) {
  const onRestored = vi.fn()
  const view = render(
    <RepositoryContext value={repository}>
      <RecentlyDeletedProvider>
        <Remember />
        <UndoToast onRestored={onRestored} />
      </RecentlyDeletedProvider>
    </RepositoryContext>,
  )
  return { ...view, onRestored }
}

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}

function focusButton(name: string) {
  act(() => {
    screen.getByRole('button', { name }).focus()
  })
}

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

const deshacer = () => screen.queryByRole('button', { name: 'Deshacer' })

describe('undo toast', () => {
  it('offers Deshacer with the trip name without taking focus', () => {
    renderToast(memoryRepository().repository)
    focusButton('Recordar Lisboa')
    click('Recordar Lisboa')

    expect(screen.getByRole('status')).toHaveTextContent('Has borrado «Lisboa».')
    expect(screen.getByRole('button', { name: 'Deshacer' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Recordar Lisboa' })).toHaveFocus()
  })

  it('the offer expires exactly 10 seconds after the deletion', () => {
    renderToast(memoryRepository().repository)
    click('Recordar Lisboa')

    advance(9_999)
    expect(deshacer()).toBeInTheDocument()
    advance(1)
    expect(deshacer()).not.toBeInTheDocument()
    expect(screen.queryByText('Has borrado «Lisboa».')).not.toBeInTheDocument()
  })

  it('the countdown pauses while focus is inside the toast and resumes with the remaining time', () => {
    renderToast(memoryRepository().repository)
    click('Recordar Lisboa')
    advance(4_000)

    focusButton('Deshacer')
    advance(60_000)
    expect(deshacer()).toBeInTheDocument()

    focusButton('Recordar Lisboa')
    advance(5_999)
    expect(deshacer()).toBeInTheDocument()
    advance(1)
    expect(deshacer()).not.toBeInTheDocument()
  })

  it('the countdown pauses while the pointer is over the toast, until both pointer and focus have left', () => {
    renderToast(memoryRepository().repository)
    click('Recordar Lisboa')
    advance(3_000)

    const toast = screen.getByRole('status')
    fireEvent.pointerEnter(toast)
    focusButton('Deshacer')
    fireEvent.pointerLeave(toast)
    advance(20_000)
    expect(deshacer()).toBeInTheDocument()

    focusButton('Recordar Lisboa')
    advance(6_999)
    expect(deshacer()).toBeInTheDocument()
    advance(1)
    expect(deshacer()).not.toBeInTheDocument()
  })

  it('a new deletion replaces the previous offer and restarts the window', () => {
    renderToast(memoryRepository().repository)
    click('Recordar Lisboa')
    advance(6_000)
    click('Recordar Oporto')

    expect(screen.getByRole('status')).toHaveTextContent('Has borrado «Oporto».')
    expect(screen.queryByText(/Lisboa\./)).not.toBeInTheDocument()
    advance(9_999)
    expect(deshacer()).toBeInTheDocument()
    advance(1)
    expect(deshacer()).not.toBeInTheDocument()
  })

  it('Deshacer writes the trip back exactly as it was', async () => {
    const { repository, stored } = memoryRepository()
    const saveTrip = vi.spyOn(repository, 'saveTrip')
    const { onRestored } = renderToast(repository)
    click('Recordar Lisboa')

    await act(async () => {
      click('Deshacer')
      await Promise.resolve()
    })

    expect(saveTrip).toHaveBeenCalledTimes(1)
    expect(saveTrip.mock.calls[0]?.[0]).toStrictEqual(lisboa)
    expect(stored.get(lisboa.id)).toStrictEqual(lisboa)
    expect(onRestored).toHaveBeenCalledWith(lisboa)
    expect(deshacer()).not.toBeInTheDocument()
  })

  it('while restoring: Deshaciendo…, a second click writes nothing more and the window does not expire', async () => {
    const write = gate()
    const { repository } = memoryRepository()
    const saveTrip = vi.fn(() => write.promise)
    const { onRestored } = renderToast({ ...repository, saveTrip })
    click('Recordar Lisboa')

    await act(async () => {
      click('Deshacer')
      await Promise.resolve()
    })
    const busy = screen.getByRole('button', { name: 'Deshaciendo…' })
    expect(busy).toHaveAttribute('aria-disabled', 'true')
    await act(async () => {
      fireEvent.click(busy)
      await Promise.resolve()
    })
    expect(saveTrip).toHaveBeenCalledTimes(1)
    advance(20_000)
    expect(screen.getByRole('button', { name: 'Deshaciendo…' })).toBeInTheDocument()

    await act(async () => {
      write.release()
      await write.promise
    })
    expect(onRestored).toHaveBeenCalledTimes(1)
  })

  describe('after a failed restore', () => {
    function failingOnce() {
      const { repository, stored } = memoryRepository()
      let fail = true
      const saveTrip = vi.fn((trip: Trip) => {
        if (fail) return Promise.reject(new RepositoryError('invalid-trip', 'rejected'))
        stored.set(trip.id, trip)
        return Promise.resolve()
      })
      return {
        repository: { ...repository, saveTrip },
        stored,
        allow: () => {
          fail = false
        },
      }
    }

    async function failRestore(repository: TripRepository) {
      const view = renderToast(repository)
      focusButton('Recordar Lisboa')
      click('Recordar Lisboa')
      focusButton('Deshacer')
      await act(async () => {
        click('Deshacer')
        await Promise.resolve()
      })
      return view
    }

    it('Cerrar is disabled and ignored while a retry runs', async () => {
      const write = gate()
      const { repository } = memoryRepository()
      const saveTrip = vi
        .fn<TripRepository['saveTrip']>()
        .mockRejectedValueOnce(new RepositoryError('write-failed', 'quota'))
        .mockImplementation(() => write.promise)
      await failRestore({ ...repository, saveTrip })

      await act(async () => {
        click('Volver a intentarlo')
        await Promise.resolve()
      })
      const close = screen.getByRole('button', { name: 'Cerrar' })
      expect(close).toHaveAttribute('aria-disabled', 'true')
      fireEvent.click(close)
      expect(screen.getByRole('alert')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Deshaciendo…' })).toBeInTheDocument()

      await act(async () => {
        write.release()
        await write.promise
      })
    })

    it('turns the toast into an alert with no countdown, and Volver a intentarlo can succeed', async () => {
      const { repository, allow } = failingOnce()
      const { onRestored } = await failRestore(repository)

      const alert = screen.getByRole('alert')
      expect(alert).toHaveTextContent('No se ha podido restaurar «Lisboa».')
      expect(alert).toHaveTextContent(
        'Comprueba que el navegador permite guardar datos y vuelve a intentarlo.',
      )
      expect(onRestored).not.toHaveBeenCalled()
      advance(60_000)
      expect(screen.getByRole('alert')).toBeInTheDocument()

      allow()
      await act(async () => {
        click('Volver a intentarlo')
        await Promise.resolve()
      })
      expect(onRestored).toHaveBeenCalledWith(lisboa)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('puts focus on Volver a intentarlo', async () => {
      await failRestore(failingOnce().repository)

      expect(screen.getByRole('button', { name: 'Volver a intentarlo' })).toHaveFocus()
    })

    it('keeps the alert and the stopped countdown when the toast is remounted', async () => {
      const { repository } = failingOnce()
      const onRestored = vi.fn()
      function Harness({ showToast }: { showToast: boolean }) {
        return (
          <RepositoryContext value={repository}>
            <RecentlyDeletedProvider>
              <Remember />
              {showToast && <UndoToast onRestored={onRestored} />}
            </RecentlyDeletedProvider>
          </RepositoryContext>
        )
      }
      const { rerender } = render(<Harness showToast />)
      click('Recordar Lisboa')
      await act(async () => {
        click('Deshacer')
        await Promise.resolve()
      })
      rerender(<Harness showToast={false} />)
      rerender(<Harness showToast />)

      expect(screen.getByRole('alert')).toHaveTextContent('No se ha podido restaurar «Lisboa».')
      expect(screen.getByRole('button', { name: 'Volver a intentarlo' })).toBeVisible()
      expect(deshacer()).not.toBeInTheDocument()
      expect(vi.getTimerCount()).toBe(0)
    })

    it('remembering the same trip after a dismissed failure shows the normal toast', async () => {
      await failRestore(failingOnce().repository)

      click('Cerrar')
      click('Recordar Lisboa')

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('Has borrado «Lisboa».')
      expect(deshacer()).toBeInTheDocument()
      expect(vi.getTimerCount()).toBe(1)
    })

    it('Cerrar drops the trip', async () => {
      await failRestore(failingOnce().repository)

      click('Cerrar')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByText(/Has borrado/)).not.toBeInTheDocument()

      click('Recordar Oporto')
      expect(screen.getByRole('status')).toHaveTextContent('Has borrado «Oporto».')
    })
  })

  it('mounts the status region empty, then announces the message one commit later', () => {
    const value = {
      status: 'offer' as const,
      trip: lisboa,
      error: null,
      noTimeLimit: false,
      remember: vi.fn(),
      restore: vi.fn(),
      dismiss: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
    }
    const tree = (
      <RecentlyDeletedContext value={value}>
        <UndoToast onRestored={vi.fn()} />
      </RecentlyDeletedContext>
    )
    // A server render commits once and runs no effects: the first commit of a fresh mount.
    const first = new DOMParser().parseFromString(renderToString(tree), 'text/html')
    const region = first.querySelector('[role="status"]')
    expect(region).not.toBeNull()
    expect(region?.textContent).toBe('')

    render(tree)
    expect(screen.getByRole('status')).toHaveTextContent('Has borrado «Lisboa».')
  })

  it('the offer expires even if the toast unmounts while the countdown is paused', () => {
    const { repository } = memoryRepository()
    function Harness({ showToast }: { showToast: boolean }) {
      return (
        <RepositoryContext value={repository}>
          <RecentlyDeletedProvider>
            <Remember />
            {showToast && <UndoToast onRestored={vi.fn()} />}
            <Probe />
          </RecentlyDeletedProvider>
        </RepositoryContext>
      )
    }
    function Probe() {
      const { trip } = useRecentlyDeleted()
      return <output>{trip ? 'guardado' : 'vacio'}</output>
    }
    const { rerender } = render(<Harness showToast />)
    click('Recordar Lisboa')
    focusButton('Deshacer')
    rerender(<Harness showToast={false} />)
    advance(10_000)
    expect(screen.getByText('vacio')).toBeInTheDocument()
  })

  it('a restore still in flight for one trip is not reused for the next deletion', async () => {
    const write = gate()
    const { repository } = memoryRepository()
    const saveTrip = vi.fn((trip: Trip) =>
      trip.id === lisboa.id ? write.promise : Promise.resolve(),
    )
    renderToast({ ...repository, saveTrip })
    click('Recordar Lisboa')
    await act(async () => {
      click('Deshacer')
      await Promise.resolve()
    })
    click('Recordar Oporto')
    await act(async () => {
      click('Deshacer')
      await Promise.resolve()
    })

    expect(saveTrip).toHaveBeenCalledTimes(2)
    expect(saveTrip.mock.calls[1]?.[0]).toStrictEqual(oporto)
  })

  describe('restore guard', () => {
    it('Deshacer restores with a guard that the id is free', async () => {
      const { repository } = memoryRepository()
      const saveTrip = vi.spyOn(repository, 'saveTrip')
      renderToast(repository)
      click('Recordar Lisboa')

      await act(async () => {
        click('Deshacer')
        await Promise.resolve()
      })

      expect(saveTrip).toHaveBeenCalledWith(lisboa, { expectedUpdatedAt: null })
    })

    function existsRepository(stored: Trip) {
      const { repository, stored: map } = memoryRepository({
        saveTrip: () =>
          Promise.reject(new RepositoryError('conflict', 'taken', { reason: 'exists' })),
      })
      map.set(stored.id, stored)
      return { repository, map }
    }

    async function restoreOnce() {
      await act(async () => {
        click('Deshacer')
        await Promise.resolve()
        await Promise.resolve()
        await Promise.resolve()
      })
    }

    it('a restore that finds the identical trip already stored counts as restored', async () => {
      const copy = tripSchema.parse(JSON.parse(JSON.stringify(lisboa)))
      const { repository } = existsRepository(copy)
      const { onRestored } = renderToast(repository)
      click('Recordar Lisboa')

      await restoreOnce()

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(deshacer()).not.toBeInTheDocument()
      expect(onRestored).toHaveBeenCalledWith(lisboa)
    })

    it('a restore that finds a different trip with that id fails and leaves it untouched', async () => {
      const { repository, map } = existsRepository({ ...lisboa, name: 'Otra' })
      renderToast(repository)
      click('Recordar Lisboa')

      await restoreOnce()

      const alert = screen.getByRole('alert')
      expect(alert).toHaveTextContent('No se ha podido restaurar «Lisboa».')
      expect(alert).toHaveTextContent(
        'Comprueba que el navegador permite guardar datos y vuelve a intentarlo.',
      )
      expect(map.get(lisboa.id)?.name).toBe('Otra')
    })

    it('a failed restore names a full storage', async () => {
      const { repository } = memoryRepository({
        saveTrip: () =>
          Promise.reject(new RepositoryError('write-failed', 'full', { reason: 'quota' })),
      })
      renderToast(repository)
      click('Recordar Lisboa')

      await restoreOnce()

      expect(screen.getByRole('alert')).toHaveTextContent(
        'El almacenamiento de este navegador está lleno. Libera espacio en este navegador y vuelve a intentarlo.',
      )
    })

    it('a restore rejected as unreadable data does not send the user to Mis viajes', async () => {
      const { repository } = memoryRepository({
        saveTrip: () => Promise.reject(new RepositoryError('corrupt-data', 'bad')),
      })
      renderToast(repository)
      click('Recordar Lisboa')

      await restoreOnce()

      const alert = screen.getByRole('alert')
      expect(alert).toHaveTextContent(
        'Recupéralos con el aviso de Mis viajes y vuelve a intentarlo.',
      )
      expect(alert).toHaveTextContent('No recargues la página: perderías el viaje borrado.')
      expect(alert).not.toHaveTextContent('Ve a Mis viajes')
    })

    it('a restore blocked by newer-version data says it cannot be restored here', async () => {
      const { repository } = memoryRepository({
        saveTrip: () => Promise.reject(new RepositoryError('unsupported-version', 'newer')),
      })
      renderToast(repository)
      click('Recordar Lisboa')

      await restoreOnce()

      const alert = screen.getByRole('alert')
      expect(alert).toHaveTextContent('no podemos restaurar este viaje aquí')
      expect(alert).toHaveTextContent('Recarga la página para usar la última versión.')
      expect(alert).not.toHaveTextContent('No recargues')
    })

    it('a restore whose exists-check read fails shows that cause', async () => {
      const { repository } = memoryRepository({
        saveTrip: () =>
          Promise.reject(new RepositoryError('conflict', 'taken', { reason: 'exists' })),
        getTrip: () => Promise.reject(new RepositoryError('corrupt-data', 'bad')),
      })
      renderToast(repository)
      click('Recordar Lisboa')

      await restoreOnce()

      const alert = screen.getByRole('alert')
      expect(alert).toHaveTextContent('Los datos guardados no se pueden leer')
      expect(alert).toHaveTextContent('No recargues la página: perderías el viaje borrado.')
    })

    it('a settled stale restore does not clear the newer one in flight', async () => {
      const lisboaGate = gate()
      const oportoGate = gate()
      const { repository } = memoryRepository()
      const saveTrip = vi.fn((trip: Trip) =>
        trip.id === lisboa.id ? lisboaGate.promise : oportoGate.promise,
      )
      const results: Promise<Trip>[] = []
      function RestoreNow() {
        const { restore } = useRecentlyDeleted()
        return (
          <button
            type="button"
            onClick={() => {
              const attempt = restore()
              attempt.catch(() => {})
              results.push(attempt)
            }}
          >
            Restaurar ahora
          </button>
        )
      }
      render(
        <RepositoryContext value={{ ...repository, saveTrip }}>
          <RecentlyDeletedProvider>
            <Remember />
            <RestoreNow />
          </RecentlyDeletedProvider>
        </RepositoryContext>,
      )
      click('Recordar Lisboa')
      click('Restaurar ahora')
      click('Recordar Oporto')
      click('Restaurar ahora')
      await act(async () => {
        lisboaGate.release()
        await lisboaGate.promise
        await Promise.resolve()
      })
      click('Restaurar ahora')

      expect(saveTrip).toHaveBeenCalledTimes(2)
      expect(results[2]).toBe(results[1])

      await act(async () => {
        oportoGate.release()
        await oportoGate.promise
      })
    })
  })

  it('unmounting clears the countdown', () => {
    const { unmount } = renderToast(memoryRepository().repository)
    click('Recordar Lisboa')
    expect(vi.getTimerCount()).toBe(1)

    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  describe('without a time limit', () => {
    it('keeps the offer for as long as it stays open, with a Cerrar button', () => {
      renderToast(memoryRepository().repository)
      click('Recordar Lisboa sin límite')

      advance(60_000)
      expect(deshacer()).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('Has borrado «Lisboa».')
      expect(vi.getTimerCount()).toBe(0)
      expect(screen.getByRole('button', { name: 'Cerrar' })).toBeVisible()
    })

    it('Cerrar dismisses the offer for good', () => {
      renderToast(memoryRepository().repository)
      click('Recordar Lisboa sin límite')

      click('Cerrar')

      expect(deshacer()).not.toBeInTheDocument()
      expect(screen.queryByText('Has borrado «Lisboa».')).not.toBeInTheDocument()
    })

    it('focus and pointer leaving the toast never start a countdown', () => {
      renderToast(memoryRepository().repository)
      click('Recordar Lisboa sin límite')
      focusButton('Deshacer')
      focusButton('Recordar Lisboa')

      advance(60_000)
      expect(deshacer()).toBeInTheDocument()
    })

    it('a no-limit offer is not dropped by the countdown of an earlier deletion', () => {
      renderToast(memoryRepository().repository)
      click('Recordar Lisboa')
      advance(5_000)
      click('Recordar Lisboa sin límite')

      advance(60_000)
      expect(deshacer()).toBeInTheDocument()
    })

    it('Cerrar leaves the offer gone and focus on the Mis viajes heading', () => {
      render(
        <RepositoryContext value={memoryRepository().repository}>
          <RecentlyDeletedProvider>
            <main>
              <h1 tabIndex={-1}>Mis viajes</h1>
              <Remember />
              <UndoToast onRestored={vi.fn()} />
            </main>
          </RecentlyDeletedProvider>
        </RepositoryContext>,
      )
      click('Recordar Lisboa sin límite')

      click('Cerrar')

      expect(deshacer()).not.toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1, name: 'Mis viajes' })).toHaveFocus()
    })

    it('Cerrar is disabled and ignored while restoring, and stays focusable', async () => {
      const write = gate()
      const { repository } = memoryRepository()
      renderToast({ ...repository, saveTrip: () => write.promise })
      click('Recordar Lisboa sin límite')

      await act(async () => {
        click('Deshacer')
        await Promise.resolve()
      })
      const close = screen.getByRole('button', { name: 'Cerrar' })
      expect(close).toHaveAttribute('aria-disabled', 'true')
      act(() => {
        close.focus()
      })
      expect(close).toHaveFocus()
      fireEvent.click(close)
      expect(screen.getByRole('button', { name: 'Deshaciendo…' })).toBeInTheDocument()

      await act(async () => {
        write.release()
        await write.promise
      })
    })

    it('the default offer has no Cerrar button and still expires at 10 seconds', () => {
      renderToast(memoryRepository().repository)
      click('Recordar Lisboa')

      expect(screen.queryByRole('button', { name: 'Cerrar' })).not.toBeInTheDocument()
      advance(10_000)
      expect(deshacer()).not.toBeInTheDocument()
    })
  })

  describe('with a very long name', () => {
    const long = 'A'.repeat(3000)
    const longTrip = createTrip({ destination: long }, deps)
    function RememberLong() {
      const { remember } = useRecentlyDeleted()
      return (
        <button
          type="button"
          onClick={() => {
            remember(longTrip)
          }}
        >
          Recordar largo
        </button>
      )
    }
    function renderLong(repository: TripRepository) {
      render(
        <RepositoryContext value={repository}>
          <RecentlyDeletedProvider>
            <RememberLong />
            <UndoToast onRestored={vi.fn()} />
          </RecentlyDeletedProvider>
        </RepositoryContext>,
      )
    }

    it('clamps the message, keeps the full text and keeps Deshacer reachable', () => {
      renderLong(memoryRepository().repository)
      click('Recordar largo')

      const message = screen.getByText(`Has borrado «${long}».`)
      expect(message).toHaveClass('line-clamp-2', 'min-w-0', 'wrap-anywhere')
      expect(message).toHaveAttribute('title', `Has borrado «${long}».`)
      expect(screen.getByRole('button', { name: 'Deshacer' })).toHaveClass('shrink-0')
    })

    it('clamps the restore error title and keeps its buttons reachable', async () => {
      const { repository } = memoryRepository({
        saveTrip: () => Promise.reject(new RepositoryError('write-failed', 'quota')),
      })
      renderLong(repository)
      click('Recordar largo')
      await act(async () => {
        click('Deshacer')
        await Promise.resolve()
      })

      const title = screen.getByText(`No se ha podido restaurar «${long}».`)
      expect(title).toHaveClass('line-clamp-2', 'wrap-anywhere')
      expect(title).toHaveAttribute('title', `No se ha podido restaurar «${long}».`)
      expect(screen.getByRole('button', { name: 'Volver a intentarlo' })).toHaveClass('shrink-0')
      expect(screen.getByRole('button', { name: 'Cerrar' })).toHaveClass('shrink-0')
    })
  })
})
