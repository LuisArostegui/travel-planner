import { coordinatesSchema, type Coordinates, type Location } from './schema'

export type LocationInputError =
  | 'coordinatesOutOfRange'
  | 'coordinatesUnreadable'
  | 'notMapsLink'
  | 'mapsShortLink'
  | 'mapsLinkUnreadable'
  | 'tooLong'

export type LocationInputResult =
  { ok: true; location: Location | undefined } | { ok: false; error: LocationInputError }

const MAX_ADDRESS_LENGTH = 500
const NUMBER = String.raw`[+-]?\d{1,3}(?:\.\d+)?`
/** "38.7139, -9.1334", also with a semicolon or only spaces between them. */
const COORDINATES = new RegExp(String.raw`^(${NUMBER})\s*(?:[,;]\s*|\s+)(${NUMBER})$`)
/** Text made only of digits, signs and separators: meant as coordinates, never an address. */
const NUMBERS_ONLY = /^[\d\s.,;+\-−]+$/
const LINK = /^[a-z][a-z0-9+.-]*:\/\//i
const SCRIPT_SCHEME = /^\s*(?:javascript|data|vbscript):/i
const GOOGLE_HOST = /^(?:www\.|maps\.)?google\.[a-z]{2,3}(?:\.[a-z]{2})?$/
const SHORT_HOSTS = new Set(['maps.app.goo.gl', 'goo.gl'])

type CoordinatesResult = { ok: true; coordinates: Coordinates } | { ok: false }

function toCoordinates(latitude: string, longitude: string): CoordinatesResult {
  const parsed = coordinatesSchema.safeParse({
    latitude: Number(latitude),
    longitude: Number(longitude),
  })
  return parsed.success ? { ok: true, coordinates: parsed.data } : { ok: false }
}

function readPair(text: string | null | undefined): CoordinatesResult | undefined {
  const match = text ? COORDINATES.exec(text.trim()) : null
  return match?.[1] && match[2] ? toCoordinates(match[1], match[2]) : undefined
}

/** Like decodeURIComponent, but a malformed escape leaves the text as it is. */
function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/**
 * Coordinates and a place name from a Google Maps link, in order of precision: the place pin
 * (`!3d…!4d…`), then the place or search named in the path (`/maps/place/<name>`,
 * `/maps/search/<query>`), then a coordinate query parameter. The map centre (`@lat,lng`) is
 * only the viewport, so it is used only when the link names nothing else.
 */
function readGoogleMapsUrl(url: URL): LocationInputResult {
  const decoded = safeDecode(url.pathname + url.hash)
  const pin = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(decoded)
  const centre = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(decoded)
  const params = url.searchParams
  const queried = ['query', 'q', 'll', 'center', 'destination']
    .map((key) => params.get(key))
    .find((value) => value !== null && value.trim() !== '')
  const pathName = /\/maps\/(?:place|search)\/([^/@]+)/.exec(url.pathname)?.[1]
  const named = pathName ? safeDecode(pathName.replaceAll('+', ' ')).trim() : undefined
  const namedPair = readPair(named)

  let coordinates: CoordinatesResult | undefined
  if (pin?.[1] && pin[2]) coordinates = toCoordinates(pin[1], pin[2])
  else if (namedPair) coordinates = namedPair
  else if (readPair(queried)) coordinates = readPair(queried)
  else if (!named && centre?.[1] && centre[2]) coordinates = toCoordinates(centre[1], centre[2])
  if (coordinates && !coordinates.ok) return { ok: false, error: 'coordinatesOutOfRange' }

  const name = named && !namedPair ? named : coordinates ? undefined : queried?.trim()
  const address = name && name.length <= MAX_ADDRESS_LENGTH ? name : undefined

  if (!coordinates && !address) return { ok: false, error: 'mapsLinkUnreadable' }
  return {
    ok: true,
    location: {
      ...(address ? { address } : {}),
      ...(coordinates ? { coordinates: coordinates.coordinates } : {}),
      mapsUrl: url.href,
    },
  }
}

