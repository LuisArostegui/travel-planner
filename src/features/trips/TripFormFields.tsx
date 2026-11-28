import { useId, type ReactNode, type Ref } from 'react'
import { formatShortDate } from '../../shared/format'
import { AlertIcon } from '../../shared/StatusMessage'
import { Select } from '../../shared/Select'
import { strings } from '../../shared/strings'
import {
  isTripCurrency,
  type TripField,
  type TripFormErrors,
  type TripFormValues,
} from './tripForm'
import type { TripForm } from './useTripForm'

const copy = strings.newTrip

/** Shared look of text, date and select controls; the error state is driven by `aria-invalid`. */
const controlLook =
  'block min-h-13 w-full min-w-0 rounded-xl border-2 border-grava bg-papel px-4 text-body placeholder:text-pizarra aria-invalid:border-3 aria-invalid:border-alerta'
const controlClass = `mt-2 ${controlLook}`

function describedBy(...ids: (string | false | undefined)[]): string | undefined {
  const present = ids.filter(Boolean)
  return present.length > 0 ? present.join(' ') : undefined
}

function Optional() {
  return <span className="font-normal text-pizarra">{copy.optional}</span>
}

export function FieldError({ id, children }: { id: string; children: ReactNode }) {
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

function errorText(code: NonNullable<TripFormErrors[TripField]>, values: TripFormValues): string {
  if (code === 'endBeforeStart') {
    return copy.errors.endBeforeStart(formatShortDate(values.end), formatShortDate(values.start))
  }
  return copy.errors[code]
}

export interface DatesNotice {
  errorId: string
  children: ReactNode
}

/** Destination, name, dates and currency of a trip, driven by `useTripForm`. */
export function TripFormFields({
  form,
  locked,
  currencies,
  datesNotice,
  currencyError,
  currencyRef,
}: {
  form: TripForm
  locked: boolean
  currencies: readonly string[]
  datesNotice?: DatesNotice
  /** An error about the chosen currency, shown under "Moneda" and linked to it. */
  currencyError?: string | undefined
  currencyRef?: Ref<HTMLSelectElement> | undefined
}) {
  const ids = {
    destination: useId(),
    name: useId(),
    nameHelp: useId(),
    datesHelp: useId(),
    start: useId(),
    end: useId(),
    currency: useId(),
    currencyError: useId(),
    destinationError: useId(),
    startError: useId(),
    endError: useId(),
  }
  const { values, errors, change, blur } = form
  const { destination: destinationRef, start: startRef, end: endRef } = form.refs
  const noticeId = datesNotice?.errorId
  const trimmedDestination = values.destination.trim()

  return (
    <>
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
          readOnly={locked}
          onBlur={blur('destination')}
          aria-invalid={errors.destination ? true : undefined}
          aria-describedby={describedBy(errors.destination && ids.destinationError)}
          className={controlClass}
        />
        {errors.destination && (
          <FieldError id={ids.destinationError}>{errorText(errors.destination, values)}</FieldError>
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
          readOnly={locked}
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
              readOnly={locked}
              onBlur={blur('start')}
              aria-invalid={errors.start || noticeId ? true : undefined}
              aria-describedby={describedBy(errors.start && ids.startError, noticeId)}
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
              readOnly={locked}
              onBlur={blur('end')}
              aria-invalid={errors.end || noticeId ? true : undefined}
              aria-describedby={describedBy(errors.end && ids.endError, noticeId)}
              className={controlClass}
            />
          </div>
        </div>
        {errors.start && (
          <FieldError id={ids.startError}>{errorText(errors.start, values)}</FieldError>
        )}
        {errors.end && <FieldError id={ids.endError}>{errorText(errors.end, values)}</FieldError>}
        {datesNotice?.children}
      </fieldset>

      {/* Grows with the longest currency name, so large text is never clipped. */}
      <div className="mt-6 md:w-fit md:min-w-xs">
        <label htmlFor={ids.currency} className="font-bold">
          {copy.currencyLabel}
        </label>
        <Select
          ref={currencyRef}
          id={ids.currency}
          value={values.currency}
          onChange={change('currency')}
          aria-disabled={locked || undefined}
          aria-invalid={currencyError ? true : undefined}
          aria-describedby={currencyError ? ids.currencyError : undefined}
          className={controlLook}
          wrapperClassName="mt-2"
        >
          {currencies.map((code) => (
            <option key={code} value={code}>
              {isTripCurrency(code) ? copy.currencies[code] : code}
            </option>
          ))}
        </Select>
        {currencyError && <FieldError id={ids.currencyError}>{currencyError}</FieldError>}
      </div>
    </>
  )
}
