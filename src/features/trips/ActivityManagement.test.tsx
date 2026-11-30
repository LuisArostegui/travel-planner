import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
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
  // React may still owe this test its effects: unmounting runs them, so unmount while the
  // stubs below exist. The global cleanup in `src/test/setup.ts` only runs after this hook.
  cleanup()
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

/**
 * The added stop can appear before the form leaves its saving state, when "Nombre" is still
 * read-only. Wait until the field is cleared and editable before typing the next one.
 */
async function readyName(region: HTMLElement) {
  const name = within(region).getByRole('textbox', { name: 'Nombre' })
  await waitFor(() => {
    expect(name).toHaveValue('')
    expect(name).not.toHaveAttribute('readonly')
  })
  return name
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
    await waitFor(() => {
      expect(name).toHaveFocus()
    })
    await waitFor(() => {
      expect(
        screen.getAllByRole('status').some((el) => el.textContent === 'Actividad añadida al día 2'),
      ).toBe(true)
    })
    const [stored] = await storedActivities(repository, 'Belém')
    expect(stored?.date).toBe('2026-03-13')
  })

  it('keeps the default order', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const region = await day(1)

    await user.click(within(region).getByRole('button', { name: 'Añadir actividad' }))
    await user.type(within(region).getByRole('textbox', { name: 'Nombre' }), 'Fado{Enter}')
    await within(region).findByRole('heading', { name: 'Fado' })
    await user.type(await readyName(region), 'Desayuno')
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
    await user.type(await readyName(region), 'Alfama{Enter}')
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
    await waitFor(() => {
      expect(name).toHaveFocus()
    })
    expect(await repository.getTrip(trip.id)).toEqual(trip)
  })

  // Enter in the blank "Nombre" leaves focus where it is, so focusing it again is silent: the
  // error is read through the page status instead.
  it('announces the name error when Enter is pressed in the blank name field', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const region = await openFirstOfDay2(user)
    const name = within(region).getByRole('textbox', { name: 'Nombre' })

    await user.type(name, '{Enter}')

    expect(name).toHaveFocus()
    expect(name).toHaveAccessibleDescription('Escribe un nombre para la actividad.')
    expect(statusTexts()).toContain('Escribe un nombre para la actividad.')
  })

  it('stops announcing the name error once it is fixed or the panel closes', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const region = await openFirstOfDay2(user)
    const name = within(region).getByRole('textbox', { name: 'Nombre' })

    await user.type(name, '{Enter}')
    await user.type(name, 'B')
    expect(statusTexts()).not.toContain('Escribe un nombre para la actividad.')

    await user.clear(name)
    await user.type(name, '{Enter}')
    expect(statusTexts()).toContain('Escribe un nombre para la actividad.')
    await user.click(within(region).getByRole('button', { name: 'Cerrar' }))
    expect(statusTexts()).not.toContain('Escribe un nombre para la actividad.')
  })

  // The same text set twice is no change to a live region: it must be emptied and refilled.
  it('reads the name error again on a second Enter in the blank field', async () => {
    const error = 'Escribe un nombre para la actividad.'
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const region = await openFirstOfDay2(user)
    const name = within(region).getByRole('textbox', { name: 'Nombre' })
    await user.type(name, '{Enter}')
    const status = within(region)
      .getAllByRole('status')
      .find((el) => el.textContent === error)
    if (!status) throw new Error('No status reads the error')

    const records: MutationRecord[] = []
    const observer = new MutationObserver((batch) => records.push(...batch))
    observer.observe(status, { childList: true, characterData: true, subtree: true })
    await user.type(name, '{Enter}')
    records.push(...observer.takeRecords())
    observer.disconnect()

    const texts = (nodes: NodeList) => [...nodes].map((node) => node.textContent)
    expect(records.flatMap((r) => texts(r.removedNodes))).toContain(error)
    expect(records.flatMap((r) => texts(r.addedNodes))).toContain(error)
    expect(status).toHaveTextContent(error)
  })

  it('reads the name error once per Enter, not again on a later blur', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const region = await openFirstOfDay2(user)
    const name = within(region).getByRole('textbox', { name: 'Nombre' })

    await user.type(name, '{Enter}')
    await user.type(name, 'Belém{Enter}')
    await within(region).findByRole('heading', { name: 'Belém' })
    const next = await readyName(region)
    await user.type(next, 'B')
    await user.clear(next)
    await user.tab()

    expect(next).toHaveAccessibleDescription('Escribe un nombre para la actividad.')
    expect(statusTexts()).not.toContain('Escribe un nombre para la actividad.')
  })

  it('announces the time error when Enter is pressed in an incomplete time field', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const region = await openFirstOfDay2(user)
    await user.type(within(region).getByRole('textbox', { name: 'Nombre' }), 'Belém')
    const time = within(region).getByRole('textbox', { name: 'Hora (opcional)' })

    await user.type(time, '1{Enter}')

    expect(time).toHaveFocus()
    expect(statusTexts()).toContain('Esta hora no es válida. Corrígela o bórrala.')
  })

  it('does not announce the name error when focus moves to the field', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const region = await openFirstOfDay2(user)

    await user.click(within(region).getByRole('button', { name: 'Añadir' }))

    const name = within(region).getByRole('textbox', { name: 'Nombre' })
    await waitFor(() => {
      expect(name).toHaveFocus()
    })
    expect(statusTexts()).not.toContain('Escribe un nombre para la actividad.')
  })

  it('rejects an incomplete time and focuses it', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const region = await openFirstOfDay2(user)

    await user.type(within(region).getByRole('textbox', { name: 'Nombre' }), 'Belém')
    await user.type(within(region).getByRole('textbox', { name: 'Hora (opcional)' }), '1{Enter}')

    const time = within(region).getByRole('textbox', { name: 'Hora (opcional)' })
    expect(time).toHaveAccessibleDescription(/Esta hora no es válida\. Corrígela o bórrala\./)
    expect(time).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => {
      expect(time).toHaveFocus()
    })
    expect(await repository.getTrip(trip.id)).toEqual(trip)
  })

  // TP-17: after an add, leaving the cleared "Nombre" field must not show "required", or the
  // error shifts the layout under the pointer and a click on "Cerrar" is lost.
  it('shows no error when leaving the cleared name field after an add', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const region = await openFirstOfDay2(user)

    await user.type(within(region).getByRole('textbox', { name: 'Nombre' }), 'Belém{Enter}')
    await readyName(region)
    await user.tab()

    expect(within(region).queryByText('Escribe un nombre para la actividad.')).toBeNull()
    await user.click(within(region).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('textbox', { name: 'Nombre' })).not.toBeInTheDocument()
  })

  it('still shows the name error on blur once the person has typed and cleared it', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const region = await openFirstOfDay2(user)

    const name = within(region).getByRole('textbox', { name: 'Nombre' })
    await user.type(name, 'B')
    await user.clear(name)
    await user.tab()

    expect(within(region).getByText('Escribe un nombre para la actividad.')).toBeVisible()
  })

  it('opens one panel at a time and returns focus on close', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const first = await day(1)
    await user.click(within(first).getByRole('button', { name: 'Añadir actividad' }))
    await openFirstOfDay2(user)

    expect(screen.getAllByRole('textbox', { name: 'Nombre' })).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Cerrar' }))

    expect(screen.queryByRole('textbox', { name: 'Nombre' })).not.toBeInTheDocument()
    const second = await day(2)
    await waitFor(() => {
      expect(
        within(second).getByRole('button', { name: 'Añadir la primera actividad' }),
      ).toHaveFocus()
    })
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
      'Este viaje ha cambiado en otro dispositivo o pestaña',
    )
    expect(within(region).getByRole('textbox', { name: 'Nombre' })).toHaveValue('Belém')

    await user.click(screen.getByRole('button', { name: 'Recargar el viaje' }))

    const heading = await screen.findByRole('heading', { level: 1, name: 'Lisboa y Sintra' })
    expect(heading).toBeVisible()
    await waitFor(() => {
      expect(heading).toHaveFocus()
    })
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

  it('offers no activity add on an undated trip', async () => {
    const undated = createTrip({ destination: 'Oporto' }, testDeps())
    renderAt(`/trips/${undated.id}`, await repositoryWith([undated]))

    await screen.findByRole('heading', { name: 'Aún no hay ruta' })
    // Ideas, notes and contacts can still be added (TP-21, TP-24); days cannot.
    expect(screen.queryByRole('button', { name: /añadir (la primera )?actividad/i })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Añadir estancia' })).toBeNull()
  })
})

