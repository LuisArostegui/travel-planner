import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTrip, tripSchema } from '../../domain'
import { lisbonTrip, testDeps } from '../../test/fixtures'
import { renderAt, repositoryWith, type User } from '../../test/tripScreen'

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

/** Lisbon 12–16 March, only the night of the 14th left to cover. */
const oneLeft = lisbonTrip()
/** Lisbon 12–16 March with nothing covered or dismissed: nights 12 to 15. */
const fourLeft = tripSchema.parse({ ...lisbonTrip(), dismissedNights: [] })
/** 400 days from 12 March: 399 nights, the route draws 366 days. */
const longTrip = createTrip(
  { destination: 'Ruta larga', dates: { start: '2026-03-12', end: '2027-04-15' } },
  testDeps(),
)

const counter = (name: string | RegExp) => screen.findByRole('button', { name })
const list = () => screen.getByRole('list', { name: 'Noches por cubrir' })

async function saveStayForNight(user: User) {
  const dialog = screen.getByRole('dialog', { name: 'Nueva estancia' })
  await user.type(within(dialog).getByLabelText('Nombre', { selector: 'input' }), 'Hotel Sé')
  await user.click(within(dialog).getByRole('button', { name: 'Guardar estancia' }))
  const sheet = await screen.findByRole('dialog', { name: 'Hotel Sé' })
  await user.click(within(sheet).getByRole('button', { name: 'Cerrar' }))
  expect(screen.queryByRole('dialog')).toBeNull()
}

