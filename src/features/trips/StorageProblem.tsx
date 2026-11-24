import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useTripRepository } from '../../app/repositoryContext'
import { ErrorMessage } from '../../shared/StatusMessage'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { storageProblemCopy, writeFailureText } from './storageCopy'

/**
 * Read-failure panel. Storage problems get their own copy; with damaged data it also offers
 * "Empezar de nuevo…", which sets the data aside (never deletes it). Anything else shows the
 * screen's own fallback copy.
 */
export function StorageProblem({
  error,
  fallbackTitle,
  fallbackBody,
}: {
  error: unknown
  fallbackTitle: string
  fallbackBody: string
}) {
  const copy = storageProblemCopy(error)
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)

  return (
    <>
      <ErrorMessage title={copy?.title ?? fallbackTitle} className="my-8">
        {copy?.body ?? fallbackBody}
        {copy?.canReset && (
          <span className="mt-3 flex">
            <button
              ref={trigger}
              type="button"
              onClick={() => {
                setOpen(true)
              }}
              className={`${ui.secondaryAction} border-2 border-grava`}
            >
              {strings.storage.reset.open}
            </button>
          </span>
        )}
      </ErrorMessage>
      {open && (
        <ResetDialog
          onClosed={() => {
            setOpen(false)
            trigger.current?.focus()
          }}
        />
      )}
    </>
  )
}

/** Same structure as the delete dialog: native `<dialog>`, focus on "Cancelar", busy guards. */
function ResetDialog({ onClosed }: { onClosed: () => void }) {
  const repository = useTripRepository()
  const navigate = useNavigate()
  const titleId = useId()
  const bodyId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const working = useRef(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<{ error: unknown } | null>(null)
  const { reset } = strings.storage

  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) return
    if (!element.open) element.showModal()
    cancel.current?.focus()
  }, [])

  async function confirm() {
    if (working.current) return
    working.current = true
    setBusy(true)
    setFailure(null)
    let result: { key: string } | null
    try {
      result = await repository.setAsideDamagedData()
    } catch (error) {
      working.current = false
      setBusy(false)
      setFailure({ error })
      return
    }
    void navigate('/', { state: { storageReset: result !== null } })
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onCancel={(event) => {
        if (working.current) event.preventDefault()
      }}
      onClose={() => {
        if (working.current) {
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
        <h2 id={titleId} className="font-display text-card text-balance">
          {reset.title}
        </h2>
        <p id={bodyId} className="mt-4 text-body">
          {reset.body}
        </p>
        {failure && (
          <ErrorMessage title={reset.errorTitle} className="mt-4">
            {writeFailureText(failure.error, reset.errorKept, reset.errorBody)}
          </ErrorMessage>
        )}
        <p role="status" className="sr-only">
          {busy ? reset.busy : ''}
        </p>
        <div className="mt-6 flex flex-col gap-3 md:flex-row-reverse md:justify-start">
          <button
            type="submit"
            aria-disabled={busy}
            className={`${ui.primaryAction} flex md:inline-flex`}
          >
            {busy ? reset.busy : reset.confirm}
          </button>
          <button
            ref={cancel}
            type="button"
            aria-disabled={busy}
            onClick={() => {
              if (!working.current) dialog.current?.close()
            }}
            className={`${ui.secondaryAction} justify-center border-2 border-grava aria-disabled:cursor-not-allowed aria-disabled:text-pizarra`}
          >
            {reset.cancel}
          </button>
        </div>
      </form>
    </dialog>
  )
}
