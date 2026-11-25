import type { Ref } from 'react'
import { activitiesOnDay, type Activity, type IsoDate, type Trip, type TripDay } from '../../domain'
import { formatDayLabel } from '../../shared/format'
import { strings } from '../../shared/strings'

interface TripDaySectionProps {
  trip: Trip
  day: TripDay
  /** The device-local date; days before it are "past". */
  today: IsoDate
  isToday: boolean
  /** Set on today's day only, so the itinerary can scroll to and focus the heading. */
  headingRef?: Ref<HTMLHeadingElement> | undefined
}

const categoryDot = {
  transport: 'bg-transport',
  food: 'bg-food',
  visit: 'bg-visit',
} as const

/** Read-only stop: time and title bold, category as a text label (colour is only a hint). */
function Stop({ activity }: { activity: Activity }) {
  const category = activity.category
  return (
    <article className="flex items-baseline gap-3 rounded-2xl bg-papel px-4 py-3">
      {activity.time ? (
        <time dateTime={activity.time} className="w-16 shrink-0 text-stop font-bold tabular-nums">
          {activity.time}
        </time>
      ) : (
        <p className="w-16 shrink-0 text-meta font-bold text-pizarra">{strings.trip.untimed}</p>
      )}
      <div className="min-w-0">
        <h3 className="text-stop wrap-anywhere">{activity.title}</h3>
        {category && (
          <p className="mt-1 flex items-center gap-2 text-meta text-pizarra">
            <span aria-hidden="true" className={`size-2 rounded-full ${categoryDot[category]}`} />
            {strings.categories[category]}
          </p>
        )}
      </div>
    </article>
  )
}

/**
 * One day of the route: a station on the line, "Día N" with its date, and the day's stops.
 * The station and segment are decorative; the section is named by its heading.
 */
export function TripDaySection({ trip, day, today, isToday, headingRef }: TripDaySectionProps) {
  const activities = activitiesOnDay(trip, day.date)
  const isPast = day.date < today
  const headingId = `day-${String(day.number)}`

  // Today's station is larger at every width and stays centred on the line (mobile 12 px, desktop 20 px).
  const station = isToday
    ? 'size-8 top-0 -left-1 bg-senal md:left-1'
    : `size-6 top-0.5 left-0 md:top-0 md:left-2 ${isPast ? 'bg-abismo' : 'bg-papel'}`
  const segment = activities.length === 0 && !isPast ? 'bg-grava' : 'bg-abismo'

  return (
    <li>
      <section aria-labelledby={headingId} className="relative pb-6 pl-9 md:flex md:pb-12 md:pl-0">
        {/* The segment must meet the next station. Mobile: it overshoots by the station's 2 px top
            offset (-bottom-0.5). Desktop: this column is a flex item that stops above the section's
            bottom padding (md:pb-12), so the segment reaches through it (md:-bottom-12). */}
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-6 md:relative md:order-2 md:w-10 md:shrink-0"
        >
          <span
            className={`absolute top-3.5 -bottom-0.5 left-2.5 w-1 rounded-sm md:top-3 md:-bottom-12 md:left-4.5 ${segment}`}
          />
          <span className={`absolute rounded-full border-4 border-abismo ${station}`} />
        </div>

        <div className="flex flex-wrap items-center gap-2 md:order-1 md:w-40 md:shrink-0 md:flex-col md:items-start md:gap-1">
          <h2
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            className="font-display text-day focus-visible:shadow-none focus-visible:outline-none md:scroll-mt-6"
          >
            {strings.trip.dayTitle(day.number)}{' '}
            <span className="font-sans text-body font-normal text-pizarra md:block">
              {formatDayLabel(day.date)}
            </span>
            {isToday && (
              <>
                {' '}
                <span className="inline-block rounded-full bg-abismo px-3 py-px align-middle font-sans text-meta font-bold text-papel">
                  {strings.trip.today}
                </span>
              </>
            )}
          </h2>
        </div>

        <div className="mt-3 flex min-w-0 flex-col gap-2 md:order-3 md:mt-0 md:flex-1">
          {activities.length === 0 ? (
            <div className="flex flex-col gap-1 rounded-2xl border-2 border-dashed border-grava p-4">
              <p className="font-bold">{strings.trip.emptyDay}</p>
              <p className="text-pizarra">{strings.trip.emptyDayHint}</p>
            </div>
          ) : (
            activities.map((activity) => <Stop key={activity.id} activity={activity} />)
          )}
        </div>
      </section>
    </li>
  )
}
