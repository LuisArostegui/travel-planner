import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTrip } from '../../domain'
import { RepositoryError, type TripRepository } from '../../persistence'
import { testDeps } from '../../test/fixtures'
import { renderAt, repositoryWith, statusTexts, type User } from '../../test/tripScreen'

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
  cleanup()
  vi.useRealTimers()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
})

const trip = createTrip({ destination: 'Oporto' }, testDeps())
const checklist = () => screen.findByRole('region', { name: 'Tareas' })
const field = () => screen.getByRole('textbox', { name: 'Nueva tarea' })
const box = (name: string) => screen.getByRole('checkbox', { name })

async function addTask(user: User, text: string) {
  await user.type(field(), `${text}{Enter}`)
  await screen.findByRole('checkbox', { name: text })
}

interface Control {
  hold: Promise<void> | null
  fail: Error | null
  before: (() => Promise<void>) | null
}

/** A repository whose saves can be held open, rejected or turned into a conflict. */
function controlled(inner: TripRepository) {
  const control: Control = { hold: null, fail: null, before: null }
  const saveTrip = vi.fn<TripRepository['saveTrip']>(async (next, options) => {
    if (control.hold) await control.hold
    if (control.before) await control.before()
    if (control.fail) throw control.fail
    return inner.saveTrip(next, options)
  })
  const repository: TripRepository = { ...inner, saveTrip }
  return { repository, control, saveTrip }
}

const quota = () => new RepositoryError('write-failed', 'full', { reason: 'quota' })

