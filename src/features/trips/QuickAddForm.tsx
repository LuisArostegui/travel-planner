import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react'
import { flushSync } from 'react-dom'
import { addActivity, type Activity, type Trip, type TripDay } from '../../domain'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { emptyActivityValues } from './activityForm'
import { focusStayedOn } from './focusStayedOn'
import { FieldError } from './TripFormFields'
import { useActivityForm, type ActivityForm } from './useActivityForm'
import type { ShownFailure, WriteResult } from './useTripWrites'
import { WriteFailureMessage } from './WriteFailureMessage'

const copy = strings.activity

interface FieldIds {
  name: string
  time: string
  help: string
}

/** Name and time side by side, their errors and the help line, driven by `useActivityForm`. */
function QuickAddFields({
  form,
  ids,
  saving,
}: {
  form: ActivityForm
  ids: FieldIds
  saving: boolean
}) {
  const { values, errors, change, blur } = form
  const { title: titleRef, time: timeRef } = form.refs
  const nameErrorId = `${ids.name}-error`
  const timeErrorId = `${ids.time}-error`

  return (
    <>
      <div className="mt-2 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <label htmlFor={ids.name} className="text-meta font-bold">
            {copy.nameLabel}
          </label>
          <input
            ref={titleRef}
            id={ids.name}
            type="text"
            autoComplete="off"
            placeholder={copy.namePlaceholder}
            value={values.title}
            onChange={change('title')}
            onBlur={blur('title')}
            readOnly={saving}
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={errors.title ? nameErrorId : undefined}
            className={ui.field}
          />
        </div>
        <div className="w-28 shrink-0">
          <label htmlFor={ids.time} className="text-meta font-bold">
            {copy.timeLabel} <span className="font-normal text-pizarra">{copy.optional}</span>
          </label>
          <input
            ref={timeRef}
            id={ids.time}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder={copy.timePlaceholder}
            value={values.time}
            onChange={change('time')}
            onBlur={blur('time')}
            readOnly={saving}
            aria-invalid={errors.time ? true : undefined}
            aria-describedby={errors.time ? `${ids.help} ${timeErrorId}` : ids.help}
            className={`${ui.field} tabular-nums`}
          />
        </div>
      </div>
      {errors.title && <FieldError id={nameErrorId}>{copy.errors[errors.title]}</FieldError>}
      {errors.time && <FieldError id={timeErrorId}>{copy.errors[errors.time]}</FieldError>}
      <p id={ids.help} className="mt-2 text-meta text-pizarra">
        {copy.timeHelp}
      </p>
    </>
  )
}

interface QuickAddFormProps {
  trip: Trip
  /** The day to add to, or `null` for a new idea (TP-21). */
  day: TripDay | null
  matches: (activity: Activity) => boolean
  write: (next: Trip) => Promise<WriteResult>
  announce: (text: string) => void
  onClose: () => void
  onReload: () => void
}

/**
 * Quick-add panel of one day (or of Ideas when `day` is `null`): name and optional time, Enter submits. After a save the fields
 * clear and focus stays on "Nombre" for the next activity; the panel stays open.
 */
export function QuickAddForm({
  trip,
  day,
  matches,
  write,
  announce,
  onClose,
  onReload,
}: QuickAddFormProps) {
  const ids = { title: useId(), name: useId(), time: useId(), help: useId() }
  const savingRef = useRef(false)
  const mountedRef = useRef(true)
  const matchesRef = useRef(matches)
  useEffect(() => {
    matchesRef.current = matches
  })
  const form = useActivityForm(emptyActivityValues, savingRef, trip.currency)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<ShownFailure>()
  // The field whose error an Enter left unread (focus already on it); read while it still applies.
  const [announced, setAnnounced] = useState<'title' | 'time'>()
  const announcedError = announced && form.errors[announced]
  const titleInput = form.refs.title

  useEffect(() => {
    mountedRef.current = true
    titleInput.current?.focus()
    return () => {
      mountedRef.current = false
    }
  }, [titleInput])

  async function submit() {
    // Checked before anything else: a second Enter while the first save is pending is ignored.
    if (savingRef.current) return
    setFailure(undefined)
    const focusedBefore = document.activeElement
    const validated = form.validateForSubmit()
    if (!validated.ok) {
      // `validateForSubmit` focused the first invalid field, in this order.
      const field = validated.errors.title ? 'title' : validated.errors.time ? 'time' : undefined
      if (field && focusStayedOn(focusedBefore, form.refs[field].current)) {
        // Cleared first, so the same error is read again on a repeated Enter (as the page announce).
        flushSync(() => {
          setAnnounced(undefined)
        })
        setAnnounced(field)
      }
      return
    }
    savingRef.current = true
    setSaving(true)
    try {
      const next = addActivity(trip, day ? day.date : null, validated.details)
      const known = new Set(trip.activities.map((a) => a.id))
      const added = next.activities.find((a) => !known.has(a.id))
      const result = await write(next)
      if (!mountedRef.current) return
      if (result.ok) {
        form.reset()
        setAnnounced(undefined)
        titleInput.current?.focus()
        const text = day ? copy.added(day.number) : strings.ideas.added
        announce(added && !matchesRef.current(added) ? strings.find.withHidden(text) : text)
      } else if (result.failure.kind !== 'busy') {
        setFailure(result.failure)
      }
    } finally {
      savingRef.current = false
      if (mountedRef.current) setSaving(false)
    }
  }

  function onSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    void submit()
  }

  return (
    <form
      noValidate
      aria-labelledby={ids.title}
      onSubmit={onSubmit}
      // Any edit settles what an Enter announced: the field and its error are read as usual.
      onChange={() => {
        setAnnounced(undefined)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !savingRef.current) {
          event.preventDefault()
          onClose()
        }
      }}
      className="rounded-2xl bg-papel p-3 ring-2 ring-abismo"
    >
      <p id={ids.title} className="text-meta font-bold">
        {day ? copy.addTitle(day.number) : strings.ideas.addTitle}
      </p>

      <QuickAddFields form={form} ids={ids} saving={saving} />

      <div className="mt-3 flex items-center gap-2">
        <button
          type="submit"
          aria-disabled={saving || undefined}
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-abismo px-5 font-bold text-papel aria-disabled:cursor-progress"
        >
          {saving ? copy.adding : copy.submitAdd}
        </button>
        <button
          type="button"
          aria-disabled={saving || undefined}
          onClick={() => {
            if (!savingRef.current) onClose()
          }}
          className={`${ui.secondaryAction} aria-disabled:cursor-not-allowed aria-disabled:text-pizarra`}
        >
          {copy.close}
        </button>
      </div>
      {/* "Añadiendo…": the button keeps focus, and a name change on it is not reliably announced.
          An error Enter left unread: local, so it goes when fixed or when the panel closes. */}
      <p role="status" className="sr-only">
        {saving ? copy.adding : announcedError ? copy.errors[announcedError] : ''}
      </p>

      {failure && <WriteFailureMessage failure={failure} onReload={onReload} />}
    </form>
  )
}
