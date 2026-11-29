import { useEffect, useRef } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { strings } from '../shared/strings'
import { ui } from '../shared/ui'

/**
 * Offers a new version of the app. Nothing reloads on its own: a tab reloads only after the
 * person presses "Actualizar" in that tab, so an edit in another tab is never lost. Checks for a
 * new version whenever the app becomes visible again and online.
 */
export function UpdatePrompt({
  reload = () => {
    window.location.reload()
  },
}: {
  reload?: () => void
}) {
  const registrationRef = useRef<ServiceWorkerRegistration | undefined>(undefined)
  // Pressed "Actualizar" here: only then may this tab reload when the new version takes over.
  const acceptedRef = useRef(false)
  // The waiting version the person put off with "Más tarde", so only a newer one is offered.
  const dismissedRef = useRef<ServiceWorker | null>(null)
  // Where focus was when the bar appeared, to return it on "Más tarde" (as TripNotice does).
  const returnFocusRef = useRef<Element | null>(null)

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return
      registrationRef.current = registration
      document.addEventListener('visibilitychange', () => {
        // Offline the check can only fail, so skip it; any other failure waits for the next return.
        if (document.visibilityState !== 'visible' || !navigator.onLine) return
        registration
          .update()
          .then(() => {
            const { waiting } = registration
            if (waiting && waiting !== dismissedRef.current) offer()
          })
          .catch(() => undefined)
      })
    },
    // The plugin reloads every controlled tab by default when a new version takes control.
    onNeedReload() {
      if (acceptedRef.current) reload()
      else offer()
    },
  })

  function offer() {
    setNeedRefresh(true)
  }

  // Remember where focus was when the bar appeared, however it was raised.
  useEffect(() => {
    if (needRefresh) returnFocusRef.current = document.activeElement
  }, [needRefresh])

  function apply() {
    acceptedRef.current = true
    // Another tab may already have activated the new version: nothing is waiting, just reload.
    if (registrationRef.current && !registrationRef.current.waiting) reload()
    else void updateServiceWorker(true)
  }

  function later() {
    dismissedRef.current = registrationRef.current?.waiting ?? null
    setNeedRefresh(false)
    const previous = returnFocusRef.current
    if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
  }

  // The live region stays mounted and only its content changes, so screen readers announce it.
  return (
    <div role="status">
      {needRefresh && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-grava bg-papel p-3 text-meta text-abismo">
          <p className="min-w-0 flex-1 basis-48 wrap-break-word">{strings.update.message}</p>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              className={`${ui.secondaryAction} bg-abismo text-papel hover:no-underline`}
              onClick={apply}
            >
              {strings.update.apply}
            </button>
            <button type="button" className={ui.secondaryAction} onClick={later}>
              {strings.update.later}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
