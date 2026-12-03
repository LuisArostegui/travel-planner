import type { IsoDate } from './dates'
import { locationCoordinates, readableLocation } from './location'
import { dayStops, type DayStop } from './stays'
import type { Coordinates, Location, Trip } from './schema'
import { activitiesOnDay } from './trip'

/** A day's stop as the map lists it: numbered, with what it shows on the map. */
export interface MapStop {
  /** Position in the day, from 1; independent of having a location. */
  number: number
  stop: DayStop
  address?: string
  /** Absent when the stop has no marker. */
  coordinates?: Coordinates
}

/** One marker on the map, shared by every stop at the same point. */
export interface MapPin {
  coordinates: Coordinates
  numbers: number[]
  /** Every stop on this point is a check-in or check-out. */
  stay: boolean
}

function stopLocation(stop: DayStop): Location | undefined {
  return stop.kind === 'activity' ? stop.activity.location : stop.stay.location
}

/** The day's stops (the list order of `dayStops`), numbered from 1 for the map (TP-30). */
export function dayMapStops(trip: Pick<Trip, 'activities' | 'stays'>, date: IsoDate): MapStop[] {
  return dayStops(trip, date, activitiesOnDay(trip, date)).map((stop, index) => {
    const location = stopLocation(stop)
    const address = location ? readableLocation(location).address : undefined
    const coordinates = locationCoordinates(location)
    return {
      number: index + 1,
      stop,
      ...(address !== undefined ? { address } : {}),
      ...(coordinates ? { coordinates } : {}),
    }
  })
}

/** Identifies an exact point: longitudes 180 and -180 are the same meridian. */
export function pointKey({ latitude, longitude }: Coordinates): string {
  return `${String(latitude)},${String(longitude === -180 ? 180 : longitude)}`
}

/** Groups the located stops by their exact point, in order of first appearance. */
export function dayMapPins(stops: readonly MapStop[]): MapPin[] {
  const byPoint = new Map<string, MapPin>()
  for (const { number, stop, coordinates } of stops) {
    if (!coordinates) continue
    const isStay = stop.kind !== 'activity'
    const key = pointKey(coordinates)
    const pin = byPoint.get(key)
    if (pin) {
      pin.numbers.push(number)
      pin.stay = pin.stay && isStay
    } else {
      byPoint.set(key, { coordinates, numbers: [number], stay: isStay })
    }
  }
  return [...byPoint.values()]
}

/** Coordinates of the stops that have them, in order, for the line. */
export function dayMapLine(stops: readonly MapStop[]): Coordinates[] {
  return stops.flatMap((stop) => (stop.coordinates ? [stop.coordinates] : []))
}
