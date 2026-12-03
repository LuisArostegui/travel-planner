import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { tripSchema, type Trip } from '../../domain'
import { strings } from '../../shared/strings'
import { lisbonTrip, testDeps } from '../../test/fixtures'
import { dayRegion, renderAt, repositoryWith, statusTexts, type User } from '../../test/tripScreen'
import { createDayMap, type DayMapHandle } from './leafletMap'

// The real map needs a layout engine and the network: these tests check what the app hands to it.
vi.mock('./leafletMap', () => ({ createDayMap: vi.fn() }))

const castle = { latitude: 38.7139, longitude: -9.1334 }
const hotel = { latitude: 38.7108, longitude: -9.1301 }

let handle: Record<keyof DayMapHandle, Mock<() => void>>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 10, 0))
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    value: vi.fn(),
    configurable: true,
    writable: true,
  })
  handle = {
    zoomIn: vi.fn<() => void>(),
    zoomOut: vi.fn<() => void>(),
    refresh: vi.fn<() => void>(),
    destroy: vi.fn<() => void>(),
  }
  vi.mocked(createDayMap).mockImplementation(() => handle)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
})

/**
 * Lisbon 12-16 March. Day 1 has a located castle at 09:00, a viewpoint "hacia las 14:00" with
 * only an address, the hotel check-in at 15:00 and an untimed tram without a location.
 * Day 2 has one located and one unlocated activity; day 3 has one activity without a location.
 */
function mapTrip(): Trip {
  const { createId, now } = testDeps()
  const stamp = now().toISOString()
  const activity = (title: string, date: string, extra: Record<string, unknown> = {}) => ({
    id: createId(),
    title,
    date,
    links: [],
    createdAt: stamp,
    ...extra,
  })
  return tripSchema.parse({
    ...lisbonTrip(),
    activities: [
      activity('Castillo de San Jorge', '2026-03-12', {
        time: '09:00',
        location: { coordinates: castle },
      }),
      activity('Mirador', '2026-03-12', {
        approxTime: '14:00',
        location: { address: 'Rua das Portas 3' },
      }),
      activity('Tranvía 28', '2026-03-12'),
      activity('Paseo', '2026-03-13', { time: '10:00', location: { coordinates: castle } }),
      activity('Café', '2026-03-13', { time: '12:00' }),
      activity('Oceanário', '2026-03-14', { time: '11:00' }),
    ],
    stays: [
      {
        id: createId(),
        name: 'Hotel Alfama',
        checkIn: '2026-03-12',
        checkOut: '2026-03-15',
        checkInTime: '15:00',
        location: { coordinates: hotel },
        links: [],
        createdAt: stamp,
      },
    ],
    dismissedNights: ['2026-03-12', '2026-03-13', '2026-03-14', '2026-03-15'],
  })
}

const mapButton = (day: HTMLElement) => within(day).getByRole('button', { name: /^Mapa ?del día/ })
const rows = (dialog: HTMLElement) =>
  within(within(dialog).getByRole('list')).getAllByRole('listitem')

async function openMap(user: User, dayNumber: number) {
  const day = await dayRegion(dayNumber)
  const opener = mapButton(day)
  await user.click(opener)
  return {
    opener,
    dialog: await screen.findByRole('dialog', { name: `Mapa del día ${String(dayNumber)}` }),
  }
}

async function setup(trip: Trip = mapTrip()) {
  const repository = await repositoryWith([trip])
  return renderAt(`/trips/${trip.id}`, repository)
}

function setOnline(value: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value)
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'))
  })
}

