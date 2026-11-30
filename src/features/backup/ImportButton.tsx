import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useTripRepository } from '../../app/repositoryContext'
import type { Trip } from '../../domain'
import { MAX_BACKUP_BYTES, parseBackup, type BackupRejection } from '../../persistence'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { writeFailureText } from '../trips/storageCopy'
import { ImportAlert } from './ImportAlert'
import { ImportDialog } from './ImportDialog'

const copy = strings.backup

function rejectionText(rejection: BackupRejection): string {
  switch (rejection.kind) {
    case 'not-a-backup':
      return copy.notABackup
    case 'newer-version':
      return copy.newerVersion
    case 'empty':
      return copy.empty
    case 'too-large':
      return copy.tooLarge
    case 'invalid':
      return rejection.tripName === null
        ? copy.invalid
        : `${copy.invalid} ${copy.invalidTrip(rejection.tripName)}`
  }
}

/**
 * "Importar copia": a real button that opens the file picker through a visually hidden input.
 * The file is checked as a whole before anything is shown; a rejection is an alert next to the
 * button and takes focus. A valid file opens the review dialog with the trips stored right now.
 */
export function ImportButton({
  label,
  onImported,
  onDialogChange,
  inRow = false,
}: {
  label: string
  onImported: (trips: Trip[]) => void
  /** Told when the import dialog opens and closes (or unmounts), so the page can keep it mounted. */
  onDialogChange?: (open: boolean) => void
  /** Lay the button and alert out in the caller's flex-wrap row (no wrapper of its own). */
  inRow?: boolean
}) {
  const repository = useTripRepository()
  const input = useRef<HTMLInputElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const alert = useRef<HTMLDivElement>(null)
  // A fresh object per rejection, so the same message twice still moves focus again.
  const [rejected, setRejected] = useState<{ text: string } | null>(null)
  const [review, setReview] = useState<{ pick: number; trips: Trip[]; existing: Trip[] } | null>(
    null,
  )
  // Counts picks: a result is used only if no newer pick started while it was pending.
  const latestPick = useRef(0)

  useEffect(() => {
    if (rejected) alert.current?.focus()
  }, [rejected])

  const dialogOpen = review !== null
  const onDialogChangeRef = useRef(onDialogChange)
  useEffect(() => {
    onDialogChangeRef.current = onDialogChange
  })
  useEffect(() => {
    if (!dialogOpen) return
    onDialogChangeRef.current?.(true)
    return () => {
      onDialogChangeRef.current?.(false)
    }
  }, [dialogOpen])

  async function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // Reset so picking the same file again (after an error or Cancelar) fires `change` again.
    event.target.value = ''
    if (!file) return
    setRejected(null)
    const pick = ++latestPick.current
    const reject = (text: string) => {
      if (pick === latestPick.current) setRejected({ text })
    }
    // A sanity guard only: it keeps an arbitrary huge file from being read. Real lack of space
    // shows up as the storage-full error when the import is written.
    if (file.size > MAX_BACKUP_BYTES) {
      reject(copy.tooLarge)
      return
    }
    let text: string
    try {
      text = await file.text()
    } catch {
      reject(copy.notABackup)
      return
    }
    if (pick !== latestPick.current) return
    const result = parseBackup(text)
    if (!result.ok) {
      reject(rejectionText(result.rejection))
      return
    }
    try {
      const existing = await repository.listTrips()
      if (pick === latestPick.current) setReview({ pick, trips: result.trips, existing })
    } catch (error) {
      reject(writeFailureText(error, '', copy.invalid))
    }
  }

  return (
    <div className={inRow ? 'contents' : 'flex flex-wrap items-center gap-x-3 gap-y-2'}>
      <button
        ref={button}
        type="button"
        onClick={() => input.current?.click()}
        className={`${ui.secondaryAction} border-2 border-grava`}
      >
        {label}
      </button>
      {/* Not reachable by keyboard or screen reader: the button above is the control. */}
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        aria-label={label}
        aria-hidden="true"
        tabIndex={-1}
        className="sr-only"
        onChange={(event) => {
          void handlePick(event)
        }}
      />
      {/* In a shared row the alert goes on its own last line, so it never moves the actions. */}
      {rejected && (
        <ImportAlert focusRef={alert} className={inRow ? 'order-last basis-full' : 'basis-full'}>
          {rejected.text}
        </ImportAlert>
      )}
      {review && (
        <ImportDialog
          key={review.pick}
          trips={review.trips}
          existing={review.existing}
          onClose={() => {
            setReview(null)
            button.current?.focus()
          }}
          onImported={(written) => {
            setReview(null)
            onImported(written)
          }}
        />
      )}
    </div>
  )
}
