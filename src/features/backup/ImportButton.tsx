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
}: {
  label: string
  onImported: (trips: Trip[]) => void
}) {
  const repository = useTripRepository()
  const input = useRef<HTMLInputElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const alert = useRef<HTMLDivElement>(null)
  // A fresh object per rejection, so the same message twice still moves focus again.
  const [rejected, setRejected] = useState<{ text: string } | null>(null)
  const [review, setReview] = useState<{ trips: Trip[]; existing: Trip[] } | null>(null)

  useEffect(() => {
    if (rejected) alert.current?.focus()
  }, [rejected])

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // Reset so picking the same file again (after an error or Cancelar) fires `change` again.
    event.target.value = ''
    if (!file) return
    setRejected(null)
    const reject = (text: string) => {
      setRejected({ text })
    }
    // `localStorage` holds about 5 MB, so a bigger file could never be stored: do not read it.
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
    const result = parseBackup(text)
    if (!result.ok) {
      reject(rejectionText(result.rejection))
      return
    }
    try {
      setReview({ trips: result.trips, existing: await repository.listTrips() })
    } catch (error) {
      reject(writeFailureText(error, '', copy.invalid))
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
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
          void pick(event)
        }}
      />
      {rejected && (
        <ImportAlert focusRef={alert} className="basis-full">
          {rejected.text}
        </ImportAlert>
      )}
      {review && (
        <ImportDialog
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
