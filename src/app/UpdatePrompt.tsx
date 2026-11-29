import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { strings } from '../shared/strings'
import { ui } from '../shared/ui'
import { useOnlineStatus } from '../shared/useOnlineStatus'

/**
 * Offers a new version of the app. Nothing reloads on its own: a tab reloads only after the
 * person presses "Actualizar" in that tab, so an edit in another tab is never lost. Checks for a
 * new version when the app opens and whenever it becomes visible again, only while online.
 *
 * Behind Cloudflare Access (TP-18) an expired session makes the check fail while the app still
 * opens from the cache, so a failed check while online offers a link to `/sign-in`: a static page
 * the service worker never serves, so it reaches the network and Access asks to sign in again.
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
  // The waiting version accepted here, when the page is controlled: only it may reload this tab.
  const acceptedWorkerRef = useRef<ServiceWorker | null>(null)
  // The plugin and the browser can both report the takeover: reload this tab only once.
  const reloadedRef = useRef(false)
  // The waiting version the person put off with "Más tarde", so only a newer one is offered.
  const dismissedRef = useRef<ServiceWorker | null>(null)
  // Where focus was when the bar appeared, to return it on "Más tarde" (as TripNotice does).
  const returnFocusRef = useRef<Element | null>(null)
  const [checkFailed, setCheckFailed] = useState(false)
  const online = useOnlineStatus()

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
      check(registration)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check(registration)
      })
    },
    // The plugin reloads every controlled tab by default when a new version takes control.
    onNeedReload() {
      if (acceptedRef.current && takenOverByAccepted()) reloadOnce()
      else offer()
    },
  })

  function check(registration: ServiceWorkerRegistration) {
    // Offline the check can only fail, so skip it.
    if (!navigator.onLine) return
    registration
      .update()
      .then(() => {
        setCheckFailed(false)
        offerUnlessDismissed()
      })
      .catch(() => {
        // A failure because the connection just dropped is not a session problem.
        if (navigator.onLine) setCheckFailed(true)
      })
  }

  /** True unless this tab accepted a specific version and another one took control instead. */
  function takenOverByAccepted() {
    const accepted = acceptedWorkerRef.current
    return !accepted || navigator.serviceWorker.controller === accepted
  }

  function reloadOnce() {
    if (reloadedRef.current) return
    reloadedRef.current = true
    reload()
  }

  function offer() {
    setNeedRefresh(true)
  }

  function offerUnlessDismissed() {
    const registration = registrationRef.current
    const waiting = registration?.waiting
    // Only an update: on the very first installation no version was active before this one.
    if (waiting && registration.active && waiting !== dismissedRef.current) offer()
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
      reloadOnce()
      return
    }
    // A tab from the first visit is not controlled by the service worker, so it never sees the
    // controller change that reloads the others (onNeedReload): reload once the version is active.
    const waiting = registration?.waiting
    if (waiting && !navigator.serviceWorker.controller) {
      waiting.addEventListener('statechange', () => {
        if (waiting.state === 'activated') reloadOnce()
      })
    } else if (waiting) {
      // workbox-window ignores a version that was already installing when this page registered
      // (common right after signing in again), so its takeover event may never come. Reload only
      // when the version accepted here takes control, never for one another tab accepted.
      acceptedWorkerRef.current = waiting
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (takenOverByAccepted()) reloadOnce()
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
      {checkFailed && online && !needRefresh && <SignInNotice />}
    </div>
  )
}

/** The update check failed while online: a full page load to /sign-in, past the service worker. */
function SignInNotice() {
  const linkRef = useRef<HTMLAnchorElement>(null)
  // Runs before the notice leaves the page (for example when the connection drops): if the link
  // had focus, hand it to the page heading instead of letting it fall back to the body.
  useLayoutEffect(() => {
    const link = linkRef.current
    return () => {
      if (link && document.activeElement === link) {
        document.querySelector<HTMLElement>('main h1')?.focus()
      }
    }
  }, [])

  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-grava bg-papel p-3 text-meta text-abismo">
      <p className="min-w-0 flex-1 basis-48 wrap-break-word">{strings.update.checkFailed}</p>
      {/* A full page load on purpose: a client-side route would never reach Access. */}
      <a ref={linkRef} href="/sign-in" className={ui.secondaryAction}>
        {strings.update.signIn}
      </a>
    </div>
  )
}
