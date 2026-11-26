import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import {
  addDays,
  addStay,
  isIsoDate,
  stayNightCount,
  stayOverlaps,
  updateStay,
  type Id,
  type IsoDate,
  type Stay,
  type Trip,
  type TripDates,
} from '../../domain'
import { currencySymbol, formatMoney, formatRangeEnds, formatShortDate } from '../../shared/format'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { PhoneActions } from './ContactActions'
import { useCopyText } from './useCopyText'
import { LinkList } from './LinkList'
import { LinkListEditor } from './LinkListEditor'
import { LocationActions } from './LocationActions'
import { sheetDialog } from './PlaceIdeaDialog'
import { emptyStayValues, stayRangeEnds, stayValues, type StayFormErrors } from './stayForm'
import { FieldError } from './TripFormFields'
import { useStayForm, type StayForm } from './useStayForm'
import type { ShownFailure, WriteResult } from './useTripWrites'
import { WriteFailureMessage } from './WriteFailureMessage'

const copy = strings.stays

/** What the stay dialog shows: a stay's sheet, its edit form, or a new stay's form. */
export type StayDialogMode =
  { kind: 'view'; id: Id } | { kind: 'edit'; id: Id } | { kind: 'new'; checkIn?: IsoDate }

function WarningIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="mt-0.5 size-5 shrink-0 fill-none stroke-estancia-oscura stroke-2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 3 2 21h20L12 3zM12 10v5M12 18h.01" />
    </svg>
  )
}

/** "Se solapa con «Hotel Alfama» la noche del 14 mar…", one line per overlapping stay (D-41). */
export function OverlapWarnings({
  stays,
  candidate,
  inForm = false,
}: {
  stays: readonly Stay[]
  candidate: Pick<Stay, 'checkIn' | 'checkOut'> & { id?: Id }
  /** In the form the warning adds that saving is still possible. */
  inForm?: boolean
}) {
  const overlaps = stayOverlaps(stays, candidate)
  return (
    <div role="status" className="flex flex-col gap-1 empty:hidden">
      {overlaps.map(({ stay, first, last, count }) => (
        <p
          key={stay.id}
          className="flex gap-2 rounded-xl bg-estancia-clara p-3 text-estancia-oscura"
        >
          <WarningIcon />
          {copy.overlap(
            stay.name,
            count === 1
              ? formatShortDate(first)
              : copy.nightsRange(formatShortDate(first), formatShortDate(last)),
            count,
          )}
          {inForm && ` ${copy.saveAnyway}`}
        </p>
      ))}
    </div>
  )
}

function Detail({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-label text-pizarra uppercase">{title}</h3>
      {children}
    </div>
  )
}

