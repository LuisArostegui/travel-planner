import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router'
import {
  localIsoDate,
  tripDayCount,
  tripDays,
  tripDisplayName,
  todayInTrip,
  type Trip,
} from '../../domain'
import { BackLink } from '../../shared/BackLink'
import { formatTripDates } from '../../shared/format'
import { PageTitle } from '../../shared/PageTitle'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { TripDaySection } from './TripDaySection'

/** A trip can span millions of days; the route draws at most this many (TP-12). */
export const ROUTE_DAY_LIMIT = 366

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false
}

/**
 * Read-only trip view: destination, dates and one section per day. A trip in progress opens
 * on today (scroll, and focus when the app just navigated here) and offers a "Hoy" button.
 */
export function TripItinerary({ trip }: { trip: Trip }) {
  const name = tripDisplayName(trip)
  useDocumentTitle(name)
  const location = useLocation()
  const todayRef = useRef<HTMLHeadingElement>(null)

  const today = localIsoDate(new Date())
  const days = tripDays(trip, ROUTE_DAY_LIMIT)
  const found = todayInTrip(trip, today)
  const todayDay = found && found.number <= ROUTE_DAY_LIMIT ? found : undefined
  const total = tripDayCount(trip)

  // Once per navigation to this trip. Child effects run first, so `PageTitle` has already
  // moved focus from `main` to the `h1`; focus then follows the view to today's heading.
  useEffect(() => {
    const heading = todayRef.current
    if (!heading) return
    heading.scrollIntoView({ block: 'start', behavior: 'auto' })
    const active = document.activeElement
    if (active?.tagName === 'H1' || active === heading.closest('main')) {
      heading.focus({ preventScroll: true })
    }
  }, [location.key, trip.id])

  function goToToday() {
    const heading = todayRef.current
    if (!heading) return
    heading.scrollIntoView({
      block: 'start',
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    })
    heading.focus({ preventScroll: true })
  }

  return (
    <div className="md:flex md:flex-wrap md:items-center md:gap-x-6">
      <div className="sticky top-0 z-10 -mt-6 flex items-center justify-between gap-2 bg-niebla pt-2 pb-2 md:static md:mt-0 md:contents">
        <div className="md:order-1 md:basis-full">
          <BackLink />
        </div>
        {todayDay && (
          <button
            type="button"
            onClick={goToToday}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-abismo bg-senal-clara px-4 font-bold md:order-4"
          >
            <span
              aria-hidden="true"
              className="size-3 rounded-full border-2 border-abismo bg-senal"
            />
            {strings.trip.today}
          </button>
        )}
      </div>

      <PageTitle className="mt-4 font-display text-destination wrap-anywhere md:order-2 md:basis-full">
        {name}
      </PageTitle>
      <p className="mt-4 text-meta text-pizarra tabular-nums md:order-3 md:flex-1">
        {trip.dates ? (
          <>
            {`${formatTripDates(trip.dates)} · `}
            {todayDay ? (
              <strong className="text-abismo">
                {strings.trip.dayOfTrip(todayDay.number, total)}
              </strong>
            ) : (
              strings.trip.dayCount(total)
            )}
          </>
        ) : (
          strings.trip.undated
        )}
      </p>
      <div className="md:order-5 md:basis-full">
        <Link
          to={`/trips/${trip.id}/edit`}
          className={`${ui.secondaryAction} mt-4 border-2 border-grava`}
        >
          {strings.trip.edit} <span className="sr-only">{name}</span>
        </Link>
      </div>

      <div className="mt-8 md:order-6 md:basis-full md:mt-12">
        {trip.dates ? (
          <>
            <ol role="list" aria-label={strings.trip.routeLabel}>
              {days.map((day) => (
                <TripDaySection
                  key={day.date}
                  trip={trip}
                  day={day}
                  today={today}
                  isToday={day.number === todayDay?.number}
                  headingRef={day.number === todayDay?.number ? todayRef : undefined}
                />
              ))}
            </ol>
            {total > ROUTE_DAY_LIMIT && (
              <div className="mt-6 flex flex-col items-start gap-2">
                <p className="text-pizarra">{strings.trip.routeLimited(total, ROUTE_DAY_LIMIT)}</p>
                <Link
                  to={`/trips/${trip.id}/edit`}
                  className={`${ui.secondaryAction} border-2 border-grava`}
                >
                  {strings.trip.edit}
                </Link>
              </div>
            )}
          </>
        ) : (
          <section className="flex flex-col items-start gap-2 rounded-2xl border-2 border-dashed border-grava p-6">
            <h2 className="font-display text-section">{strings.trip.noRouteTitle}</h2>
            <p className="text-pizarra">{strings.trip.noRouteBody}</p>
            <Link
              to={`/trips/${trip.id}/edit`}
              className={`${ui.secondaryAction} mt-2 border-2 border-grava`}
            >
              {strings.trip.addDates}
            </Link>
          </section>
        )}
      </div>
    </div>
  )
}
