import type { CSSProperties, Ref } from 'react'
import {
  activitiesOnDay,
  dayCost,
  dayStops,
  staysOnNight,
  findActivitiesOnDay,
  isFindActive,
  matchesFind,
  type Activity,
  type ActivityDetails,
  type ActivityFind,
  type IsoDate,
  type Trip,
  type TripDay,
} from '../../domain'
import { formatDayLabel, formatMoney } from '../../shared/format'
import { strings } from '../../shared/strings'
import { ActivityStop } from './ActivityStop'
import { NextActivity } from './NextActivity'
import { QuickAddForm } from './QuickAddForm'
import type { StayDialogMode } from './StayDialog'
import { NightSlot, StayNight, StayStop } from './StayRoute'
import type { OpenPanel } from './TripItinerary'
import type { WriteResult } from './useTripWrites'

interface TripDaySectionProps {
  trip: Trip
  day: TripDay
  find: ActivityFind
  /** The device-local date; days before it are "past". */
  today: IsoDate
  isToday: boolean
  /** Set on today's day only, so the itinerary can scroll to and focus the heading. */
  headingRef?: Ref<HTMLHeadingElement> | undefined
  /** The page's single open panel; this day shows its quick-add form when it is the target. */
  openPanel: OpenPanel
  /** A write is pending: every control outside the open panel does nothing. */
  pending: boolean
  onOpen: (panel: OpenPanel, opener: HTMLElement) => void
  onClose: () => void
  write: (next: Trip) => Promise<WriteResult>
  announce: (text: string) => void
  onReload: () => void
  /** "Devolver a ideas" on one of the day's activities (TP-21). */
  onReturn: (activity: Activity, details: ActivityDetails) => Promise<WriteResult>
  /** The stop that was just placed or shown with "Ver en la ruta". */
  highlightedId?: string | undefined
  /** The night has no stay and its hint was not dismissed (D-33). */
  toCover: boolean
  /** Opens the stay dialog: a stay's sheet, or a new stay from this night (TP-23). */
  onOpenStay: (mode: StayDialogMode, opener: HTMLElement) => void
  /** Opens the day's map dialog (TP-30). */
  onOpenMap: (day: TripDay, opener: HTMLElement) => void
  /** "No hace falta" on this night's slot. */
  onDismissNight: (date: IsoDate) => void
  /** Lane of every stay of the trip for the band column (D-41). */
  lanes: { lanes: ReadonlyMap<string, number>; count: number }
}

const addButton =
  'inline-flex min-h-11 items-center gap-2 rounded-full px-3 font-bold aria-disabled:cursor-not-allowed aria-disabled:text-pizarra'

function PlusIcon({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`size-5 shrink-0 fill-none stroke-3 ${className}`}
      strokeLinecap="round"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function MapPinIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-5 shrink-0 fill-none stroke-abismo stroke-2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  )
}

/**
 * One day of the route: a station on the line, "Día N" with its date, and the day's stops.
 * The station and segment are decorative; the section is named by its heading.
 */
