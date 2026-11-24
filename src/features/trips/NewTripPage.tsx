import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent,
  type SyntheticEvent,
  type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'
import { Link, useNavigate } from 'react-router'
import { useTripRepository } from '../../app/repositoryContext'
import { createTrip } from '../../domain'
import { formatShortDate } from '../../shared/format'
import { PageTitle } from '../../shared/PageTitle'
import { AlertIcon, ErrorMessage } from '../../shared/StatusMessage'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import {
  TRIP_CURRENCIES,
  validateNewTrip,
  type NewTripErrors,
  type NewTripField,
  type NewTripFormValues,
} from './newTripForm'

const copy = strings.newTrip

const EMPTY_VALUES: NewTripFormValues = {
  destination: '',
  name: '',
  start: '',
  end: '',
  currency: 'EUR',
}

const ALL_FIELDS: readonly NewTripField[] = ['destination', 'start', 'end']

/** Shared look of text, date and select controls; the error state is driven by `aria-invalid`. */
const controlClass =
  'mt-2 block min-h-13 w-full min-w-0 rounded-xl border-2 border-grava bg-papel px-4 text-body placeholder:text-pizarra aria-invalid:border-3 aria-invalid:border-alerta'

/** "Cancelar" while a save is pending: greyed out and not underlined; the link stays focusable. */
const lockedLink =
  'aria-disabled:cursor-not-allowed aria-disabled:text-pizarra aria-disabled:no-underline'

function describedBy(...ids: (string | false | undefined)[]): string | undefined {
  const present = ids.filter(Boolean)
  return present.length > 0 ? present.join(' ') : undefined
}

function Optional() {
  return <span className="font-normal text-pizarra">{copy.optional}</span>
}

function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p
      id={id}
      className="mt-2 flex gap-2 rounded-lg bg-alerta-clara p-2 text-meta font-bold text-alerta"
    >
      <AlertIcon />
      <span>{children}</span>
    </p>
  )
}

function errorText(
  code: NonNullable<NewTripErrors[NewTripField]>,
  values: NewTripFormValues,
): string {
  if (code === 'endBeforeStart') {
    return copy.errors.endBeforeStart(formatShortDate(values.end), formatShortDate(values.start))
  }
  return copy.errors[code]
}

/**
 * New trip (`/trips/new`). Only the destination is required; dates come as a pair or not at
 * all. Errors are always derived from the current values and shown per field once the person
 * has left it or tried to submit.
 */
