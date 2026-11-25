import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../app/AppRoutes'
import { RepositoryContext } from '../../app/repositoryContext'
import { createTrip, type Trip } from '../../domain'
import {
  createKeyValueTripRepository,
  RepositoryError,
  type TripRepository,
} from '../../persistence'
import { lisbonTrip, testDeps } from '../../test/fixtures'
import { memoryStore } from '../../test/memoryStore'
import { RecentlyDeletedProvider } from './recentlyDeleted'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 10, 0))
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    value: vi.fn(),
    configurable: true,
    writable: true,
  })
})

afterEach(() => {
  vi.useRealTimers()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
})

const trip = lisbonTrip()

async function repositoryWith(trips: Trip[]): Promise<TripRepository> {
  const repository = createKeyValueTripRepository(memoryStore())
  for (const t of trips) await repository.saveTrip(t)
  return repository
}

function renderAt(path: string, repository: TripRepository) {
  const view = render(
    <RepositoryContext value={repository}>
      <RecentlyDeletedProvider>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </RecentlyDeletedProvider>
    </RepositoryContext>,
  )
  return { user: userEvent.setup(), ...view }
}

const day = (n: number) => screen.findByRole('region', { name: new RegExp(`^Día ${String(n)}`) })

async function openFirstOfDay2(user: ReturnType<typeof userEvent.setup>) {
  const region = await day(2)
  await user.click(within(region).getByRole('button', { name: 'Añadir la primera actividad' }))
  return region
}

async function storedActivities(repository: TripRepository, title: string) {
  const stored = await repository.getTrip(trip.id)
  return stored?.activities.filter((a) => a.title === title) ?? []
}

