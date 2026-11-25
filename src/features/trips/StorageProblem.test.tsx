import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { describe, expect, it } from 'vitest'
import { RepositoryContext } from '../../app/repositoryContext'
import {
  createKeyValueTripRepository,
  DEFAULT_STORAGE_KEY,
  RepositoryError,
  type KeyValueStore,
  type TripRepository,
} from '../../persistence'
import { strings } from '../../shared/strings'
import { memoryStore } from '../../test/memoryStore'
import { StorageProblem } from './StorageProblem'

function Probe() {
  const location = useLocation()
  return (
    <p data-testid="probe">
      {location.pathname} {JSON.stringify(location.state)}
    </p>
  )
}

function CurrentPath() {
  return <p data-testid="path">{useLocation().pathname}</p>
}

async function failure(repository: TripRepository): Promise<unknown> {
  try {
    await repository.listTrips()
  } catch (error) {
    return error
  }
  throw new Error('expected a failure')
}

async function setup(
  raw: string | undefined,
  options: {
    error?: unknown
    wrap?: (repository: TripRepository) => TripRepository
    storeOverride?: (store: KeyValueStore) => KeyValueStore
  } = {},
) {
  const store = memoryStore(raw === undefined ? {} : { [DEFAULT_STORAGE_KEY]: raw })
  const repository = createKeyValueTripRepository(options.storeOverride?.(store) ?? store)
  const error = 'error' in options ? options.error : await failure(repository)
  const wrapped = options.wrap?.(repository) ?? repository
  const user = userEvent.setup()
  render(
    <RepositoryContext value={wrapped}>
      <MemoryRouter initialEntries={['/x']}>
        <Routes>
          <Route
            path="/x"
            element={
              <StorageProblem
                error={error}
                fallbackTitle="No se ha podido cargar el viaje"
                fallbackBody={strings.loadError.body}
              />
            }
          />
          <Route path="/" element={<Probe />} />
        </Routes>
        <CurrentPath />
      </MemoryRouter>
    </RepositoryContext>,
  )
  return { user, store }
}

const trigger = () => screen.getByRole('button', { name: 'Empezar de nuevo…' })

describe('StorageProblem', () => {
  it('corrupt data: explains, offers Empezar de nuevo… and changes nothing', async () => {
    const { store } = await setup('{not json')
    const alert = screen.getByRole('alert')
    expect(within(alert).getByText('No podemos leer tus viajes guardados')).toBeInTheDocument()
    expect(within(alert).getByText(/están dañados/)).toBeInTheDocument()
    expect(within(alert).getByRole('button', { name: 'Empezar de nuevo…' })).toBeInTheDocument()
    expect(store.entries.get(DEFAULT_STORAGE_KEY)).toBe('{not json')
  })

  it('newer version shows its copy with no reset', async () => {
    await setup(undefined, { error: new RepositoryError('unsupported-version', 'x') })
    expect(screen.getByText('Tus viajes son de una versión más nueva')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Empezar de nuevo…' })).toBeNull()
  })

  it('unavailable storage shows its copy with no reset', async () => {
    await setup(undefined, { error: new RepositoryError('unavailable', 'x') })
    expect(screen.getByText('El navegador no deja leer tus viajes')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Empezar de nuevo…' })).toBeNull()
  })

  it("an unknown error shows the screen's fallback", async () => {
    await setup(undefined, { error: new Error('boom') })
    expect(screen.getByText('No se ha podido cargar el viaje')).toBeInTheDocument()
    expect(screen.getByText(strings.loadError.body)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Empezar de nuevo…' })).toBeNull()
  })

  it('the reset dialog explains, focuses Cancelar, and Cancelar or Escape change nothing and return focus', async () => {
    const { user, store } = await setup('{not json')
    await user.click(trigger())
    const dialog = screen.getByRole('dialog', { name: '¿Empezar de nuevo?' })
    expect(within(dialog).getByText(/sin borrarlos/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus()

    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(trigger()).toHaveFocus()

    await user.click(trigger())
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(trigger()).toHaveFocus()
    expect([...store.entries.keys()]).toEqual([DEFAULT_STORAGE_KEY])
    expect(store.entries.get(DEFAULT_STORAGE_KEY)).toBe('{not json')
  })

  it('Empezar de nuevo sets the data aside and goes to My trips with the reset flag', async () => {
    const { user, store } = await setup('{not json')
    await user.click(trigger())
    await user.click(screen.getByRole('button', { name: 'Empezar de nuevo' }))
    await waitFor(() => {
      expect(screen.getByTestId('probe')).toHaveTextContent('/ {"storageReset":true}')
    })
    const keys = [...store.entries.keys()].filter((k) => k.includes(':damaged-'))
    expect(keys).toHaveLength(1)
    expect(keys[0]).toMatch(/^travel-planner:data:damaged-.*-[0-9a-f]{8}$/)
    expect(store.entries.get(keys[0] ?? '')).toBe('{not json')
    expect(store.entries.get(DEFAULT_STORAGE_KEY)).toBe('{not json')
  })

  it('while busy: Apartando los datos…, a second click and Escape do nothing', async () => {
    let release: () => void = () => undefined
    let calls = 0
    const { user } = await setup('{not json', {
      wrap: (repository) => ({
        ...repository,
        listTrips: () => repository.listTrips(),
        getTrip: (id) => repository.getTrip(id),
        saveTrip: (trip, options) => repository.saveTrip(trip, options),
        deleteTrip: (id, options) => repository.deleteTrip(id, options),
        setAsideDamagedData: async () => {
          calls += 1
          await new Promise<void>((resolve) => {
            release = resolve
          })
          return repository.setAsideDamagedData()
        },
      }),
    })
    await user.click(trigger())
    const confirm = screen.getByRole('button', { name: 'Empezar de nuevo' })
    await user.click(confirm)
    expect(await screen.findByRole('button', { name: 'Apartando los datos…' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Apartando los datos…')
    await user.click(screen.getByRole('button', { name: 'Apartando los datos…' }))
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: '¿Empezar de nuevo?' })).toBeInTheDocument()
    expect(calls).toBe(1)
    release()
    await waitFor(() => {
      expect(screen.getByTestId('probe')).toBeInTheDocument()
    })
  })

  it('a failed reset keeps the dialog open with the cause and changes nothing', async () => {
    const { user, store } = await setup('{not json', {
      storeOverride: (store) => ({
        ...store,
        setItem: () => {
          throw new DOMException('full', 'QuotaExceededError')
        },
      }),
    })
    await user.click(trigger())
    await user.click(screen.getByRole('button', { name: 'Empezar de nuevo' }))
    const panel = await within(screen.getByRole('dialog')).findByRole('alert')
    expect(panel).toHaveTextContent('No se han podido apartar los datos')
    expect(panel).toHaveTextContent(
      'No hemos cambiado nada. El almacenamiento de este navegador está lleno.',
    )
    expect(screen.getByRole('dialog', { name: '¿Empezar de nuevo?' })).toBeInTheDocument()
    expect(screen.getByTestId('path')).toHaveTextContent('/x')
    expect(store.entries.get(DEFAULT_STORAGE_KEY)).toBe('{not json')
  })
})