export function NewTripPage() {
  useDocumentTitle(copy.title)
  const repository = useTripRepository()
  const navigate = useNavigate()
  const ids = {
    destination: useId(),
    name: useId(),
    nameHelp: useId(),
    datesHelp: useId(),
    start: useId(),
    end: useId(),
    currency: useId(),
    destinationError: useId(),
    startError: useId(),
    endError: useId(),
  }

  const [values, setValues] = useState<NewTripFormValues>(EMPTY_VALUES)
  const [shown, setShown] = useState<ReadonlySet<NewTripField>>(new Set())
  const [badInput, setBadInput] = useState<Partial<Record<'start' | 'end', boolean>>>({})
  const [saveFailed, setSaveFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  const destinationRef = useRef<HTMLInputElement>(null)
  const startRef = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLInputElement>(null)

  const result = validateNewTrip(values, badInput)
  const errors: NewTripErrors = {}
  if (!result.ok) {
    for (const field of ALL_FIELDS) {
      const code = result.errors[field]
      if (code && shown.has(field)) errors[field] = code
    }
  }

  /** A half-typed date control has an empty value but `validity.badInput`; read it from the DOM. */
  function readBadInput() {
    const next = {
      start: startRef.current?.validity.badInput === true,
      end: endRef.current?.validity.badInput === true,
    }
    setBadInput(next)
    return next
  }

  function trackBadInput(field: 'start' | 'end', input: EventTarget & { validity: ValidityState }) {
    setBadInput((current) => ({ ...current, [field]: input.validity.badInput }))
  }

  function show(...fields: NewTripField[]) {
    setShown((current) => new Set([...current, ...fields]))
  }

  const change =
    (field: keyof NewTripFormValues) =>
    (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      // What is being saved is what stays on screen: no edits until the save settles.
      if (savingRef.current) return
      setValues((current) => ({ ...current, [field]: event.target.value }))
      if (field === 'start' || field === 'end') trackBadInput(field, event.target)
    }

  async function submit() {
    setSaveFailed(false)
    const validation = validateNewTrip(values, readBadInput())
    if (!validation.ok) {
      // Commit the errors first, so the field already has aria-invalid when it gets focus.
      flushSync(() => {
        show(...ALL_FIELDS)
      })
      const first = ALL_FIELDS.find((field) => validation.errors[field])
      if (first) {
        const target = { destination: destinationRef, start: startRef, end: endRef }[first]
        target.current?.focus()
      }
      return
    }
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    try {
      const trip = createTrip(validation.input)
      await repository.saveTrip(trip)
      if (mountedRef.current) void navigate('/trips/' + trip.id)
    } catch {
      if (mountedRef.current) {
        setSaveFailed(true)
      }
    } finally {
      savingRef.current = false
      if (mountedRef.current) setSaving(false)
    }
  }

  /** The save cannot be cancelled once it has started, so "Cancelar" waits for it. */
  function blockWhileSaving(event: MouseEvent<HTMLAnchorElement>) {
    if (saving) event.preventDefault()
  }

  function onSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    void submit()
  }

  const trimmedDestination = values.destination.trim()

  return (
    <>
      {/* The wrapper owns visibility; `ui.secondaryAction` sets its own display. */}
      <div className="md:hidden">
        <Link
          to="/"
          onClick={blockWhileSaving}
          aria-disabled={saving || undefined}
          className={`${ui.secondaryAction} ${lockedLink} -ml-3`}
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5 fill-none stroke-current">
            <path
              d="m12 4-6 6 6 6"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          {copy.cancel}
        </Link>
      </div>

      <PageTitle className="mt-4 font-display text-section md:mt-0">{copy.title}</PageTitle>
      <p className="mt-1 text-meta text-pizarra">{copy.intro}</p>

      <form
        noValidate
        onSubmit={onSubmit}
        className={`mt-6 md:max-w-prose md:rounded-2xl md:bg-papel md:p-8 md:pb-8 ${saveFailed ? 'pb-40' : ''}`}
      >
        <div>
          <label htmlFor={ids.destination} className="font-bold">
            {copy.destinationLabel}
          </label>
          <input
            ref={destinationRef}
            id={ids.destination}
            type="text"
            required
            autoComplete="off"
            value={values.destination}
            onChange={change('destination')}
            readOnly={saving}
            onBlur={() => {
              show('destination')
            }}
            aria-invalid={errors.destination ? true : undefined}
            aria-describedby={describedBy(errors.destination && ids.destinationError)}
            className={controlClass}
          />
          {errors.destination && (
            <FieldError id={ids.destinationError}>
              {errorText(errors.destination, values)}
            </FieldError>
          )}
        </div>

        <div className="mt-6">
          <label htmlFor={ids.name} className="font-bold">
            {copy.nameLabel} <Optional />
          </label>
          <input
            id={ids.name}
            type="text"
            autoComplete="off"
            placeholder={trimmedDestination}
            value={values.name}
            onChange={change('name')}
            readOnly={saving}
            aria-describedby={ids.nameHelp}
            className={controlClass}
          />
          <p id={ids.nameHelp} className="mt-2 text-meta text-pizarra">
            {copy.nameHelp}
          </p>
        </div>

        <fieldset className="mt-6 min-w-0" aria-describedby={ids.datesHelp}>
          <legend className="font-bold">
            {copy.datesLegend} <Optional />
          </legend>
          <p id={ids.datesHelp} className="mt-1 text-meta text-pizarra">
            {copy.datesHelp}
          </p>
          <div className="mt-2 grid grid-cols-2 gap-4">
            <div className="min-w-0">
              <label htmlFor={ids.start} className="text-meta font-bold">
                {copy.startLabel}
              </label>
              <input
                ref={startRef}
                id={ids.start}
                type="date"
                max="9999-12-31"
                value={values.start}
                onChange={change('start')}
                readOnly={saving}
                onBlur={(event) => {
                  trackBadInput('start', event.currentTarget)
                  show('start')
                }}
                aria-invalid={errors.start ? true : undefined}
                aria-describedby={describedBy(errors.start && ids.startError)}
                className={controlClass}
              />
            </div>
            <div className="min-w-0">
              <label htmlFor={ids.end} className="text-meta font-bold">
                {copy.endLabel}
              </label>
              <input
                ref={endRef}
                id={ids.end}
                type="date"
                max="9999-12-31"
                min={values.start || undefined}
                value={values.end}
                onChange={change('end')}
                readOnly={saving}
                onBlur={(event) => {
                  trackBadInput('end', event.currentTarget)
                  show('start', 'end')
                }}
                aria-invalid={errors.end ? true : undefined}
                aria-describedby={describedBy(errors.end && ids.endError)}
                className={controlClass}
              />
            </div>
          </div>
          {errors.start && (
            <FieldError id={ids.startError}>{errorText(errors.start, values)}</FieldError>
          )}
          {errors.end && <FieldError id={ids.endError}>{errorText(errors.end, values)}</FieldError>}
        </fieldset>

        <div className="mt-6 md:max-w-xs">
          <label htmlFor={ids.currency} className="font-bold">
            {copy.currencyLabel}
          </label>
          <select
            id={ids.currency}
            value={values.currency}
            onChange={change('currency')}
            aria-disabled={saving || undefined}
            className={controlClass}
          >
            {TRIP_CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {copy.currencies[code]}
              </option>
            ))}
          </select>
        </div>

        {/* Mobile: fixed bottom bar with the alert above the primary action. From md: a plain row. */}
        <div className="fixed inset-x-0 bottom-0 z-10 bg-niebla p-4 shadow-lg md:static md:mt-8 md:bg-transparent md:p-0 md:shadow-none">
          {saveFailed && (
            <ErrorMessage title={copy.saveErrorTitle} className="mb-3">
              {copy.saveErrorBody}
            </ErrorMessage>
          )}
          <div className="flex items-center gap-4">
            <button
              type="submit"
              aria-disabled={saving || undefined}
              className={`${ui.primaryAction} flex w-full aria-disabled:cursor-progress md:inline-flex md:w-auto`}
            >
              {saving ? copy.saving : copy.submit}
            </button>
            <div className="hidden md:block">
              <Link
                to="/"
                onClick={blockWhileSaving}
                aria-disabled={saving || undefined}
                className={`${ui.secondaryAction} ${lockedLink} border-2 border-grava`}
              >
                {copy.cancel}
              </Link>
            </div>
          </div>
          {/* The button keeps focus, and a name change on it is not reliably announced. */}
          <p role="status" className="sr-only">
            {saving ? copy.saving : ''}
          </p>
        </div>
      </form>
    </>
  )
}
