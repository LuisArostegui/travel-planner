import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useTripRepository } from '../../app/repositoryContext'
import {
  conflictingTrips,
  createId,
  importSummary,
  planImport,
  tripDisplayName,
  type Id,
  type ImportChoice,
  type Trip,
} from '../../domain'
import { RepositoryError } from '../../persistence'
import { formatTripDates } from '../../shared/format'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { sheetDialog } from '../trips/PlaceIdeaDialog'
import { writeFailureText } from '../trips/storageCopy'
import { ImportAlert } from './ImportAlert'

const copy = strings.backup

/** A conflict has its own copy; storage problems reuse the shared texts. */
function failureText(error: unknown, conflictText: string): string {
  if (error instanceof RepositoryError && error.code === 'conflict') return conflictText
  return writeFailureText(error, '', copy.invalid)
}

/**
 * Review of a validated backup: what it holds and, for each trip that already exists, whether to
 * import it as a copy (default) or replace the current one. Mounted only while open. `existing`
 * is what the repository held when the file was picked; the write is guarded against it, so a
 * change elsewhere in between surfaces as the conflict alert inside the dialog (the page behind
 * the modal is inert). Success hands the written trips to `onImported`; Escape and "Cancelar"
 * call `onClose` and write nothing.
 */
export function ImportDialog({
  trips,
  existing,
  onClose,
  onImported,
  title = copy.dialogTitle,
  confirmLabel = copy.confirm,
  conflictText = copy.conflict,
  submit: customSubmit,
}: {
  trips: readonly Trip[]
  existing: readonly Trip[]
  /** Overrides for other imports (local trips into the account); the defaults are TP-15's. */
  title?: string
  confirmLabel?: string
  conflictText?: string
  /** Replaces the default write; resolves with the written trips, rejects like the repository. */
  submit?: (choices: Record<Id, ImportChoice>) => Promise<Trip[]>
  onClose: () => void
  onImported: (written: Trip[]) => void
}) {
  const repository = useTripRepository()
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const busyRef = useRef(false)
  const mounted = useRef(true)
  const [choices, setChoices] = useState<Record<Id, ImportChoice>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const conflicts = conflictingTrips(existing, trips)

  useLayoutEffect(() => {
    mounted.current = true
    const element = dialog.current
    if (element && !element.open) element.showModal()
    heading.current?.focus()
    return () => {
      mounted.current = false
    }
  }, [])

  async function submit() {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setFailure(null)
    let written: Trip[] | null = null
    try {
      if (customSubmit) {
        // Only the choices for trips that conflict now; earlier picks for others are stale.
        const current: Record<Id, ImportChoice> = {}
        for (const trip of conflicts) {
          const choice = choices[trip.id]
          if (choice) current[trip.id] = choice
        }
        written = await customSubmit(current)
      } else {
        const writes = planImport(
          existing,
          trips,
          choices,
          { createId, now: () => new Date() },
          copy.copyName,
        )
        await repository.importTrips(writes)
        written = writes.map((write) => write.trip)
      }
    } catch (error) {
      if (mounted.current) setFailure(failureText(error, conflictText))
    } finally {
      busyRef.current = false
      if (mounted.current) setBusy(false)
    }
    if (written) onImported(written)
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
        onClose()
      }}
      className={sheetDialog}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <h2
          id={titleId}
          ref={heading}
          tabIndex={-1}
          className="font-display text-card text-balance wrap-anywhere"
        >
          {title}
        </h2>
        <p className="tabular-nums">{copy.summary(importSummary(trips))}</p>

        {conflicts.map((trip) => {
          const name = tripDisplayName(trip)
          const choice = choices[trip.id] ?? 'copy'
          // The warning names what is lost: the stored trip, not the one in the file.
          const current = existing.find((candidate) => candidate.id === trip.id)
          const lostName = current ? tripDisplayName(current) : name
          return (
            <fieldset
              key={trip.id}
              className="flex min-w-0 flex-col gap-1 rounded-xl border-2 border-grava p-4"
            >
              {/* A legend straddles the border and cannot wrap well, so the visible name is a
                  plain block and the legend carries the same text for assistive technology. */}
              <legend className="sr-only">
                {trip.dates ? `${name}, ${formatTripDates(trip.dates)}` : name}
              </legend>
              <div aria-hidden="true" className="font-bold wrap-anywhere">
                {name}
                {trip.dates && (
                  <span className="block text-meta font-normal tabular-nums text-pizarra">
                    {formatTripDates(trip.dates)}
                  </span>
                )}
              </div>
              {(['copy', 'replace'] as const).map((value) => (
                <label key={value} className="flex min-h-11 items-center gap-3">
                  <input
                    type="radio"
                    name={`choice-${trip.id}`}
                    value={value}
                    checked={choice === value}
                    onChange={() => {
                      setChoices((current) => ({ ...current, [trip.id]: value }))
                    }}
                    className="size-5 accent-abismo"
                  />
                  {value === 'copy' ? copy.asCopy : copy.replace}
                </label>
              ))}
              <p role="status" className="font-bold wrap-anywhere empty:-mt-1">
                {choice === 'replace' ? copy.replaceWarning(lostName) : ''}
              </p>
            </fieldset>
          )
        })}

        {failure && <ImportAlert>{failure}</ImportAlert>}

        <div className="flex flex-col gap-3 md:flex-row-reverse">
          <button
            type="submit"
            disabled={busy}
            className={`${ui.primaryAction} flex md:inline-flex`}
          >
            {confirmLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => dialog.current?.close()}
            className={`${ui.secondaryAction} justify-center border-2 border-grava`}
          >
            {copy.cancel}
          </button>
        </div>
      </form>
    </dialog>
  )
}