describe('Pending nights (counter and list)', () => {
  it('expands in place and lists only the night left to cover', async () => {
    const { user } = renderAt(`/trips/${oneLeft.id}`, await repositoryWith([oneLeft]))
    const toggle = await counter(/^Falta 1 noche por cubrir/)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('list', { name: 'Noches por cubrir' })).toBeNull()

    toggle.focus()
    await user.keyboard('{Enter}')

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const items = within(list()).getAllByRole('listitem')
    expect(items).toHaveLength(1)
    expect(items[0]).toHaveTextContent(/^sáb 14 mar/)
  })

  it('lists the four nights of the trip and never the last day', async () => {
    const { user } = renderAt(`/trips/${fourLeft.id}`, await repositoryWith([fourLeft]))
    await user.click(await counter(/^Faltan 4 noches por cubrir/))
    const items = within(list()).getAllByRole('listitem')
    expect(items).toHaveLength(4)
    expect(items[0]).toHaveTextContent(/^jue 12 mar/)
    expect(items[3]).toHaveTextContent(/^dom 15 mar/)
    expect(within(list()).queryByText(/16 mar/)).toBeNull()
  })

  it('opens "Nueva estancia" with the night as check-in and the next day as check-out', async () => {
    const { user } = renderAt(`/trips/${oneLeft.id}`, await repositoryWith([oneLeft]))
    await user.click(await counter(/^Falta 1 noche por cubrir/))
    const night = within(list()).getByRole('button', { name: /^sáb 14 mar/ })
    await user.click(night)

    const dialog = screen.getByRole('dialog', { name: 'Nueva estancia' })
    expect(within(dialog).getByLabelText('Entrada', { selector: 'input' })).toHaveValue(
      '2026-03-14',
    )
    expect(within(dialog).getByLabelText('Salida', { selector: 'input' })).toHaveValue('2026-03-15')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(night).toHaveFocus()
  })

  it('updates the counter after a save and focuses it when nights remain', async () => {
    const { user } = renderAt(`/trips/${fourLeft.id}`, await repositoryWith([fourLeft]))
    await user.click(await counter(/^Faltan 4 noches por cubrir/))
    await user.click(within(list()).getByRole('button', { name: /^sáb 14 mar/ }))
    await saveStayForNight(user)

    expect(await screen.findByText('Faltan 3 noches por cubrir')).toBeInTheDocument()
    expect(within(list()).queryByRole('button', { name: /^sáb 14 mar/ })).toBeNull()
    expect(within(list()).getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getByRole('button', { name: /^Faltan 3 noches por cubrir/ })).toHaveFocus()
  })

  it('removes the counter after the last night is covered and focuses "Añadir estancia"', async () => {
    const { user } = renderAt(`/trips/${oneLeft.id}`, await repositoryWith([oneLeft]))
    await user.click(await counter(/^Falta 1 noche por cubrir/))
    await user.click(within(list()).getByRole('button', { name: /^sáb 14 mar/ }))
    await saveStayForNight(user)

    await waitFor(() => {
      expect(screen.queryByText(/por cubrir/)).toBeNull()
    })
    expect(screen.getByRole('button', { name: 'Añadir estancia' })).toHaveFocus()
  })

  it('changes nothing when the save is refused', async () => {
    const repository = await repositoryWith([fourLeft])
    const { user } = renderAt(`/trips/${fourLeft.id}`, repository)
    await user.click(await counter(/^Faltan 4 noches por cubrir/))
    await user.click(within(list()).getByRole('button', { name: /^sáb 14 mar/ }))
    const dialog = screen.getByRole('dialog', { name: 'Nueva estancia' })
    await user.type(within(dialog).getByLabelText('Nombre', { selector: 'input' }), 'Hotel Sé')
    vi.spyOn(repository, 'saveTrip').mockRejectedValueOnce(new Error('disk'))
    await user.click(within(dialog).getByRole('button', { name: 'Guardar estancia' }))
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Faltan 4 noches por cubrir')).toBeInTheDocument()
    expect(within(list()).getAllByRole('listitem')).toHaveLength(4)
  })

  it('counts the nights after the last drawn day in a note', async () => {
    const { user } = renderAt(`/trips/${longTrip.id}`, await repositoryWith([longTrip]))
    await user.click(await counter(/^Faltan 399 noches por cubrir/))
    const listed = within(list()).getAllByRole('listitem').length
    const note = screen.getByText(/noches más después del último día mostrado\.$/)
    const beyond = Number(/^(\d+) /.exec(note.textContent)?.[1])
    expect(beyond).toBeGreaterThan(0)
    expect(listed + beyond).toBe(399)
    expect(list().compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  }, 30000)
  it('shows the dates in the counter for one night and none for four', async () => {
    const one = renderAt(`/trips/${oneLeft.id}`, await repositoryWith([oneLeft]))
    expect(await counter(/^Falta 1 noche por cubrir \(14 mar\)/)).toBeInTheDocument()
    one.unmount()
    renderAt(`/trips/${fourLeft.id}`, await repositoryWith([fourLeft]))
    const toggle = await counter(/^Faltan 4 noches por cubrir/)
    expect(toggle).not.toHaveTextContent('(')
  })

  it('focuses the new button of the night when its stay is deleted from the sheet', async () => {
    const { user } = renderAt(`/trips/${fourLeft.id}`, await repositoryWith([fourLeft]))
    await user.click(await counter(/^Faltan 4 noches por cubrir/))
    await user.click(within(list()).getByRole('button', { name: /^sáb 14 mar/ }))
    const dialog = screen.getByRole('dialog', { name: 'Nueva estancia' })
    await user.type(within(dialog).getByLabelText('Nombre', { selector: 'input' }), 'Hotel Sé')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar estancia' }))
    const sheet = await screen.findByRole('dialog', { name: 'Hotel Sé' })
    await user.click(within(sheet).getByRole('button', { name: 'Borrar estancia' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    expect(within(list()).getByRole('button', { name: /^sáb 14 mar/ })).toHaveFocus()
  })

  describe('when another device changes the nights during a refresh', () => {
    const fireVisible = () => {
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
    }
    const dismissed = (trip: typeof fourLeft, night: string) => ({
      ...trip,
      dismissedNights: [...trip.dismissedNights, night],
      updatedAt: '2026-12-01T10:00:00.000Z',
    })

    it('moves focus to the counter when the focused night is gone', async () => {
      const repository = await repositoryWith([fourLeft])
      const { user } = renderAt(`/trips/${fourLeft.id}`, repository)
      await user.click(await counter(/^Faltan 4 noches por cubrir/))
      within(list())
        .getByRole('button', { name: /^sáb 14 mar/ })
        .focus()

      await repository.saveTrip(dismissed(fourLeft, '2026-03-14'))
      fireVisible()

      expect(await screen.findByText('Faltan 3 noches por cubrir')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /^Faltan 3 noches por cubrir/ })).toHaveFocus()
    })

    it('moves focus to "Añadir estancia" when the last night is gone', async () => {
      const repository = await repositoryWith([oneLeft])
      const { user } = renderAt(`/trips/${oneLeft.id}`, repository)
      await user.click(await counter(/^Falta 1 noche por cubrir/))
      within(list())
        .getByRole('button', { name: /^sáb 14 mar/ })
        .focus()

      await repository.saveTrip(dismissed(oneLeft, '2026-03-14'))
      fireVisible()

      await waitFor(() => {
        expect(screen.queryByText(/por cubrir/)).toBeNull()
      })
      expect(screen.getByRole('button', { name: 'Añadir estancia' })).toHaveFocus()
    })

    it('moves focus to the trip title when the dates are gone', async () => {
      const repository = await repositoryWith([fourLeft])
      const { user } = renderAt(`/trips/${fourLeft.id}`, repository)
      await user.click(await counter(/^Faltan 4 noches por cubrir/))
      within(list())
        .getByRole('button', { name: /^sáb 14 mar/ })
        .focus()

      await repository.saveTrip({
        ...createTrip({ destination: 'Lisboa' }, testDeps()),
        id: fourLeft.id,
        updatedAt: '2026-12-01T10:00:00.000Z',
      })
      fireVisible()

      await waitFor(() => {
        expect(screen.queryByText(/por cubrir/)).toBeNull()
      })
      expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
    })

    it('leaves focus alone when the focused night stays', async () => {
      const repository = await repositoryWith([fourLeft])
      const { user } = renderAt(`/trips/${fourLeft.id}`, repository)
      await user.click(await counter(/^Faltan 4 noches por cubrir/))
      const night = within(list()).getByRole('button', { name: /^dom 15 mar/ })
      night.focus()

      await repository.saveTrip(dismissed(fourLeft, '2026-03-14'))
      fireVisible()

      expect(await screen.findByText('Faltan 3 noches por cubrir')).toBeInTheDocument()
      expect(night).toHaveFocus()
    })
  })
})
