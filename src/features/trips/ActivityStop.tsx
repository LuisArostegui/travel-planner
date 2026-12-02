import { useEffect, useId, useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react'
import { flushSync } from 'react-dom'
import {
  ACTIVITY_CATEGORIES,
  removeActivity,
  updateActivity,
  type Activity,
  type ActivityDetails,
  type Link,
  type Location,
  type Trip,
  type TripDay,
} from '../../domain'
import { currencySymbol, formatMoney } from '../../shared/format'
import { Select } from '../../shared/Select'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { activityValues, type ActivityField } from './activityForm'
import { DeleteActivityDialog } from './DeleteActivityDialog'
import { LinkList } from './LinkList'
import { LinkListEditor } from './LinkListEditor'
import { LocationActions } from './LocationActions'
import { focusStayedOn } from './focusStayedOn'
import { FieldError } from './TripFormFields'
import { firstInvalidField, useActivityForm, type ActivityForm } from './useActivityForm'
import type { ShownFailure, WriteResult } from './useTripWrites'
import { WriteFailureMessage } from './WriteFailureMessage'

const copy = strings.activity

const categoryDot = {
  transport: 'bg-transport',
  food: 'bg-food',
  visit: 'bg-visit',
} as const

export interface ActivityStopProps {
  trip: Trip
  activity: Activity
  /** The day the activity is on, or `null` for an idea (TP-21). */
  day: TripDay | null
  /** Whether an activity passes the active search and filters (always true without any). */
  matches: (activity: Activity) => boolean
  expanded: boolean
  /** A write is pending: the toggle does nothing. */
  pending: boolean
  onToggle: (button: HTMLButtonElement) => void
  onClose: () => void
  write: (next: Trip) => Promise<WriteResult>
  announce: (text: string) => void
  onReload: () => void
  /** Where focus lands when the activity leaves its list: its day heading, or the Ideas heading. */
  focusDayHeading: () => void
  /**
   * Ideas: opens "Colocar en un día…" (TP-21) with the form's validated draft, which the move
   * saves too, so unsaved edits are never discarded.
   */
  onPlace?: (opener: HTMLButtonElement, details: ActivityDetails) => void
  /** Placed activities: "Devolver a ideas" with the validated draft; the page writes and focuses. */
  onReturn?: (details: ActivityDetails) => Promise<WriteResult>
  /** Just placed: a short highlight on the card (no motion under reduced motion). */
  highlighted?: boolean
}

function Chevron({ expanded }: { expanded: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`size-5 shrink-0 fill-none stroke-pizarra stroke-2 motion-safe:transition-transform ${expanded ? 'rotate-180' : ''}`}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}

interface FieldIds {
  name: string
  time: string
  timeHelp: string
  approx: string
  approxHelp: string
  cost: string
  costHelp: string
  location: string
  locationHelp: string
  savedCode: string
  category: string
  code: string
}

/** Name, time, category and booking code, driven by `useActivityForm`. */
function EditFields({
  form,
  ids,
  currency,
  saving,
  savedLocation,
  savedLinks,
  savedCode,
  onCopy,
  copyNote,
  announce,
}: {
  form: ActivityForm
  ids: FieldIds
  currency: string
  saving: boolean
  savedLocation: Location | undefined
  savedLinks: readonly Link[]
  savedCode: string | undefined
  onCopy: () => void
  copyNote: string
  announce: (text: string) => void
}) {
  const { values, errors, change, blur } = form
  const {
    title: titleRef,
    time: timeRef,
    approxTime: approxRef,
    cost: costRef,
    location: locationRef,
  } = form.refs
  const nameErrorId = `${ids.name}-error`
  const timeErrorId = `${ids.time}-error`
  const approxErrorId = `${ids.approx}-error`
  const costErrorId = `${ids.cost}-error`
  const locationErrorId = `${ids.location}-error`
  const optional = <span className="font-normal text-pizarra">{copy.optional}</span>

  return (
    <>
      <div>
        <label htmlFor={ids.name} className="text-meta font-bold">
          {copy.nameLabel}
        </label>
        <input
          ref={titleRef}
          id={ids.name}
          type="text"
          autoComplete="off"
          value={values.title}
          onChange={change('title')}
          onBlur={blur('title')}
          readOnly={saving}
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errors.title ? nameErrorId : undefined}
          className={ui.field}
        />
        {errors.title && <FieldError id={nameErrorId}>{copy.errors[errors.title]}</FieldError>}
      </div>
      <div className="grid grid-cols-2 items-end gap-3">
        <div className="min-w-0">
          <label htmlFor={ids.time} className="text-meta font-bold">
            {copy.timeLabel} {optional}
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
            aria-describedby={errors.time ? `${ids.timeHelp} ${timeErrorId}` : ids.timeHelp}
            className={`${ui.field} tabular-nums`}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor={ids.cost} className="text-meta font-bold">
            {copy.costLabel(currencySymbol(currency))} {optional}
          </label>
          <input
            ref={costRef}
            id={ids.cost}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={values.cost}
            onChange={change('cost')}
            onBlur={blur('cost')}
            readOnly={saving}
            aria-invalid={errors.cost ? true : undefined}
            aria-describedby={errors.cost ? `${ids.costHelp} ${costErrorId}` : ids.costHelp}
            className={`${ui.field} tabular-nums`}
          />
        </div>
      </div>
      {errors.time && <FieldError id={timeErrorId}>{copy.errors[errors.time]}</FieldError>}
      {errors.cost && <FieldError id={costErrorId}>{copy.errors[errors.cost]}</FieldError>}
      <div className="-mt-1 grid grid-cols-2 gap-3 text-meta text-pizarra">
        <p id={ids.timeHelp}>{copy.timeFormat}</p>
        <p id={ids.costHelp}>{copy.costHelp}</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <label htmlFor={ids.approx} className="text-meta font-bold">
            {copy.approxTimeLabel} {optional}
          </label>
          <input
            ref={approxRef}
            id={ids.approx}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder={copy.timePlaceholder}
            value={values.approxTime}
            onChange={change('approxTime')}
            onBlur={blur('approxTime')}
            readOnly={saving}
            aria-invalid={errors.approxTime ? true : undefined}
            aria-describedby={`${ids.timeHelp} ${ids.approxHelp}${errors.approxTime ? ` ${approxErrorId}` : ''}`}
            className={`${ui.field} tabular-nums`}
          />
          <p id={ids.approxHelp} className="mt-1 text-meta text-pizarra">
            {copy.approxTimeHelp}
          </p>
        </div>
      </div>
      {errors.approxTime && (
        <FieldError id={approxErrorId}>{copy.errors[errors.approxTime]}</FieldError>
      )}
      <div>
        <label htmlFor={ids.category} className="text-meta font-bold">
          {copy.categoryLabel} {optional}
        </label>
        <Select
          id={ids.category}
          value={values.category}
          onChange={change('category')}
          disabled={saving}
          className={ui.field}
        >
          <option value="">{copy.noCategory}</option>
          {ACTIVITY_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {strings.categories[category]}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <label htmlFor={ids.location} className="text-meta font-bold">
          {copy.locationLabel} {optional}
        </label>
        <input
          ref={locationRef}
          id={ids.location}
          type="text"
          autoComplete="off"
          placeholder={copy.locationPlaceholder}
          value={values.location}
          onChange={change('location')}
          onBlur={blur('location')}
          readOnly={saving}
          aria-invalid={errors.location ? true : undefined}
          aria-describedby={
            errors.location ? `${ids.locationHelp} ${locationErrorId}` : ids.locationHelp
          }
          className={ui.field}
        />
        <p id={ids.locationHelp} className="mt-1 text-meta text-pizarra">
          {copy.locationHelp}
        </p>
        {errors.location && (
          <FieldError id={locationErrorId}>{copy.errors[errors.location]}</FieldError>
        )}
      </div>
      {savedLocation && <LocationActions location={savedLocation} announce={announce} />}
      <div>
        <label htmlFor={ids.code} className="text-meta font-bold">
          {copy.bookingCodeLabel} {optional}
        </label>
        <input
          id={ids.code}
          type="text"
          autoComplete="off"
          value={values.bookingCode}
          onChange={change('bookingCode')}
          readOnly={saving}
          className={ui.field}
        />
      </div>
      {savedCode && (
        <div>
          <div className="flex items-center justify-between gap-2">
            <p
              id={ids.savedCode}
              className="min-w-0 font-bold tabular-nums select-all wrap-anywhere"
            >
              {savedCode}
            </p>
            <button
              type="button"
              onClick={onCopy}
              aria-describedby={ids.savedCode}
              className={`${ui.secondaryAction} shrink-0 border-2 border-grava`}
            >
              {copy.copy}
            </button>
          </div>
          {copyNote && (
            <p aria-hidden="true" className="mt-1 text-meta text-pizarra">
              {copyNote}
            </p>
          )}
        </div>
      )}
      <LinkListEditor links={form.links} readOnly={saving} announce={announce} />
      <LinkList links={savedLinks} />
    </>
  )
}

/** The expanded panel: the edit form with save, cancel, copy and delete. Discarded on close. */
function EditForm({
  panelId,
  trip,
  activity,
  day,
  matches,
  pending,
  onClose,
  write,
  announce,
  onReload,
  focusDayHeading,
  onPlace,
  onReturn,
}: Omit<ActivityStopProps, 'expanded' | 'onToggle' | 'highlighted'> & { panelId: string }) {
  const ids = {
    name: useId(),
    time: useId(),
    timeHelp: useId(),
    approx: useId(),
    approxHelp: useId(),
    cost: useId(),
    costHelp: useId(),
    location: useId(),
    locationHelp: useId(),
    savedCode: useId(),
    category: useId(),
    code: useId(),
  }
  const savingRef = useRef(false)
  const mountedRef = useRef(true)
  const matchesRef = useRef(matches)
  useEffect(() => {
    matchesRef.current = matches
  })
  const deleteButton = useRef<HTMLButtonElement>(null)
  const form = useActivityForm(activityValues(activity, trip.currency), savingRef, trip.currency, {
    ...(activity.cost === undefined ? {} : { cost: activity.cost }),
    ...(activity.location ? { location: activity.location } : {}),
    links: activity.links,
  })
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<ShownFailure>()
  const [copyNote, setCopyNote] = useState('')
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  // The field whose error an Enter left unread (focus already on it); read while it still applies.
  const [announced, setAnnounced] = useState<ActivityField>()
  const announcedError = announced && form.errors[announced]

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  async function submit() {
    if (savingRef.current) return
    setFailure(undefined)
    const focusedBefore = document.activeElement
    const validated = form.validateForSubmit()
    if (!validated.ok) {
      // `validateForSubmit` focused the first invalid field; if it already had focus, read its error.
      const field = firstInvalidField(validated.errors)
      if (field && focusStayedOn(focusedBefore, form.refs[field].current)) {
        // Cleared first, so the same error is read again on a repeated Enter.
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
      const next = updateActivity(trip, activity.id, validated.details)
      const saved = next.activities.find((a) => a.id === activity.id)
      const result = await write(next)
      // Judged now, with the search and filters as they are when the write lands.
      const hidden = saved !== undefined && !matchesRef.current(saved)
      // A hidden activity's card (and this form) unmount as soon as the write lands, so the
      // announcement and focus move cannot wait for a mounted form.
      if (!mountedRef.current && !(hidden && result.ok)) return
      if (result.ok) {
        onClose()
        if (hidden) {
          announce(strings.find.withHidden(copy.saved))
          focusDayHeading()
        } else {
          announce(copy.saved)
        }
      } else if (result.failure.kind !== 'busy') {
        setFailure(result.failure)
      }
    } finally {
      savingRef.current = false
      if (mountedRef.current) setSaving(false)
    }
  }

  async function copyCode() {
    const code = activity.bookingCode
    if (!code) return
    let text: string
    try {
      await navigator.clipboard.writeText(code)
      text = copy.copied
    } catch {
      text = copy.copyFailed(code)
    }
    announce(text)
    if (mountedRef.current) setCopyNote(text)
  }

  async function moveToIdeas() {
    if (savingRef.current || pending || !onReturn) return
    setFailure(undefined)
    // The draft moves with the activity; an invalid draft shows its errors and nothing moves.
    const validated = form.validateForSubmit()
    if (!validated.ok) return
    const result = await onReturn(validated.details)
    if (!result.ok && result.failure.kind !== 'busy' && mountedRef.current) {
      setFailure(result.failure)
    }
  }

  async function confirmDelete(): Promise<WriteResult> {
    const result = await write(removeActivity(trip, activity.id))
    if (result.ok) {
      // The activity (and this form) go away: close the panel, then land on the day.
      onClose()
      announce(copy.deleted)
      focusDayHeading()
    }
    return result
  }

  function onSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    void submit()
  }

  function onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === 'Escape' && !savingRef.current) {
      event.preventDefault()
      onClose()
    }
  }

  return (
    <>
      <form
        id={panelId}
        noValidate
        onSubmit={onSubmit}
        onKeyDown={onKeyDown}
        // Any edit settles what an Enter announced: the field and its error are read as usual.
        onChange={() => {
          setAnnounced(undefined)
        }}
        className="flex flex-col gap-3 border-t border-grava px-4 pt-3 pb-4"
      >
        <EditFields
          form={form}
          ids={ids}
          currency={trip.currency}
          saving={saving}
          savedLocation={activity.location}
          savedLinks={activity.links}
          savedCode={activity.bookingCode}
          onCopy={() => void copyCode()}
          copyNote={copyNote}
          announce={announce}
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            aria-disabled={saving || undefined}
            className={`${ui.primaryAction} inline-flex aria-disabled:cursor-progress`}
          >
            {saving ? copy.saving : copy.save}
          </button>
          <button
            type="button"
            aria-disabled={saving || undefined}
            onClick={() => {
              if (!savingRef.current) onClose()
            }}
            className={`${ui.secondaryAction} aria-disabled:cursor-not-allowed aria-disabled:text-pizarra`}
          >
            {copy.cancel}
          </button>
          {onPlace && (
            <button
              type="button"
              aria-disabled={saving || pending || undefined}
              onClick={(event) => {
                if (savingRef.current || pending) return
                const validated = form.validateForSubmit()
                if (validated.ok) onPlace(event.currentTarget, validated.details)
              }}
              className={`${ui.secondaryAction} border-2 border-abismo aria-disabled:cursor-not-allowed aria-disabled:text-pizarra`}
            >
              {strings.ideas.place}
            </button>
          )}
          {onReturn && (
            <button
              type="button"
              aria-disabled={saving || pending || undefined}
              onClick={() => void moveToIdeas()}
              className={`${ui.secondaryAction} border-2 border-grava aria-disabled:cursor-not-allowed aria-disabled:text-pizarra`}
            >
              {strings.ideas.returnToIdeas}
            </button>
          )}
          <button
            ref={deleteButton}
            type="button"
            aria-disabled={saving || pending || undefined}
            onClick={() => {
              if (!savingRef.current && !pending) setConfirmingDelete(true)
            }}
            className={`${ui.secondaryAction} border-2 border-grava aria-disabled:cursor-not-allowed aria-disabled:text-pizarra`}
          >
            {copy.deleteOpen}
          </button>
        </div>
        <p role="status" className="sr-only">
          {saving ? copy.saving : announcedError ? copy.errors[announcedError] : ''}
        </p>
        {failure && <WriteFailureMessage failure={failure} onReload={onReload} />}
      </form>
      {confirmingDelete && (
        <DeleteActivityDialog
          activity={activity}
          day={day}
          pending={pending}
          onConfirm={confirmDelete}
          onReload={onReload}
          onClosed={() => {
            setConfirmingDelete(false)
            deleteButton.current?.focus()
          }}
        />
      )}
    </>
  )
}

