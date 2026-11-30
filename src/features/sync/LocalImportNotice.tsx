import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useLocalTripImport } from '../../app/syncContext'
import { conflictingTrips, type Id, type ImportChoice, type Trip } from '../../domain'
import { RepositoryError, type LocalImportReview } from '../../persistence'
import { strings } from '../../shared/strings'
import { useRefreshOnReturn } from '../../shared/useRefreshOnReturn'
import { ui } from '../../shared/ui'
import { ImportAlert } from '../backup/ImportAlert'
import { ImportDialog } from '../backup/ImportDialog'
import { writeFailureText } from '../trips/storageCopy'

const copy = strings.sync.import

/**
 * Offers to add the trips stored only on this device to the account. Persistent while there is
 * something to add: a failure keeps it, with the error, so the button can retry (a retry resends
 * the saved plan, so nothing is duplicated). Conflicts by id go through the TP-15 import dialog.
 *
 * A failure inside the dialog closes it: the attempt saved its plan with the chosen options, and
 * a lost response may already have applied them, so the choices are never offered again for
 * that plan. After any failure the button decides from a fresh review, never a stale one.
 */
export function LocalImportNotice({ onImported }: { onImported: (written: Trip[]) => void }) {
  const localImport = useLocalTripImport()
  const headingId = useId()
  const [review, setReview] = useState<LocalImportReview | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<{ text: string } | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const busyRef = useRef(false)
  const section = useRef<HTMLElement>(null)
  const handFocusOver = useRef(false)
  const focusButton = useRef(false)

  const refresh = useRefreshOnReturn()
  // Read by the review effect, which must not run again for these changes.
  const loaded = useRef(false)
  const dialogOpenRef = useRef(false)
  useEffect(() => {
    loaded.current = review !== null
    dialogOpenRef.current = dialogOpen
  })

  useEffect(() => {
    if (!localImport) return
    // Reviewed again on return or reconnection until a review loads, never during an import or
    // while the dialog is open.
    if (loaded.current || busyRef.current || dialogOpenRef.current) return
    let active = true
    // A failed read leaves the notice hidden: the list itself reports the connection problem.
    localImport.review().then(
      (fresh) => {
        if (active && !busyRef.current && !dialogOpenRef.current) setReview(fresh)
      },
      () => {},
    )
    return () => {
      active = false
    }
  }, [localImport, refresh])

  // The notice leaves the page after a successful import. If focus was in it (or already lost to
  // the body when the dialog closed), hand it to the page heading instead of dropping it.
  useLayoutEffect(() => {
    if (review === null && handFocusOver.current) {
      handFocusOver.current = false
      document.querySelector<HTMLElement>('main h1')?.focus()
    }
  }, [review])

  // After a failure closes the dialog, focus goes back to the notice's button.
  useLayoutEffect(() => {
    if (!dialogOpen && focusButton.current) {
      focusButton.current = false
      button.current?.focus()
    }
  }, [dialogOpen])

  const done = useCallback(
    (written: Trip[]) => {
      const active = document.activeElement
      handFocusOver.current =
        active === document.body || active === null || !!section.current?.contains(active)
      setReview(null)
      setDialogOpen(false)
      onImported(written)
    },
    [onImported],
  )

  if (!localImport || !review || review.pending.length === 0) return null

  /** Shows the failure and refreshes the review, so the button reflects any saved plan. */
  async function showFailure(error: unknown, fromDialog: boolean) {
    if (!localImport) return
    const text = writeFailureText(error, '', '')
    setFailure({ text })
    try {
      const fresh = await localImport.review()
      setReview(fresh)
      // The saved plan keeps the options chosen in the dialog; say that the retry resends them.
      if (fromDialog && fresh.retry) {
        setFailure({ text: `${text} ${copy.retrySameChoices}`.trim() })
      }
    } catch {
      // Keep the notice as it was; the next click reviews again before doing anything.
    }
  }

  async function addDirectly() {
    if (!localImport) return
    busyRef.current = true
    setBusy(true)
    setFailure(null)
    try {
      // Retrying resends the saved plan and ignores new choices, hence the empty choices.
      const result = await localImport.run({}, strings.backup.copyName)
      if (result.status === 'done') {
        done(result.written)
        return
      }
      setReview(result.review)
      if (conflictingTrips(result.review.existing, result.review.pending).length > 0) {
        setDialogOpen(true)
      }
    } catch (error) {
      // The failed attempt saved its plan: the button now says "retry" and resends it.
      await showFailure(error, false)
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  async function add() {
    if (!localImport || !review || busyRef.current) return
    let current = review
    if (failure) {
      // A failed attempt may have saved a plan the shown review does not know about.
      busyRef.current = true
      setBusy(true)
      try {
        current = await localImport.review()
        setReview(current)
      } catch (error) {
        setFailure({ text: writeFailureText(error, '', '') })
        return
      } finally {
        busyRef.current = false
        setBusy(false)
      }
    }
    if (current.pending.length === 0) return
    if (!current.retry && conflictingTrips(current.existing, current.pending).length > 0) {
      setFailure(null)
      setDialogOpen(true)
    } else {
      await addDirectly()
    }
  }

  async function addWithChoices(choices: Record<Id, ImportChoice>): Promise<Trip[]> {
    if (!localImport) return []
    let result
    try {
      result = await localImport.run(choices, strings.backup.copyName, review?.existing)
    } catch (error) {
      // The plan with these choices may be saved (and even applied): close the choices for good
      // and let the notice's button resend it.
      focusButton.current = true
      setDialogOpen(false)
      await showFailure(error, true)
      throw error
    }
    if (result.status === 'done') return result.written
    setReview(result.review)
    throw new RepositoryError('conflict', 'The account changed while choosing.', {
      reason: 'stale',
    })
  }

  return (
    <section
      ref={section}
      aria-labelledby={headingId}
      className="flex flex-col gap-3 rounded-xl border-2 border-grava bg-papel p-4"
    >
      <h2 id={headingId} className="font-display text-card text-balance">
        {copy.notice(review.pending.length)}
      </h2>
      <p className="text-pretty">{copy.body}</p>
      {busy && (
        <p role="status" className="font-bold">
          {copy.adding}
        </p>
      )}
      {failure && <ImportAlert title={copy.failedTitle}>{failure.text}</ImportAlert>}
      <button
        ref={button}
        type="button"
        disabled={busy}
        onClick={() => {
          void add()
        }}
        className={`${ui.primaryAction} flex md:inline-flex md:self-start`}
      >
        {review.retry ? copy.retry : copy.add}
      </button>
      {dialogOpen && (
        <ImportDialog
          trips={review.pending}
          existing={review.existing}
          title={copy.dialogTitle}
          confirmLabel={copy.confirm}
          conflictText={copy.changed}
          submit={addWithChoices}
          onClose={() => {
            setDialogOpen(false)
            button.current?.focus()
          }}
          onImported={done}
        />
      )}
    </section>
  )
}
