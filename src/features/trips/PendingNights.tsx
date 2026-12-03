import { useId, useState } from 'react'
import type { IsoDate, TripDay } from '../../domain'
import { formatDayLabel, formatList, formatShortDate } from '../../shared/format'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'

const copy = strings.stays
/** The dates join the count only when they are few enough to read in one line. */
const DATES_IN_COUNTER = 3

function Chevron({ expanded }: { expanded: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`size-6 shrink-0 fill-none stroke-estancia-oscura stroke-2 motion-safe:transition-transform ${expanded ? 'rotate-180' : ''}`}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}

/**
 * "Faltan N noches por cubrir" as a disclosure: expanded, it lists the nights to cover and each
 * one opens the new-stay form on that date. `count` covers the whole trip; `nights` are the ones
 * the route draws, so the difference is shown as a note.
 */
export function PendingNights({
  count,
  nights,
  pending,
  onPick,
}: {
  count: number
  nights: readonly TripDay[]
  pending: boolean
  onPick: (date: IsoDate, opener: HTMLElement) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const listId = useId()
  const beyond = count - nights.length
  const dates =
    beyond === 0 && count <= DATES_IN_COUNTER
      ? formatList(nights.map((night) => formatShortDate(night.date)))
      : ''
  return (
    <div data-pending-nights className="mt-2">
      <button
        type="button"
        data-opener="pending-nights"
        aria-expanded={expanded}
        aria-controls={listId}
        onClick={() => {
          setExpanded((current) => !current)
        }}
        className={`${ui.secondaryAction} justify-between border-2 border-estancia bg-estancia-clara py-2 text-left text-estancia-oscura`}
      >
        <span className="flex flex-col md:flex-row md:gap-2">
          <span>{copy.nightsToCover(count)}</span>{' '}
          {dates && <span className="font-normal">{copy.pendingDates(dates)}</span>}
        </span>
        <Chevron expanded={expanded} />
      </button>
      <div id={listId}>
        {expanded && (
          <>
            {nights.length > 0 && (
              <ul
                role="list"
                aria-label={copy.pendingNightsLabel}
                className="mt-2 grid grid-cols-2 gap-2 md:flex md:flex-wrap"
              >
                {nights.map((night) => (
                  <li key={night.date}>
                    <button
                      type="button"
                      data-opener={`pending-night-${night.date}`}
                      aria-disabled={pending || undefined}
                      onClick={(event) => {
                        if (!pending) onPick(night.date, event.currentTarget)
                      }}
                      className={`${ui.secondaryAction} w-full justify-start border-2 border-estancia py-2 text-left aria-disabled:cursor-not-allowed aria-disabled:text-pizarra md:w-auto`}
                    >
                      <span className="flex flex-col">
                        <span>{formatDayLabel(night.date)}</span>{' '}
                        <span className="text-meta font-normal">
                          {copy.pendingDay(night.number)}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {beyond > 0 && (
              <p className="mt-2 text-meta text-pizarra">{copy.pendingBeyond(beyond)}</p>
            )}
          </>
        )}
      </div>
    </div>
  )
}