describe('Day map (TP-30)', () => {
  it('lists the day numbered in route order with times and what each stop lacks', async () => {
    const { user } = await setup()
    const { dialog } = await openMap(user, 1)
    expect(dialog).toHaveAccessibleName('Mapa del día 1')
    const list = within(dialog).getByRole('list', { name: 'Paradas del día 1' })
    expect(list).toBeInTheDocument()
    const items = rows(dialog).map((row) => row.textContent)
    expect(items).toHaveLength(4)
    expect(items[0]).toMatch(/^1.*09:00.*Castillo de San Jorge/)
    expect(items[1]).toMatch(/^2.*hacia las 14:00.*Mirador.*Rua das Portas 3.*Solo dirección/)
    expect(items[2]).toMatch(/^3.*15:00.*Entrada · Hotel Alfama/)
    expect(items[3]).toMatch(/^4.*Sin hora.*Tranvía 28.*Sin ubicación/)
    expect(items[0]).not.toMatch(/Solo dirección|Sin ubicación/)
  })

  it('gives the map the located stops as pins and the line in order', async () => {
    const { user } = await setup()
    await openMap(user, 1)
    await waitFor(() => {
      expect(createDayMap).toHaveBeenCalledTimes(1)
    })
    const [container, data, onTilesFailed] = vi.mocked(createDayMap).mock.calls[0] ?? []
    expect(container).toBeInstanceOf(HTMLElement)
    expect(data).toEqual({
      pins: [
        { coordinates: castle, numbers: [1], stay: false },
        { coordinates: hotel, numbers: [3], stay: true },
      ],
      line: [castle, hotel],
    })
    expect(onTilesFailed).toBeTypeOf('function')
  })

  it('counts the stops to locate, in singular and plural', async () => {
    const { user } = await setup()
    const first = await openMap(user, 1)
    expect(within(first.dialog).getByText('Faltan 2 paradas por ubicar.')).toBeInTheDocument()
    expect(within(first.dialog).getByText(strings.dayMap.missingHelp)).toBeInTheDocument()
    await user.click(within(first.dialog).getByRole('button', { name: 'Cerrar' }))
    const second = await openMap(user, 2)
    expect(within(second.dialog).getByText('Falta 1 parada por ubicar.')).toBeInTheDocument()
  })

  it('shows the list and the notice but no map when no stop has a location', async () => {
    const { user } = await setup()
    const { dialog } = await openMap(user, 3)
    expect(within(dialog).getByText('Falta 1 parada por ubicar.')).toBeInTheDocument()
    expect(rows(dialog)).toHaveLength(1)
    expect(within(dialog).queryByRole('group', { name: /^Mapa del día/ })).toBeNull()
    expect(createDayMap).not.toHaveBeenCalled()
  })

  it('offers the map only on days with an activity or a stay stop', async () => {
    await setup(tripSchema.parse({ ...mapTrip(), stays: [] }))
    expect(within(await dayRegion(4)).queryByRole('button', { name: /^Mapa/ })).toBeNull()
    expect(within(await dayRegion(5)).queryByRole('button', { name: /^Mapa/ })).toBeNull()
    expect(mapButton(await dayRegion(1))).toBeInTheDocument()

    cleanup()
    const checkOutOnly = mapTrip()
    const stayOnly = tripSchema.parse({
      ...checkOutOnly,
      activities: [],
      stays: [{ ...checkOutOnly.stays[0], checkIn: '2026-03-12', checkOut: '2026-03-14' }],
    })
    await setup(stayOnly)
    expect(mapButton(await dayRegion(1))).toBeInTheDocument()
    expect(mapButton(await dayRegion(3))).toBeInTheDocument()
    expect(within(await dayRegion(2)).queryByRole('button', { name: /^Mapa/ })).toBeNull()
  })

  it('shows the whole day with a note while a search or filter is active', async () => {
    const { user } = await setup()
    await user.type(await screen.findByRole('searchbox', { name: 'Buscar actividades' }), 'Tranvía')
    const { dialog } = await openMap(user, 1)
    expect(within(dialog).getByText(strings.dayMap.fullDay)).toBeInTheDocument()
    expect(rows(dialog)).toHaveLength(4)
  })

  it('has no filter note when nothing is filtered', async () => {
    const { user } = await setup()
    const { dialog } = await openMap(user, 1)
    expect(within(dialog).queryByText(strings.dayMap.fullDay)).toBeNull()
  })

  it('closes and focuses the activity on the route from its row', async () => {
    const { user } = await setup()
    const { dialog } = await openMap(user, 1)
    await user.click(within(dialog).getByRole('button', { name: /Castillo de San Jorge/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: /Castillo de San Jorge/ })).toHaveFocus()
  })

  it('keeps "Deshacer" from an earlier change when a stop is chosen on the map', async () => {
    const { user } = await setup()
    await dayRegion(1)
    await user.click(screen.getByRole('button', { name: /Tranvía 28/ }))
    await user.click(screen.getByRole('button', { name: 'Devolver a ideas' }))
    await screen.findByRole('button', { name: 'Deshacer' })

    const { dialog } = await openMap(user, 1)
    await user.click(within(dialog).getByRole('button', { name: /Castillo de San Jorge/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: /Castillo de San Jorge/ })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(
      await within(await dayRegion(1)).findByRole('button', { name: /Tranvía 28/ }),
    ).toBeInTheDocument()
  })

  it('closes and focuses the stay stop on the route from its row', async () => {
    const { user } = await setup()
    const { dialog } = await openMap(user, 1)
    await user.click(within(dialog).getByRole('button', { name: /Entrada · Hotel Alfama/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: /Entrada · Hotel Alfama/ })).toHaveFocus()
  })

  it('sends a stop hidden by the filter to the day heading and says so', async () => {
    const { user } = await setup()
    await user.type(await screen.findByRole('searchbox', { name: 'Buscar actividades' }), 'Tranvía')
    const { dialog } = await openMap(user, 1)
    await user.click(within(dialog).getByRole('button', { name: /Mirador/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('heading', { name: /^Día 1 / })).toHaveFocus()
    await waitFor(() => {
      expect(statusTexts()).toContain(strings.find.hidden)
    })
  })

  it('offline: lists the stops and says maps need a connection, then creates the map on return', async () => {
    setOnline(false)
    const { user } = await setup()
    const { dialog } = await openMap(user, 1)
    expect(rows(dialog)).toHaveLength(4)
    expect(within(dialog).getByText(strings.offline.mapsNeedConnection)).toBeInTheDocument()
    expect(createDayMap).not.toHaveBeenCalled()

    setOnline(true)
    await waitFor(() => {
      expect(createDayMap).toHaveBeenCalledTimes(1)
    })
    expect(within(dialog).queryByText(strings.offline.mapsNeedConnection)).toBeNull()
  })

  it('keeps a map that is already on screen through an offline period and refreshes it on return', async () => {
    const { user } = await setup()
    const { dialog } = await openMap(user, 1)
    await waitFor(() => {
      expect(createDayMap).toHaveBeenCalledTimes(1)
    })
    setOnline(false)
    expect(handle.destroy).not.toHaveBeenCalled()
    // One note, below the map, which stays with its buttons.
    expect(within(dialog).getByText(strings.offline.mapsNeedConnection)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Acercar' })).toBeInTheDocument()
    expect(handle.refresh).not.toHaveBeenCalled()
    setOnline(true)
    expect(within(dialog).queryByText(strings.offline.mapsNeedConnection)).toBeNull()
    expect(handle.refresh).toHaveBeenCalledTimes(1)
    expect(createDayMap).toHaveBeenCalledTimes(1)
  })

  it('shows an error and keeps the list when the map cannot be created', async () => {
    vi.mocked(createDayMap).mockImplementation(() => {
      throw new Error('boom')
    })
    const { user } = await setup()
    const { dialog } = await openMap(user, 1)
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(strings.dayMap.failed)
    expect(rows(dialog)).toHaveLength(4)
  })

  it('clears the error when a retry after coming back online creates the map', async () => {
    vi.mocked(createDayMap).mockImplementationOnce(() => {
      throw new Error('boom')
    })
    const { user } = await setup()
    const { dialog } = await openMap(user, 1)
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(strings.dayMap.failed)
    setOnline(false)
    setOnline(true)
    await waitFor(() => {
      expect(createDayMap).toHaveBeenCalledTimes(2)
    })
    await waitFor(() => {
      expect(within(dialog).queryByRole('alert')).toBeNull()
    })
  })

  it('shows the error when the tiles fail while online, not while offline', async () => {
    const { user } = await setup()
    const { dialog } = await openMap(user, 1)
    await waitFor(() => {
      expect(createDayMap).toHaveBeenCalledTimes(1)
    })
    expect(within(dialog).queryByRole('alert')).toBeNull()
    const onTilesFailed = vi.mocked(createDayMap).mock.calls[0]?.[2]
    act(() => {
      onTilesFailed?.(true)
    })
    expect(within(dialog).getByRole('alert')).toHaveTextContent(strings.dayMap.failed)
    setOnline(false)
    expect(within(dialog).queryByRole('alert')).toBeNull()
    setOnline(true)
    act(() => {
      onTilesFailed?.(false)
    })
    expect(within(dialog).queryByRole('alert')).toBeNull()
  })

  it('zooms through its own buttons and links the attribution', async () => {
    const { user } = await setup()
    const { dialog } = await openMap(user, 1)
    await waitFor(() => {
      expect(createDayMap).toHaveBeenCalledTimes(1)
    })
    await user.click(within(dialog).getByRole('button', { name: 'Acercar' }))
    await user.click(within(dialog).getByRole('button', { name: 'Alejar' }))
    expect(handle.zoomIn).toHaveBeenCalledTimes(1)
    expect(handle.zoomOut).toHaveBeenCalledTimes(1)
    const credit = within(dialog).getByRole('link', { name: strings.dayMap.attribution })
    expect(credit).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright')
    expect(credit).toHaveAttribute('target', '_blank')
    expect(credit).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('returns focus to "Mapa" on Escape and on "Cerrar", destroying the map', async () => {
    const { user } = await setup()
    const first = await openMap(user, 1)
    await waitFor(() => {
      expect(createDayMap).toHaveBeenCalledTimes(1)
    })
    expect(within(first.dialog).getByRole('heading', { name: 'Mapa del día 1' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(first.opener).toHaveFocus()
    expect(handle.destroy).toHaveBeenCalledTimes(1)

    const second = await openMap(user, 1)
    await user.click(within(second.dialog).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(second.opener).toHaveFocus()
  })
})
