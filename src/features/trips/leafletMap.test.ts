import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MapPin } from '../../domain'
import { createDayMap, type DayMapHandle } from './leafletMap'

// Real Leaflet in jsdom: it has no layout, so the container gets a size by hand. Tile images never
// load in jsdom; the tests fire their `load` and `error` events as the browser would.
const castle = { latitude: 38.7139, longitude: -9.1334 }
const hotel = { latitude: 38.7108, longitude: -9.1301 }
const tram = { latitude: 38.7116, longitude: -9.1352 }

let container: HTMLElement
let handle: DayMapHandle | undefined

function create(
  pins: MapPin[],
  line = pins.map((pin) => pin.coordinates),
  onTilesFailed: (failed: boolean) => void = () => undefined,
) {
  handle = createDayMap(container, { pins, line }, onTilesFailed)
  return handle
}

beforeEach(() => {
  container = document.createElement('div')
  Object.defineProperty(container, 'clientWidth', { value: 400, configurable: true })
  Object.defineProperty(container, 'clientHeight', { value: 300, configurable: true })
  document.body.append(container)
})

afterEach(() => {
  handle?.destroy()
  handle = undefined
  container.remove()
})

const markers = () =>
  [...container.querySelectorAll('.leaflet-marker-icon')].map((marker) => marker.textContent)
const tiles = () => [...container.querySelectorAll<HTMLImageElement>('img.leaflet-tile')]

describe('createDayMap', () => {
  it('puts one marker on each pin with its numbers joined', () => {
    create([
      { coordinates: castle, numbers: [1, 3], stay: false },
      { coordinates: hotel, numbers: [2], stay: true },
    ])
    expect(markers()).toEqual(['1, 3', '2'])
  })

  it('draws a line only for two or more distinct points', () => {
    create([{ coordinates: castle, numbers: [1, 2], stay: false }], [castle, castle])
    expect(container.querySelector('path')).toBeNull()
    handle?.destroy()
    create(
      [
        { coordinates: castle, numbers: [1], stay: false },
        { coordinates: tram, numbers: [2], stay: false },
      ],
      [castle, tram],
    )
    expect(container.querySelector('path')).not.toBeNull()
  })

  it('does not make the markers focusable or clickable', () => {
    create([{ coordinates: castle, numbers: [1], stay: false }])
    const marker = container.querySelector('.leaflet-marker-icon')
    expect(marker).not.toHaveAttribute('tabindex')
    expect(marker).not.toHaveClass('leaflet-interactive')
  })

  it('requests tiles only from the OpenStreetMap tile server', () => {
    create([{ coordinates: castle, numbers: [1], stay: false }])
    const sources = tiles().map((tile) => new URL(tile.src).host)
    expect(sources.length).toBeGreaterThan(0)
    expect(new Set(sources)).toEqual(new Set(['tile.openstreetmap.org']))
  })

  it('reports failure only when every tile of a round failed', () => {
    const onTilesFailed = vi.fn()
    create([{ coordinates: castle, numbers: [1], stay: false }], [castle], onTilesFailed)
    const round = tiles()
    expect(round.length).toBeGreaterThan(1)
    round.forEach((tile, index) => {
      tile.dispatchEvent(new Event(index === 0 ? 'load' : 'error'))
    })
    expect(onTilesFailed).toHaveBeenLastCalledWith(false)
    expect(onTilesFailed).not.toHaveBeenCalledWith(true)
  })

  it('reports failure when no tile of the round loaded', () => {
    const onTilesFailed = vi.fn()
    create([{ coordinates: castle, numbers: [1], stay: false }], [castle], onTilesFailed)
    tiles().forEach((tile) => {
      tile.dispatchEvent(new Event('error'))
    })
    expect(onTilesFailed).toHaveBeenLastCalledWith(true)
  })

  it('empties the container on destroy', () => {
    create([{ coordinates: castle, numbers: [1], stay: false }])
    expect(container.childElementCount).toBeGreaterThan(0)
    handle?.destroy()
    expect(container.childElementCount).toBe(0)
  })
})
