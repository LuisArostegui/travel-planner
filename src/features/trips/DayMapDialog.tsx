import { useId, useLayoutEffect, useRef, useState } from 'react'
import { dayMapStops, type DayStop, type MapStop, type Trip, type TripDay } from '../../domain'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { useOnlineStatus } from '../../shared/useOnlineStatus'
import { DayMapCanvas } from './DayMapCanvas'
import { sheetDialogBase } from './PlaceIdeaDialog'

const copy = strings.dayMap

/** Time of a stop as the route shows it: fixed, "hacia las…", or "Sin hora". */
function stopTime(stop: DayStop): { text: string; exact?: string } {
  if (stop.kind === 'activity') {
    const { time, approxTime } = stop.activity
    if (time) return { text: time, exact: time }
    if (approxTime) return { text: strings.trip.approxAt(approxTime) }
    return { text: strings.trip.untimed }
  }
  const time = stop.kind === 'checkIn' ? stop.stay.checkInTime : stop.stay.checkOutTime
  return time ? { text: time, exact: time } : { text: strings.trip.untimed }
}

function stopTitle(stop: DayStop): string {
  if (stop.kind === 'activity') return stop.activity.title
  return stop.kind === 'checkIn'
    ? strings.stays.checkIn(stop.stay.name)
    : strings.stays.checkOut(stop.stay.name)
}

// Stays are dashed mauve, as their stops on the route; the number is the label, never color alone.
const activityNumber = 'bg-abismo text-papel'
const stayNumber = 'border-2 border-dashed border-estancia bg-estancia-clara text-estancia-oscura'

function StopRow({ mapStop, onChoose }: { mapStop: MapStop; onChoose: (stop: DayStop) => void }) {
  const { stop, number, address, coordinates } = mapStop
  const time = stopTime(stop)
  // Without a marker the row says why: the address is all there is, or nothing at all.
  const missing = coordinates ? undefined : address ? copy.addressOnly : copy.noLocation
  return (
    <li>
      <button
        type="button"
        onClick={() => {
          onChoose(stop)
        }}
        className="flex min-h-11 w-full items-start gap-3 rounded-xl px-2 py-2 text-left hover:bg-niebla"
      >
        <span
          className={`flex size-8 shrink-0 items-center justify-center rounded-full text-label tabular-nums ${stop.kind === 'activity' ? activityNumber : stayNumber}`}
        >
          {number}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-stop wrap-anywhere">
            {time.exact ? (
              <time dateTime={time.exact} className="tabular-nums">
                {time.text}
              </time>
            ) : (
              time.text
            )}{' '}
            <span className={stop.kind === 'activity' ? '' : 'text-estancia-oscura'}>
              {stopTitle(stop)}
            </span>
          </span>
          {address && <span className="text-meta text-pizarra wrap-anywhere">{address}</span>}
          {missing && <span className="text-meta font-bold text-pizarra">{missing}</span>}
        </span>
      </button>
    </li>
  )
}

/**
 * The day map (TP-30): a native modal with the map and the day's numbered stops. It always
 * shows the whole day by time, whatever search, filters or order the route has. Mounted only
 * while open. A row closes it and hands its stop to `onShowStop`, which runs after `onClosed`
 * so the focus lands on the route and not on the opener.
 */
export function DayMapDialog({
  trip,
  day,
  filtered,
  onShowStop,
  onClosed,
}: {
  trip: Trip
  day: TripDay
  /** A search or filter is active on the route: the note says the map ignores it. */
  filtered: boolean
  onShowStop: (stop: DayStop) => void
  onClosed: () => void
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const chosen = useRef<DayStop>(undefined)
  const online = useOnlineStatus()
  // A refresh cannot replace the trip while a dialog is open, so the stops are read once.
  const [stops] = useState(() => dayMapStops(trip, day.date))
  const missing = stops.filter((s) => !s.coordinates).length
  const hasPins = missing < stops.length

  useLayoutEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
    document.getElementById(titleId)?.focus()
  }, [titleId])

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={() => {
        const stop = chosen.current
        onClosed()
        if (stop) onShowStop(stop)
      }}
      className={`${sheetDialogBase} overscroll-contain md:max-w-page`}
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id={titleId} tabIndex={-1} className="font-display text-card wrap-anywhere">
          {copy.title(day.number)}
        </h2>
        <button
          type="button"
          onClick={() => dialog.current?.close()}
          className={`${ui.secondaryAction} shrink-0 border-2 border-grava`}
        >
          {copy.close}
        </button>
      </div>
      {filtered && <p className="mt-2 text-meta text-pizarra">{copy.fullDay}</p>}
      <div className="mt-4 flex flex-col gap-4 md:flex-row md:items-start md:gap-6">
        {hasPins && (
          <div className="min-w-0 md:flex-3">
            <DayMapCanvas stops={stops} dayNumber={day.number} online={online} />
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-3 md:flex-2">
          {missing > 0 && (
            <div className="text-meta">
              <p className="font-bold">{copy.missing(missing)}</p>
              <p className="text-pizarra">{copy.missingHelp}</p>
            </div>
          )}
          <ol role="list" aria-label={copy.listLabel(day.number)} className="flex flex-col gap-1">
            {stops.map((mapStop) => (
              <StopRow
                key={mapStop.number}
                mapStop={mapStop}
                onChoose={(stop) => {
                  chosen.current = stop
                  dialog.current?.close()
                }}
              />
            ))}
          </ol>
        </div>
      </div>
    </dialog>
  )
}
