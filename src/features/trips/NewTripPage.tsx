import { useEffect, useRef, useState, type MouseEvent, type SyntheticEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useTripRepository } from '../../app/repositoryContext'
import { createTrip } from '../../domain'
import { PageTitle } from '../../shared/PageTitle'
import { ErrorMessage } from '../../shared/StatusMessage'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { useFixedBarClearance } from '../../shared/useFixedBarClearance'
import { TRIP_CURRENCIES, type TripFormValues } from './tripForm'
import { writeFailureText } from './storageCopy'
import { TripFormFields } from './TripFormFields'
import { useTripForm } from './useTripForm'

const copy = strings.newTrip

const EMPTY_VALUES: TripFormValues = {
  destination: '',
  name: '',
  start: '',
  end: '',
  currency: 'EUR',
}

/** "Cancelar" while a save is pending: greyed out and not underlined; the link stays focusable. */
const lockedLink =
  'aria-disabled:cursor-not-allowed aria-disabled:text-pizarra aria-disabled:no-underline'

/**
 * New trip (`/trips/new`). Only the destination is required; dates come as a pair or not at
 * all. Errors are always derived from the current values and shown per field once the person
 * has left it or tried to submit.
 */
export function NewTripPage() {
  useDocumentTitle(copy.title)
  const repository = useTripRepository()
  const navigate = useNavigate()
  const savingRef = useRef(false)
  const form = useTripForm(EMPTY_VALUES, savingRef)
  const { attachBar, style: barStyle } = useFixedBarClearance()
  const [saveFailed, setSaveFailed] = useState(false)
  const [saveError, setSaveError] = useState<unknown>(null)
  const [saving, setSaving] = useState(false)
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  async function submit() {
    setSaveFailed(false)
    const validation = form.validateForSubmit()
    if (!validation.ok) return
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    try {
      const trip = createTrip(validation.input)
      await repository.saveTrip(trip, { expectedUpdatedAt: null })
      if (mountedRef.current) void navigate('/trips/' + trip.id)
    } catch (error) {
      if (mountedRef.current) {
        setSaveError(error)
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
        style={barStyle}
        className="mt-6 md:max-w-prose md:rounded-2xl md:bg-papel md:p-8 md:pb-8"
      >
        <TripFormFields form={form} locked={saving} currencies={TRIP_CURRENCIES} />

        {/* Mobile: fixed bottom bar with the alert above the primary action. From md: a plain row. */}
        <div
          ref={attachBar}
          className="fixed inset-x-0 bottom-0 z-10 bg-niebla p-4 shadow-lg md:static md:mt-8 md:bg-transparent md:p-0 md:shadow-none"
        >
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
