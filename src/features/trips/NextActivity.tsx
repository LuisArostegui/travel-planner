import { useId, useLayoutEffect, useRef } from 'react'
import {
  activitiesOnDay,
  nextTimedActivity,
  type Activity,
  type IsoDate,
  type Trip,
} from '../../domain'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { useNow } from '../../shared/useNow'
import { LinkList } from './LinkList'
import { LocationActions } from './LocationActions'
import { useCopyText } from './useCopyText'

/**
 * "Siguiente" (TP-28): today's next timed activity, at the top of today's day, with what is
 * needed on the spot: location, booking code and links. All of it is stored data, so it reads
 * offline. Nothing at all on a day without activities.
 */
export function NextActivity({
  trip,
  date,
  announce,
}: {
  trip: Trip
  date: IsoDate
  announce: (text: string) => void
}) {
  const headingId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const focusInside = useRef(false)
  const now = useNow('minute')
  // The day clock and this minute clock can tick in either order around midnight: before this
  // day nothing has passed, after it nothing is left.
  const time = now.date === date ? now.time : now.date < date ? '00:00' : '24:00'
  const activity = activitiesOnDay(trip, date).length
    ? nextTimedActivity(trip, date, time)
    : undefined
  const activityId = activity?.id

  // When the clock replaces the activity under a focused control, focus would fall to the
  // document; it lands on the summary's heading instead. Other updates leave focus alone.
  const shownId = useRef(activityId)
  useLayoutEffect(() => {
    if (shownId.current === activityId) return
    shownId.current = activityId
    const active = document.activeElement
    if (focusInside.current && (!active || active === document.body)) {
      heading.current?.focus({ preventScroll: true })
    }
  }, [activityId])

  if (activitiesOnDay(trip, date).length === 0) return null

  return (
    <section
      aria-labelledby={headingId}
      onFocus={() => {
        focusInside.current = true
      }}
      onBlur={(event) => {
        const section = event.currentTarget
        const next = event.relatedTarget
        if (next) {
          if (!section.contains(next)) focusInside.current = false
          return
        }
        // Focus went nowhere: a tap outside, or the focused control was removed. A removal is
        // followed by the layout effect above in the same task, so clear only afterwards.
        setTimeout(() => {
          if (!section.contains(document.activeElement)) focusInside.current = false
        }, 0)
      }}
      className="flex flex-col gap-3 rounded-2xl border-2 border-abismo bg-papel p-4"
    >
      <h3
        id={headingId}
        ref={heading}
        tabIndex={-1}
        className="focus-visible:shadow-none focus-visible:outline-none"
      >
        <span className="inline-block rounded-full bg-abismo px-3 py-px font-sans text-meta font-bold text-papel">
          {strings.next.title}
        </span>
      </h3>
      {/* Keyed, so the copy note of one activity never stays under the next one. */}
      {activity ? (
        <NextActivityBody key={activity.id} activity={activity} announce={announce} />
      ) : (
        <p>{strings.next.none}</p>
      )}
    </section>
  )
}

function NextActivityBody({
  activity,
  announce,
}: {
  activity: Activity
  announce: (text: string) => void
}) {
  const codeId = useId()
  const { note, copyText } = useCopyText(announce)
  return (
    <>
      <p className="flex flex-wrap items-baseline gap-x-3 text-stop font-bold">
        <time dateTime={activity.time} className="tabular-nums">
          {activity.time}
        </time>
        <span className="min-w-0 wrap-anywhere">{activity.title}</span>
      </p>
      {activity.location && <LocationActions location={activity.location} announce={announce} />}
      {activity.bookingCode && (
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 wrap-anywhere">
              <span className="text-meta font-bold">{strings.activity.bookingCodeLabel}</span>{' '}
              <span id={codeId} className="font-bold tabular-nums select-all">
                {activity.bookingCode}
              </span>
            </p>
            <button
              type="button"
              aria-describedby={codeId}
              onClick={() => {
                if (activity.bookingCode) {
                  void copyText(
                    activity.bookingCode,
                    strings.activity.copied,
                    strings.activity.copyFailed,
                  )
                }
              }}
              className={`${ui.secondaryAction} shrink-0 border-2 border-grava`}
            >
              {strings.activity.copy}
            </button>
          </div>
          {note && (
            <p aria-hidden="true" className="text-meta text-pizarra">
              {note}
            </p>
          )}
        </div>
      )}
      <LinkList links={activity.links} />
    </>
  )
}