/**
 * One stop of the route. Collapsed it shows time (or "Sin hora"), title and category label;
 * the title's button, stretched over the whole header, expands the edit form in place.
 */
export function ActivityStop(props: ActivityStopProps) {
  const { trip, activity, day, expanded, pending, onToggle, onClose, highlighted } = props
  const panelId = useId()
  const titleId = useId()
  const timeId = useId()
  const categoryId = useId()
  const costId = useId()
  const category = activity.category
  const hasCost = activity.cost !== undefined
  // An idea without a time shows none: "Sin hora" is about the order within a day.
  const showTime = activity.time !== undefined || activity.approxTime !== undefined || day !== null
  const describedBy = [showTime && timeId, category && categoryId, hasCost && costId]
    .filter(Boolean)
    .join(' ')

  return (
    <article
      className={`rounded-2xl bg-papel ${expanded ? 'ring-2 ring-abismo' : ''} ${highlighted ? 'stop-attached' : ''}`}
    >
      <div className="relative flex items-center gap-3 rounded-2xl px-4 py-3">
        {day === null && (
          // A loose stop: a dashed circle, not attached to the line (design foundations).
          <span
            aria-hidden="true"
            className="size-4 shrink-0 rounded-full border-2 border-dashed border-grava"
          />
        )}
        {activity.time ? (
          <time
            id={timeId}
            dateTime={activity.time}
            className="w-16 shrink-0 text-stop font-bold tabular-nums"
          >
            {activity.time}
          </time>
        ) : (
          showTime && (
            <p id={timeId} className="w-16 shrink-0 text-meta font-bold text-pizarra tabular-nums">
              {activity.approxTime
                ? strings.trip.approxAt(activity.approxTime)
                : strings.trip.untimed}
            </p>
          )
        )}
        <div className="min-w-0 flex-1">
          <h3 className="text-stop wrap-anywhere">
            <button
              type="button"
              id={titleId}
              data-opener={`activity-${activity.id}`}
              aria-expanded={expanded}
              aria-controls={expanded ? panelId : undefined}
              aria-describedby={describedBy}
              aria-disabled={pending || undefined}
              onClick={(event) => {
                if (!pending) onToggle(event.currentTarget)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && expanded) {
                  event.preventDefault()
                  onClose()
                }
              }}
              className="text-left after:absolute after:inset-0 after:rounded-2xl aria-disabled:cursor-not-allowed"
            >
              {activity.title}
            </button>
          </h3>
          {category && (
            <p id={categoryId} className="mt-1 flex items-center gap-2 text-meta text-pizarra">
              <span aria-hidden="true" className={`size-2 rounded-full ${categoryDot[category]}`} />
              {strings.categories[category]}
            </p>
          )}
        </div>
        {activity.cost !== undefined && (
          <p id={costId} className="shrink-0 font-bold tabular-nums">
            <span className="sr-only">{strings.budget.activityCost}</span>{' '}
            {formatMoney(activity.cost, trip.currency)}
          </p>
        )}
        <Chevron expanded={expanded} />
      </div>
      {expanded && <EditForm {...props} panelId={panelId} />}
    </article>
  )
}
