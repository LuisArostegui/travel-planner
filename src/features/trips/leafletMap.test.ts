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

  it('draws no line between 180 and -180, which are the same point', () => {
    const east = { latitude: 0, longitude: 180 }
    create(
      [{ coordinates: east, numbers: [1, 2], stay: false }],
      [east, { latitude: 0, longitude: -180 }],
    )
    expect(container.querySelector('path')).toBeNull()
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

describe('createDayMap hardening (TP-30 review)', () => {
  const one = [{ coordinates: castle, numbers: [1], stay: false }]

  it('removes the map when creating it throws, so a retry on the same container works', () => {
    expect(() =>
      create([{ coordinates: { latitude: Number.NaN, longitude: 0 }, numbers: [1], stay: false }]),
    ).toThrow()
    expect(container.childElementCount).toBe(0)
    expect(() => create(one)).not.toThrow()
    expect(markers()).toEqual(['1'])
  })

  it('fits stops either side of the antimeridian as one close area, not the globe', () => {
    create([
      { coordinates: { latitude: 10, longitude: 179.99 }, numbers: [1], stay: false },
      { coordinates: { latitude: 10, longitude: -179.99 }, numbers: [2], stay: false },
    ])
    const zooms = tiles().map((tile) => Number(new URL(tile.src).pathname.split('/')[1]))
    expect(zooms.length).toBeGreaterThan(0)
    expect(Math.min(...zooms)).toBeGreaterThanOrEqual(10)
  })

  const panePosition = () => {
    const pane = container.querySelector<HTMLElement>('.leaflet-map-pane')
    return `${pane?.style.transform ?? ''}|${pane?.style.left ?? ''}`
  }
  const click = (x: number, y: number) =>
    container.dispatchEvent(
      new MouseEvent('click', { bubbles: true, clientX: x, clientY: y, button: 0 }),
    )
  const panning = () =>
    container.querySelector('.leaflet-map-pane')?.classList.contains('leaflet-pan-anim')
  function arrowRight() {
    container.dispatchEvent(new FocusEvent('focus'))
    // Leaflet's keyboard handler reads the deprecated `keyCode`, so the test must set it.
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    container.dispatchEvent(new KeyboardEvent('keydown', { keyCode: 39, bubbles: true }))
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function reduceMotion() {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query }))
  }

  it('recentres on a click, so the map can be moved without dragging', () => {
    reduceMotion()
    create(one)
    const before = panePosition()
    click(380, 150)
    expect(panePosition()).not.toBe(before)
  })

  it('animates the recentre and the arrow keys by default', () => {
    create(one)
    arrowRight()
    expect(panning()).toBe(true)
    handle?.destroy()
    create(one)
    click(380, 150)
    expect(panning()).toBe(true)
  })

  it('pans instantly with reduced motion, arrow keys and recentre alike', () => {
    reduceMotion()
    create(one)
    arrowRight()
    expect(panning()).toBe(false)
    click(380, 150)
    expect(panning()).toBe(false)
  })
})
