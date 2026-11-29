import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { AppLayout } from '../../app/AppLayout'
import { RepositoryContext } from '../../app/repositoryContext'
import { createTrip, type Trip } from '../../domain'
import {
  createKeyValueTripRepository,
  RepositoryError,
  type TripRepository,
} from '../../persistence'
import { lisbonTrip, testDeps } from '../../test/fixtures'
import { memoryStore } from '../../test/memoryStore'
import { DeleteTripSection } from './DeleteTripDialog'
import { HomePage } from './HomePage'
import { downloadText } from '../backup/download'
import { RecentlyDeletedProvider } from './recentlyDeleted'

vi.mock('../backup/download')

function CurrentPath() {
  return <p data-testid="path">{useLocation().pathname}</p>
}

async function renderSection(
  trip: Trip,
  wrap: (repository: TripRepository) => TripRepository = (r) => r,
) {
  const inner = createKeyValueTripRepository(memoryStore())
  await inner.saveTrip(trip)
  const repository = wrap(inner)
  const user = userEvent.setup()
  const onStale = vi.fn()
  render(
    <RepositoryContext value={repository}>
      <RecentlyDeletedProvider>
        <MemoryRouter initialEntries={['/edit']}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route index element={<HomePage />} />
              <Route
                path="edit"
                element={<DeleteTripSection trip={trip} onStale={onStale} locked={false} />}
              />
            </Route>
          </Routes>
          <CurrentPath />
          <Link to="/edit">Volver a editar</Link>
        </MemoryRouter>
      </RecentlyDeletedProvider>
    </RepositoryContext>,
  )
  return { user, repository: inner, onStale }
}

const openButton = () => screen.getByRole('button', { name: 'Borrar viaje…' })
const path = () => screen.getByTestId('path')

async function openDialog(user: ReturnType<typeof userEvent.setup>, name = 'Lisboa') {
  await user.click(openButton())
  return screen.getByRole('dialog', { name: `¿Borrar «${name}»?` })
}

describe('delete trip section', () => {
  it('shows the delete area', async () => {
    await renderSection(lisbonTrip())

    expect(screen.getByRole('heading', { level: 2, name: 'Borrar viaje' })).toBeVisible()
    expect(screen.getByText('Se borra el viaje con todo lo que contiene.')).toBeVisible()
    expect(openButton()).toBeVisible()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('counts a single task as the only content of the trip', async () => {
    const empty = createTrip({ destination: 'Oporto' }, testDeps())
    const { user } = await renderSection({
      ...empty,
      checklist: [
        { id: '00000000-0000-4000-8000-0000000000bb', text: 'Reservar', completed: true },
      ],
    })
    const dialog = await openDialog(user, 'Oporto')
    expect(dialog).toHaveAccessibleDescription('Se borrará 1 tarea.')
  })

  it('opens a dialog that names the trip, its dates and what will be deleted', async () => {
    const { user } = await renderSection(lisbonTrip({ stays: true }))
    const dialog = await openDialog(user)

    expect(dialog).toHaveAccessibleDescription(
      'Se borrarán 4 actividades, 2 estancias, 1 idea, 1 nota y 1 contacto.',
    )
    expect(within(dialog).getByText('12–16 de marzo de 2026')).toBeVisible()
    expect(
      within(dialog).getByText(
        'Podrás deshacerlo durante 10 segundos. Tus viajes solo se guardan en este navegador.',
      ),
    ).toBeVisible()
  })

  it('an empty undated trip says it has nothing inside', async () => {
    const { user } = await renderSection(createTrip({ destination: 'Oporto' }, testDeps()))
    const dialog = await openDialog(user, 'Oporto')

    expect(
      within(dialog).getByText('El viaje no tiene actividades, estancias ni ideas.'),
    ).toBeVisible()
    expect(within(dialog).getByText('Sin fechas')).toBeVisible()
  })

  it('uses singular forms', async () => {
    const base = lisbonTrip({ stays: true })
    const activity = base.activities.find((a) => a.date !== null)
    const idea = base.activities.find((a) => a.date === null)
    const stay = base.stays[0]
    if (!activity || !idea || !stay) throw new Error('fixture lacks an activity, idea or stay')
    const trip: Trip = {
      ...base,
      activities: [activity, idea],
      stays: [stay],
      notes: [],
      contacts: [],
    }
    const { user } = await renderSection(trip)
    const dialog = await openDialog(user)

    expect(dialog).toHaveAccessibleDescription('Se borrarán 1 actividad, 1 estancia y 1 idea.')
  })

  it('Cancelar has the initial focus', async () => {
    const { user } = await renderSection(lisbonTrip())
    const dialog = await openDialog(user)

    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus()
  })

  it('Cancelar closes without deleting and returns focus to Borrar viaje…', async () => {
    const trip = lisbonTrip()
    const { user, repository } = await renderSection(trip)
    const dialog = await openDialog(user)

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await repository.getTrip(trip.id)).toEqual(trip)
    expect(openButton()).toHaveFocus()
  })

  it('Escape closes the dialog the same way', async () => {
    const trip = lisbonTrip()
    const { user, repository } = await renderSection(trip)
    await openDialog(user)

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await repository.getTrip(trip.id)).toBeDefined()
    expect(openButton()).toHaveFocus()
  })
})

