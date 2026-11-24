import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useTripRepository } from '../../app/repositoryContext'
import { tripContentCounts, tripDisplayName, type Trip } from '../../domain'
import { formatDeleteSummary, formatTripDates } from '../../shared/format'
import { ErrorMessage } from '../../shared/StatusMessage'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { useRecentlyDeleted } from './recentlyDeletedContext'

/**
 * Delete area at the end of the edit screen: a heading, one line of text and "Borrar viaje…",
 * which opens the confirmation dialog. It is a quiet block, not a primary action.
 */
export function DeleteTripSection({ trip }: { trip: Trip }) {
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
        onClick={() => {
          setOpen(true)
        }}
        className="mt-4 inline-flex min-h-11 items-center rounded-xl border-2 border-alerta px-4 font-bold text-alerta"
      >
        {strings.editTrip.deleteOpen}
      </button>
      {open && (
        <DeleteDialog
          trip={trip}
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
function DeleteDialog({ trip, onClosed }: { trip: Trip; onClosed: () => void }) {
  const repository = useTripRepository()
  const { remember } = useRecentlyDeleted()
  const navigate = useNavigate()
  const titleId = useId()
  const summaryId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const deleting = useRef(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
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
    setFailed(false)
    try {
      await repository.deleteTrip(trip.id)
    } catch {
      deleting.current = false
      setBusy(false)
      setFailed(true)
      return
    }
    remember(trip)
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
      onClose={onClosed}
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
        <p className="mt-2 text-meta text-pizarra">{strings.deleteTrip.note}</p>
        {failed && (
          <ErrorMessage title={strings.deleteTrip.errorTitle} className="mt-4">
            {strings.deleteTrip.errorBody}
          </ErrorMessage>
        )}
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
            onClick={() => dialog.current?.close()}
            className={`${ui.secondaryAction} justify-center border-2 border-abismo`}
          >
            {strings.deleteTrip.cancel}
          </button>
        </div>
      </form>
    </dialog>
  )
}
