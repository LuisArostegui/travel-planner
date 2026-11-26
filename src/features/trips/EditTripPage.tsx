import { useEffect, useId, useRef, useState, type MouseEvent, type SyntheticEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useTripRepository } from '../../app/repositoryContext'
import { planTripEdit, staysSpan, tripDisplayName, type Trip } from '../../domain'
import { RepositoryError } from '../../persistence'
import { formatList, formatRangeEnds, formatShortDate, formatShortRange } from '../../shared/format'
import { PageTitle } from '../../shared/PageTitle'
import { ErrorMessage, LoadingMessage } from '../../shared/StatusMessage'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { useFixedBarClearance } from '../../shared/useFixedBarClearance'
import { useLoad } from '../../shared/useLoad'
import { DeleteTripSection } from './DeleteTripDialog'
import { writeFailureText } from './storageCopy'
import { TripLoadError, TripNotFound } from './TripPage'
import { currencyOptions, type TripFormValues } from './tripForm'
import { FieldError, TripFormFields } from './TripFormFields'
import { useTripForm } from './useTripForm'

const copy = strings.editTrip

/** "Cancelar" while a save is pending: greyed out and not underlined; the link stays focusable. */
const lockedLink =
  'aria-disabled:cursor-not-allowed aria-disabled:text-pizarra aria-disabled:no-underline'

/** Edit trip (`/trips/:tripId/edit`): loads the stored trip, then shows the prefilled form. */
export function EditTripPage() {
  const { tripId = '' } = useParams()
  const repository = useTripRepository()
  const [reloads, setReloads] = useState(0)
  const refocus = useRef(false)
  const trip = useLoad(`edit:${tripId}:${String(reloads)}`, () => repository.getTrip(tripId))

  useEffect(() => {
    // After "Recargar el viaje" the form remounts; focus returns to its heading.
    if (refocus.current && trip.status !== 'loading') {
      refocus.current = false
      document.querySelector<HTMLElement>('main h1')?.focus()
    }
  }, [trip.status])

  if (trip.status === 'loading') return <LoadingMessage>{strings.trip.loading}</LoadingMessage>
  if (trip.status === 'error') return <TripLoadError error={trip.error} />
  if (!trip.data) return <TripNotFound />
  return (
    <EditTripForm
      key={`${trip.data.id}:${trip.data.updatedAt}`}
      trip={trip.data}
      onReload={() => {
        refocus.current = true
        setReloads((n) => n + 1)
      }}
    />
  )
}

function initialValues(trip: Trip): TripFormValues {
  return {
    destination: trip.destination,
    name: trip.name ?? '',
    start: trip.dates?.start ?? '',
    end: trip.dates?.end ?? '',
    currency: trip.currency,
  }
}

function InfoIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="mt-0.5 size-5 shrink-0 fill-current">
      <path d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm-1 4h2v2H9V6Zm0 4h2v5H9v-5Z" />
    </svg>
  )
}