describe('confirming', () => {
  it('deletes the trip and lands on My trips with the undo toast', async () => {
    const trip = lisbonTrip()
    const { user, repository } = await renderSection(trip)
    const dialog = await openDialog(user)

    await user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))

    expect(await screen.findByText('Has borrado «Lisboa».')).toBeVisible()
    expect(path()).toHaveTextContent(/^\/$/)
    expect(screen.getByRole('heading', { level: 1, name: 'Mis viajes' })).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Deshacer' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Deshacer' })).not.toHaveFocus()
    expect(await repository.getTrip(trip.id)).toBeUndefined()
  })

  it('reaches Deshacer with one Tab from the heading, before the other trips', async () => {
    const trip = lisbonTrip()
    const { user, repository } = await renderSection(trip)
    await repository.saveTrip(
      createTrip(
        { destination: 'Oporto' },
        { ...testDeps('2026-03-02T10:00:00.000Z'), createId: () => crypto.randomUUID() },
      ),
    )
    const dialog = await openDialog(user)

    await user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))
    await screen.findByText('Has borrado «Lisboa».')
    expect(await screen.findByRole('link', { name: /Oporto/ })).toBeVisible()
    expect(screen.getByRole('heading', { level: 1, name: 'Mis viajes' })).toHaveFocus()

    await user.tab()

    expect(screen.getByRole('button', { name: 'Deshacer' })).toHaveFocus()
  })

  it('while deleting, Borrando…, a second click and Escape do nothing', async () => {
    let release = () => {}
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    const deleteTrip = vi.fn(() => pending)
    const { user } = await renderSection(lisbonTrip(), (r) => ({ ...r, deleteTrip }))
    const dialog = await openDialog(user)

    await user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))
    const busy = within(dialog).getByRole('button', { name: 'Borrando…' })
    expect(busy).toHaveAttribute('aria-disabled', 'true')
    await user.click(busy)
    expect(deleteTrip).toHaveBeenCalledTimes(1)
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    release()
    await waitFor(() => {
      expect(path()).toHaveTextContent(/^\/$/)
    })
  })

  it('Cancelar does nothing while deleting, and the delete still completes', async () => {
    let release = () => {}
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    const trip = lisbonTrip()
    const { user, repository } = await renderSection(trip, (r) => ({
      ...r,
      deleteTrip: async (id) => {
        await pending
        await r.deleteTrip(id)
      },
    }))
    const dialog = await openDialog(user)

    await user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))
    const cancel = within(dialog).getByRole('button', { name: 'Cancelar' })
    expect(cancel).toHaveAttribute('aria-disabled', 'true')
    await user.click(cancel)
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    release()
    expect(await screen.findByText('Has borrado «Lisboa».')).toBeVisible()
    expect(await repository.getTrip(trip.id)).toBeUndefined()
    expect(path()).toHaveTextContent(/^\/$/)
  })

  it('a failed delete keeps the dialog open with an alert and the trip stored', async () => {
    const trip = lisbonTrip()
    const deleteTrip = vi
      .fn<TripRepository['deleteTrip']>()
      .mockRejectedValueOnce(new RepositoryError('write-failed', 'quota'))
    const { user, repository } = await renderSection(trip, (r) => ({ ...r, deleteTrip }))
    const dialog = await openDialog(user)

    await user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))

    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent('No se ha podido borrar el viaje')
    expect(alert).toHaveTextContent('El viaje sigue guardado.')
    expect(within(dialog).getByRole('button', { name: 'Borrar viaje' })).toHaveFocus()
    expect(await repository.getTrip(trip.id)).toBeDefined()
    expect(path()).toHaveTextContent('/edit')
    expect(screen.queryByText(/Has borrado/)).not.toBeInTheDocument()

    deleteTrip.mockImplementation((id) => repository.deleteTrip(id))
    await user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))
    expect(await screen.findByText('Has borrado «Lisboa».')).toBeVisible()
    expect(await repository.getTrip(trip.id)).toBeUndefined()
  })
})

