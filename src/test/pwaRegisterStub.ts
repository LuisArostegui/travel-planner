import { useState, type Dispatch, type SetStateAction } from 'react'
import { vi } from 'vitest'

/** Vitest stand-in for `virtual:pwa-register/react` (only exists in the Vite build). */
export const pwaStub = {
  /** Initial `needRefresh` of the next `useRegisterSW` render. */
  needRefresh: false,
  updateServiceWorker: vi.fn<(reloadPage?: boolean) => Promise<void>>(() => Promise.resolve()),
}

export function useRegisterSW(): {
  needRefresh: [boolean, Dispatch<SetStateAction<boolean>>]
  offlineReady: [boolean, Dispatch<SetStateAction<boolean>>]
  updateServiceWorker: (reloadPage?: boolean) => Promise<void>
} {
  const needRefresh = useState(pwaStub.needRefresh)
  const offlineReady = useState(false)
  return {
    needRefresh,
    offlineReady,
    updateServiceWorker: (reloadPage) => pwaStub.updateServiceWorker(reloadPage),
  }
}