function EditTripForm({ trip, onReload }: { trip: Trip; onReload: () => void }) {
  const name = tripDisplayName(trip)
  useDocumentTitle(copy.documentTitle(name))
  const repository = useTripRepository()
  const navigate = useNavigate()
  const savingRef = useRef(false)
  const form = useTripForm(initialValues(trip), savingRef)
  const { attachBar, style: barStyle } = useFixedBarClearance()
  const [saveError, setSaveError] = useState<unknown>(null)
  const [saveFailed, setSaveFailed] = useState(false)
  const [conflict, setConflict] = useState<'gone' | 'stale' | null>(null)
  const [saving, setSaving] = useState(false)
  const mountedRef = useRef(true)
  const stayErrorId = useId()
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const detail = `/trips/${trip.id}`
  const currencyRef = useRef<HTMLSelectElement>(null)
  const { validation, values, errors, shown } = form

  // Warnings are planned on every render, once the dates are valid.
  let plan: ReturnType<typeof planTripEdit> | null = null
  if (validation.ok) {
    plan = planTripEdit(trip, validation.input)
  } else if (!validation.errors.start && !validation.errors.end) {
    plan = planTripEdit(trip, {
      destination: trip.destination,
      ...(trip.name === undefined ? {} : { name: trip.name }),
      dates: values.start && values.end ? { start: values.start, end: values.end } : null,
      currency: values.currency,
    })
  }

  const warnings: { key: string; text: string }[] = []
  if (plan) {
    const moved = plan.movedToIdeas
    if (moved.length > 0) {
      if (values.start === '' && values.end === '') {
        warnings.push({ key: 'moved-all', text: copy.movedAll(moved.length) })
      } else {
        const counts = new Map<string, number>()
        for (const activity of moved) {
          if (activity.date === null) continue
          counts.set(activity.date, (counts.get(activity.date) ?? 0) + 1)
        }
        for (const [date, count] of counts) {
          warnings.push({
            key: `moved-${date}`,
            text: copy.movedOnDay(count, formatShortDate(date)),
          })
        }
      }
      warnings.push({ key: 'keep-data', text: copy.keepData(moved.length) })
    }
    if (plan.currencyChanged) warnings.push({ key: 'currency', text: copy.currencyNotConverted })
    if (plan.costsRounded) warnings.push({ key: 'rounded', text: copy.costsRounded })
  }

  let stayError: string | null = null
  if (plan && shown.has('end') && !errors.start && !errors.end && plan.blockingStays.length > 0) {
    const blocking = plan.blockingStays
    if (values.start && values.end) {
      const span = staysSpan(trip.stays)
      const [from, to] = span ? formatRangeEnds(span) : ['', '']
      const list = formatList(
        blocking.map((s) =>
          copy.stayLabel(s.name, formatShortRange({ start: s.checkIn, end: s.checkOut })),
        ),
      )
      stayError = copy.staysOutside(list, blocking.length, from, to)
    } else {
      stayError = copy.staysNeedDates(trip.stays.length)
    }
  }

  async function submit() {
    setSaveFailed(false)
    setSaveError(null)
    setConflict(null)
    const validated = form.validateForSubmit()
    if (!validated.ok) return
    if (savingRef.current) return
    const next = planTripEdit(trip, validated.input)
    if (next.trip === null) {
      // The currency error is already on screen (planned on every render); stays need the dates.
      if (next.costsOverflow) currencyRef.current?.focus()
      else form.showAndFocus(['start', 'end'], 'start')
      return
    }
    if (next.unchanged) {
      void navigate(detail)
      return
    }
    savingRef.current = true
    setSaving(true)
    try {
      // The adapter refuses the write when another tab changed or deleted the trip since load.
      await repository.saveTrip(next.trip, { expectedUpdatedAt: trip.updatedAt })
      if (mountedRef.current) void navigate(detail)
    } catch (error) {
      if (mountedRef.current) {
        if (
          error instanceof RepositoryError &&
          error.code === 'conflict' &&
          (error.reason === 'stale' || error.reason === 'gone')
        ) {
          setConflict(error.reason)
        } else {
          setSaveError(error)
          setSaveFailed(true)
        }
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

  const restoreDates = trip.dates
  const datesNotice = stayError
    ? {
        errorId: stayErrorId,
        children: (
          <>
            <FieldError id={stayErrorId}>{stayError}</FieldError>
            {restoreDates && (
              <button
                type="button"
                onClick={() => {
                  form.setDates(restoreDates.start, restoreDates.end)
                  form.refs.start.current?.focus()
                }}
                className={`${ui.secondaryAction} mt-2 border-2 border-grava`}
              >
                {copy.restoreDates}
              </button>
            )}
          </>
        ),
      }
    : undefined

  return (
    <>
      {/* The wrapper owns visibility; `ui.secondaryAction` sets its own display. */}
      <div className="md:hidden">
        <Link
          to={detail}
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
      <p className="mt-1 text-meta text-pizarra wrap-anywhere">{copy.intro(name)}</p>

      <form
        noValidate
        onSubmit={onSubmit}
        className="mt-6 md:max-w-prose md:rounded-2xl md:bg-papel md:p-8 md:pb-8"
      >
        <TripFormFields
          form={form}
          locked={saving}
          currencies={currencyOptions(trip.currency)}
          currencyError={plan?.costsOverflow ? copy.costsOverflow : undefined}
          currencyRef={currencyRef}
          {...(datesNotice ? { datesNotice } : {})}
        />

        {/* Always rendered, so a warning that appears is announced. */}
        <div role="status" className="mt-6">
          {warnings.length > 0 && (
            <div className="flex gap-3 rounded-xl border-l-4 border-abismo bg-senal-clara p-4 text-meta">
              <InfoIcon />
              <div className="space-y-1">
                {warnings.map((line) => (
                  <p key={line.key}>{line.text}</p>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Mobile: fixed bottom bar with the alert above the primary action. From md: a plain row. */}
        <div
          ref={attachBar}
          className="fixed inset-x-0 bottom-0 z-10 bg-niebla p-4 shadow-lg md:static md:mt-8 md:bg-transparent md:p-0 md:shadow-none"
        >
          {conflict === 'gone' && (
            <ErrorMessage title={copy.goneTitle} className="mb-3">
              {copy.goneBody}
              <span className="mt-2 flex">
                <Link to="/" className="flex min-h-11 items-center font-bold underline">
                  {copy.goToTrips}
                </Link>
              </span>
            </ErrorMessage>
          )}
          {conflict === 'stale' && (
            <ErrorMessage title={copy.staleTitle} className="mb-3">
              {copy.staleBody}
              <span className="mt-2 flex">
                <button
                  type="button"
                  onClick={onReload}
                  className={`${ui.secondaryAction} border-2 border-grava`}
                >
                  {copy.reload}
                </button>
              </span>
            </ErrorMessage>
          )}
          {saveFailed && (
            <ErrorMessage title={copy.saveErrorTitle} className="mb-3">
              {writeFailureText(saveError, copy.saveErrorKept, copy.saveErrorBody)}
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
                to={detail}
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

      {/* Mobile padding keeps the fixed bar off the delete area. */}
      <div style={barStyle}>
        <DeleteTripSection trip={trip} onStale={onReload} locked={saving} />
      </div>
    </>
  )
}