describe('undo in My trips', () => {
  it('restores the complete trip, reloads the list and focuses its link', async () => {
    const trip = lisbonTrip({ stays: true })
    const { user, repository } = await renderSection(trip)
    const dialog = await openDialog(user)
    await user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))
    await user.click(await screen.findByRole('button', { name: 'Deshacer' }))

    expect(await screen.findByText('Viaje restaurado: «Lisboa».')).toBeInTheDocument()
    const link = await screen.findByRole('link', { name: /Lisboa/ })
    expect(link).toHaveAttribute('href', `/trips/${trip.id}`)
    await waitFor(() => {
      expect(link).toHaveFocus()
    })
    expect(await repository.getTrip(trip.id)).toStrictEqual(trip)
    expect(screen.queryByText(/Has borrado/)).not.toBeInTheDocument()
  })

  it('a failed restore says so and never says it was restored', async () => {
    const trip = lisbonTrip()
    const { user, repository } = await renderSection(trip, (r) => ({
      ...r,
      saveTrip: () => Promise.reject(new RepositoryError('write-failed', 'quota')),
    }))
    const dialog = await openDialog(user)
    await user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))
    await user.click(await screen.findByRole('button', { name: 'Deshacer' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se ha podido restaurar «Lisboa».',
    )
    expect(screen.queryByText(/Viaje restaurado/)).not.toBeInTheDocument()
    expect(await repository.getTrip(trip.id)).toBeUndefined()
  })

  it('Cerrar moves focus to the Mis viajes heading', async () => {
    const { user } = await renderSection(lisbonTrip(), (r) => ({
      ...r,
      saveTrip: () => Promise.reject(new RepositoryError('write-failed', 'quota')),
    }))
    const dialog = await openDialog(user)
    await user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))
    await user.click(await screen.findByRole('button', { name: 'Deshacer' }))
    await user.click(await screen.findByRole('button', { name: 'Cerrar' }))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Volver a intentarlo' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Mis viajes' })).toHaveFocus()
  })
})

describe('another tab changed the trip', () => {
  it('a trip deleted elsewhere keeps the dialog open with a way to My trips', async () => {
    const trip = lisbonTrip()
    const { user, repository } = await renderSection(trip)
    const dialog = await openDialog(user)
    await repository.deleteTrip(trip.id)

    await user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))

    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent('Este viaje ya no existe')
    expect(alert).toHaveTextContent('Se ha borrado en otra pestaña.')
    expect(within(alert).getByRole('link', { name: 'Ir a Mis viajes' })).toHaveAttribute(
      'href',
      '/',
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.queryByText(/Has borrado/)).not.toBeInTheDocument()
    expect(path()).toHaveTextContent('/edit')
  })

  it('a stale version is not deleted; Recargar el viaje closes the dialog and asks for a reload', async () => {
    const trip = lisbonTrip()
    const { user, repository, onStale } = await renderSection(trip)
    const dialog = await openDialog(user)
    const theirs: Trip = { ...trip, name: 'Otra pestaña', updatedAt: '2026-12-01T10:00:00.000Z' }
    await repository.saveTrip(theirs)

    await user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))

    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent('El viaje ha cambiado en otra pestaña')
    expect(alert).toHaveTextContent(
      'No lo hemos borrado. Recarga el viaje para ver la versión actual antes de borrarlo.',
    )
    expect(await repository.getTrip(trip.id)).toStrictEqual(theirs)
    expect(screen.queryByText(/Has borrado/)).not.toBeInTheDocument()

    await user.click(within(alert).getByRole('button', { name: 'Recargar el viaje' }))

    expect(onStale).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await repository.getTrip(trip.id)).toStrictEqual(theirs)
  })

  it('deletes with the loaded version as guard', async () => {
    const trip = lisbonTrip()
    let deleteSpy!: ReturnType<typeof vi.fn<TripRepository['deleteTrip']>>
    let getSpy!: ReturnType<typeof vi.fn<TripRepository['getTrip']>>
    const { user } = await renderSection(trip, (r) => {
      deleteSpy = vi.fn<TripRepository['deleteTrip']>((id, options) => r.deleteTrip(id, options))
      getSpy = vi.fn<TripRepository['getTrip']>((id) => r.getTrip(id))
      return { ...r, deleteTrip: deleteSpy, getTrip: getSpy }
    })
    const dialog = await openDialog(user)

    await user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))
    await screen.findByText('Has borrado «Lisboa».')

    expect(deleteSpy).toHaveBeenCalledWith(trip.id, { expectedUpdatedAt: trip.updatedAt })
    expect(getSpy).not.toHaveBeenCalled()
  })

  it('blocked storage on delete names the cause and keeps the trip', async () => {
    const trip = lisbonTrip()
    const deleteTrip = vi
      .fn<TripRepository['deleteTrip']>()
      .mockRejectedValueOnce(new RepositoryError('write-failed', 'blocked', { reason: 'blocked' }))
    const { user, repository } = await renderSection(trip, (r) => ({ ...r, deleteTrip }))
    const dialog = await openDialog(user)

    await user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))

    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent('No se ha podido borrar el viaje')
    expect(alert).toHaveTextContent(
      'El viaje sigue guardado. El navegador no deja guardar datos de esta web',
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(await repository.getTrip(trip.id)).toBeDefined()
  })

  it('with a matching version it deletes and Deshacer restores it', async () => {
    const trip = lisbonTrip({ stays: true })
    const { user, repository } = await renderSection(trip)
    const dialog = await openDialog(user)
    const stored = await repository.getTrip(trip.id)

    await user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))
    await user.click(await screen.findByRole('button', { name: 'Deshacer' }))

    expect(await screen.findByText('Viaje restaurado: «Lisboa».')).toBeInTheDocument()
    expect(await repository.getTrip(trip.id)).toStrictEqual(stored)
  })
})