export function TripDaySection({
  trip,
  day,
  find,
  today,
  isToday,
  headingRef,
  openPanel,
  pending,
  onOpen,
  onClose,
  write,
  announce,
  onReload,
  onReturn,
  highlightedId,
  toCover,
  onOpenStay,
  onOpenMap,
  onDismissNight,
  lanes,
}: TripDaySectionProps) {
  const allActivities = activitiesOnDay(trip, day.date)
  const matching = new Set(findActivitiesOnDay(trip, day.date, find).map((a) => a.id))
  // The activity whose edit panel is open stays, in its sorted place, even if a find hides it.
  const editingId = openPanel?.kind === 'edit' ? openPanel.id : undefined
  const activities = findActivitiesOnDay(trip, day.date, {
    ...find,
    query: '',
    categories: [],
  }).filter((a) => matching.has(a.id) || a.id === editingId)
  const filtering = isFindActive(find)
  const matches = (activity: Activity) => matchesFind(activity, find)
  const isPast = day.date < today
  // Every activity of the day counts, whatever the search or filters show (D-25).
  const cost = dayCost(trip, day.date)
  const headingId = `day-${String(day.number)}`

  // Today's station is larger at every width and stays centred on the line (mobile 12 px, desktop 20 px).
  const station = isToday
    ? 'size-8 top-0 -left-1 bg-senal md:left-1'
    : `size-6 top-0.5 left-0 md:top-0 md:left-2 ${isPast ? 'bg-abismo' : 'bg-papel'}`
  const adding = openPanel?.kind === 'add' && openPanel.date === day.date
  const opener = `add-${day.date}`
  const openAdd = (button: HTMLButtonElement) => {
    if (!pending) onOpen({ kind: 'add', date: day.date }, button)
  }
  const segment = allActivities.length === 0 && !isPast ? 'bg-grava' : 'bg-abismo'
  const nightStays = staysOnNight(trip, day.date)
  // Check-in and check-out stops are hidden while searching or filtering (journey 3); with
  // another sort they open and close the day.
  const stops = filtering
    ? activities.map((activity) => ({ kind: 'activity' as const, activity }))
    : dayStops(trip, day.date, activities, { byTime: find.sort === 'time' })
  const stayStops = stops.flatMap((stop) => (stop.kind === 'activity' ? [] : [stop]))
  // Today's "Siguiente" (TP-28); `NextActivity` renders nothing on a day without activities.
  const hasSummary = isToday && !filtering && allActivities.length > 0
  const openStay = (stay: { id: string }) => (opener: HTMLElement) => {
    onOpenStay({ kind: 'view', id: stay.id }, opener)
  }
  // The map shows the whole day, so the button does not depend on the search or filters.
  const hasMap = dayStops(trip, day.date, allActivities).length > 0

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
          {/* The segment draws itself when the route appears, one day after another (D-64);
              the stagger stops growing after 12 days so long trips finish quickly. */}
          <span
            className={`route-segment absolute top-3.5 -bottom-0.5 left-2.5 w-1 rounded-sm md:top-3 md:-bottom-12 md:left-4.5 ${segment}`}
            style={{ '--route-step': Math.min(day.number - 1, 12) } as CSSProperties}
          />
          <span className={`absolute rounded-full border-4 border-abismo ${station}`} />
        </div>

        <div className="flex flex-wrap items-center gap-2 md:order-1 md:w-40 md:shrink-0 md:flex-col md:items-start md:gap-1">
          <h2
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            data-today={isToday || undefined}
            className="min-w-32 flex-1 font-display text-day focus-visible:shadow-none focus-visible:outline-none md:min-w-0 md:flex-none md:scroll-mt-6"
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
            {cost !== null && (
              <>
                {' '}
                <span className="font-sans text-body font-bold tabular-nums md:block">
                  <span className="sr-only">{strings.budget.dayCost}</span>{' '}
                  {formatMoney(cost, trip.currency)}
                </span>
              </>
            )}
          </h2>
          {hasMap && (
            <button
              type="button"
              data-opener={`map-${day.date}`}
              aria-disabled={pending || undefined}
              onClick={(event) => {
                if (!pending) onOpenMap(day, event.currentTarget)
              }}
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border-2 border-grava bg-papel px-3 font-bold aria-disabled:cursor-not-allowed aria-disabled:text-pizarra md:-ml-1"
            >
              <MapPinIcon />
              <span>
                {strings.dayMap.open}
                <span className="sr-only"> {strings.dayMap.openDay(day.number)}</span>
              </span>
            </button>
          )}
        </div>

        {/* From 900 px a grid: summary and stops on the left, the stay band on the right across
            both, so the band runs beside the summary without a gap (D-41). The DOM order (summary,
            stays, stops) is the reading and Tab order on phones. */}
        <div className="mt-3 flex min-w-0 flex-col gap-2 md:order-3 md:mt-0 md:flex-1 stay:grid stay:grid-cols-[minmax(0,1fr)_auto] stay:gap-x-4 stay:gap-y-0">
          {hasSummary && (
            <div className="max-stay:mb-2 stay:col-start-1 stay:row-start-1 stay:mb-4">
              <NextActivity trip={trip} date={day.date} announce={announce} />
            </div>
          )}
          {/* Stays of the night: rows at the top below 900 px, a band column from it (D-47). */}
          <div
            className={`flex flex-col gap-2 max-stay:empty:hidden stay:col-start-2 stay:row-start-1 stay:flex-row stay:gap-1 ${hasSummary ? 'stay:row-span-2' : ''} ${lanes.count > 1 ? 'stay:w-72' : 'stay:w-44'}`}
          >
            {nightStays.length > 0 &&
              Array.from({ length: lanes.count }, (_, lane) => {
                const stay = nightStays.find((s) => lanes.lanes.get(s.id) === lane)
                return stay ? (
                  <StayNight
                    key={stay.id}
                    stay={stay}
                    date={day.date}
                    overlapping={nightStays.length > 1}
                    onOpen={openStay(stay)}
                  />
                ) : (
                  // A free lane keeps the other bands in place (desktop only).
                  // Same border and padding as a band: flex sizes from them, so widths match.
                  <div
                    key={`lane-${String(lane)}`}
                    className="hidden border-l-4 border-transparent px-3 stay:block stay:min-w-0 stay:flex-1"
                  />
                )
              })}
            {toCover && !filtering && (
              <NightSlot
                date={day.date}
                pending={pending}
                onAdd={(opener) => {
                  onOpenStay({ kind: 'new', checkIn: day.date }, opener)
                }}
                onDismiss={() => {
                  onDismissNight(day.date)
                }}
              />
            )}
          </div>
          <div
            className={`flex min-w-0 flex-1 flex-col gap-2 stay:col-start-1 ${hasSummary ? 'stay:row-start-2' : 'stay:row-start-1'}`}
          >
            {activities.length === 0 &&
              !filtering &&
              stayStops.map((stop) => (
                <StayStop
                  key={`${stop.kind}-${stop.stay.id}`}
                  stay={stop.stay}
                  kind={stop.kind}
                  onOpen={openStay(stop.stay)}
                />
              ))}
            {activities.length === 0 && filtering ? (
              <>
                <p className="text-meta text-pizarra">{strings.find.noMatchesDay}</p>
                {!adding && (
                  <div>
                    <button
                      type="button"
                      data-opener={opener}
                      aria-disabled={pending || undefined}
                      onClick={(event) => {
                        openAdd(event.currentTarget)
                      }}
                      className={`${addButton} -ml-3`}
                    >
                      <PlusIcon className="stroke-abismo" />
                      {strings.activity.add}
                    </button>
                  </div>
                )}
              </>
            ) : activities.length === 0 ? (
              <div className="flex flex-col items-start gap-1 rounded-2xl border-2 border-dashed border-grava p-4">
                <p className="font-bold">{strings.trip.emptyDay}</p>
                {!adding && (
                  <button
                    type="button"
                    data-opener={opener}
                    aria-disabled={pending || undefined}
                    onClick={(event) => {
                      openAdd(event.currentTarget)
                    }}
                    className="mt-1 inline-flex min-h-11 max-w-full items-center gap-2 self-start rounded-full bg-abismo px-4 text-left font-bold text-papel wrap-anywhere aria-disabled:cursor-not-allowed aria-disabled:bg-pizarra"
                  >
                    <PlusIcon className="stroke-senal" />
                    {strings.activity.addFirst}
                  </button>
                )}
              </div>
            ) : (
              stops.map((stop) => {
                if (stop.kind !== 'activity') {
                  return (
                    <StayStop
                      key={`${stop.kind}-${stop.stay.id}`}
                      stay={stop.stay}
                      kind={stop.kind}
                      onOpen={openStay(stop.stay)}
                    />
                  )
                }
                const { activity } = stop
                return (
                  <ActivityStop
                    key={activity.id}
                    trip={trip}
                    activity={activity}
                    day={day}
                    matches={matches}
                    expanded={openPanel?.kind === 'edit' && openPanel.id === activity.id}
                    pending={pending}
                    onToggle={(button) => {
                      if (openPanel?.kind === 'edit' && openPanel.id === activity.id) onClose()
                      else onOpen({ kind: 'edit', id: activity.id }, button)
                    }}
                    onClose={onClose}
                    write={write}
                    announce={announce}
                    onReload={onReload}
                    focusDayHeading={() => document.getElementById(headingId)?.focus()}
                    onReturn={(details) => onReturn(activity, details)}
                    highlighted={activity.id === highlightedId}
                  />
                )
              })
            )}
            {adding && (
              <QuickAddForm
                trip={trip}
                day={day}
                matches={matches}
                write={write}
                announce={announce}
                onClose={onClose}
                onReload={onReload}
              />
            )}
            {activities.length > 0 && !adding && (
              <div>
                <button
                  type="button"
                  data-opener={opener}
                  aria-disabled={pending || undefined}
                  onClick={(event) => {
                    openAdd(event.currentTarget)
                  }}
                  className={`${addButton} -ml-3`}
                >
                  <PlusIcon className="stroke-abismo" />
                  {strings.activity.add}
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    </li>
  )
}
