import { act, fireEvent, cleanup, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addStay, createActivity, createTrip, type Activity, type Trip } from '../../domain'
import { testDeps } from '../../test/fixtures'
import { strings } from '../../shared/strings'
import { renderAt, repositoryWith } from '../../test/tripScreen'

function setClock(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second = 0,
) {
  vi.setSystemTime(new Date(year, month, day, hour, minute, second))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  setClock(2026, 5, 1, 10, 15)
  // jsdom has no scrollIntoView; the itinerary calls it when a trip in progress opens.
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    value: vi.fn(),
    configurable: true,
    writable: true,
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
})

const deps = testDeps()
const trip = (...activities: Activity[]): Trip => ({
  ...createTrip({ destination: 'Oporto', dates: { start: '2026-06-01', end: '2026-06-02' } }, deps),
  activities,
})
const onDay1 = (title: string, time?: string, extra: Partial<Activity> = {}): Activity => ({
  ...createActivity({ title, date: '2026-06-01', ...(time ? { time } : {}) }, deps),
  ...extra,
})
const summary = () => screen.findByRole('region', { name: 'Siguiente' })

describe('Next activity (today)', () => {
  it('shows the next timed activity with its details', async () => {
    const t = trip(
      onDay1('Desayuno', '09:00'),
      onDay1('Librería Lello', '11:00', {
        location: { address: 'Rua das Carmelitas 144' },
        bookingCode: 'LL42',
        links: [
          {
            id: '2d5b8f1e-6a1c-4c53-9a47-0b9c1d2e3f40',
            url: 'https://www.livrarialello.pt/',
            label: 'Entradas',
          },
        ],
      }),
    )
    renderAt(`/trips/${t.id}`, await repositoryWith([t]))

    const region = await summary()
    expect(within(region).getByText('11:00')).toBeVisible()
    expect(within(region).getByText('Librería Lello')).toBeVisible()
    expect(within(region).getByText('Rua das Carmelitas 144')).toBeVisible()
    expect(within(region).getByText('LL42')).toBeVisible()
    expect(within(region).getByRole('button', { name: /Abrir en…/ })).toBeVisible()
    expect(within(region).getByRole('button', { name: /Copiar código/ })).toBeVisible()
    expect(within(region).getByRole('link', { name: /Entradas/ })).toBeVisible()
    expect(within(region).queryByText('Desayuno')).not.toBeInTheDocument()
  })

  it('copies the booking code', async () => {
    const t = trip(onDay1('Librería Lello', '11:00', { bookingCode: 'LL42' }))
    const { user } = renderAt(`/trips/${t.id}`, await repositoryWith([t]))
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    const region = await summary()
    await user.click(within(region).getByRole('button', { name: /Copiar código/ }))

    expect(writeText).toHaveBeenCalledWith('LL42')
    expect(screen.getAllByRole('status').some((el) => el.textContent === 'Código copiado')).toBe(
      true,
    )
  })

  it('breaks ties by itinerary order', async () => {
    const first = onDay1('Primera', '11:00', { createdAt: '2026-05-01T09:00:00.000Z' })
    const second = onDay1('Segunda', '11:00', { createdAt: '2026-05-01T10:00:00.000Z' })
    const t = trip(second, first)
    renderAt(`/trips/${t.id}`, await repositoryWith([t]))

    const region = await summary()
    expect(within(region).getByText('Primera')).toBeVisible()
    expect(within(region).queryByText('Segunda')).not.toBeInTheDocument()
  })

  it('shows only what the activity has', async () => {
    const t = trip(onDay1('Cena', '21:00', { bookingCode: 'XY9' }))
    renderAt(`/trips/${t.id}`, await repositoryWith([t]))

    const region = await summary()
    expect(within(region).getByText('21:00')).toBeVisible()
    expect(within(region).getByText('Cena')).toBeVisible()
    expect(within(region).getByText('XY9')).toBeVisible()
    expect(within(region).queryByRole('button', { name: /Abrir en…/ })).not.toBeInTheDocument()
    expect(within(region).queryByText('Enlaces guardados')).not.toBeInTheDocument()
  })

  it('says when nothing timed is left', async () => {
    const t = trip(onDay1('Madrugón', '08:00'), onDay1('Paseo sin hora'))
    renderAt(`/trips/${t.id}`, await repositoryWith([t]))

    const region = await summary()
    expect(region).toHaveTextContent('No quedan actividades con hora hoy.')
    const day = await screen.findByRole('region', { name: /^Día 1 / })
    expect(within(day).getByText('Paseo sin hora')).toBeVisible()
  })

  it('is absent on an empty day, a past trip and while searching', async () => {
    const empty = trip()
    const past = {
      ...createTrip(
        { destination: 'Lisboa', dates: { start: '2026-03-12', end: '2026-03-16' } },
        deps,
      ),
      activities: [
        { ...createActivity({ title: 'Torre', date: '2026-03-12', time: '09:00' }, deps) },
      ],
    }
    const view = renderAt(`/trips/${empty.id}`, await repositoryWith([empty, past]))
    await screen.findByRole('region', { name: /^Día 1 / })
    expect(screen.queryByRole('region', { name: 'Siguiente' })).not.toBeInTheDocument()
    view.unmount()

    renderAt(`/trips/${past.id}`, await repositoryWith([past]))
    await screen.findByRole('region', { name: /^Día 1 / })
    expect(screen.queryByRole('region', { name: 'Siguiente' })).not.toBeInTheDocument()
    cleanup()

    const t = trip(onDay1('Librería Lello', '11:00'))
    const { user } = renderAt(`/trips/${t.id}`, await repositoryWith([t]))
    await summary()
    await user.type(screen.getByRole('searchbox', { name: 'Buscar actividades' }), 'Lello')
    expect(screen.queryByRole('region', { name: 'Siguiente' })).not.toBeInTheDocument()
  })

  it('stays readable offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const t = trip(
      onDay1('Librería Lello', '11:00', {
        location: { address: 'Rua das Carmelitas 144' },
        bookingCode: 'LL42',
        links: [
          { id: '2d5b8f1e-6a1c-4c53-9a47-0b9c1d2e3f40', url: 'https://www.livrarialello.pt/' },
        ],
      }),
    )
    const { user } = renderAt(`/trips/${t.id}`, await repositoryWith([t]))

    const region = await summary()
    expect(within(region).getByText('11:00')).toBeVisible()
    expect(within(region).getByText('Rua das Carmelitas 144')).toBeVisible()
    expect(within(region).getByText('LL42')).toBeVisible()
    expect(within(region).getByText(/los mapas necesitan conexión/)).toBeVisible()
    expect(within(region).getByText(/estos enlaces se abrirán/)).toBeVisible()
    await user.click(within(region).getByRole('button', { name: /Copiar código/ }))
    expect(screen.getAllByRole('status').some((el) => el.textContent === 'Código copiado')).toBe(
      true,
    )
  })

  it('follows the clock on return', async () => {
    const t = trip(onDay1('Librería Lello', '11:00'), {
      ...createActivity({ title: 'Ribeira', date: '2026-06-02', time: '11:00' }, deps),
    })
    renderAt(`/trips/${t.id}`, await repositoryWith([t]))
    expect(await summary()).toHaveTextContent('Librería Lello')

    setClock(2026, 5, 2, 9, 0)
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    const region = await screen.findByRole('region', { name: 'Siguiente' })
    expect(await within(region).findByText('Ribeira')).toBeVisible()
    const day2 = await screen.findByRole('region', { name: /^Día 2 / })
    expect(within(day2).getByText('Hoy')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Hoy' })).toBeVisible()
    expect(screen.getByText(strings.trip.dayOfTrip(2, 2))).toBeVisible()
    expect(within(day2).getByRole('region', { name: 'Siguiente' })).toBe(region)
  })

  it('moves focus to the trip title when the trip ends under a focused "Hoy" button', async () => {
    setClock(2026, 5, 2, 10, 0)
    const t = trip(onDay1('Librería Lello', '11:00'))
    renderAt(`/trips/${t.id}`, await repositoryWith([t]))
    const button = await screen.findByRole('button', { name: 'Hoy' })
    act(() => {
      button.focus()
    })

    setClock(2026, 5, 3, 9, 0)
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    expect(screen.queryByRole('button', { name: 'Hoy' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('leaves focus alone at midnight when no focused control goes away', async () => {
    setClock(2026, 5, 1, 23, 59)
    const t = trip(onDay1('Librería Lello', '11:00'))
    renderAt(`/trips/${t.id}`, await repositoryWith([t]))
    await screen.findByRole('button', { name: 'Hoy' })
    act(() => {
      ;(document.activeElement as HTMLElement | null)?.blur()
    })
    expect(document.body).toHaveFocus()

    setClock(2026, 5, 2, 0, 0)
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    expect(await screen.findByText(strings.trip.dayOfTrip(2, 2))).toBeVisible()
    expect(document.body).toHaveFocus()
  })

  it('comes before the night stay in reading and Tab order', async () => {
    const t = addStay(
      trip(onDay1('Librería Lello', '11:00', { bookingCode: 'LL42' })),
      { name: 'Apartamento Ribeira', checkIn: '2026-06-01', checkOut: '2026-06-02', links: [] },
      deps,
    )
    renderAt(`/trips/${t.id}`, await repositoryWith([t]))
    const region = await summary()
    const day1 = await screen.findByRole('region', { name: /^Día 1 / })
    const stay = within(day1).getByText(strings.stays.sleepingAt('Apartamento Ribeira'))

    expect(region.compareDocumentPosition(stay) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('does not take focus when one sync removes an outside stop and changes the next activity', async () => {
    setClock(2026, 5, 1, 10, 0)
    const first = onDay1('Primera', '11:00')
    const museum = onDay1('Museo', '15:00')
    const t = trip(first, onDay1('Segunda', '11:30'), museum)
    const repository = await repositoryWith([t])
    renderAt(`/trips/${t.id}`, repository)
    const region = await summary()
    expect(within(region).getByText('Primera')).toBeVisible()
    act(() => {
      screen.getByRole('button', { name: /Museo/ }).focus()
    })

    // Another device deletes the focused stop and moves "Primera" after "Segunda".
    await repository.saveTrip({
      ...t,
      activities: t.activities
        .filter((a) => a.id !== museum.id)
        .map((a) => (a.id === first.id ? { ...a, time: '12:00' } : a)),
      updatedAt: '2026-06-01T09:00:00.000Z',
    })
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      await Promise.resolve()
    })

    expect(await within(region).findByText('Segunda')).toBeVisible()
    expect(screen.queryByRole('button', { name: /Museo/ })).not.toBeInTheDocument()
    expect(document.body).toHaveFocus()
  })

  it('does not take focus on the minute for a control another update removed', async () => {
    setClock(2026, 5, 1, 10, 59, 30)
    const museum = onDay1('Museo', '15:00')
    const t = trip(onDay1('Primera', '10:59'), onDay1('Segunda', '11:00'), museum)
    const repository = await repositoryWith([t])
    renderAt(`/trips/${t.id}`, repository)
    const region = await summary()
    act(() => {
      screen.getByRole('button', { name: /Museo/ }).focus()
    })

    // Another device deletes the focused stop; the refresh on return removes it.
    await repository.saveTrip({
      ...t,
      activities: t.activities.filter((a) => a.id !== museum.id),
      updatedAt: '2026-06-01T09:00:00.000Z',
    })
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Museo/ })).not.toBeInTheDocument()
    })
    expect(document.body).toHaveFocus()

    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    setClock(2026, 5, 1, 10, 59, 30)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31_000)
    })

    expect(within(region).getByText('Segunda')).toBeVisible()
    expect(document.body).toHaveFocus()
  })

  it('moves to the next activity on the minute without keeping the copy note', async () => {
    setClock(2026, 5, 1, 10, 59, 30)
    const t = trip(
      onDay1('Primera', '10:59', { bookingCode: 'LL42' }),
      onDay1('Segunda', '11:00', { bookingCode: 'XY9' }),
    )
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    renderAt(`/trips/${t.id}`, await repositoryWith([t]))
    // After renderAt: its user-event setup installs its own clipboard.
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const region = await summary()

    // The page is loaded; from here the minute timer is fake, re-armed by a return to the tab.
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    setClock(2026, 5, 1, 10, 59, 30)
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    expect(within(region).getByText('LL42')).toBeVisible()
    await act(async () => {
      fireEvent.click(within(region).getByRole('button', { name: /Copiar código/ }))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(within(region).getByText(/No se ha podido copiar/)).toBeVisible()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(31_000)
    })

    const next = screen.getByRole('region', { name: 'Siguiente' })
    expect(within(next).getByText('11:00')).toBeVisible()
    expect(within(next).getByText('XY9')).toBeVisible()
    expect(within(next).queryByText(/LL42/)).not.toBeInTheDocument()
    expect(within(next).queryByText(/No se ha podido copiar/)).not.toBeInTheDocument()
  })

  it('keeps focus in the summary when the minute replaces the focused control', async () => {
    setClock(2026, 5, 1, 10, 59, 30)
    const t = trip(
      onDay1('Primera', '10:59', { bookingCode: 'LL42' }),
      onDay1('Segunda', '11:00', { bookingCode: 'XY9' }),
    )
    renderAt(`/trips/${t.id}`, await repositoryWith([t]))
    const region = await summary()

    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    setClock(2026, 5, 1, 10, 59, 30)
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    act(() => {
      within(region)
        .getByRole('button', { name: /Copiar código/ })
        .focus()
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(31_000)
    })

    expect(within(region).getByText('XY9')).toBeVisible()
    expect(within(region).getByRole('heading', { name: 'Siguiente' })).toHaveFocus()
  })
})