describe('time limit for undoing', () => {
  const noLimit = (dialog: HTMLElement) =>
    within(dialog).getByRole('checkbox', { name: 'Sin límite de tiempo para deshacer' })

  it('offers an unchecked checkbox described by its help, and the note follows it', async () => {
    const { user } = await renderSection(lisbonTrip())
    const dialog = await openDialog(user)

    expect(noLimit(dialog)).not.toBeChecked()
    expect(noLimit(dialog)).toHaveAccessibleDescription(
      'Solo hay un «Deshacer» a la vez: si borras otro viaje o recargas la página, este ya no se podrá recuperar.',
    )
    const limited =
      'Podrás deshacerlo durante 10 segundos. Tus viajes solo se guardan en este navegador.'
    const unlimited =
      'Podrás deshacerlo hasta que cierres el aviso. Tus viajes solo se guardan en este navegador.'
    expect(within(dialog).getByText(limited)).toBeVisible()

    await user.click(noLimit(dialog))
    expect(within(dialog).getByText(unlimited)).toBeVisible()
    expect(within(dialog).queryByText(limited)).not.toBeInTheDocument()

    await user.click(noLimit(dialog))
    expect(within(dialog).getByText(limited)).toBeVisible()
  })

  it('chosen without a limit, the toast has Cerrar and the choice is prefilled next time', async () => {
    const trip = lisbonTrip()
    const { user, repository } = await renderSection(trip)
    const dialog = await openDialog(user)
    await user.click(noLimit(dialog))
    await user.click(within(dialog).getByRole('button', { name: 'Borrar viaje' }))

    expect(await screen.findByRole('button', { name: 'Deshacer' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeVisible()

    await user.click(screen.getByRole('link', { name: 'Volver a editar' }))
    await repository.saveTrip(trip)
    const again = await openDialog(user)
    expect(noLimit(again)).toBeChecked()
    expect(
      within(again).getByText(
        'Podrás deshacerlo hasta que cierres el aviso. Tus viajes solo se guardan en este navegador.',
      ),
    ).toBeVisible()
  })
})

describe('delete dialog backup', () => {
  it('exports the trip, keeps the dialog open and keeps focus on the button', async () => {
    const { user } = await renderSection(lisbonTrip())
    const dialog = await openDialog(user)

    const button = within(dialog).getByRole('button', { name: 'Exportar copia' })
    await user.click(button)

    expect(downloadText).toHaveBeenCalledWith(
      expect.stringMatching(/^travel-planner-lisboa-\d{4}-\d{2}-\d{2}\.json$/),
      expect.any(String),
    )
    expect(await within(dialog).findByText('Copia descargada')).toBeVisible()
    expect(dialog).toBeVisible()
    expect(button).toHaveFocus()
    expect(path()).toHaveTextContent('/edit')
  })
})
