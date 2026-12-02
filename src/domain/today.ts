import { activitiesOnDay } from './trip'
import type { IsoDate, LocalTime } from './dates'
import type { Activity, Trip } from './schema'

/** First timed activity on `date` at or after `time` (HH:mm), in itinerary order; untimed ones are skipped. */
export function nextTimedActivity(
  trip: Pick<Trip, 'activities'>,
  date: IsoDate,
  time: LocalTime,
): Activity | undefined {
  return activitiesOnDay(trip, date).find((a) => a.time !== undefined && a.time >= time)
}