function readLink(text: string): LocationInputResult {
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return { ok: false, error: 'notMapsLink' }
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { ok: false, error: 'notMapsLink' }
  }
  const host = url.hostname.toLowerCase()
  if (SHORT_HOSTS.has(host) && (host !== 'goo.gl' || url.pathname.startsWith('/maps'))) {
    return { ok: false, error: 'mapsShortLink' }
  }
  const isGoogle = GOOGLE_HOST.test(host)
  const mapsPath = url.pathname === '/maps' || url.pathname.startsWith('/maps/')
  if (!isGoogle || (!host.startsWith('maps.') && !mapsPath)) {
    return { ok: false, error: 'notMapsLink' }
  }
  return readGoogleMapsUrl(url)
}

/**
 * Reads the location field (TP-20): empty is no location; a pair of coordinates
 * ("38.7139, -9.1334") within range; a Google Maps link, whose pin, query or map centre gives
 * the coordinates (the link is kept); any other text is a free address. Out-of-range or
 * unreadable coordinates, links to other sites and short links are rejected. Nothing is geocoded.
 */
export function parseLocationInput(raw: string): LocationInputResult {
  const text = raw.trim()
  if (text === '') return { ok: true, location: undefined }
  if (LINK.test(text) || SCRIPT_SCHEME.test(text)) return readLink(text)

  const pair = readPair(text)
  if (pair) {
    return pair.ok
      ? { ok: true, location: { coordinates: pair.coordinates } }
      : { ok: false, error: 'coordinatesOutOfRange' }
  }
  if (NUMBERS_ONLY.test(text)) return { ok: false, error: 'coordinatesUnreadable' }
  if (text.length > MAX_ADDRESS_LENGTH) return { ok: false, error: 'tooLong' }
  return { ok: true, location: { address: text } }
}

/**
 * A saved location as the actions need it. A schema v1 location may hold only `mapsUrl`; when
 * address and coordinates are both missing, the link is read with the same parser as the field,
 * so the coordinates or place it names can be opened and copied. Anything else is returned as is.
 */
export function readableLocation(location: Location): Location {
  if (location.address !== undefined || location.coordinates !== undefined || !location.mapsUrl) {
    return location
  }
  const parsed = parseLocationInput(location.mapsUrl)
  return parsed.ok && parsed.location ? { ...parsed.location, mapsUrl: location.mapsUrl } : location
}

/**
 * The coordinates a location holds: the stored ones, else those its Google Maps link names
 * (read with the same parser as the field). `undefined` when neither gives a point.
 */
export function locationCoordinates(location: Location | undefined): Coordinates | undefined {
  if (!location) return undefined
  if (location.coordinates) return location.coordinates
  if (!location.mapsUrl) return undefined
  const parsed = parseLocationInput(location.mapsUrl)
  return parsed.ok ? parsed.location?.coordinates : undefined
}

/** "38.7139, -9.1334": what "Copiar coordenadas" copies and the field shows. */
export function formatCoordinates({ latitude, longitude }: Coordinates): string {
  return `${String(latitude)}, ${String(longitude)}`
}

/** The field text for a saved location: the pasted link, the coordinates or the address. */
export function locationInputValue(location: Location | undefined): string {
  if (!location) return ''
  if (location.mapsUrl) return location.mapsUrl
  if (location.coordinates) return formatCoordinates(location.coordinates)
  return location.address ?? ''
}

export interface MapsLinks {
  google: string
  apple: string
  waze: string
}

/**
 * Web links that open the location in each app, with no API key. Formats from the official
 * docs (checked 2026-11-26): Google Maps URLs (`/maps/search/?api=1&query=`), Apple unified
 * Maps URLs (`/place?coordinate=` and `/place?address=`) and Waze deep links
 * (`/ul?ll=…&navigate=yes` and `/ul?q=`). Coordinates win over an address; values are
 * percent-encoded. `null` when there is neither.
 */
export function mapsLinks(location: Location): MapsLinks | null {
  const e = encodeURIComponent
  if (location.coordinates) {
    const { latitude, longitude } = location.coordinates
    const pair = e(`${String(latitude)},${String(longitude)}`)
    return {
      google: `https://www.google.com/maps/search/?api=1&query=${pair}`,
      apple: `https://maps.apple.com/place?coordinate=${pair}`,
      waze: `https://waze.com/ul?ll=${pair}&navigate=yes`,
    }
  }
  if (location.address) {
    const query = e(location.address)
    return {
      google: `https://www.google.com/maps/search/?api=1&query=${query}`,
      apple: `https://maps.apple.com/place?address=${query}`,
      waze: `https://waze.com/ul?q=${query}`,
    }
  }
  return null
}
