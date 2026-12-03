import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { pointKey, type Coordinates, type MapPin } from '../../domain'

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
  return new Set(line.map(pointKey)).size
}

/**
 * Room over the map for `DayMapCanvas`'s controls, in rem so it grows with the text size: the
 * zoom buttons on the right (`right-2` + `size-11`) and the credit at the bottom (`min-h-6`).
 */
const CONTROLS_RIGHT = 3.25
const CONTROLS_BOTTOM = 1.5
const MARGIN = 8

/**
 * Frames every marker whole and clear of the controls. Markers have no size until the map has a
 * view, so it starts on the centre, which is also the final view of a single marker.
 */
function frameMarkers(map: L.Map, points: L.LatLngTuple[]): void {
  const bounds = L.latLngBounds(points)
  map.setView(bounds.getCenter(), 16, { animate: false })
  if (points.length < 2) return

  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  const markers = [
    ...map.getContainer().querySelectorAll<HTMLElement>('.leaflet-marker-icon > span'),
  ]
  const halfWidth = Math.max(rem, ...markers.map((marker) => marker.offsetWidth / 2))
  const halfHeight = Math.max(rem, ...markers.map((marker) => marker.offsetHeight / 2))
  const size = map.getSize()
  // Capped so that very large text on a small map still leaves an area to fit the points in.
  const side = Math.min(halfWidth + MARGIN, size.x * 0.3)
  const top = Math.min(halfHeight + MARGIN, size.y * 0.3)
  map.fitBounds(bounds, {
    paddingTopLeft: [side, top],
    paddingBottomRight: [
      Math.min(side + CONTROLS_RIGHT * rem, size.x * 0.6),
      Math.min(top + CONTROLS_BOTTOM * rem, size.y * 0.6),
    ],
    maxZoom: 16,
    animate: false,
  })
}

/**
 * Draws the pins and the line in `container`, which must already have its size (the dialog is
 * open). Tile failures are reported per round, so one bad tile does not raise the alert. If
 * anything throws after Leaflet took the container, the map is removed first so a retry can
 * start from a clean container.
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

  try {
    if (calm) {
      // Leaflet's own pans (the arrow keys, the recentre below) animate unless told otherwise.
      const panBy = map.panBy.bind(map)
      map.panBy = (offset, options) => panBy(offset, { ...options, animate: false })
    }

    const tiles = L.tileLayer(TILES, {
      maxZoom: 19,
      referrerPolicy: 'strict-origin-when-cross-origin',
    })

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

    // Longitudes are unwrapped to the world copy nearest the first pin, so a day across the
    // antimeridian (179.99 and -179.99) fits 0.02 degrees, not the whole globe.
    const origin = data.pins[0]?.coordinates.longitude ?? data.line[0]?.longitude ?? 0
    const unwrap = (c: Coordinates): L.LatLngTuple => [
      c.latitude,
      c.longitude + 360 * Math.round((origin - c.longitude) / 360),
    ]

    if (distinctPoints(data.line) >= 2) {
      L.polyline(data.line.map(unwrap), {
        className: 'stroke-abismo',
        weight: 4,
        opacity: 1,
        interactive: false,
      }).addTo(map)
    }

    const points = data.pins.map((pin) => unwrap(pin.coordinates))
    data.pins.forEach((pin, index) => {
      const point = points[index]
      if (!point) return
      L.marker(point, {
        icon: markerIcon(pin),
        interactive: false,
        keyboard: false,
      }).addTo(map)
    })
    frameMarkers(map, points)
    // After framing, so only the final view asks for tiles.
    tiles.addTo(map)

    // Panning without dragging (WCAG 2.5.7): a tap or click recentres the map there. Leaflet
    // does not fire a click at the end of a drag.
    map.on('click', (event: L.LeafletMouseEvent) => {
      map.panTo(event.latlng, { animate: !calm })
    })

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
  } catch (error) {
    map.remove()
    container.replaceChildren()
    throw error
  }
}
