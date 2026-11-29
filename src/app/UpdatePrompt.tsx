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
      // A version found by a check installs in the background; offer it once it is installed
      // and waiting (update() resolves earlier, while it is still installing).
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && registration.waiting === worker)
            offerUnlessDismissed()
        })
      })
      document.addEventListener('visibilitychange', () => {
        // Offline the check can only fail, so skip it; any other failure waits for the next return.
        if (document.visibilityState !== 'visible' || !navigator.onLine) return
        registration
          .update()
          .then(offerUnlessDismissed)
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

  function offerUnlessDismissed() {
    const waiting = registrationRef.current?.waiting
    if (waiting && waiting !== dismissedRef.current) offer()
  }

  // Remember where focus was when the bar appeared, however it was raised.
  useEffect(() => {
    if (needRefresh) returnFocusRef.current = document.activeElement
  }, [needRefresh])

  function apply() {
    acceptedRef.current = true
    const registration = registrationRef.current
    // Another tab may already have activated the new version: nothing is waiting, just reload.
    if (registration && !registration.waiting) {
      reload()
      return
    }
    // A tab from the first visit is not controlled by the service worker, so it never sees the
    // controller change that reloads the others (onNeedReload): reload once the version is active.
    const waiting = registration?.waiting
    if (waiting && !navigator.serviceWorker.controller) {
      waiting.addEventListener('statechange', () => {
        if (waiting.state === 'activated') reload()
      })
    }
    void updateServiceWorker(true)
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
