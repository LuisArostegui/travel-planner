import type { Ref } from 'react'
import { activitiesOnDay, type Activity, type IsoDate, type Trip, type TripDay } from '../../domain'
import { formatDayLabel } from '../../shared/format'
import { strings } from '../../shared/strings'
import { QuickAddForm } from './QuickAddForm'
import type { OpenPanel } from './TripItinerary'
import type { WriteResult } from './useTripWrites'

interface TripDaySectionProps {
  trip: Trip
  day: TripDay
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
}

const addButton =
  'inline-flex min-h-11 items-center gap-2 rounded-full px-3 font-bold aria-disabled:cursor-not-allowed aria-disabled:text-pizarra'

function PlusIcon({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`size-5 fill-none stroke-3 ${className}`}
      strokeLinecap="round"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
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
export function TripDaySection({
  trip,
  day,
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
}: TripDaySectionProps) {
  const activities = activitiesOnDay(trip, day.date)
  const isPast = day.date < today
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
                  className="mt-1 inline-flex min-h-11 items-center gap-2 self-start rounded-full bg-abismo px-4 font-bold text-papel aria-disabled:cursor-not-allowed aria-disabled:bg-pizarra"
                >
                  <PlusIcon className="stroke-senal" />
                  {strings.activity.addFirst}
                </button>
              )}
            </div>
          ) : (
            activities.map((activity) => <Stop key={activity.id} activity={activity} />)
          )}
          {adding && (
            <QuickAddForm
              trip={trip}
              day={day}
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
      </section>
    </li>
  )
}
