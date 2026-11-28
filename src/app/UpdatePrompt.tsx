import { useRegisterSW } from 'virtual:pwa-register/react'
import { strings } from '../shared/strings'
import { ui } from '../shared/ui'

/**
 * Offers a waiting service worker version. Nothing reloads on its own: the page only
 * updates when the person presses "Actualizar". Checks for a new version whenever the
 * app becomes visible again.
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void registration.update()
      })
    },
  })

  if (!needRefresh) return null
  return (
    <div
      role="status"
      className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-grava bg-papel p-3 text-meta text-abismo"
    >
      <p className="min-w-0 flex-1 basis-48 wrap-break-word">{strings.update.message}</p>
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          className={`${ui.secondaryAction} bg-abismo text-papel hover:no-underline`}
          onClick={() => void updateServiceWorker(true)}
        >
          {strings.update.apply}
        </button>
        <button
          type="button"
          className={ui.secondaryAction}
          onClick={() => {
            setNeedRefresh(false)
          }}
        >
          {strings.update.later}
        </button>
      </div>
    </div>
  )
}
