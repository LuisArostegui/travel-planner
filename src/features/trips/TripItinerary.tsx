import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useLocation } from 'react-router'
import {
  findActivitiesOnDay,
  isFindActive,
  localIsoDate,
  tripDayCount,
  tripDays,
  tripDisplayName,
  todayInTrip,
  tripBudget,
  type Id,
  type IsoDate,
  type Trip,
} from '../../domain'
import { BackLink } from '../../shared/BackLink'
import { formatTripDates } from '../../shared/format'
import { TripBudgetSummary } from './TripBudgetSummary'
import { PageTitle } from '../../shared/PageTitle'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { ActivityFindBar } from './ActivityFindBar'
import { TripDaySection } from './TripDaySection'
import { useActivityFind } from './useActivityFind'
import { useTripWrites } from './useTripWrites'

/** A trip can span millions of days; the route draws at most this many (TP-12). */
export const ROUTE_DAY_LIMIT = 366

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false
}

/** The one open panel of the page: a day's quick-add form or an activity's edit form. */
export type OpenPanel = { kind: 'add'; date: IsoDate } | { kind: 'edit'; id: Id } | null

/**
 * Trip view: destination, dates and one section per day, with activities added in place. A
 * trip in progress opens on today (scroll, and focus when the app just navigated here) and
 * offers a "Hoy" button. `LoadedTrip` keys it by the reload counter, so "Recargar el viaje" restarts it.
 */
export function TripItinerary({ trip: loaded, onReload }: { trip: Trip; onReload: () => void }) {
  const { trip, pending, write } = useTripWrites(loaded)
  const [panel, setPanel] = useState<OpenPanel>(null)
  const [status, setStatus] = useState('')
  // Add buttons unmount while their form is open, so focus returns to the opener by its key.
  const openerKey = useRef<string | null>(null)
  const name = tripDisplayName(trip)
  useDocumentTitle(name)
  const location = useLocation()
  const todayRef = useRef<HTMLHeadingElement>(null)
  const findControls = useActivityFind()
  const { find } = findControls

  const today = localIsoDate(new Date())
  const days = tripDays(trip, ROUTE_DAY_LIMIT)
  const found = todayInTrip(trip, today)
  const todayDay = found && found.number <= ROUTE_DAY_LIMIT ? found : undefined
  const total = tripDayCount(trip)
  const datedActivities = days.reduce(
    (sum, day) => sum + trip.activities.filter((a) => a.date === day.date).length,
    0,
  )
  const matching = isFindActive(find)
    ? days.reduce((sum, day) => sum + findActivitiesOnDay(trip, day.date, find).length, 0)
    : datedActivities

  const showBar = Boolean(trip.dates) && (datedActivities > 0 || isFindActive(find))
  // The toolbar leaves with the find on a trip without activities (text deleted, last category
  // off, clear): focus would fall to the body, so it moves to the first day.
  const barWasShown = useRef(showBar)
  useEffect(() => {
    const was = barWasShown.current
    barWasShown.current = showBar
    if (was && !showBar && (!document.activeElement || document.activeElement === document.body)) {
      document.getElementById('day-1')?.focus()
    }
  }, [showBar])

  // Once per navigation to this trip. Child effects run first, so `PageTitle` has already
  // moved focus from `main` to the `h1`; focus then follows the view to today's heading.
  // Search and filter changes replace the location with `state.find`; they are not navigation.
  // The first run after mount always lands on today: history state survives reload and Back.
  const isFindChange = useRef(false)
  const mounted = useRef(false)
  const findChange = (location.state as { find?: boolean } | null)?.find === true
  useEffect(() => {
    isFindChange.current = findChange
  })
  useEffect(() => {
    const skip = mounted.current && isFindChange.current
    mounted.current = true
    if (skip) return
    const heading = todayRef.current
    if (!heading) return
    heading.scrollIntoView({ block: 'start', behavior: 'auto' })
    const active = document.activeElement
    if (active?.tagName === 'H1' || active === heading.closest('main')) {
      heading.focus({ preventScroll: true })
    }
  }, [location.key, trip.id])

  /** Polite status for a change; cleared first so a repeated message is read again. */
  function announce(text: string) {
    flushSync(() => {
      setStatus('')
    })
    setStatus(text)
  }

  function handleOpen(next: OpenPanel, opener: HTMLElement) {
    if (pending) return
    openerKey.current = opener.dataset.opener ?? null
    setPanel(next)
  }

  function handleClose() {
    if (pending) return
    const closing = panel
    flushSync(() => {
      setPanel(null)
    })
    const opener = [...document.querySelectorAll<HTMLElement>('[data-opener]')].find(
      (element) => element.dataset.opener === openerKey.current,
    )
    if (opener) {
      opener.focus()
      return
    }
    // The card is gone (a search hid it while its panel was open): land on its day.
    if (closing?.kind === 'edit') {
      const date = trip.activities.find((a) => a.id === closing.id)?.date
      const day = days.find((d) => d.date === date)
      if (day) document.getElementById(`day-${String(day.number)}`)?.focus()
    }
  }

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
        <TripBudgetSummary budget={tripBudget(trip)} currency={trip.currency} />
        <Link
          to={`/trips/${trip.id}/edit`}
          className={`${ui.secondaryAction} mt-4 border-2 border-grava`}
        >
          {strings.trip.edit} <span className="sr-only">{name}</span>
        </Link>
      </div>

      <p role="status" className="sr-only">
        {status}
      </p>

      {showBar && (
        <div className="md:order-6 md:basis-full">
          <ActivityFindBar
            controls={findControls}
            shown={matching}
            total={datedActivities}
            onCleared={() => {
              announce(strings.find.cleared)
            }}
          />
        </div>
      )}

      <div className="mt-8 md:order-7 md:basis-full md:mt-12">
        {trip.dates ? (
          <>
            <ol role="list" aria-label={strings.trip.routeLabel}>
              {days.map((day) => (
                <TripDaySection
                  key={day.date}
                  trip={trip}
                  day={day}
                  find={find}
                  today={today}
                  isToday={day.number === todayDay?.number}
                  headingRef={day.number === todayDay?.number ? todayRef : undefined}
                  openPanel={panel}
                  pending={pending}
                  onOpen={handleOpen}
                  onClose={handleClose}
                  write={write}
                  announce={announce}
                  onReload={onReload}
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