const statusTexts = () => screen.getAllByRole('status').map((el) => el.textContent)

async function expandStop(user: ReturnType<typeof userEvent.setup>, name: string) {
  const toggle = await screen.findByRole('button', { name })
  await user.click(toggle)
  return toggle
}

describe('Edit, copy and delete an activity', () => {
  it('edits an activity in place', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const toggle = await screen.findByRole('button', { name: 'Castillo de San Jorge' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    await user.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const name = screen.getByRole('textbox', { name: 'Nombre' })
    expect(name).toHaveValue('Castillo de San Jorge')
    expect(screen.getByLabelText('Hora (opcional)')).toHaveValue('09:00')

    await user.clear(name)
    await user.type(name, 'Castelo')
    await user.clear(screen.getByLabelText('Hora (opcional)'))
    await user.type(screen.getByLabelText('Hora (opcional)'), '18:00')
    await user.selectOptions(screen.getByLabelText('Categoría (opcional)'), 'Visita')
    await user.type(screen.getByLabelText('Código de reserva (opcional)'), 'CS-1')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    const region = await day(1)
    const saved = await within(region).findByRole('button', { name: /Castelo/ })
    expect(
      within(region)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(['Castelo', 'Tranvía 28'])
    await waitFor(() => {
      expect(saved).toHaveFocus()
    })
    await waitFor(() => {
      expect(statusTexts()).toContain('Cambios guardados')
    })
    const [stored] = await storedActivities(repository, 'Castelo')
    expect(stored).toMatchObject({
      title: 'Castelo',
      time: '18:00',
      category: 'visit',
      bookingCode: 'CS-1',
    })
  })

  it('rejects a half-typed time when editing and keeps the stored one', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Castillo de San Jorge')
    const time = screen.getByRole('textbox', { name: 'Hora (opcional)' })
    await user.clear(time)
    await user.type(time, '09:')

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(screen.getByText('Esta hora no es válida. Corrígela o bórrala.')).toBeVisible()
    await waitFor(() => {
      expect(time).toHaveFocus()
    })
    const stored = await repository.getTrip(trip.id)
    expect(stored?.activities.find((a) => a.title === 'Castillo de San Jorge')?.time).toBe('09:00')
  })

  it('keeps fields the form does not show', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Cena de despedida')

    const name = screen.getByRole('textbox', { name: 'Nombre' })
    await user.clear(name)
    await user.type(name, 'Cena en Alfama')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await screen.findByRole('button', { name: /Cena en Alfama/ })
    const [stored] = await storedActivities(repository, 'Cena en Alfama')
    expect(stored).toMatchObject({
      cost: 4500,
      note: 'Mesa junto a la ventana',
      location: { address: 'Rua da Rosa 1, Lisboa' },
    })
    expect(stored?.links).toHaveLength(1)
  })

  it('uses the same rules as quick-add', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Castillo de San Jorge')

    await user.clear(screen.getByRole('textbox', { name: 'Nombre' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(screen.getByText('Escribe un nombre para la actividad.')).toBeVisible()
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'Nombre' })).toHaveFocus()
    })
    expect(await repository.getTrip(trip.id)).toEqual(trip)
  })

  it.each([
    ['Escape', async (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
    [
      'Cancelar',
      async (user: ReturnType<typeof userEvent.setup>) =>
        user.click(screen.getByRole('button', { name: 'Cancelar' })),
    ],
  ])('discards with %s', async (_label, discard) => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const toggle = await expandStop(user, 'Castillo de San Jorge')
    const name = screen.getByRole('textbox', { name: 'Nombre' })
    await user.clear(name)
    await user.type(name, 'Otra cosa')

    await discard(user)

    expect(screen.queryByRole('textbox', { name: 'Nombre' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Castillo de San Jorge' })).toBe(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await waitFor(() => {
      expect(toggle).toHaveFocus()
    })
  })

  it('discards with Escape while focus is still on the stop', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const toggle = await screen.findByRole('button', { name: 'Castillo de San Jorge' })
    toggle.focus()
    await user.keyboard('{Enter}')
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    await user.keyboard('{Escape}')

    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await waitFor(() => {
      expect(toggle).toHaveFocus()
    })
  })

  it('discards the draft when another panel opens', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    await expandStop(user, 'Castillo de San Jorge')
    await user.type(screen.getByRole('textbox', { name: 'Nombre' }), ' X')

    const other = await expandStop(user, 'Tranvía 28')

    expect(screen.getAllByRole('textbox', { name: 'Nombre' })).toHaveLength(1)
    expect(screen.getByRole('textbox', { name: 'Nombre' })).toHaveValue('Tranvía 28')
    expect(other).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Castillo de San Jorge' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
  })

  it('copies the booking code', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    // After `userEvent.setup()`, which installs its own clipboard stub.
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await expandStop(user, 'Cena de despedida')

    await user.click(screen.getByRole('button', { name: 'Copiar código' }))

    expect(writeText).toHaveBeenCalledWith('AB12')
    await vi.waitFor(() => {
      expect(statusTexts()).toContain('Código copiado')
    })
  })

  it('shows the code when copying fails', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    // After `userEvent.setup()`, which installs its own clipboard stub.
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await expandStop(user, 'Cena de despedida')

    await user.click(screen.getByRole('button', { name: 'Copiar código' }))

    await vi.waitFor(() => {
      expect(statusTexts()).toContain('No se ha podido copiar. El código es AB12.')
    })
  })

  it('offers no copy without a booking code', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    await expandStop(user, 'Tranvía 28')

    expect(screen.queryByRole('button', { name: 'Copiar código' })).not.toBeInTheDocument()
  })

  it('asks before deleting and cancelling keeps it', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Tranvía 28')

    await user.click(screen.getByRole('button', { name: 'Borrar actividad…' }))

    const dialog = await screen.findByRole('dialog', { name: '¿Borrar «Tranvía 28»?' })
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus()
    })

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tranvía 28' })).toBeVisible()
    expect(await storedActivities(repository, 'Tranvía 28')).toHaveLength(1)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Borrar actividad…' })).toHaveFocus()
    })
  })

  it('deletes only the chosen activity', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Tranvía 28')
    await user.click(screen.getByRole('button', { name: 'Borrar actividad…' }))

    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Borrar actividad' }),
    )

    await vi.waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Tranvía 28' })).not.toBeInTheDocument()
    })
    for (const title of ['Castillo de San Jorge', 'Oceanário', 'Cena de despedida']) {
      expect(screen.getByRole('button', { name: title })).toBeVisible()
    }
    const stored = await repository.getTrip(trip.id)
    expect(stored?.activities.map((a) => a.title)).toEqual([
      'Castillo de San Jorge',
      'Oceanário',
      'Cena de despedida',
      'Sintra',
    ])
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: /^Día 1/ })).toHaveFocus()
    })
    await waitFor(() => {
      expect(statusTexts()).toContain('Actividad borrada')
    })
  })

  it('shows a delete failure inside the dialog', async () => {
    const real = await repositoryWith([trip])
    const repository: TripRepository = {
      ...real,
      saveTrip: () =>
        Promise.reject(new RepositoryError('write-failed', 'full', { reason: 'quota' })),
    }
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Tranvía 28')
    await user.click(screen.getByRole('button', { name: 'Borrar actividad…' }))
    const dialog = await screen.findByRole('dialog')

    await user.click(within(dialog).getByRole('button', { name: 'Borrar actividad' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'No se ha podido borrar la actividad',
    )
    expect(screen.getByRole('button', { name: 'Tranvía 28' })).toBeInTheDocument()
  })

  it('locks the page while a write is pending', async () => {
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
    await expandStop(user, 'Castillo de San Jorge')
    const name = screen.getByRole('textbox', { name: 'Nombre' })
    await user.clear(name)
    await user.type(name, 'Castelo')

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    const other = screen.getByRole('button', { name: 'Oceanário' })
    await user.click(other)

    expect(other).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: 'Guardando…' })).toBeVisible()
    release()
    await screen.findByRole('button', { name: /Castelo/ })
  })
})