describe('Quick-add activity', () => {
  it('adds an activity with Enter and keeps the field ready', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const region = await openFirstOfDay2(user)

    await user.type(within(region).getByRole('textbox', { name: 'Nombre' }), 'Belém')
    await user.type(within(region).getByLabelText('Hora (opcional)'), '10:00')
    await user.keyboard('{Enter}')

    expect(await within(region).findByRole('heading', { name: 'Belém' })).toBeVisible()
    expect(within(region).getByText('10:00')).toBeVisible()
    const name = within(region).getByRole('textbox', { name: 'Nombre' })
    expect(name).toHaveValue('')
    expect(name).toHaveFocus()
    expect(
      screen.getAllByRole('status').some((el) => el.textContent === 'Actividad añadida al día 2'),
    ).toBe(true)
    const [stored] = await storedActivities(repository, 'Belém')
    expect(stored?.date).toBe('2026-03-13')
  })

  it('keeps the default order', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const region = await day(1)

    await user.click(within(region).getByRole('button', { name: 'Añadir actividad' }))
    await user.type(within(region).getByRole('textbox', { name: 'Nombre' }), 'Fado{Enter}')
    await within(region).findByRole('heading', { name: 'Fado' })
    await user.type(within(region).getByRole('textbox', { name: 'Nombre' }), 'Desayuno')
    await user.type(within(region).getByLabelText('Hora (opcional)'), '08:00{Enter}')
    await within(region).findByRole('heading', { name: 'Desayuno' })

    expect(
      within(region)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(['Desayuno', 'Castillo de San Jorge', 'Tranvía 28', 'Fado'])
  })

  it('persists across a reload', async () => {
    const repository = await repositoryWith([trip])
    const { user, unmount } = renderAt(`/trips/${trip.id}`, repository)
    const region = await openFirstOfDay2(user)
    await user.type(within(region).getByRole('textbox', { name: 'Nombre' }), 'Belém{Enter}')
    await within(region).findByRole('heading', { name: 'Belém' })

    unmount()
    renderAt(`/trips/${trip.id}`, repository)

    expect(await screen.findByRole('heading', { name: 'Belém' })).toBeVisible()
  })

  it('writes once on a double Enter', async () => {
    const real = await repositoryWith([trip])
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const saveTrip = vi.fn(async (...args: Parameters<TripRepository['saveTrip']>) => {
      await held
      return real.saveTrip(...args)
    })
    const { user } = renderAt(`/trips/${trip.id}`, { ...real, saveTrip })
    const region = await openFirstOfDay2(user)

    await user.type(within(region).getByRole('textbox', { name: 'Nombre' }), 'Belém')
    await user.keyboard('{Enter}{Enter}')
    expect(saveTrip).toHaveBeenCalledTimes(1)
    release()
    await within(region).findByRole('heading', { name: 'Belém' })

    expect(saveTrip).toHaveBeenCalledTimes(1)
    expect(await storedActivities(real, 'Belém')).toHaveLength(1)
  })

  it('stores two adds in a row without a false conflict', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const region = await openFirstOfDay2(user)

    await user.type(within(region).getByRole('textbox', { name: 'Nombre' }), 'Belém{Enter}')
    await within(region).findByRole('heading', { name: 'Belém' })
    await user.type(within(region).getByRole('textbox', { name: 'Nombre' }), 'Alfama{Enter}')
    await within(region).findByRole('heading', { name: 'Alfama' })

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(await storedActivities(repository, 'Belém')).toHaveLength(1)
    expect(await storedActivities(repository, 'Alfama')).toHaveLength(1)
  })

  it('requires a name and focuses it', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const region = await openFirstOfDay2(user)

    await user.type(within(region).getByLabelText('Hora (opcional)'), '10:00{Enter}')

    expect(within(region).getByText('Escribe un nombre para la actividad.')).toBeVisible()
    const name = within(region).getByRole('textbox', { name: 'Nombre' })
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(name).toHaveFocus()
    expect(await repository.getTrip(trip.id)).toEqual(trip)
  })

  // jsdom never reports validity.badInput for a time control, so "Esta hora no es válida"
  // cannot be exercised here without faking the browser; the rule is covered in activityForm.test.ts.

  it('opens one panel at a time and returns focus on close', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const first = await day(1)
    await user.click(within(first).getByRole('button', { name: 'Añadir actividad' }))
    await openFirstOfDay2(user)

    expect(screen.getAllByRole('textbox', { name: 'Nombre' })).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Cerrar' }))

    expect(screen.queryByRole('textbox', { name: 'Nombre' })).not.toBeInTheDocument()
    expect(
      within(await day(2)).getByRole('button', { name: 'Añadir la primera actividad' }),
    ).toHaveFocus()
  })

  it('shows a conflict and keeps the draft', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const region = await openFirstOfDay2(user)
    await repository.saveTrip({
      ...trip,
      destination: 'Lisboa y Sintra',
      updatedAt: '2026-04-01T10:00:00.000Z',
    })

    await user.type(within(region).getByRole('textbox', { name: 'Nombre' }), 'Belém{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este viaje ha cambiado en otra pestaña',
    )
    expect(within(region).getByRole('textbox', { name: 'Nombre' })).toHaveValue('Belém')

    await user.click(screen.getByRole('button', { name: 'Recargar el viaje' }))

    const heading = await screen.findByRole('heading', { level: 1, name: 'Lisboa y Sintra' })
    expect(heading).toBeVisible()
    expect(heading).toHaveFocus()
    expect(screen.queryByRole('textbox', { name: 'Nombre' })).not.toBeInTheDocument()
  })

  it('explains a deleted trip', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const region = await openFirstOfDay2(user)
    await repository.deleteTrip(trip.id)

    await user.type(within(region).getByRole('textbox', { name: 'Nombre' }), 'Belém{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent('Este viaje ya no existe')
    expect(screen.getByRole('link', { name: 'Ir a Mis viajes' })).toHaveAttribute('href', '/')
  })

  it('explains a full storage', async () => {
    const repository: TripRepository = {
      ...(await repositoryWith([trip])),
      saveTrip: () =>
        Promise.reject(new RepositoryError('write-failed', 'full', { reason: 'quota' })),
    }
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const region = await openFirstOfDay2(user)

    await user.type(within(region).getByRole('textbox', { name: 'Nombre' }), 'Belém{Enter}')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No se ha podido guardar')
    expect(alert).toHaveTextContent('El almacenamiento de este navegador está lleno')
    expect(within(region).getByRole('textbox', { name: 'Nombre' })).toHaveValue('Belém')
  })

  it('offers no add on an undated trip', async () => {
    const undated = createTrip({ destination: 'Oporto' }, testDeps())
    renderAt(`/trips/${undated.id}`, await repositoryWith([undated]))

    await screen.findByRole('heading', { name: 'Aún no hay ruta' })
    expect(screen.queryByRole('button', { name: /añadir/i })).not.toBeInTheDocument()
  })
})
