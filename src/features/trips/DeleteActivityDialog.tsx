import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { Activity, TripDay } from '../../domain'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import type { ShownFailure, WriteResult } from './useTripWrites'
import { WriteFailureMessage } from './WriteFailureMessage'

const copy = strings.activity

const deleteFailureTitles = {
  title: copy.deleteErrorTitle,
  kept: copy.deleteErrorKept,
  fallback: copy.deleteErrorBody,
}

/**
 * Confirmation before an activity is deleted. Mounted only while open; native `<dialog>` gives
 * the focus trap, Escape and inert page. Initial focus goes to "Cancelar" after `showModal()`
 * (React 19 focuses `autoFocus` during commit, before the dialog is open). On success the
 * parent removes the activity and with it this dialog; a failure is shown inside it.
 */
export function DeleteActivityDialog({
  activity,
  day,
  pending,
  onConfirm,
  onClosed,
  onReload,
}: {
  activity: Activity
  /** `null` for an idea. */
  day: TripDay | null
  /** A write is pending somewhere on the page: confirming does nothing. */
  pending: boolean
  onConfirm: () => Promise<WriteResult>
  onClosed: () => void
  onReload: () => void
}) {
  const titleId = useId()
  const bodyId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const deleting = useRef(false)
  const mounted = useRef(true)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<ShownFailure>()

  useLayoutEffect(() => {
    mounted.current = true
    const element = dialog.current
    if (element) {
      if (!element.open) element.showModal()
      cancel.current?.focus()
    }
    return () => {
      mounted.current = false
    }
  }, [])

  async function confirm() {
    if (deleting.current || pending) return
    deleting.current = true
    setBusy(true)
    setFailure(undefined)
    try {
      const result = await onConfirm()
      if (!result.ok && result.failure.kind !== 'busy' && mounted.current) {
        setFailure(result.failure)
      }
    } finally {
      deleting.current = false
      if (mounted.current) setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onCancel={(event) => {
        if (deleting.current) event.preventDefault()
      }}
      onClose={() => {
        // A repeated Escape can close the dialog although `cancel` was prevented: never
        // unmount mid-delete, so the result is still shown.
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
          {copy.deleteTitle(activity.title)}
        </h2>
        <p id={bodyId} className="mt-4 text-body">
          {day ? copy.deleteBody(day.number) : strings.ideas.deleteBody}
        </p>
        <p role="status" className="sr-only">
          {busy ? copy.deleting : ''}
        </p>
        {failure && (
          <WriteFailureMessage failure={failure} onReload={onReload} titles={deleteFailureTitles} />
        )}
        <div className="mt-6 flex flex-col gap-3 md:flex-row-reverse md:justify-start">
          <button
            type="submit"
            aria-disabled={busy || pending}
            className={`${ui.primaryAction} flex aria-disabled:cursor-progress md:inline-flex`}
          >
            {busy ? copy.deleting : copy.deleteConfirm}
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
            {copy.cancel}
          </button>
        </div>
      </form>
    </dialog>
  )
}
