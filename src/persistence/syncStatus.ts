/** What the screens need to know about the connection to the account. */
export interface SyncStatus {
  /** When the trips on screen were cached, or `null` when they come from the server. */
  cachedAt: string | null
  /** The sign-in session ended: the person must sign in again before saving. */
  sessionExpired: boolean
}

export interface SyncStatusStore {
  get(): SyncStatus
  set(patch: Partial<SyncStatus>): void
  /** Calls the listener after every change; returns the function that stops it. */
  subscribe(listener: () => void): () => void
}

/** A tiny observable store, shaped for `useSyncExternalStore`. */
export function createSyncStatusStore(
  initial: SyncStatus = { cachedAt: null, sessionExpired: false },
): SyncStatusStore {
  let current = initial
  const listeners = new Set<() => void>()
  return {
    get: () => current,
    set(patch) {
      const next = { ...current, ...patch }
      if (next.cachedAt === current.cachedAt && next.sessionExpired === current.sessionExpired)
        return
      current = next
      for (const listener of [...listeners]) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
