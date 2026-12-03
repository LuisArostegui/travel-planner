import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { activitiesOnDay, type Activity, type IsoDate, type Trip, type TripDay } from '../../domain'
import { formatDayLabel } from '../../shared/format'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { readTimeInput } from './activityForm'
import { FieldError } from './TripFormFields'
import type { ShownFailure, WriteResult } from './useTripWrites'
import { WriteFailureMessage } from './WriteFailureMessage'

const copy = strings.ideas

/** Native modal dialog shared by the trip page: bottom sheet on phones, centred from `md`. */
export const sheetDialogBase =
  'fixed mt-auto mb-0 max-h-full w-full max-w-none overflow-y-auto rounded-t-3xl bg-papel p-6 text-abismo backdrop:bg-abismo/60 motion-safe:transition-all motion-safe:duration-200 starting:open:translate-y-full md:m-auto md:rounded-3xl md:p-8 md:starting:open:translate-y-0 md:starting:open:opacity-0'

/** The sheet at reading width (forms and details); the day map uses the base at page width. */
export const sheetDialog = `${sheetDialogBase} md:max-w-prose`

/**
 * "Colocar en un día…" (TP-21): the trip days (date and number of activities) as radio buttons
 * and an optional time, prefilled with the idea's. An undated trip is asked to add dates first.
 * Mounted only while open; focus goes to the first day, Escape or "Cancelar" close it.
 */
export function PlaceIdeaDialog({
  trip,
  idea,
  days,
  pending,
  onPlace,
  onClosed,
  onReload,
}: {
  trip: Trip
  idea: Activity
  days: readonly TripDay[]
  pending: boolean
  onPlace: (date: IsoDate, time: string | undefined) => Promise<WriteResult>
  onClosed: () => void
  onReload: () => void
}) {
  const titleId = useId()
  const timeId = useId()
  const timeHelpId = useId()
  const dayErrorId = useId()
  const timeErrorId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const firstDay = useRef<HTMLInputElement>(null)
  const timeInput = useRef<HTMLInputElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const busyRef = useRef(false)
  const mounted = useRef(true)
  const [date, setDate] = useState<string>('')
  const [time, setTime] = useState(idea.time ?? '')
  const [errors, setErrors] = useState<{ day?: boolean; time?: boolean }>({})
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<ShownFailure>()

  useLayoutEffect(() => {
    mounted.current = true
    const element = dialog.current
    if (element && !element.open) element.showModal()
    ;(firstDay.current ?? cancel.current)?.focus()
    return () => {
      mounted.current = false
    }
  }, [])

  async function submit() {
    if (busyRef.current || pending) return
    const readTime = readTimeInput(time)
    const next = { day: date === '', time: readTime === null }
    setErrors(next)
    if (next.day) {
      firstDay.current?.focus()
      return
    }
    if (next.time || date === '') {
      timeInput.current?.focus()
      return
    }
    busyRef.current = true
    setBusy(true)
    setFailure(undefined)
    try {
      const result = await onPlace(date, readTime || undefined)
      if (!result.ok && result.failure.kind !== 'busy' && mounted.current) {
        setFailure(result.failure)
      }
    } finally {
      busyRef.current = false
      if (mounted.current) setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (busyRef.current) event.preventDefault()
      }}
      onClose={() => {
        if (busyRef.current) {
          if (!dialog.current?.open) dialog.current?.showModal()
          return
        }
        onClosed()
      }}
      className={sheetDialog}
    >
      <h2 id={titleId} className="font-display text-card text-balance wrap-anywhere">
        {copy.placeTitle(idea.title)}
      </h2>
      {trip.dates === null ? (
        <div className="mt-4 flex flex-col gap-4">
          <p>{copy.needDates}</p>
          <div className="flex flex-col gap-3 md:flex-row">
            <Link
              to={`/trips/${trip.id}/edit`}
              className={`${ui.primaryAction} flex md:inline-flex`}
            >
              {strings.trip.addDates}
            </Link>
            <button
              ref={cancel}
              type="button"
              onClick={() => dialog.current?.close()}
              className={`${ui.secondaryAction} justify-center border-2 border-grava`}
            >
              {copy.cancel}
            </button>
          </div>
        </div>
      ) : (
        <form
          noValidate
          className="mt-4 flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <fieldset aria-describedby={errors.day ? dayErrorId : undefined}>
            <legend className="text-meta font-bold">{copy.dayLegend}</legend>
            <div className="mt-1 flex max-h-72 flex-col gap-1 overflow-y-auto">
              {days.map((day, index) => (
                <label
                  key={day.date}
                  className="flex min-h-11 items-center gap-3 rounded-xl px-2 has-checked:bg-senal-clara"
                >
                  <input
                    ref={index === 0 ? firstDay : undefined}
                    type="radio"
                    name="place-day"
                    value={day.date}
                    checked={date === day.date}
                    disabled={busy}
                    aria-invalid={errors.day ? true : undefined}
                    onChange={() => {
                      setDate(day.date)
                      setErrors((current) => ({ ...current, day: false }))
                    }}
                    className="size-5 accent-abismo"
                  />
                  <span>
                    <span className="font-bold">{strings.trip.dayTitle(day.number)}</span>
                    {` · ${formatDayLabel(day.date)} · `}
                    <span className="text-pizarra">
                      {copy.activityCount(activitiesOnDay(trip, day.date).length)}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            {errors.day && <FieldError id={dayErrorId}>{copy.dayRequired}</FieldError>}
          </fieldset>
          <div>
            <label htmlFor={timeId} className="text-meta font-bold">
              {strings.activity.timeLabel}{' '}
              <span className="font-normal text-pizarra">{strings.activity.optional}</span>
            </label>
            <input
              ref={timeInput}
              id={timeId}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder={strings.activity.timePlaceholder}
              value={time}
              readOnly={busy}
              onChange={(event) => {
                setTime(event.target.value)
              }}
              onBlur={() => {
                setErrors((current) => ({ ...current, time: readTimeInput(time) === null }))
              }}
              aria-invalid={errors.time ? true : undefined}
              aria-describedby={errors.time ? `${timeHelpId} ${timeErrorId}` : timeHelpId}
              className={`${ui.field} w-32 tabular-nums`}
            />
            <p id={timeHelpId} className="mt-1 text-meta text-pizarra">
              {copy.timeHelp}
            </p>
            {errors.time && (
              <FieldError id={timeErrorId}>{strings.activity.errors.timeInvalid}</FieldError>
            )}
          </div>
          <p role="status" className="sr-only">
            {busy ? copy.placing : ''}
          </p>
          {failure && <WriteFailureMessage failure={failure} onReload={onReload} />}
          <div className="flex flex-col gap-3 md:flex-row-reverse md:justify-start">
            <button
              type="submit"
              aria-disabled={busy || pending || undefined}
              className={`${ui.primaryAction} flex aria-disabled:cursor-progress md:inline-flex`}
            >
              {busy ? copy.placing : copy.placeSubmit}
            </button>
            <button
              ref={cancel}
              type="button"
              aria-disabled={busy || undefined}
              onClick={() => {
                if (!busyRef.current) dialog.current?.close()
              }}
              className={`${ui.secondaryAction} justify-center border-2 border-grava aria-disabled:cursor-not-allowed aria-disabled:text-pizarra`}
            >
              {copy.cancel}
            </button>
          </div>
        </form>
      )}
    </dialog>
  )
}
