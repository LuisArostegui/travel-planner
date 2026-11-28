import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { vi } from 'vitest'

interface RegisterSWOptions {
  onRegisteredSW?: (swUrl: string, registration: ServiceWorkerRegistration | undefined) => void
}

/** Vitest stand-in for `virtual:pwa-register/react` (only exists in the Vite build). */
export const pwaStub = {
  /** Initial `needRefresh` of the next `useRegisterSW` render. */
  needRefresh: false,
  /** When set, handed to `onRegisteredSW` after the first render, as the real hook does. */
  registration: undefined as ServiceWorkerRegistration | undefined,
  updateServiceWorker: vi.fn<(reloadPage?: boolean) => Promise<void>>(() => Promise.resolve()),
}

export function useRegisterSW(options: RegisterSWOptions = {}): {
  needRefresh: [boolean, Dispatch<SetStateAction<boolean>>]
  offlineReady: [boolean, Dispatch<SetStateAction<boolean>>]
  updateServiceWorker: (reloadPage?: boolean) => Promise<void>
} {
  const needRefresh = useState(pwaStub.needRefresh)
  const offlineReady = useState(false)
  const { onRegisteredSW } = options
  useEffect(() => {
    if (pwaStub.registration) onRegisteredSW?.('/sw.js', pwaStub.registration)
    // Registers once, like the real hook.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return {
    needRefresh,
    offlineReady,
    updateServiceWorker: (reloadPage) => pwaStub.updateServiceWorker(reloadPage),
  }
}
