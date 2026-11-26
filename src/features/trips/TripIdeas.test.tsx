import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTrip, tripSchema, type Trip } from '../../domain'
import { lisbonTrip, testDeps } from '../../test/fixtures'
import {
  dayRegion,
  expandStop,
  plain,
  renderAt,
  repositoryWith,
  statusTexts,
} from '../../test/tripScreen'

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

/** Fixture: one idea, "Sintra"; day 3 (14 March) has "Oceanário". */
const trip = lisbonTrip()
const ideasRegion = () => screen.findByRole('region', { name: /^Ideas/ })
const tab = (name: string) =>
  within(screen.getByRole('navigation', { name: 'Secciones del viaje' })).getByRole('button', {
    name,
  })

function withIdeas(base: Trip, ideas: { title: string; cost?: number }[]): Trip {
  const { createId, now } = testDeps('2026-03-02T10:00:00.000Z')
  return tripSchema.parse({
    ...base,
    activities: [
      ...base.activities,
      ...ideas.map((idea) => ({
        id: createId().replace('4000-8000', '4000-9000'),
        date: null,
        links: [],
        createdAt: now().toISOString(),
        ...idea,
      })),
    ],
  })
}

async function stored(repository: Awaited<ReturnType<typeof repositoryWith>>, title: string) {
  const t = await repository.getTrip(trip.id)
  return t?.activities.find((a) => a.title === title)
}