describe('Trip checklist (TP-26)', () => {
  it('adds tasks by keyboard, completes them in place and keeps them after a reload', async () => {
    const repository = await repositoryWith([trip])
    const { user, unmount } = renderAt(`/trips/${trip.id}`, repository)
    const region = await checklist()
    expect(within(region).getByRole('heading', { level: 2, name: 'Tareas' })).toBeInTheDocument()

    await user.type(field(), 'Reservar entradas{Enter}')
    expect(await screen.findByRole('checkbox', { name: 'Reservar entradas' })).not.toBeChecked()
    expect(field()).toHaveValue('')
    expect(field()).toHaveFocus()
    expect(statusTexts()).toContain('Tarea añadida.')

    await user.type(field(), 'Llevar adaptador{Enter}')
    await screen.findByRole('checkbox', { name: 'Llevar adaptador' })

    box('Reservar entradas').focus()
    await user.keyboard(' ')
    await waitFor(() => {
      expect(box('Reservar entradas')).toBeChecked()
    })
    expect(screen.getByText('Reservar entradas')).toHaveClass('line-through')
    expect(box('Reservar entradas')).toHaveFocus()
    expect(within(region).getAllByRole('checkbox')[0]).toBe(box('Reservar entradas'))

    unmount()
    const again = renderAt(`/trips/${trip.id}`, repository)
    await checklist()
    expect(box('Reservar entradas')).toBeChecked()
    expect(box('Llevar adaptador')).not.toBeChecked()

    await again.user.click(box('Reservar entradas'))
    await waitFor(() => {
      expect(box('Reservar entradas')).not.toBeChecked()
    })
    expect(screen.getByText('Reservar entradas')).not.toHaveClass('line-through')
  })

  it('stays available when the information section is collapsed', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await checklist()
    await user.click(screen.getByRole('button', { name: 'Información útil' }))
    expect(field()).toBeVisible()
  })

  it('asks for text when the task is blank and keeps focus on the field', async () => {
    const { repository, saveTrip } = controlled(await repositoryWith([trip]))
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await checklist()
    await user.type(field(), '   {Enter}')
    expect(saveTrip).not.toHaveBeenCalled()
    expect(field()).toHaveAttribute('aria-invalid', 'true')
    expect(field()).toHaveFocus()
    expect(screen.getAllByText('Escribe una tarea.')[0]).toBeVisible()
    expect(field()).toHaveAccessibleDescription('Escribe una tarea.')
  })

  // Enter in the blank field leaves focus where it is, so focusing it again is silent: the error
  // is read through the checklist's own status region.
  const required = 'Escribe una tarea.'
  const checklistStatus = async () => within(await checklist()).getByRole('status')

  it('announces the error in the checklist status when Enter is pressed in the blank field', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    await checklist()

    await user.type(field(), '{Enter}')

    expect(field()).toHaveFocus()
    expect(field()).toHaveAccessibleDescription(required)
    expect(await checklistStatus()).toHaveTextContent(required)
  })

  it('reads the error again on a second Enter in the blank field', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    await checklist()
    await user.type(field(), '{Enter}')
    const status = await checklistStatus()

    const records: MutationRecord[] = []
    const observer = new MutationObserver((batch) => records.push(...batch))
    observer.observe(status, { childList: true, characterData: true, subtree: true })
    await user.type(field(), '{Enter}')
    records.push(...observer.takeRecords())
    observer.disconnect()

    const texts = (nodes: NodeList) => [...nodes].map((node) => node.textContent)
    expect(records.flatMap((r) => texts(r.removedNodes))).toContain(required)
    expect(records.flatMap((r) => texts(r.addedNodes))).toContain(required)
    expect(status).toHaveTextContent(required)
  })

  it('clears the status text when the field is edited', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    await checklist()
    await user.type(field(), '{Enter}')
    expect(await checklistStatus()).toHaveTextContent(required)

    await user.type(field(), 'R')

    expect(await checklistStatus()).toBeEmptyDOMElement()
  })

  it('does not announce the error when a click moves focus to the field', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const region = await checklist()

    await user.click(within(region).getByRole('button', { name: 'Añadir tarea' }))

    await waitFor(() => {
      expect(field()).toHaveFocus()
    })
    expect(field()).toHaveAccessibleDescription(required)
    expect(within(region).getByRole('status')).toBeEmptyDOMElement()
  })

  it('leaves no error in the status after a successful add', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    await checklist()
    await user.type(field(), '{Enter}')
    expect(await checklistStatus()).toHaveTextContent(required)

    await addTask(user, 'Reservar entradas')

    expect(await checklistStatus()).toBeEmptyDOMElement()
  })

  it('ignores a second submit and a toggle while a save is pending', async () => {
    const { repository, control, saveTrip } = controlled(await repositoryWith([trip]))
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await checklist()
    await addTask(user, 'Reservar entradas')
    saveTrip.mockClear()

    let release = () => {}
    control.hold = new Promise<void>((resolve) => {
      release = resolve
    })
    await user.type(field(), 'Comprar seguro{Enter}')
    await user.keyboard('{Enter}')
    await user.click(box('Reservar entradas'))
    expect(saveTrip).toHaveBeenCalledTimes(1)
    expect(box('Reservar entradas')).not.toBeChecked()

    release()
    await screen.findByRole('checkbox', { name: 'Comprar seguro' })
    expect(saveTrip).toHaveBeenCalledTimes(1)
  })

  it('returns focus to the empty field after adding with a click', async () => {
    const { repository } = controlled(await repositoryWith([trip]))
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await checklist()
    await user.type(field(), 'Pasaporte')
    await user.click(screen.getByRole('button', { name: 'Añadir tarea' }))
    await screen.findByRole('checkbox', { name: 'Pasaporte' })
    await waitFor(() => {
      expect(field()).toHaveFocus()
    })
    expect(field()).toHaveValue('')
    expect(statusTexts()).toContain('Tarea añadida.')
  })

  it('runs one toggle save at a time and keeps focus on the checkbox', async () => {
    const { repository, control, saveTrip } = controlled(await repositoryWith([trip]))
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await checklist()
    await addTask(user, 'Reservar entradas')
    saveTrip.mockClear()

    let release = () => {}
    control.hold = new Promise<void>((resolve) => {
      release = resolve
    })
    box('Reservar entradas').focus()
    await user.keyboard(' ')
    await user.keyboard(' ')
    expect(saveTrip).toHaveBeenCalledTimes(1)
    expect(box('Reservar entradas')).toHaveFocus()

    release()
    await waitFor(() => {
      expect(box('Reservar entradas')).toBeChecked()
    })
    expect(saveTrip).toHaveBeenCalledTimes(1)
    expect(box('Reservar entradas')).toHaveFocus()
  })

  it('keeps the draft when adding fails and succeeds on retry', async () => {
    const { repository, control } = controlled(await repositoryWith([trip]))
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await checklist()
    control.fail = quota()
    await user.type(field(), 'Reservar entradas{Enter}')
    expect(await screen.findByRole('alert')).toBeVisible()
    expect(field()).toHaveValue('Reservar entradas')
    expect(screen.queryByRole('checkbox', { name: 'Reservar entradas' })).toBeNull()
    expect((await repository.getTrip(trip.id))?.checklist).toEqual([])

    control.fail = null
    await user.click(screen.getByRole('button', { name: 'Añadir tarea' }))
    expect(await screen.findByRole('checkbox', { name: 'Reservar entradas' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    expect((await repository.getTrip(trip.id))?.checklist).toHaveLength(1)
  })

  it('shows the last saved state when a toggle fails and succeeds on retry', async () => {
    const { repository, control } = controlled(await repositoryWith([trip]))
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await checklist()
    await addTask(user, 'Reservar entradas')

    control.fail = quota()
    await user.click(box('Reservar entradas'))
    expect(await screen.findByRole('alert')).toBeVisible()
    expect(box('Reservar entradas')).not.toBeChecked()
    expect((await repository.getTrip(trip.id))?.checklist[0]?.completed).toBe(false)

    control.fail = null
    await user.click(box('Reservar entradas'))
    await waitFor(() => {
      expect(box('Reservar entradas')).toBeChecked()
    })
    expect(screen.queryByRole('alert')).toBeNull()
    expect((await repository.getTrip(trip.id))?.checklist[0]?.completed).toBe(true)
  })

  it('offers to reload the trip when it changed elsewhere', async () => {
    const inner = await repositoryWith([trip])
    const { repository, control } = controlled(inner)
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await checklist()

    control.before = async () => {
      const stored = await inner.getTrip(trip.id)
      if (!stored) throw new Error('missing trip')
      await inner.saveTrip({
        ...stored,
        updatedAt: new Date(2026, 5, 2).toISOString(),
        checklist: [
          {
            id: '00000000-0000-4000-8000-0000000000aa',
            text: 'Desde otra pestaña',
            completed: false,
          },
        ],
      })
    }
    control.fail = new RepositoryError('conflict', 'stale', { reason: 'stale' })
    await user.type(field(), 'Reservar entradas{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Recargar el viaje' }))
    control.before = null
    control.fail = null
    expect(await screen.findByRole('checkbox', { name: 'Desde otra pestaña' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Reservar entradas' })).toBeNull()
  })
})
