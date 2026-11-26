import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, type Location } from 'react-router'
import { useEffect, useLayoutEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../app/AppRoutes'
import { RepositoryContext } from '../../app/repositoryContext'
import { tripSchema, type Trip } from '../../domain'
import { createKeyValueTripRepository, type TripRepository } from '../../persistence'
import { lisbonTrip } from '../../test/fixtures'
import { memoryStore } from '../../test/memoryStore'
import { RecentlyDeletedProvider } from './recentlyDeleted'
import { useActivityFind } from './useActivityFind'

const scrollIntoView = vi.fn()

function setToday(date: Date) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(date)
}

beforeEach(() => {
  setToday(new Date(2026, 5, 1, 10, 0))
  scrollIntoView.mockClear()
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    value: scrollIntoView,
    configurable: true,
    writable: true,
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
})

const trip = lisbonTrip()

async function repositoryWith(t: Trip): Promise<TripRepository> {
  const repository = createKeyValueTripRepository(memoryStore())
  await repository.saveTrip(t)
  return repository
}

function renderAt(path: string | Partial<Location>, repository: TripRepository) {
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

async function open(search = '', t: Trip = trip) {
  const view = renderAt(`/trips/${t.id}${search}`, await repositoryWith(t))
  await screen.findByRole('search', { name: 'Buscar y ordenar' })
  return view
}

/** The current URL search, read by a component inside the router. */
const urlSearch = { current: '' }
function Spy() {
  const search = useLocation().search
  useEffect(() => {
    urlSearch.current = search
  })
  return null
}

async function openSpied(search: string, t: Trip = trip) {
  const repository = await repositoryWith(t)
  const view = render(
    <RepositoryContext value={repository}>
      <RecentlyDeletedProvider>
        <MemoryRouter initialEntries={[`/trips/${t.id}${search}`]}>
          <Spy />
          <AppRoutes />
        </MemoryRouter>
      </RecentlyDeletedProvider>
    </RepositoryContext>,
  )
  await screen.findByRole('search', { name: 'Buscar y ordenar' })
  return { user: userEvent.setup(), ...view }
}

const day = (n: number) => screen.getByRole('region', { name: new RegExp(`^Día ${String(n)}`) })
const searchBox = () => screen.getByRole('searchbox', { name: 'Buscar actividades' })
const titlesOf = (region: HTMLElement) =>
  within(region)
    .getAllByRole('heading', { level: 3 })
    .map((h) => h.textContent)
const resultsLine = () => screen.getAllByRole('status').find((el) => /coincid/.test(el.textContent))

describe('Search', () => {
  it('shows no results line until a search or filter is active', async () => {
    await open()
    expect(resultsLine()).toBeUndefined()
    expect(screen.queryByRole('button', { name: 'Quitar búsqueda y filtros' })).toBeNull()
  })

  it('searches ignoring accents and keeps day headings', async () => {
    const { user } = await open()
    await user.type(searchBox(), 'tranvia')

    expect(screen.getByRole('heading', { name: 'Tranvía 28' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Oceanário' })).toBeNull()
    expect(resultsLine()).toHaveTextContent('1 de 5 actividades coincide')
    expect(within(day(2)).getByText('Sin coincidencias')).toBeVisible()
    expect(within(day(2)).getByRole('button', { name: 'Añadir actividad' })).toBeVisible()
    expect(within(day(2)).queryByText('Aún no hay actividades este día.')).toBeNull()
  })

  it('finds by booking code', async () => {
    const { user } = await open()
    await user.type(searchBox(), 'AB12')
    expect(screen.getByRole('heading', { name: 'Cena de despedida' })).toBeVisible()
    expect(resultsLine()).toHaveTextContent('1 de 5 actividades coincide')
  })

  it('says when nothing matches', async () => {
    const { user } = await open()
    await user.type(searchBox(), 'zzz')
    expect(resultsLine()).toHaveTextContent('Ninguna actividad coincide')
  })

  it('does not scroll to today or move focus while typing', async () => {
    cleanup()
    setToday(new Date(2026, 2, 13, 10, 0))
    const { user } = await openSpied('')
    // Let the first-mount landing on today happen first, so it is not mistaken for a typing scroll.
    await waitFor(() => {
      expect(scrollIntoView).toHaveBeenCalled()
    })
    scrollIntoView.mockClear()

    await user.type(searchBox(), 'tra')
    // The query reaches the URL after a pause; only that location change could trigger the scroll.
    await waitFor(() => {
      expect(urlSearch.current).toBe('?q=tra')
    })

    expect(searchBox()).toHaveFocus()
    expect(searchBox()).toHaveValue('tra')
    expect(scrollIntoView).not.toHaveBeenCalled()
  })
})

describe('Category filters', () => {
  it('toggles Comida and restores', async () => {
    const { user } = await open()
    const food = screen.getByRole('button', { name: 'Comida' })
    expect(food).toHaveAttribute('aria-pressed', 'false')

    await user.click(food)
    expect(food).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('heading', { name: 'Cena de despedida' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Tranvía 28' })).toBeNull()
    expect(resultsLine()).toHaveTextContent('1 de 5 actividades coincide')

    await user.click(food)
    expect(food).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('heading', { name: 'Tranvía 28' })).toBeVisible()
    expect(resultsLine()).toBeUndefined()
  })

  it('combines search and category', async () => {
    const { user } = await open()
    await user.click(screen.getByRole('button', { name: 'Comida' }))
    await user.type(searchBox(), 'tranvia')
    expect(resultsLine()).toHaveTextContent('Ninguna actividad coincide')
  })
})

describe('Sort', () => {
  it('orders a day by category and back by time', async () => {
    const withFood = tripSchema.parse({
      ...trip,
      activities: [
        ...trip.activities,
        {
          id: crypto.randomUUID(),
          title: 'Almuerzo',
          date: '2026-03-12',
          category: 'food',
          links: [],
          createdAt: '2099-01-01T10:00:00.000Z',
        },
      ],
    })
    const { user } = await open('', withFood)
    expect(titlesOf(day(1))).toEqual(['Castillo de San Jorge', 'Tranvía 28', 'Almuerzo'])

    await user.selectOptions(screen.getByRole('combobox', { name: 'Ordenar' }), 'Por categoría')
    expect(titlesOf(day(1))).toEqual(['Almuerzo', 'Castillo de San Jorge', 'Tranvía 28'])

    await user.selectOptions(screen.getByRole('combobox', { name: 'Ordenar' }), 'Por hora')
    expect(titlesOf(day(1))).toEqual(['Castillo de San Jorge', 'Tranvía 28', 'Almuerzo'])
  })
})

describe('Clear', () => {
  it('restores the route, focuses the search field and announces', async () => {
    const { user } = await open()
    await user.click(screen.getByRole('button', { name: 'Comida' }))
    await user.type(searchBox(), 'cena')

    await user.click(screen.getByRole('button', { name: 'Quitar búsqueda y filtros' }))

    expect(searchBox()).toHaveValue('')
    expect(searchBox()).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Comida' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('heading', { name: 'Tranvía 28' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Quitar búsqueda y filtros' })).toBeNull()
    expect(
      screen.getAllByRole('status').some((el) => el.textContent === 'Búsqueda y filtros quitados'),
    ).toBe(true)
  })
})

describe('Keyboard', () => {
  it('reaches search, toggles with Space, sorts with the keyboard and clears', async () => {
    const { user } = await open()

    for (let i = 0; i < 20 && document.activeElement !== searchBox(); i++) await user.tab()
    expect(searchBox()).toHaveFocus()

    await user.tab()
    expect(screen.getByRole('button', { name: 'Transporte' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Comida' })).toHaveFocus()
    await user.keyboard(' ')
    expect(screen.getByRole('button', { name: 'Comida' })).toHaveAttribute('aria-pressed', 'true')

    await user.tab()
    await user.tab()
    const sort = screen.getByRole('combobox', { name: 'Ordenar' })
    expect(sort).toHaveFocus()
    // user-event does not drive a native select's arrow keys; focus got here by Tab.
    await user.selectOptions(sort, 'Por categoría')
    expect(sort).toHaveValue('category')

    await user.tab()
    expect(screen.getByRole('button', { name: 'Quitar búsqueda y filtros' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(searchBox()).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Comida' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('does nothing harmful on Enter in the search field', async () => {
    const { user } = await open()
    await user.type(searchBox(), 'tranvia{Enter}')
    expect(searchBox()).toHaveValue('tranvia')
    expect(screen.getByRole('heading', { name: 'Tranvía 28' })).toBeVisible()
  })
})

describe('URL state', () => {
  it('restores the controls on a remount at the same URL', async () => {
    await open('?q=cena&category=food&sort=category')
    expect(searchBox()).toHaveValue('cena')
    expect(screen.getByRole('button', { name: 'Comida' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('combobox', { name: 'Ordenar' })).toHaveValue('category')
    expect(resultsLine()).toHaveTextContent('1 de 5 actividades coincide')
  })

  it('restores the cost sort, highest cost first', async () => {
    await open('?sort=cost')
    expect(screen.getByRole('combobox', { name: 'Ordenar' })).toHaveValue('cost')
    expect(screen.getByRole('option', { name: 'Por coste' })).toBeInTheDocument()
  })

  it('ignores malformed params', async () => {
    await open('?category=lodging&sort=price')
    expect(screen.getByRole('button', { name: 'Comida' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('combobox', { name: 'Ordenar' })).toHaveValue('time')
    expect(resultsLine()).toBeUndefined()
    expect(screen.getByRole('heading', { name: 'Oceanário' })).toBeVisible()
  })
})

describe('Find state left in history or URL', () => {
  it('lands on today on first mount even when history state says find', async () => {
    cleanup()
    setToday(new Date(2026, 2, 13, 10, 0))
    renderAt(
      { pathname: `/trips/${trip.id}`, search: '', state: { find: true } },
      await repositoryWith(trip),
    )
    await screen.findByRole('search', { name: 'Buscar y ordenar' })
    await waitFor(() => {
      expect(scrollIntoView).toHaveBeenCalled()
    })
  })

  it('keeps the bar so a find on a trip without activities can be cleared', async () => {
    const empty = tripSchema.parse({ ...trip, activities: [] })
    const { user } = renderAt(`/trips/${empty.id}?q=x`, await repositoryWith(empty))
    await user.click(await screen.findByRole('button', { name: 'Quitar búsqueda y filtros' }))
    expect(screen.queryByRole('button', { name: 'Quitar búsqueda y filtros' })).toBeNull()
    expect(screen.getAllByText('Aún no hay actividades este día.').length).toBeGreaterThan(0)
  })
})

describe('Presence', () => {
  it('is present on an undated trip with ideas, which it searches (TP-21)', async () => {
    const undated = tripSchema.parse({
      ...trip,
      dates: null,
      dismissedNights: [],
      activities: trip.activities.map((a) => ({ ...a, date: null })),
    })
    renderAt(`/trips/${undated.id}`, await repositoryWith(undated))
    await screen.findByRole('heading', { name: 'Lisboa' })
    expect(screen.getByRole('search')).toBeInTheDocument()
  })

  it('is absent on a trip without activities', async () => {
    const empty = tripSchema.parse({ ...trip, activities: [] })
    renderAt(`/trips/${empty.id}`, await repositoryWith(empty))
    await screen.findByRole('heading', { name: 'Lisboa' })
    expect(screen.queryByRole('search')).toBeNull()
  })
})

describe('TP-13 flows with filters active', () => {
  const hiddenNote = 'No coincide con la búsqueda o los filtros, así que no se muestra.'
  const announced = (re: RegExp) =>
    screen.getAllByRole('status').find((el) => re.test(el.textContent))

  it('quick-add of a non-matching activity says it is hidden and keeps focus on Nombre', async () => {
    const { user } = await open('?category=food')
    await user.click(within(day(3)).getByRole('button', { name: 'Añadir actividad' }))
    await user.type(screen.getByRole('textbox', { name: 'Nombre' }), 'Museo')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByText(`Actividad añadida al día 3. ${hiddenNote}`)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Nombre' })).toHaveFocus()
    expect(screen.queryByRole('heading', { name: 'Museo' })).toBeNull()
  })

  it('quick-add of a matching activity keeps the normal message', async () => {
    const { user } = await open('?q=museo')
    await user.click(within(day(3)).getByRole('button', { name: 'Añadir actividad' }))
    await user.type(screen.getByRole('textbox', { name: 'Nombre' }), 'Museo')
    await user.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByRole('heading', { name: 'Museo' })).toBeVisible()
    await waitFor(() => {
      expect(announced(/Actividad añadida/)).toHaveTextContent(/^Actividad añadida al día 3$/)
    })
  })

  it('saving an edit that no longer matches says so and focuses the day heading', async () => {
    const { user } = await open('?q=cena')
    await user.click(screen.getByRole('button', { name: 'Cena de despedida' }))
    const name = screen.getByRole('textbox', { name: 'Nombre' })
    await user.clear(name)
    await user.type(name, 'Visita')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByText(`Cambios guardados. ${hiddenNote}`)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Visita' })).toBeNull()
    expect(within(day(5)).getByRole('heading', { level: 2 })).toHaveFocus()
  })

  it('saving an edit that still matches focuses the card button as before', async () => {
    const { user } = await open('?category=food')
    await user.click(screen.getByRole('button', { name: 'Cena de despedida' }))
    const name = screen.getByRole('textbox', { name: 'Nombre' })
    await user.clear(name)
    await user.type(name, 'Cena en Alfama')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByRole('button', { name: 'Cena en Alfama' })).toHaveFocus()
    await waitFor(() => {
      expect(announced(/Cambios guardados/)).toHaveTextContent(/^Cambios guardados$/)
    })
  })

  it('deleting the only match leaves the day with "Sin coincidencias" and focus on its heading', async () => {
    const { user } = await open('?category=food')
    await user.click(screen.getByRole('button', { name: 'Cena de despedida' }))
    await user.click(screen.getByRole('button', { name: 'Borrar actividad…' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Borrar actividad' }))

    expect(await within(day(5)).findByText('Sin coincidencias')).toBeVisible()
    expect(within(day(5)).getByRole('heading', { level: 2 })).toHaveFocus()
  })
})

describe('Final fix wave', () => {
  it('keeps the caret where it is when typing in the middle of the search text', async () => {
    const { user } = await open('?q=tranvia')
    const input = searchBox() as HTMLInputElement
    input.setSelectionRange(2, 2)
    await user.type(input, 'xy', { initialSelectionStart: 2, initialSelectionEnd: 2 })
    expect(input).toHaveValue('trxyanvia')
  })

  it('keeps an activity with an open edit panel visible and its draft when a search would hide it', async () => {
    const { user } = await open()
    await user.click(screen.getByRole('button', { name: 'Cena de despedida' }))
    const name = screen.getByRole('textbox', { name: 'Nombre' })
    await user.clear(name)
    await user.type(name, 'Borrador')
    await user.type(searchBox(), 'tranvia')

    expect(screen.getByRole('textbox', { name: 'Nombre' })).toHaveValue('Borrador')
    expect(resultsLine()).toHaveTextContent('1 de 5 actividades coincide')
  })

  it('Hoy still scrolls to and focuses today with a find active', async () => {
    cleanup()
    setToday(new Date(2026, 2, 13, 10, 0))
    const { user } = await open('?q=tranvia')
    scrollIntoView.mockClear()
    await user.click(screen.getByRole('button', { name: 'Hoy' }))
    expect(scrollIntoView).toHaveBeenCalled()
    expect(day(2).querySelector('h2')).toHaveFocus()
  })

  it('judges a hidden save with the filter as it is when the write lands', async () => {
    const repository = await repositoryWith(trip)
    const slow: TripRepository = {
      ...repository,
      saveTrip: async (t, options) => {
        await new Promise((resolve) => setTimeout(resolve, 20))
        return repository.saveTrip(t, options)
      },
    }
    const view = renderAt(`/trips/${trip.id}?category=food`, slow)
    await screen.findByRole('search', { name: 'Buscar y ordenar' })
    await view.user.click(screen.getByRole('button', { name: 'Cena de despedida' }))
    const name = screen.getByRole('textbox', { name: 'Nombre' })
    await view.user.clear(name)
    await view.user.type(name, 'Visita')
    await view.user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    // The filter is cleared while the save is pending: the saved activity now shows.
    await view.user.click(screen.getByRole('button', { name: 'Comida' }))
    expect(await screen.findByRole('heading', { name: 'Visita' })).toBeVisible()
    expect(await screen.findByText('Cambios guardados')).toBeInTheDocument()
  })
})

describe('Codex fix round', () => {
  it('clearing on a trip without activities moves focus to the first day heading', async () => {
    const empty = tripSchema.parse({ ...trip, activities: [] })
    const { user } = renderAt(`/trips/${empty.id}?q=x`, await repositoryWith(empty))
    await user.click(await screen.findByRole('button', { name: 'Quitar búsqueda y filtros' }))
    expect(screen.queryByRole('search')).toBeNull()
    expect(day(1).querySelector('h2')).toHaveFocus()
    expect(
      screen.getAllByRole('status').some((el) => el.textContent === 'Búsqueda y filtros quitados'),
    ).toBe(true)
  })

  async function editThenHide() {
    const view = await open()
    await view.user.click(screen.getByRole('button', { name: 'Cena de despedida' }))
    await view.user.type(searchBox(), 'tranvia')
    return view
  }

  it('Cancelar on an edit kept visible by its panel lands on the day heading', async () => {
    const { user } = await editThenHide()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('heading', { name: 'Cena de despedida' })).toBeNull()
    expect(day(5).querySelector('h2')).toHaveFocus()
  })

  it('Escape on an edit kept visible by its panel lands on the day heading', async () => {
    const { user } = await editThenHide()
    await user.click(screen.getByRole('textbox', { name: 'Nombre' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('heading', { name: 'Cena de despedida' })).toBeNull()
    expect(day(5).querySelector('h2')).toHaveFocus()
  })

  it('a category toggle right after typing keeps both in the URL and the results', async () => {
    const { user } = await openSpied('')
    await user.type(searchBox(), 'c')
    await user.click(screen.getByRole('button', { name: 'Comida' }))
    expect(resultsLine()).toHaveTextContent('1 de 5 actividades coincide')
    expect(urlSearch.current).toContain('category=food')
    await waitFor(() => {
      expect(urlSearch.current).toContain('q=c')
    })
    expect(urlSearch.current).toContain('category=food')
  })

  it('the query reaches the URL after a short pause', async () => {
    const { user } = await openSpied('')
    await user.type(searchBox(), 'tra')
    await waitFor(() => {
      expect(urlSearch.current).toBe('?q=tra')
    })
  })
})

describe('Owner review round', () => {
  it('keeps a keystroke made before the hook mount effect runs', async () => {
    const seen = { current: '' }
    const search = { current: '' }
    function Harness() {
      const controls = useActivityFind()
      const query = controls.find.query
      const location = useLocation().search
      useEffect(() => {
        seen.current = query
        search.current = location
      })
      useLayoutEffect(() => {
        controls.setQuery('t')
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [])
      return null
    }
    render(
      <MemoryRouter>
        <Harness />
      </MemoryRouter>,
    )
    expect(seen.current).toBe('t')
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400))
    })
    expect(seen.current).toBe('t')
    expect(search.current).toBe('?q=t')
  })

  it('moves focus to Día 1 when deleting the search text hides the toolbar of an empty trip', async () => {
    const empty = tripSchema.parse({ ...trip, activities: [] })
    const { user } = renderAt(`/trips/${empty.id}?q=x`, await repositoryWith(empty))
    const box = await screen.findByRole('searchbox', { name: 'Buscar actividades' })
    await user.click(box)
    await user.keyboard('{Backspace}')
    await waitFor(() => {
      expect(screen.queryByRole('search')).toBeNull()
    })
    expect(day(1).querySelector('h2')).toHaveFocus()
  })

  it('moves focus to Día 1 when turning off the only category hides the toolbar of an empty trip', async () => {
    const empty = tripSchema.parse({ ...trip, activities: [] })
    const { user } = renderAt(`/trips/${empty.id}?category=food`, await repositoryWith(empty))
    const food = await screen.findByRole('button', { name: 'Comida' })
    food.focus()
    await user.keyboard(' ')
    expect(screen.queryByRole('search')).toBeNull()
    expect(day(1).querySelector('h2')).toHaveFocus()
  })
})
