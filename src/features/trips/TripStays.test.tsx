import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTrip, tripSchema } from '../../domain'
import { lisbonTrip, testDeps } from '../../test/fixtures'
import { dayRegion, plain, renderAt, repositoryWith, statusTexts } from '../../test/tripScreen'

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

/** Lisbon 12–16 March without stays and without dismissed nights. */
const trip = tripSchema.parse({ ...lisbonTrip(), dismissedNights: [] })
/** Hotel Alfama 12 → 15 and Apartamento Belém 15 → 16 March. */
const withStays = lisbonTrip({ stays: true })

const field = (dialog: HTMLElement, name: string | RegExp) =>
  within(dialog).getByLabelText(name, { selector: 'input, textarea' })

async function openNewStay(user: ReturnType<typeof renderAt>['user']) {
  await user.click(await screen.findByRole('button', { name: 'Añadir estancia' }))
  return screen.getByRole('dialog', { name: 'Nueva estancia' })
}

describe('Stays (TP-23)', () => {
  it('adds a stay with its details, shows it on the route and keeps it after a reload', async () => {
    const repository = await repositoryWith([trip])
    const { user, unmount } = renderAt(`/trips/${trip.id}`, repository)
    expect(await screen.findByText('Faltan 4 noches por cubrir')).toBeInTheDocument()

    const dialog = await openNewStay(user)
    expect(field(dialog, 'Nombre')).toHaveFocus()
    await user.type(field(dialog, 'Nombre'), 'Hotel Alfama')
    await user.type(field(dialog, 'Entrada'), '2026-03-12')
    await user.type(field(dialog, /^Hora de entrada/), '15:00')
    await user.type(field(dialog, 'Salida'), '2026-03-15')
    await user.type(field(dialog, /^Teléfono/), '+351 210 000 000')
    await user.type(field(dialog, /^Código de reserva/), 'HX9')
    await user.type(field(dialog, /^Coste/), '300')
    await user.type(field(dialog, /^Notas/), 'Caja de llaves 1234')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar estancia' }))

    // The sheet shows the saved stay with its actions.
    const sheet = await screen.findByRole('dialog', { name: 'Hotel Alfama' })
    expect(within(sheet).getByRole('link', { name: /Llamar/ })).toHaveAttribute(
      'href',
      'tel:+351210000000',
    )
    expect(within(sheet).getByRole('link', { name: /WhatsApp/ })).toHaveAttribute(
      'href',
      'https://wa.me/351210000000',
    )
    expect(within(sheet).getByText('Caja de llaves 1234')).toBeInTheDocument()
    await waitFor(() => {
      expect(statusTexts()).toContain('Estancia guardada')
    })
    await user.click(within(sheet).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    // Nights 12, 13 and 14 show the stay; check-in on day 1, check-out on day 4.
    const day1 = await dayRegion(1)
    expect(
      // jsdom drops the space before the hidden part of the name; browsers keep it.
      within(day1).getByRole('button', {
        name: /^Duermes en Hotel Alfama ?· Estancia: Hotel Alfama, del 12 al 15 de marzo$/,
      }),
    ).toBeInTheDocument()
    expect(within(day1).getByRole('button', { name: /Entrada · Hotel Alfama/ })).toBeInTheDocument()
    expect(within(await dayRegion(4)).getByRole('button', { name: /Salida · Hotel Alfama/ }))
    expect(within(await dayRegion(4)).queryByRole('button', { name: /^Duermes en/ })).toBeNull()
    // The cost counts whole in the trip total and in no day.
    expect(plain(screen.getByText(/en estancias/).textContent)).toContain('300 € en estancias')
    expect(plain(within(day1).getByRole('heading', { level: 2 }).textContent)).not.toContain('300')
    expect(screen.getByText('Falta 1 noche por cubrir')).toBeInTheDocument()

    unmount()
    renderAt(`/trips/${trip.id}`, repository)
    expect(
      within(await dayRegion(2)).getByRole('button', { name: /^Duermes en Hotel Alfama/ }),
    ).toBeInTheDocument()
    const stored = (await repository.getTrip(trip.id))?.stays[0]
    expect(stored).toMatchObject({
      name: 'Hotel Alfama',
      checkInTime: '15:00',
      phone: '+351 210 000 000',
      bookingCode: 'HX9',
      cost: 30000,
      note: 'Caja de llaves 1234',
    })
  })

  it('shows date errors on the fields and focuses the first one', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const dialog = await openNewStay(user)
    await user.type(field(dialog, 'Nombre'), 'Hotel')
    await user.type(field(dialog, 'Entrada'), '2026-03-14')
    await user.type(field(dialog, 'Salida'), '2026-03-13')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar estancia' }))
    expect(field(dialog, 'Salida')).toHaveFocus()
    expect(field(dialog, 'Salida')).toHaveAccessibleDescription(
      /La salida tiene que ser posterior a la entrada\./,
    )

    await user.clear(field(dialog, 'Entrada'))
    await user.type(field(dialog, 'Entrada'), '2026-03-10')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar estancia' }))
    expect(field(dialog, 'Entrada')).toHaveFocus()
    expect(field(dialog, 'Entrada')).toHaveAccessibleDescription(
      /Tiene que estar dentro de las fechas del viaje\./,
    )
    expect((await repository.getTrip(trip.id))?.stays).toEqual([])
  })

  it('warns about overlapping nights without blocking the save', async () => {
    const repository = await repositoryWith([withStays])
    const { user } = renderAt(`/trips/${withStays.id}`, repository)
    const dialog = await openNewStay(user)
    await user.type(field(dialog, 'Nombre'), 'Hostal Baixa')
    await user.type(field(dialog, 'Entrada'), '2026-03-14')
    await user.type(field(dialog, 'Salida'), '2026-03-15')
    expect(
      await within(dialog).findByText(
        'Se solapa con «Hotel Alfama» la noche del 14 mar. Puedes guardarla igualmente.',
      ),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Guardar estancia' }))
    await screen.findByRole('dialog', { name: 'Hostal Baixa' })
    expect((await repository.getTrip(withStays.id))?.stays).toHaveLength(3)
    await user.keyboard('{Escape}')
    // That night shows both stays, each with the overlap warning.
    const day3 = await dayRegion(3)
    expect(within(day3).getAllByRole('button', { name: /^Duermes en/ })).toHaveLength(2)
    expect(within(day3).getAllByText('Se solapa con otra estancia esta noche')).toHaveLength(2)
  })

  it('opens the sheet from a check-out stop, copies the code, edits and deletes with undo', async () => {
    const coded = tripSchema.parse({
      ...withStays,
      stays: withStays.stays.map((s) =>
        s.name === 'Hotel Alfama' ? { ...s, bookingCode: 'HX9', checkOutTime: '11:00' } : s,
      ),
    })
    const repository = await repositoryWith([coded])
    const { user } = renderAt(`/trips/${coded.id}`, repository)
    // After `userEvent.setup()`, which installs its own clipboard stub.
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const day4 = await dayRegion(4)
    const stop = within(day4).getByRole('button', { name: /Salida · Hotel Alfama/ })
    await user.click(stop)
    const sheet = screen.getByRole('dialog', { name: 'Hotel Alfama' })
    await user.click(within(sheet).getByRole('button', { name: 'Copiar código' }))
    expect(writeText).toHaveBeenCalledWith('HX9')
    // Announced inside the modal: the page's live regions are inert while it is open.
    await waitFor(() => {
      expect(
        within(sheet)
          .getAllByRole('status')
          .map((el) => el.textContent),
      ).toContain('Código copiado')
    })

    await user.click(within(sheet).getByRole('button', { name: 'Editar estancia' }))
    const form = screen.getByRole('dialog', { name: 'Editar «Hotel Alfama»' })
    await user.clear(field(form, 'Nombre'))
    await user.type(field(form, 'Nombre'), 'Hotel Alfama Garden')
    await user.click(within(form).getByRole('button', { name: 'Guardar estancia' }))
    const renamed = await screen.findByRole('dialog', { name: 'Hotel Alfama Garden' })

    await user.click(within(renamed).getByRole('button', { name: 'Borrar estancia' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => {
      expect(within(day4).queryByRole('button', { name: /Salida · Hotel Alfama/ })).toBeNull()
    })
    expect(screen.getByText('Estancia borrada')).toBeInTheDocument()
    expect((await repository.getTrip(coded.id))?.stays).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(
      await within(day4).findByRole('button', { name: /Salida · Hotel Alfama Garden/ }),
    ).toBeInTheDocument()
    expect((await repository.getTrip(coded.id))?.stays).toHaveLength(2)
  })

  it('dismisses a night with "No hace falta" and prefills check-in from a night slot', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const day2 = await dayRegion(2)
    expect(within(day2).getByText('¿Dónde duermes esta noche?')).toBeInTheDocument()
    await user.click(within(day2).getByRole('button', { name: /^No hace falta/ }))
    await waitFor(() => {
      expect(within(day2).queryByText('¿Dónde duermes esta noche?')).toBeNull()
    })
    expect(screen.getByText('Faltan 3 noches por cubrir')).toBeInTheDocument()
    expect((await repository.getTrip(trip.id))?.dismissedNights).toEqual(['2026-03-13'])
    // The last day is not a night: no slot there.
    expect(within(await dayRegion(5)).queryByText('¿Dónde duermes esta noche?')).toBeNull()

    const day3 = await dayRegion(3)
    await user.click(within(day3).getByRole('button', { name: /^Añadir estancia/ }))
    const dialog = screen.getByRole('dialog', { name: 'Nueva estancia' })
    expect(field(dialog, 'Entrada')).toHaveValue('2026-03-14')
    expect(field(dialog, 'Salida')).toHaveValue('2026-03-15')
  })

  it('needs dates: an undated trip offers no stays', async () => {
    const undated = createTrip({ destination: 'Oporto' }, testDeps())
    renderAt(`/trips/${undated.id}`, await repositoryWith([undated]))
    expect(await screen.findByText('Las estancias necesitan las fechas del viaje.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Añadir estancia' })).toBeNull()
  })

  it('keeps stays beyond the drawn route reachable (Codex)', async () => {
    const long = tripSchema.parse({
      ...trip,
      dates: { start: '2026-01-01', end: '2027-03-01' },
      stays: [
        {
          id: '00000000-0000-4000-8000-0000000000aa',
          name: 'Cabaña de invierno',
          checkIn: '2027-02-01',
          checkOut: '2027-02-05',
          links: [],
          createdAt: trip.createdAt,
        },
      ],
    })
    const { user } = renderAt(`/trips/${long.id}`, await repositoryWith([long]))
    const open = await screen.findByRole(
      'button',
      { name: /Cabaña de invierno/ },
      { timeout: 15000 },
    )
    await user.click(open)
    expect(screen.getByRole('dialog', { name: 'Cabaña de invierno' })).toBeInTheDocument()
  }, 30000)

  it('shows a failed delete inside the stay sheet (PR review)', async () => {
    const repository = await repositoryWith([withStays])
    const { user } = renderAt(`/trips/${withStays.id}`, repository)
    const day4 = await dayRegion(4)
    await user.click(within(day4).getByRole('button', { name: /Salida · Hotel Alfama/ }))
    const sheet = screen.getByRole('dialog', { name: 'Hotel Alfama' })
    vi.spyOn(repository, 'saveTrip').mockRejectedValueOnce(new Error('disk'))
    await user.click(within(sheet).getByRole('button', { name: 'Borrar estancia' }))
    expect(await within(sheet).findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Hotel Alfama' })).toBeInTheDocument()
  })

  it('keeps check-in and check-out stops when sorting by cost (PR review 2)', async () => {
    const repository = await repositoryWith([withStays])
    const { user } = renderAt(`/trips/${withStays.id}`, repository)
    const day4 = await dayRegion(4)
    await user.selectOptions(screen.getByRole('combobox', { name: 'Ordenar' }), 'cost')
    expect(within(day4).getByRole('button', { name: /Salida · Hotel Alfama/ })).toBeInTheDocument()
    await user.type(screen.getByRole('searchbox', { name: 'Buscar actividades' }), 'zzz')
    await waitFor(() => {
      expect(within(day4).queryByRole('button', { name: /Salida · Hotel Alfama/ })).toBeNull()
    })
  })
})
