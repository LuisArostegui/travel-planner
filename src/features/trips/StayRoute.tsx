import { addDays, type IsoDate, type Stay } from '../../domain'
import { formatShortDate } from '../../shared/format'
import { strings } from '../../shared/strings'
import { stayRangeEnds } from './stayForm'

const copy = strings.stays

/**
 * One stay on one night of the route (D-47, D-41). Below the stay breakpoint (900 px) it is a
 * "Duermes en…" row at the top of the day; from it, a mauve band beside the stops that reaches
 * the next day while the stay continues. Overlapping stays get one row each, or one band each
 * in its own lane (`stayLanes`), so every band stays continuous; each carries a warning. Its name carries "Estancia: <name>, del 12 al 15 de marzo" for screen readers.
 */
export function StayNight({
  stay,
  date,
  overlapping,
  onOpen,
}: {
  stay: Stay
  date: IsoDate
  overlapping: boolean
  onOpen: (opener: HTMLButtonElement) => void
}) {
  const [from, to] = stayRangeEnds(stay)
  const continues = addDays(date, 1) < stay.checkOut
  const started = date > stay.checkIn
  return (
    <button
      type="button"
      data-opener={`stay-night-${stay.id}-${date}`}
      onClick={(event) => {
        onOpen(event.currentTarget)
      }}
      className={`flex min-h-11 w-full flex-col items-start justify-center rounded-xl border-l-4 border-estancia bg-estancia-clara px-3 py-2 text-left text-estancia-oscura stay:min-w-0 stay:flex-1 stay:justify-start ${continues ? 'stay:-mb-12 stay:rounded-b-none' : ''} ${started ? 'stay:rounded-t-none' : ''}`}
    >
      <span className="font-bold wrap-anywhere">
        {copy.sleepingAt(stay.name)}
        <span className="sr-only">{` · ${copy.description(stay.name, from, to)}`}</span>
      </span>
      {overlapping && (
        <span className="text-meta">
          <span className="sr-only">. </span>
          {copy.overlapsHere}
        </span>
      )}
    </button>
  )
}

/** "¿Dónde duermes esta noche?" on a night without a stay (D-33), with its two actions. */
export function NightSlot({
  date,
  onAdd,
  onDismiss,
  pending,
}: {
  date: IsoDate
  onAdd: (opener: HTMLButtonElement) => void
  onDismiss: () => void
  pending: boolean
}) {
  const night = <span className="sr-only">{copy.forNight(formatShortDate(date))}</span>
  return (
    <div className="flex flex-col items-start gap-1 rounded-xl border-2 border-dashed border-grava p-3 stay:flex-1">
      <p className="font-bold">{copy.nightSlot}</p>
      <div className="flex flex-wrap gap-x-2">
        <button
          type="button"
          data-opener={`stay-slot-${date}`}
          aria-disabled={pending || undefined}
          onClick={(event) => {
            if (!pending) onAdd(event.currentTarget)
          }}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 font-bold text-abismo underline underline-offset-4 aria-disabled:cursor-not-allowed"
        >
          {copy.add} {night}
        </button>
        <button
          type="button"
          aria-disabled={pending || undefined}
          onClick={() => {
            if (!pending) onDismiss()
          }}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 font-bold text-pizarra aria-disabled:cursor-not-allowed"
        >
          {copy.notNeeded} {night}
        </button>
      </div>
    </div>
  )
}

/**
 * Automatic check-in or check-out stop (D-32): dashed mauve border, in time order among the
 * activities, no cost, not editable as an activity. It opens the stay sheet.
 */
export function StayStop({
  stay,
  kind,
  onOpen,
}: {
  stay: Stay
  kind: 'checkIn' | 'checkOut'
  onOpen: (opener: HTMLButtonElement) => void
}) {
  const time = kind === 'checkIn' ? stay.checkInTime : stay.checkOutTime
  return (
    <article className="rounded-2xl border-2 border-dashed border-estancia bg-papel">
      <div className="relative flex items-center gap-3 px-4 py-3">
        {time ? (
          <time dateTime={time} className="w-16 shrink-0 text-stop font-bold tabular-nums">
            {time}
          </time>
        ) : (
          <p className="w-16 shrink-0 text-meta font-bold text-pizarra">{strings.trip.untimed}</p>
        )}
        <h3 className="min-w-0 flex-1 text-stop text-estancia-oscura wrap-anywhere">
          <button
            type="button"
            data-opener={`stay-${kind}-${stay.id}`}
            onClick={(event) => {
              onOpen(event.currentTarget)
            }}
            className="text-left after:absolute after:inset-0 after:rounded-2xl"
          >
            {kind === 'checkIn' ? copy.checkIn(stay.name) : copy.checkOut(stay.name)}
          </button>
        </h3>
      </div>
    </article>
  )
}