describe('Ideas (TP-21)', () => {
  it('opens an undated trip on Ideas and adds ideas that survive a reload', async () => {
    const undated = createTrip({ destination: 'Oporto' }, testDeps())
    const repository = await repositoryWith([undated])
    const { user, unmount } = renderAt(`/trips/${undated.id}`, repository)

    const region = await ideasRegion()
    expect(tab('Ideas')).toHaveAttribute('aria-current', 'page')
    expect(tab('Ruta')).not.toHaveAttribute('aria-current')
    expect(
      within(region).getByText('Apunta aquí lo que te gustaría hacer aunque aún no sepas cuándo.'),
    ).toBeInTheDocument()

    await user.click(within(region).getByRole('button', { name: 'Nueva idea' }))
    const name = within(region).getByRole('textbox', { name: 'Nombre' })
    expect(name).toHaveFocus()
    await user.type(name, 'Livraria Lello{Enter}')

    expect(
      await within(region).findByRole('button', { name: /Livraria Lello/ }),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(statusTexts()).toContain('Idea añadida')
    })
    expect((await repository.getTrip(undated.id))?.activities[0]?.date).toBeNull()

    unmount()
    renderAt(`/trips/${undated.id}`, repository)
    expect(
      await within(await ideasRegion()).findByRole('button', { name: /Livraria Lello/ }),
    ).toBeInTheDocument()
  })

  it('opens a dated trip on the route and switches tabs with aria-current', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await dayRegion(1)
    expect(tab('Ruta')).toHaveAttribute('aria-current', 'page')
    await user.click(tab('Ideas'))
    expect(tab('Ideas')).toHaveAttribute('aria-current', 'page')
    expect(tab('Ideas')).toHaveFocus()
  })

  it('places an idea on a day with a time by keyboard, keeps its fields and offers undo', async () => {
    const priced = withIdeas(trip, [{ title: 'Museo del Azulejo', cost: 500 }])
    const sintra = priced.activities.find((a) => a.title === 'Sintra')
    if (!sintra) throw new Error('fixture')
    const repository = await repositoryWith([priced])
    const { user, unmount } = renderAt(`/trips/${trip.id}`, repository)

    const region = await ideasRegion()
    expect(plain(within(region).getByText(/en ideas/).textContent)).toContain('5 € en ideas')
    // Newest first: Museo del Azulejo, then Sintra. Place the first one.
    await expandStop(user, /Museo del Azulejo/)
    await user.click(screen.getByRole('button', { name: 'Colocar en un día…' }))

    const dialog = screen.getByRole('dialog', { name: 'Colocar «Museo del Azulejo»' })
    await user.click(within(dialog).getByRole('radio', { name: /^Día 2 / }))
    await user.type(within(dialog).getByRole('textbox', { name: /Hora/ }), '16:00')
    await user.click(within(dialog).getByRole('button', { name: 'Colocar' }))

    const day2 = await dayRegion(2)
    expect(
      await within(day2).findByRole('button', { name: /Museo del Azulejo/ }),
    ).toBeInTheDocument()
    expect(within(region).queryByRole('button', { name: /Museo del Azulejo/ })).toBeNull()
    // Focus moves on to the next idea so sorting can continue.
    expect(within(region).getByRole('button', { name: /Sintra/ })).toHaveFocus()
    // The cost leaves the ideas subtotal and joins the day.
    expect(within(region).queryByText(/en ideas/)).toBeNull()
    expect(plain(within(day2).getByRole('heading', { level: 2 }).textContent)).toContain('5 €')

    const placed = await stored(repository, 'Museo del Azulejo')
    expect(placed).toMatchObject({ date: '2026-03-13', time: '16:00', cost: 500 })

    const notice = screen.getByText('Colocada en el día 2').closest('div')
    if (!notice) throw new Error('notice')
    expect(within(notice).getByRole('button', { name: 'Ver en la ruta' })).toBeInTheDocument()
    await user.click(within(notice).getByRole('button', { name: 'Deshacer' }))
    expect(
      await within(region).findByRole('button', { name: /Museo del Azulejo/ }),
    ).toBeInTheDocument()
    await waitFor(async () => {
      expect((await stored(repository, 'Museo del Azulejo'))?.date).toBeNull()
    })

    unmount()
    renderAt(`/trips/${trip.id}`, repository)
    expect(
      await within(await ideasRegion()).findByRole('button', { name: /Museo del Azulejo/ }),
    ).toBeInTheDocument()
  })

  it('"Ver en la ruta" switches to the route and focuses the placed stop', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await user.click(await screen.findByRole('button', { name: 'Ideas' }))
    await expandStop(user, /Sintra/)
    await user.click(screen.getByRole('button', { name: 'Colocar en un día…' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('radio', { name: /^Día 3 / }))
    await user.click(within(dialog).getByRole('button', { name: 'Colocar' }))

    await user.click(await screen.findByRole('button', { name: 'Ver en la ruta' }))
    expect(tab('Ruta')).toHaveAttribute('aria-current', 'page')
    const day3 = await dayRegion(3)
    expect(within(day3).getByRole('button', { name: /Sintra/ })).toHaveFocus()
  })

  it('asks for a day before placing and explains that undated trips need dates', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, /Sintra/)
    await user.click(screen.getByRole('button', { name: 'Colocar en un día…' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Colocar' }))
    expect(within(dialog).getByText('Elige un día.')).toBeInTheDocument()
    expect(within(dialog).getByRole('radio', { name: /^Día 1 / })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Colocar en un día…' })).toHaveFocus()

    cleanup()
    const undated = withIdeas(createTrip({ destination: 'Oporto' }, testDeps()), [
      { title: 'Ribeira' },
    ])
    const second = await repositoryWith([undated])
    const view = renderAt(`/trips/${undated.id}`, second)
    await expandStop(view.user, /Ribeira/)
    await view.user.click(screen.getByRole('button', { name: 'Colocar en un día…' }))
    const needDates = screen.getByRole('dialog')
    expect(
      within(needDates).getByText('Para colocar ideas en días, el viaje necesita fechas.'),
    ).toBeInTheDocument()
    expect(within(needDates).getByRole('link', { name: 'Añadir fechas' })).toHaveAttribute(
      'href',
      `/trips/${undated.id}/edit`,
    )
  })

  it('returns a placed activity to ideas with all its data and focuses its day', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const day5 = await dayRegion(5)
    await expandStop(user, /Cena de despedida/)
    await user.click(screen.getByRole('button', { name: 'Devolver a ideas' }))

    const region = await ideasRegion()
    expect(
      await within(region).findByRole('button', { name: /Cena de despedida/ }),
    ).toBeInTheDocument()
    expect(within(day5).queryByRole('button', { name: /Cena de despedida/ })).toBeNull()
    expect(within(day5).getByRole('heading', { level: 2 })).toHaveFocus()
    expect(plain(within(region).getByText(/en ideas/).textContent)).toContain('45 € en ideas')
    const dinner = await stored(repository, 'Cena de despedida')
    expect(dinner).toMatchObject({ date: null, time: '21:00', cost: 4500, bookingCode: 'AB12' })
  })

  it('includes ideas in search and category filters', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const region = await ideasRegion()
    await user.type(screen.getByRole('searchbox', { name: 'Buscar actividades' }), 'sintra')
    await waitFor(() => {
      expect(screen.getByText('1 de 5 actividades coincide')).toBeInTheDocument()
    })
    expect(within(region).getByRole('button', { name: /Sintra/ })).toBeInTheDocument()

    await user.clear(screen.getByRole('searchbox', { name: 'Buscar actividades' }))
    await user.click(screen.getByRole('button', { name: 'Comida', pressed: false }))
    await waitFor(() => {
      expect(within(region).getByText('Ninguna idea coincide')).toBeInTheDocument()
    })
  })

  it('deletes an idea from its edit form', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const region = await ideasRegion()
    await expandStop(user, /Sintra/)
    await user.click(screen.getByRole('button', { name: 'Borrar actividad…' }))
    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getByText('Se borrará de Ideas. No se puede deshacer.'),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Borrar actividad' }))
    await waitFor(() => {
      expect(within(region).queryByRole('button', { name: /Sintra/ })).toBeNull()
    })
    expect(within(region).getByRole('heading', { name: /^Ideas/ })).toHaveFocus()
    expect(await stored(repository, 'Sintra')).toBeUndefined()
  })

  it('drops "Deshacer" once a later change could make it stale (review)', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, /Sintra/)
    await user.click(screen.getByRole('button', { name: 'Colocar en un día…' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('radio', { name: /^Día 3 / }))
    await user.click(within(dialog).getByRole('button', { name: 'Colocar' }))
    expect(await screen.findByRole('button', { name: 'Deshacer' })).toBeInTheDocument()

    // Delete the placed stop: undoing the placement would now fail.
    await expandStop(user, /Sintra/)
    await user.click(screen.getByRole('button', { name: 'Borrar actividad…' }))
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Borrar actividad' }),
    )
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Deshacer' })).toBeNull()
    })
  })

  it('"Ver en la ruta" lands on the day when a filter hides the stop (review)', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, /Sintra/)
    // Sintra stays visible while its panel is open, although the filter does not match it.
    await user.click(screen.getByRole('button', { name: 'Comida', pressed: false }))
    await user.click(screen.getByRole('button', { name: 'Colocar en un día…' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('radio', { name: /^Día 3 / }))
    await user.click(within(dialog).getByRole('button', { name: 'Colocar' }))
    await user.click(await screen.findByRole('button', { name: 'Ver en la ruta' }))
    expect(within(await dayRegion(3)).getByRole('heading', { level: 2 })).toHaveFocus()
    await waitFor(() => {
      expect(statusTexts().join(' ')).toContain('No coincide con la búsqueda o los filtros')
    })
  })

  it('keeps the draft when returning an activity to ideas (PR review)', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, /Cena de despedida/)
    const name = screen.getByRole('textbox', { name: 'Nombre' })
    await user.clear(name)
    await user.type(name, 'Cena en Alfama')
    await user.click(screen.getByRole('button', { name: 'Devolver a ideas' }))
    expect(
      await within(await ideasRegion()).findByRole('button', { name: /Cena en Alfama/ }),
    ).toBeInTheDocument()
    expect(await stored(repository, 'Cena en Alfama')).toMatchObject({ date: null, cost: 4500 })
  })

  it('does not move an activity whose draft is invalid (PR review)', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, /Cena de despedida/)
    const name = screen.getByRole('textbox', { name: 'Nombre' })
    await user.clear(name)
    await user.click(screen.getByRole('button', { name: 'Devolver a ideas' }))
    expect(name).toHaveFocus()
    expect(name).toHaveAccessibleDescription(/Escribe un nombre para la actividad\./)
    expect((await stored(repository, 'Cena de despedida'))?.date).toBe('2026-03-16')
  })

  it('keeps the draft when placing an idea, prefilling its draft time (PR review)', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, /Sintra/)
    await user.type(screen.getByRole('textbox', { name: /^Hora/ }), '0900')
    const name = screen.getByRole('textbox', { name: 'Nombre' })
    await user.clear(name)
    await user.type(name, 'Sintra y Pena')
    await user.click(screen.getByRole('button', { name: 'Colocar en un día…' }))
    const dialog = screen.getByRole('dialog', { name: 'Colocar «Sintra y Pena»' })
    expect(within(dialog).getByRole('textbox', { name: /Hora/ })).toHaveValue('09:00')
    await user.click(within(dialog).getByRole('radio', { name: /^Día 2 / }))
    await user.click(within(dialog).getByRole('button', { name: 'Colocar' }))
    expect(
      await within(await dayRegion(2)).findByRole('button', { name: /Sintra y Pena/ }),
    ).toBeInTheDocument()
    expect(await stored(repository, 'Sintra y Pena')).toMatchObject({
      date: '2026-03-13',
      time: '09:00',
    })
  })

  it('"Deshacer" goes back to the tab of the restored item (PR review)', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await user.click(await screen.findByRole('button', { name: 'Ideas' }))
    await expandStop(user, /Sintra/)
    await user.click(screen.getByRole('button', { name: 'Colocar en un día…' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('radio', { name: /^Día 3 / }))
    await user.click(within(dialog).getByRole('button', { name: 'Colocar' }))
    // Moving to Info first must not leave focus on a card hidden in another tab.
    await user.click(tab('Info'))
    await user.click(await screen.findByRole('button', { name: 'Deshacer' }))
    await waitFor(() => {
      expect(tab('Ideas')).toHaveAttribute('aria-current', 'page')
    })
    expect(within(await ideasRegion()).getByRole('button', { name: /Sintra/ })).toHaveFocus()
  })

  it('says where the matches are and links to the other tab (PR review)', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await dayRegion(1)
    await user.type(screen.getByRole('searchbox', { name: 'Buscar actividades' }), 'sintra')
    await waitFor(() => {
      expect(screen.getByText('0 en la ruta · 1 en Ideas')).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: 'Ver en Ideas' }))
    expect(tab('Ideas')).toHaveAttribute('aria-current', 'page')
    expect(within(await ideasRegion()).getByRole('heading', { name: /^Ideas/ })).toHaveFocus()
  })
})
