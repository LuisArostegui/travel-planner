import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useTripRepository } from '../../app/repositoryContext'
import { RepositoryError } from '../../persistence'
import { tripContentCounts, tripDisplayName, type Trip } from '../../domain'
import { formatDeleteSummary, formatTripDates } from '../../shared/format'
import { ErrorMessage } from '../../shared/StatusMessage'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { ExportButton } from '../backup/ExportButton'
import { writeFailureText } from './storageCopy'
import { useRecentlyDeleted } from './recentlyDeletedContext'

/**
 * Delete area at the end of the edit screen: a heading, one line of text and "Borrar viaje…",
 * which opens the confirmation dialog. It is a quiet block, not a primary action.
 */
export function DeleteTripSection({
  trip,
  onStale,
  locked,
}: {
  trip: Trip
  onStale: () => void
  /** True while the edit form saves: the trigger stays focusable but opens nothing. */
  locked: boolean
}) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)

  return (
    <section aria-labelledby="delete-trip-title" className="mt-16 border-t border-grava pt-8">
      <h2 id="delete-trip-title" className="font-display text-day">
        {strings.editTrip.deleteTitle}
      </h2>
      <p className="mt-2 text-body">{strings.editTrip.deleteBody}</p>
      <button
        ref={trigger}
        type="button"
        aria-disabled={locked || undefined}
        onClick={() => {
          if (locked) return
          setOpen(true)
        }}
        className={`${ui.secondaryAction} mt-4 border-2 border-grava aria-disabled:cursor-not-allowed aria-disabled:text-pizarra`}
      >
        {strings.editTrip.deleteOpen}
      </button>
      {open && (
        <DeleteDialog
          trip={trip}
          onStale={() => {
            setOpen(false)
            onStale()
          }}
          onClosed={() => {
            setOpen(false)
            trigger.current?.focus()
          }}
        />
      )}
    </section>
  )
}

/**
 * Mounted only while open. Native `<dialog>` gives the focus trap, Escape and inert page.
 * Initial focus goes to "Cancelar" explicitly after `showModal()`: React 19 focuses
 * `autoFocus` elements during commit, before the dialog is open, so it would miss.
 */
function DeleteDialog({
  trip,
  onClosed,
  onStale,
}: {
  trip: Trip
  onClosed: () => void
  onStale: () => void
}) {
  const repository = useTripRepository()
  const { remember, noTimeLimit: preferred } = useRecentlyDeleted()
  const navigate = useNavigate()
  const titleId = useId()
  const summaryId = useId()
  const limitId = useId()
  const limitHelpId = useId()
  const [noLimit, setNoLimit] = useState(preferred)
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const deleting = useRef(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<{ error: unknown } | null>(null)
  const [conflict, setConflict] = useState<'gone' | 'stale' | null>(null)
  const name = tripDisplayName(trip)

  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) return
    if (!element.open) element.showModal()
    cancel.current?.focus()
  }, [])

  async function confirm() {
    if (deleting.current) return
    deleting.current = true
    setBusy(true)
    setFailure(null)
    setConflict(null)
    try {
      // The adapter refuses the delete when another tab changed or deleted the trip since load.
      await repository.deleteTrip(trip.id, { expectedUpdatedAt: trip.updatedAt })
    } catch (error) {
      deleting.current = false
      setBusy(false)
      if (
        error instanceof RepositoryError &&
        error.code === 'conflict' &&
        (error.reason === 'stale' || error.reason === 'gone')
      ) {
        setConflict(error.reason)
      } else {
        setFailure({ error })
      }
      return
    }
    remember(trip, { timeLimit: !noLimit })
    void navigate('/')
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={summaryId}
      onCancel={(event) => {
        if (deleting.current) event.preventDefault()
      }}
      onClose={() => {
        // A repeated Escape can close the dialog even though `cancel` was prevented
        // (browser close watchers): never unmount mid-delete, so the result is still shown.
        if (deleting.current) {
          if (!dialog.current?.open) dialog.current?.showModal()
          return
        }
        onClosed()
      }}
      className="fixed mt-auto mb-0 max-h-full w-full max-w-none overflow-y-auto rounded-t-3xl bg-papel p-6 text-abismo backdrop:bg-abismo/60 motion-safe:transition-all motion-safe:duration-200 starting:open:translate-y-full md:m-auto md:max-w-prose md:rounded-3xl md:p-8 md:starting:open:translate-y-0 md:starting:open:opacity-0"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void confirm()
        }}
      >
        <h2 id={titleId} className="font-display text-card text-balance wrap-anywhere">
          {strings.deleteTrip.title(name)}
        </h2>
        <p className="mt-1 text-meta tabular-nums text-pizarra">
          {trip.dates ? formatTripDates(trip.dates) : strings.trip.undated}
        </p>
        <p id={summaryId} className="mt-4 text-body">
          {formatDeleteSummary(tripContentCounts(trip))}
        </p>
        <p className="mt-2 text-meta text-pizarra">
          {noLimit ? strings.deleteTrip.noteNoLimit : strings.deleteTrip.note}
        </p>
        <div className="mt-4 flex items-start gap-3">
          <input
            id={limitId}
            type="checkbox"
            checked={noLimit}
            disabled={busy}
            aria-describedby={limitHelpId}
            onChange={(event) => {
              setNoLimit(event.target.checked)
            }}
            className="mt-3 size-6 shrink-0 accent-abismo"
          />
          <div>
            <label htmlFor={limitId} className="flex min-h-11 items-center text-body">
              {strings.deleteTrip.noTimeLimit}
            </label>
            <p id={limitHelpId} className="text-meta text-pizarra">
              {strings.deleteTrip.noTimeLimitHelp}
            </p>
          </div>
        </div>
        {conflict === 'gone' && (
          <ErrorMessage title={strings.deleteTrip.goneTitle} className="mt-4">
            {strings.deleteTrip.goneBody}
            <span className="mt-2 flex">
              <Link to="/" className="flex min-h-11 items-center font-bold underline">
                {strings.deleteTrip.goToTrips}
              </Link>
            </span>
          </ErrorMessage>
        )}
        {conflict === 'stale' && (
          <ErrorMessage title={strings.deleteTrip.staleTitle} className="mt-4">
            {strings.deleteTrip.staleBody}
            <span className="mt-2 flex">
              <button
                type="button"
                onClick={onStale}
                className={`${ui.secondaryAction} border-2 border-grava`}
              >
                {strings.deleteTrip.reload}
              </button>
            </span>
          </ErrorMessage>
        )}
        {failure && (
          <ErrorMessage title={strings.deleteTrip.errorTitle} className="mt-4">
            {writeFailureText(
              failure.error,
              strings.deleteTrip.errorKept,
              strings.deleteTrip.errorBody,
            )}
          </ErrorMessage>
        )}
        <ExportButton scope={{ tripId: trip.id }} className="mt-4" />
        <div className="mt-6 flex flex-col gap-3 md:flex-row-reverse md:justify-start">
          <button
            type="submit"
            aria-disabled={busy}
            className={`${ui.primaryAction} flex md:inline-flex`}
          >
            {busy ? strings.deleteTrip.deleting : strings.deleteTrip.confirm}
          </button>
          <button
            ref={cancel}
            type="button"
            aria-disabled={busy}
            onClick={() => {
              if (!deleting.current) dialog.current?.close()
            }}
            className={`${ui.secondaryAction} justify-center border-2 border-grava aria-disabled:cursor-not-allowed aria-disabled:text-pizarra`}
          >
            {strings.deleteTrip.cancel}
          </button>
        </div>
      </form>
    </dialog>
  )
}
