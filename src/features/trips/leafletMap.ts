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

const MAX_ZOOM = 16
/** Pixels kept free between a marker and the controls or the edge of the map. */
const GAP = 4
/** Absorbs floating-point error when a marker sits exactly at the gap. */
const EPSILON = 0.01

/**
 * Opens the map at the closest zoom where every marker is whole and clear of the controls drawn
 * over it, moved from the centre only as far as that needs.
 */
function frameMarkers(map: L.Map, markers: readonly L.Marker[], controls: readonly Element[]) {
  const bounds = L.latLngBounds(markers.map((marker) => marker.getLatLng()))
  // Markers have no element, so no size, until the map has a view.
  map.setView(bounds.getCenter(), MAX_ZOOM, { animate: false })

  const size = map.getSize()
  const frame = map.getContainer().getBoundingClientRect()
  const blocked = controls.map((control) => {
    const { left, top, right, bottom } = control.getBoundingClientRect()
    return {
      left: left - frame.left - GAP,
      top: top - frame.top - GAP,
      right: right - frame.left + GAP,
      bottom: bottom - frame.top + GAP,
    }
  })
  const sizes = markers.map((marker) => {
    const element = marker.getElement()?.querySelector('span')
    return { x: (element?.offsetWidth ?? 0) / 2, y: (element?.offsetHeight ?? 0) / 2 }
  })

  for (let zoom = MAX_ZOOM; zoom >= 0; zoom -= 1) {
    const projected = markers.map((marker) => map.project(marker.getLatLng(), zoom))
    const centre = L.bounds(projected).getCenter()
    const boxes = projected.map((point, index) => {
      const half = sizes[index] ?? { x: 0, y: 0 }
      const x = point.x - centre.x + size.x / 2
      const y = point.y - centre.y + size.y / 2
      return { left: x - half.x, top: y - half.y, right: x + half.x, bottom: y + half.y }
    })
    const isClear = (dx: number, dy: number) =>
      boxes.every((box) =>
        blocked.every(
          (control) =>
            box.right + dx <= control.left + EPSILON ||
            box.left + dx >= control.right - EPSILON ||
            box.bottom + dy <= control.top + EPSILON ||
            box.top + dy >= control.bottom - EPSILON,
        ),
      )
    // The nearest clear position is always the centre, the edge of the map or a marker touching
    // a control, on each axis: those are the only shifts worth trying.
    const left = GAP - Math.min(...boxes.map((box) => box.left))
    const right = size.x - GAP - Math.max(...boxes.map((box) => box.right))
    const up = GAP - Math.min(...boxes.map((box) => box.top))
    const bottom = size.y - GAP - Math.max(...boxes.map((box) => box.bottom))
    const pairs = boxes.flatMap((box) => blocked.map((control) => ({ box, control })))
    const across = [
      0,
      left,
      right,
      ...pairs.flatMap(({ box, control }) => [control.left - box.right, control.right - box.left]),
    ].filter((dx) => dx >= left && dx <= right)
    const down = [
      0,
      up,
      bottom,
      ...pairs.flatMap(({ box, control }) => [control.top - box.bottom, control.bottom - box.top]),
    ].filter((dy) => dy >= up && dy <= bottom)
    const nearest = across
      .flatMap((dx) => down.map((dy) => ({ dx, dy, distance: Math.hypot(dx, dy) })))
      .sort((one, other) => one.distance - other.distance)
      .find(({ dx, dy }) => isClear(dx, dy))
    if (nearest) {
      const view = centre.subtract([nearest.dx, nearest.dy])
      map.setView(map.unproject(view, zoom), zoom, { animate: false })
      return
    }
  }
  // No room at any zoom (very large text on a tiny map): at least show the whole area.
  map.fitBounds(bounds, { maxZoom: MAX_ZOOM, animate: false })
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
  /** Elements drawn over the map, already on screen, that must not cover a marker. */
  controls: readonly Element[] = [],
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

    const markers = data.pins.map((pin) =>
      L.marker(unwrap(pin.coordinates), {
        icon: markerIcon(pin),
        interactive: false,
        keyboard: false,
      }).addTo(map),
    )
    frameMarkers(map, markers, controls)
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
