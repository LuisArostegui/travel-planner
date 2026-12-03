import { useLayoutEffect, useRef } from 'react'
import type { IsoDate, TripDay } from '../../domain'
import { formatDayLabel } from '../../shared/format'
import { strings } from '../../shared/strings'

interface RouteDayPickerProps {
  days: readonly TripDay[]
  /** The device-local date; days before it are "past". */
  today: IsoDate
  /** Today's day number when it falls inside the route. */
  todayNumber: number | undefined
  onPick: (day: TripDay) => void
}

/**
 * A row of mini-stations above the route: one button per day, joined by a line, to jump to a day
 * of a long trip. The row scrolls by itself; today is brought into view when it appears.
 */
export function RouteDayPicker({ days, today, todayNumber, onPick }: RouteDayPickerProps) {
  const row = useRef<HTMLElement>(null)
  const todayButton = useRef<HTMLButtonElement>(null)

  // Centre today in the row by moving the row only: scrollIntoView could move the page too.
  useLayoutEffect(() => {
    const nav = row.current
    const button = todayButton.current
    if (!nav || !button) return
    // Midnight must not scroll away a day the person is focusing.
    if (nav.contains(document.activeElement)) return
    const navBox = nav.getBoundingClientRect()
    const box = button.getBoundingClientRect()
    nav.scrollLeft += box.left - navBox.left - (nav.clientWidth - box.width) / 2
  }, [todayNumber])

  return (
    <nav
      ref={row}
      data-day-picker
      aria-label={strings.trip.dayPickerLabel}
      className="relative -mx-4 mb-6 scroll-px-4 overflow-x-auto"
    >
      <ol role="list" className="flex w-max p-4">
        {days.map((day, index) => {
          const isToday = day.number === todayNumber
          const fill = isToday
            ? 'size-12 bg-senal text-abismo'
            : day.date < today
              ? 'size-10 bg-abismo text-papel'
              : 'size-10 bg-papel text-abismo'
          const line = `absolute top-6 h-1 -translate-y-1/2 bg-abismo ${
            index === 0 ? 'left-1/2' : 'left-0'
          } ${index === days.length - 1 ? 'right-1/2' : 'right-0'}`
          return (
            <li key={day.number} className="relative">
              <span aria-hidden="true" className={line} />
              <button
                ref={isToday ? todayButton : undefined}
                type="button"
                aria-current={isToday ? 'date' : undefined}
                onClick={() => {
                  onPick(day)
                }}
                className="relative flex min-h-11 min-w-20 flex-col items-center gap-1 rounded-lg px-2"
              >
                <span className="flex size-12 items-center justify-center">
                  <span
                    className={`flex items-center justify-center rounded-full border-4 border-abismo font-display text-label ${fill}`}
                  >
                    <span className="sr-only">{strings.trip.dayTitle(day.number)}</span>
                    <span aria-hidden="true">{String(day.number)}</span>
                  </span>
                </span>{' '}
                <span className="text-label text-abismo">{formatDayLabel(day.date)}</span>
                {isToday && (
                  <>
                    {' '}
                    <span className="rounded-full bg-abismo px-3 py-px font-sans text-label font-bold text-papel">
                      {strings.trip.today}
                    </span>
                  </>
                )}
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