describe('Final fix wave', () => {
  it('moves an edited stop among timed stops and keeps focus on it', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const region = await day(1)
    await user.click(within(region).getByRole('button', { name: 'Añadir actividad' }))
    await user.type(within(region).getByRole('textbox', { name: 'Nombre' }), 'Desayuno')
    await user.type(within(region).getByLabelText('Hora (opcional)'), '08:00{Enter}')
    await within(region).findByRole('heading', { name: 'Desayuno' })
    await readyName(region)
    await user.click(within(region).getByRole('button', { name: 'Cerrar' }))

    await user.click(within(region).getByRole('button', { name: 'Desayuno' }))
    const time = screen.getByLabelText('Hora (opcional)')
    await user.clear(time)
    await user.type(time, '10:00')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await vi.waitFor(() => {
      expect(
        within(region)
          .getAllByRole('heading', { level: 3 })
          .map((h) => h.textContent),
      ).toEqual(['Castillo de San Jorge', 'Desayuno', 'Tranvía 28'])
    })
    await waitFor(() => {
      expect(within(region).getByRole('button', { name: 'Desayuno' })).toHaveFocus()
    })
    await waitFor(() => {
      expect(statusTexts()).toContain('Cambios guardados')
    })
  })

  it('closes quick-add with Escape and returns focus to the opener', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const region = await openFirstOfDay2(user)
    await user.type(within(region).getByRole('textbox', { name: 'Nombre' }), 'Belém')

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('textbox', { name: 'Nombre' })).not.toBeInTheDocument()
    await waitFor(() => {
      expect(
        within(region).getByRole('button', { name: 'Añadir la primera actividad' }),
      ).toHaveFocus()
    })
  })

  it('shows a stale conflict inside the edit form and keeps the draft', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Castillo de San Jorge')
    await repository.saveTrip({
      ...trip,
      destination: 'Lisboa y Sintra',
      updatedAt: '2026-04-01T10:00:00.000Z',
    })
    const name = screen.getByRole('textbox', { name: 'Nombre' })
    await user.clear(name)
    await user.type(name, 'Castelo')

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Este viaje ha cambiado en otro dispositivo o pestaña')
    expect(name.closest('form')).toContainElement(alert)
    expect(name).toHaveValue('Castelo')

    await user.click(screen.getByRole('button', { name: 'Recargar el viaje' }))

    const heading = await screen.findByRole('heading', { level: 1, name: 'Lisboa y Sintra' })
    await waitFor(() => {
      expect(heading).toHaveFocus()
    })
    expect(screen.getByRole('button', { name: 'Castillo de San Jorge' })).toBeVisible()
  })

  it('explains a trip deleted elsewhere inside the delete dialog', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Tranvía 28')
    await user.click(screen.getByRole('button', { name: 'Borrar actividad…' }))
    const dialog = await screen.findByRole('dialog')
    await repository.deleteTrip(trip.id)

    await user.click(within(dialog).getByRole('button', { name: 'Borrar actividad' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Este viaje ya no existe')
    expect(within(dialog).getByRole('link', { name: 'Ir a Mis viajes' })).toHaveAttribute(
      'href',
      '/',
    )
  })

  it('does not open an add panel while a write is pending', async () => {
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
    await expandStop(user, 'Castillo de San Jorge')
    const name = screen.getByRole('textbox', { name: 'Nombre' })
    await user.clear(name)
    await user.type(name, 'Castelo')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await user.click(
      within(await day(2)).getByRole('button', { name: 'Añadir la primera actividad' }),
    )
    await user.click(within(await day(1)).getByRole('button', { name: 'Añadir actividad' }))

    expect(screen.getAllByRole('textbox', { name: 'Nombre' })).toHaveLength(1)
    release()
    await screen.findByRole('button', { name: /Castelo/ })
  })
})

