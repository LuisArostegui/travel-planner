import { createContext, useContext, useSyncExternalStore } from 'react'
import { createSyncStatusStore } from '../persistence'
import type { LocalTripImport, SyncStatus, SyncStatusStore } from '../persistence'

export interface SyncContextValue {
  status: SyncStatusStore
  localImport: LocalTripImport | null
}

/** Default for trees without a synced repository (tests): live data, never expired, nothing to import. */
export const SyncContext = createContext<SyncContextValue>({
  status: createSyncStatusStore(),
  localImport: null,
})

/** The current connection status, re-rendering when it changes. */
export function useSyncStatus(): SyncStatus {
  const { status } = useContext(SyncContext)
  return useSyncExternalStore(
    (listener) => status.subscribe(listener),
    () => status.get(),
  )
}

export function useLocalTripImport(): LocalTripImport | null {
  return useContext(SyncContext).localImport
}