/** The stay sheet (journey 3, step 6): every detail with its actions, then edit and delete. */
function StaySheet({
  trip,
  stay,
  titleId,
  pending,
  announce,
  onEdit,
  onDelete,
  onClose,
  onReload,
}: {
  trip: Trip
  stay: Stay
  titleId: string
  pending: boolean
  announce: (text: string) => void
  onEdit: () => void
  onDelete: () => Promise<WriteResult>
  onClose: () => void
  onReload: () => void
}) {
  const codeId = useId()
  // A failed delete stays here: the page notice is inert behind the modal.
  const [failure, setFailure] = useState<ShownFailure>()
  async function remove() {
    setFailure(undefined)
    const result = await onDelete()
    if (!result.ok && result.failure.kind !== 'busy') setFailure(result.failure)
  }
  const { note: copyNote, copyText } = useCopyText(announce)
  const [from, to] = stayRangeEnds(stay)
  const nights = stayNightCount(stay)

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-label text-estancia-oscura uppercase">{copy.label}</p>
        <h2 id={titleId} tabIndex={-1} className="font-display text-card wrap-anywhere">
          {stay.name}
        </h2>
        <p className="mt-2 tabular-nums">
          {copy.range(from, to)} · {copy.nights(nights)}
        </p>
        {(stay.checkInTime ?? stay.checkOutTime) && (
          <p className="text-meta text-pizarra tabular-nums">
            {[
              stay.checkInTime && copy.checkInAt(stay.checkInTime),
              stay.checkOutTime && copy.checkOutAt(stay.checkOutTime),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
      </div>
      <OverlapWarnings stays={trip.stays} candidate={stay} />
      {stay.location && <LocationActions location={stay.location} announce={announce} />}
      {stay.phone && (
        <Detail title={copy.phoneTitle}>
          <PhoneActions phone={stay.phone} announce={announce} />
        </Detail>
      )}
      {stay.bookingCode && (
        <Detail title={copy.codeTitle}>
          <div className="flex items-center justify-between gap-2">
            <p id={codeId} className="min-w-0 font-bold tabular-nums select-all wrap-anywhere">
              {stay.bookingCode}
            </p>
            <button
              type="button"
              aria-describedby={codeId}
              onClick={() => {
                if (stay.bookingCode) {
                  void copyText(
                    stay.bookingCode,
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
          {copyNote && (
            <p aria-hidden="true" className="text-meta text-pizarra">
              {copyNote}
            </p>
          )}
        </Detail>
      )}
      {stay.cost !== undefined && (
        <Detail title={copy.costTitle}>
          <p className="font-bold tabular-nums">{formatMoney(stay.cost, trip.currency)}</p>
          <p className="text-meta text-pizarra">{copy.costNote}</p>
        </Detail>
      )}
      <LinkList links={stay.links} />
      {stay.note && (
        <Detail title={copy.noteTitle}>
          <p className="whitespace-pre-line wrap-anywhere">{stay.note}</p>
        </Detail>
      )}
      {failure && (
        <WriteFailureMessage
          failure={failure}
          onReload={onReload}
          titles={{
            title: copy.deleteErrorTitle,
            kept: copy.deleteErrorKept,
            fallback: copy.deleteErrorBody,
          }}
        />
      )}
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap">
        <button
          type="button"
          aria-disabled={pending || undefined}
          onClick={() => {
            if (!pending) onEdit()
          }}
          className={`${ui.primaryAction} flex md:inline-flex`}
        >
          {copy.edit}
        </button>
        <button
          type="button"
          aria-disabled={pending || undefined}
          onClick={() => {
            if (!pending) void remove()
          }}
          className={`${ui.secondaryAction} justify-center border-2 border-grava aria-disabled:cursor-not-allowed aria-disabled:text-pizarra`}
        >
          {copy.delete}
        </button>
        <button
          type="button"
          onClick={onClose}
          className={`${ui.secondaryAction} justify-center md:ml-auto`}
        >
          {copy.close}
        </button>
      </div>
    </div>
  )
}

interface FieldProps {
  form: StayForm
  field:
    'name' | 'checkIn' | 'checkInTime' | 'checkOut' | 'checkOutTime' | 'location' | 'phone' | 'cost'
  label: string
  optional?: boolean
  help?: string
  error?: string | undefined
  readOnly: boolean
  type?: 'text' | 'date' | 'tel'
  inputMode?: 'numeric' | 'decimal'
  placeholder?: string
  min?: string
  max?: string
  className?: string
}

function TextField({
  form,
  field,
  label,
  optional,
  help,
  error,
  readOnly,
  type = 'text',
  inputMode,
  placeholder,
  min,
  max,
  className = '',
}: FieldProps) {
  const id = useId()
  const helpId = `${id}-help`
  const errorId = `${id}-error`
  const describedBy = [help && helpId, error && errorId].filter(Boolean).join(' ')
  const { values, change, blur, refs } = form
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="text-meta font-bold">
        {label}{' '}
        {optional && <span className="font-normal text-pizarra">{strings.activity.optional}</span>}
      </label>
      <input
        ref={refs[field]}
        id={id}
        type={type}
        autoComplete="off"
        inputMode={inputMode}
        placeholder={placeholder}
        min={min}
        max={max}
        value={values[field]}
        onChange={change(field)}
        onBlur={blur(field)}
        readOnly={readOnly}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={`${ui.field} ${className}`}
      />
      {help && (
        <p id={helpId} className="mt-1 text-meta text-pizarra">
          {help}
        </p>
      )}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  )
}

function errorText(errors: StayFormErrors, field: keyof Omit<StayFormErrors, 'links'>) {
  const code = errors[field]
  if (!code) return undefined
  if (code === 'phoneInvalid') return strings.contactActions.phoneInvalid
  if (code in copy.errors) return copy.errors[code as keyof typeof copy.errors]
  return strings.activity.errors[code as keyof typeof strings.activity.errors]
}

/** New or edit stay form: name, dates and times, location, phone, code, cost, notes and links. */
function StayFormView({
  trip,
  dates,
  stay,
  checkIn,
  titleId,
  pending,
  write,
  announce,
  onSaved,
  onCancel,
  onReload,
}: {
  trip: Trip
  dates: TripDates
  stay: Stay | undefined
  checkIn: IsoDate | undefined
  titleId: string
  pending: boolean
  write: (next: Trip) => Promise<WriteResult>
  announce: (text: string) => void
  onSaved: (id: Id) => void
  onCancel: () => void
  onReload: () => void
}) {
  const savingRef = useRef(false)
  const mounted = useRef(true)
  const noteId = useId()
  const initial = stay
    ? stayValues(stay, trip.currency)
    : emptyStayValues(checkIn ?? '', checkIn ? addDays(checkIn, 1) : '')
  const form = useStayForm(initial, savingRef, dates, trip.currency, stay ?? {})
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<ShownFailure>()
  const { values, errors, change, links } = form
  const [from, to] = formatRangeEnds(dates)
  const nameInput = form.refs.name

  useEffect(() => {
    mounted.current = true
    nameInput.current?.focus()
    return () => {
      mounted.current = false
    }
  }, [nameInput])

  async function submit() {
    if (savingRef.current || pending) return
    setFailure(undefined)
    const validated = form.validateForSubmit()
    if (!validated.ok) return
    savingRef.current = true
    setSaving(true)
    try {
      const known = new Set(trip.stays.map((s) => s.id))
      const next = stay
        ? updateStay(trip, stay.id, validated.details)
        : addStay(trip, validated.details)
      const id = stay?.id ?? next.stays.find((s) => !known.has(s.id))?.id
      const result = await write(next)
      if (result.ok) {
        announce(copy.saved)
        if (id) onSaved(id)
      } else if (result.failure.kind !== 'busy' && mounted.current) {
        setFailure(result.failure)
      }
    } finally {
      savingRef.current = false
      if (mounted.current) setSaving(false)
    }
  }

  const datesReady =
    isIsoDate(values.checkIn) && isIsoDate(values.checkOut) && values.checkOut > values.checkIn

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <h2 id={titleId} className="font-display text-card wrap-anywhere">
        {stay ? copy.editTitle(stay.name) : copy.newTitle}
      </h2>
      <TextField
        form={form}
        field="name"
        label={copy.nameLabel}
        placeholder={copy.namePlaceholder}
        error={errorText(errors, 'name')}
        readOnly={saving}
      />
      <p className="-mb-2 text-meta text-pizarra">{copy.datesHelp(from, to)}</p>
      <div className="grid grid-cols-2 gap-3">
        <TextField
          form={form}
          field="checkIn"
          type="date"
          label={copy.checkInLabel}
          min={dates.start}
          max={dates.end}
          error={errorText(errors, 'checkIn')}
          readOnly={saving}
        />
        <TextField
          form={form}
          field="checkInTime"
          label={copy.checkInTimeLabel}
          optional
          inputMode="numeric"
          placeholder={strings.activity.timePlaceholder}
          error={errorText(errors, 'checkInTime')}
          readOnly={saving}
          className="tabular-nums"
        />
        <TextField
          form={form}
          field="checkOut"
          type="date"
          label={copy.checkOutLabel}
          min={values.checkIn || dates.start}
          max={dates.end}
          error={errorText(errors, 'checkOut')}
          readOnly={saving}
        />
        <TextField
          form={form}
          field="checkOutTime"
          label={copy.checkOutTimeLabel}
          optional
          inputMode="numeric"
          placeholder={strings.activity.timePlaceholder}
          error={errorText(errors, 'checkOutTime')}
          readOnly={saving}
          className="tabular-nums"
        />
      </div>
      {/* Always mounted, so a warning that appears is announced. */}
      <OverlapWarnings
        inForm
        stays={datesReady ? trip.stays : []}
        candidate={{
          checkIn: values.checkIn,
          checkOut: values.checkOut,
          ...(stay ? { id: stay.id } : {}),
        }}
      />
      <TextField
        form={form}
        field="location"
        label={strings.activity.locationLabel}
        optional
        placeholder={strings.activity.locationPlaceholder}
        help={strings.activity.locationHelp}
        error={errorText(errors, 'location')}
        readOnly={saving}
      />
      <TextField
        form={form}
        field="phone"
        type="tel"
        label={copy.phoneLabel}
        optional
        help={copy.phoneHelp}
        error={errorText(errors, 'phone')}
        readOnly={saving}
      />
      <div className="grid grid-cols-2 items-start gap-3">
        <div className="min-w-0">
          <label htmlFor={`${noteId}-code`} className="text-meta font-bold">
            {strings.activity.bookingCodeLabel}{' '}
            <span className="font-normal text-pizarra">{strings.activity.optional}</span>
          </label>
          <input
            id={`${noteId}-code`}
            type="text"
            autoComplete="off"
            value={values.bookingCode}
            onChange={change('bookingCode')}
            readOnly={saving}
            className={ui.field}
          />
        </div>
        <TextField
          form={form}
          field="cost"
          label={strings.activity.costLabel(currencySymbol(trip.currency))}
          optional
          inputMode="decimal"
          help={copy.costNote}
          error={errorText(errors, 'cost')}
          readOnly={saving}
          className="tabular-nums"
        />
      </div>
      <div>
        <label htmlFor={noteId} className="text-meta font-bold">
          {copy.noteLabel}{' '}
          <span className="font-normal text-pizarra">{strings.activity.optional}</span>
        </label>
        <textarea
          id={noteId}
          rows={3}
          value={values.note}
          onChange={change('note')}
          readOnly={saving}
          className={`${ui.field} py-2`}
        />
      </div>
      <LinkListEditor links={links} readOnly={saving} announce={announce} />
      <p role="status" className="sr-only">
        {saving ? copy.saving : ''}
      </p>
      {failure && <WriteFailureMessage failure={failure} onReload={onReload} />}
      <div className="flex flex-col gap-3 md:flex-row">
        <button
          type="submit"
          aria-disabled={saving || pending || undefined}
          className={`${ui.primaryAction} flex aria-disabled:cursor-progress md:inline-flex`}
        >
          {saving ? copy.saving : copy.save}
        </button>
        <button
          type="button"
          aria-disabled={saving || undefined}
          onClick={() => {
            if (!savingRef.current) onCancel()
          }}
          className={`${ui.secondaryAction} justify-center border-2 border-grava aria-disabled:cursor-not-allowed aria-disabled:text-pizarra`}
        >
          {copy.cancel}
        </button>
      </div>
    </form>
  )
}

/**
 * The stay dialog (TP-23): a native modal, bottom sheet on phones. "view" shows the stay sheet;
 * "edit" and "new" show the form. Saving shows the saved stay's sheet; cancelling an edit goes
 * back to the sheet. Escape closes the dialog, unless a save is pending.
 */
export function StayDialog({
  trip,
  mode,
  pending,
  write,
  onModeChange,
  onDelete,
  onClosed,
  onReload,
}: {
  trip: Trip
  mode: StayDialogMode
  pending: boolean
  write: (next: Trip) => Promise<WriteResult>
  onModeChange: (mode: StayDialogMode) => void
  onDelete: (stay: Stay) => Promise<WriteResult>
  onClosed: () => void
  onReload: () => void
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const stay = mode.kind === 'new' ? undefined : trip.stays.find((s) => s.id === mode.id)
  // The page's live regions are inert while the modal is open: announce inside it.
  const [message, setMessage] = useState('')
  const announceHere = (text: string) => {
    flushSync(() => {
      setMessage('')
    })
    setMessage(text)
  }

  useLayoutEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])

  // The sheet's heading takes focus whenever the sheet appears (after opening or saving).
  useEffect(() => {
    if (mode.kind === 'view') document.getElementById(titleId)?.focus()
  }, [mode, titleId])

  const dates = trip.dates
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (pending) event.preventDefault()
      }}
      onClose={onClosed}
      className={`${sheetDialog} border-t-4 border-estancia md:border-4`}
    >
      <p role="status" className="sr-only">
        {message}
      </p>
      {mode.kind === 'view' && stay ? (
        <StaySheet
          trip={trip}
          stay={stay}
          titleId={titleId}
          pending={pending}
          announce={announceHere}
          onEdit={() => {
            onModeChange({ kind: 'edit', id: stay.id })
          }}
          onDelete={() => onDelete(stay)}
          onClose={() => dialog.current?.close()}
          onReload={onReload}
        />
      ) : dates && (mode.kind === 'new' || stay) ? (
        <StayFormView
          key={mode.kind === 'new' ? 'new' : `edit-${mode.id}`}
          trip={trip}
          dates={dates}
          stay={stay}
          checkIn={mode.kind === 'new' ? mode.checkIn : undefined}
          titleId={titleId}
          pending={pending}
          write={write}
          announce={announceHere}
          onSaved={(id) => {
            onModeChange({ kind: 'view', id })
          }}
          onCancel={() => {
            if (stay) onModeChange({ kind: 'view', id: stay.id })
            else dialog.current?.close()
          }}
          onReload={onReload}
        />
      ) : null}
    </dialog>
  )
}