describe('Codex fixes', () => {
  it('shows the saved code as text and copies it, whatever the input says', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const region = await day(5)
    await user.click(within(region).getByRole('button', { name: 'Cena de despedida' }))
    // After `userEvent.setup()`, which installs its own clipboard stub.
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const input = screen.getByLabelText('Código de reserva (opcional)')
    await user.clear(input)
    await user.type(input, 'ZX99')

    expect(within(region).getByText('AB12')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Copiar código' }))

    expect(writeText).toHaveBeenCalledWith('AB12')
  })

  it('describes "Copiar código" with the saved code', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    await expandStop(user, 'Cena de despedida')

    expect(screen.getByRole('button', { name: 'Copiar código' })).toHaveAccessibleDescription(
      /AB12/,
    )
  })

  it('shows the time format in both forms', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const region = await openFirstOfDay2(user)
    expect(
      within(region).getByRole('textbox', { name: 'Hora (opcional)' }),
    ).toHaveAccessibleDescription(/Formato hh:mm/)
    await user.click(within(region).getByRole('button', { name: 'Cerrar' }))
    await expandStop(user, 'Castillo de San Jorge')
    expect(screen.getByRole('textbox', { name: 'Hora (opcional)' })).toHaveAccessibleDescription(
      /Formato hh:mm/,
    )
  })

  it('announces "Borrando…" inside the dialog while the delete is pending', async () => {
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
    await expandStop(user, 'Tranvía 28')
    await user.click(screen.getByRole('button', { name: 'Borrar actividad…' }))
    const dialog = await screen.findByRole('dialog')

    await user.click(within(dialog).getByRole('button', { name: 'Borrar actividad' }))

    await waitFor(() => {
      expect(
        within(dialog)
          .getAllByRole('status')
          .map((el) => el.textContent),
      ).toContain('Borrando…')
    })
    release()
    await vi.waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('rejects a pasted over-long time in quick-add instead of cutting it', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const region = await openFirstOfDay2(user)
    await user.type(within(region).getByRole('textbox', { name: 'Nombre' }), 'Belém')
    const time = within(region).getByRole('textbox', { name: 'Hora (opcional)' })
    await user.click(time)
    await user.paste('12:300')

    await user.keyboard('{Enter}')

    expect(time).toHaveAccessibleDescription(/Esta hora no es válida\. Corrígela o bórrala\./)
    expect(time).toHaveAttribute('aria-invalid', 'true')
    expect(await repository.getTrip(trip.id)).toEqual(trip)
  })

  it('rejects a pasted over-long time when editing and keeps the stored one', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Castillo de San Jorge')
    const time = screen.getByRole('textbox', { name: 'Hora (opcional)' })
    await user.clear(time)
    await user.click(time)
    await user.paste('12:300')

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(screen.getByText('Esta hora no es válida. Corrígela o bórrala.')).toBeVisible()
    expect(time).toHaveAttribute('aria-invalid', 'true')
    const stored = await repository.getTrip(trip.id)
    expect(stored?.activities.find((a) => a.title === 'Castillo de San Jorge')?.time).toBe('09:00')
  })
})
