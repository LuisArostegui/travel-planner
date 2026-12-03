import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Coordinates, MapPin } from '../../domain'

/**
 * The only module that knows Leaflet (TP-30): the day map is loaded on demand from here, so
 * changing the map library or tile provider touches this file alone.
 */
export interface DayMapHandle {
  zoomIn(): void
  zoomOut(): void
  /** The size or the connection changed: re-measure and ask again for tiles that failed. */
  refresh(): void
  destroy(): void
}

const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

/**
 * Leaflet's stylesheet is unlayered and beats Tailwind's layers on Leaflet's own elements, so
 * the markers are styled on the inner element made here, never on Leaflet's wrapper. The text
 * is a number, so a marker never relies on color alone; stays are dashed as on the route.
 */
const markerBase =
  'absolute top-0 left-0 flex min-h-8 min-w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 px-2 font-sans text-label leading-none font-bold whitespace-nowrap tabular-nums'
const activityMarker = `${markerBase} border-papel bg-abismo text-papel`
const stayMarker = `${markerBase} border-dashed border-estancia bg-estancia-clara text-estancia-oscura`

function markerIcon(pin: MapPin): L.DivIcon {
  const element = document.createElement('span')
  element.className = pin.stay ? stayMarker : activityMarker
  element.textContent = pin.numbers.join(', ')
  // No class: Leaflet's default square icon (white box, border) is not wanted.
  return L.divIcon({ html: element, className: '', iconSize: [0, 0] })
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false
}

function distinctPoints(line: readonly Coordinates[]): number {
  return new Set(line.map((c) => `${String(c.latitude)},${String(c.longitude)}`)).size
}

/**
 * Draws the pins and the line in `container`, which must already have its size (the dialog is
 * open). Tile failures are reported per round, so one bad tile does not raise the alert.
 */
export function createDayMap(
  container: HTMLElement,
  data: { pins: readonly MapPin[]; line: readonly Coordinates[] },
  onTilesFailed: (failed: boolean) => void,
): DayMapHandle {
  const calm = prefersReducedMotion()
  const map = L.map(container, {
    zoomControl: false,
    attributionControl: false,
    keyboard: true,
    zoomAnimation: !calm,
    fadeAnimation: !calm,
    markerZoomAnimation: !calm,
    inertia: !calm,
  })

  const tiles = L.tileLayer(TILES, {
    maxZoom: 19,
    referrerPolicy: 'strict-origin-when-cross-origin',
  }).addTo(map)

  // A round starts at `loading` and ends at `load`: failed means errors and not one tile loaded.
  let loaded = 0
  let errored = 0
  tiles.on('loading', () => {
    loaded = 0
    errored = 0
  })
  tiles.on('tileload', () => {
    loaded += 1
  })
  tiles.on('tileerror', () => {
    errored += 1
  })
  tiles.on('load', () => {
    onTilesFailed(errored > 0 && loaded === 0)
  })

  if (distinctPoints(data.line) >= 2) {
    L.polyline(
      data.line.map((c): L.LatLngTuple => [c.latitude, c.longitude]),
      { className: 'stroke-abismo', weight: 4, opacity: 1, interactive: false },
    ).addTo(map)
  }

  const points = data.pins.map((pin): L.LatLngTuple => [
    pin.coordinates.latitude,
    pin.coordinates.longitude,
  ])
  data.pins.forEach((pin, index) => {
    const point = points[index]
    if (!point) return
    L.marker(point, {
      icon: markerIcon(pin),
      interactive: false,
      keyboard: false,
    }).addTo(map)
  })
  map.fitBounds(L.latLngBounds(points), { padding: [32, 32], maxZoom: 16, animate: false })

  let destroyed = false
  return {
    zoomIn: () => map.zoomIn(),
    zoomOut: () => map.zoomOut(),
    refresh: () => {
      map.invalidateSize()
      tiles.redraw()
    },
    destroy: () => {
      if (destroyed) return
      destroyed = true
      map.remove()
      container.replaceChildren()
    },
  }
}
