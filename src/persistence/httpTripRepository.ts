import { tripSchema, type Id, type ImportWrite, type Trip } from '../domain'
import type { ApiClient } from './apiClient'
import { createKeyValueTripRepository, type KeyValueStore } from './keyValueTripRepository'
import { createOfflineCache } from './offlineCache'
import type { SyncStatusStore } from './syncStatus'
import {
  RepositoryError,
  type ImportOptions,
  type TripRepository,
  type WriteOptions,
} from './TripRepository'

export interface HttpTripRepositoryDeps {
  api: ApiClient
  store: KeyValueStore
  status: SyncStatusStore
  now?: () => Date
}

function isUnreachable(error: unknown): error is RepositoryError {
  return (
    error instanceof RepositoryError &&
    (error.code === 'offline' || error.code === 'session-expired')
  )
}

/**
 * Adapter over `/api/*`. Reads fall back to a read-only per-account cache when the server cannot
 * be reached; writes need the server to confirm and only then update the cache.
 */
export function createHttpTripRepository(
  deps: HttpTripRepositoryDeps,
): TripRepository & { accountId(): Promise<string> } {
  const { api, store, status, now = () => new Date() } = deps
  const cache = createOfflineCache(store)
  const local = createKeyValueTripRepository(store)
  /** The account the server confirmed in this session; writes update only its cache. */
  let confirmedAccount: string | null = null

  function flag(error: RepositoryError): { cachedAt?: string; sessionExpired?: true } {
    return error.code === 'session-expired' ? { sessionExpired: true } : {}
  }

  /** Cached data for the remembered account, or the original error when there is none. */
  function fromCache<T>(error: RepositoryError, pick: (trips: Trip[]) => T): T {
    const account = cache.lastAccount()
    const cached = account === null ? null : cache.read(account)
    if (cached === null) throw error
    status.set({ cachedAt: cached.savedAt, ...flag(error) })
    return pick(cached.trips)
  }

  async function read<T>(
    online: (account: string) => Promise<T>,
    pick: (trips: Trip[]) => T,
  ): Promise<T> {
    try {
      const account = await api.me()
      confirmedAccount = account
      bestEffort(() => {
        cache.rememberAccount(account)
      })
      const result = await online(account)
      status.set({ cachedAt: null, sessionExpired: false })
      return result
    } catch (error) {
      if (!isUnreachable(error)) throw error
      // Flagged before the cache is tried, so the sign-in link shows even without a cached copy.
      if (error.code === 'session-expired') status.set({ sessionExpired: true })
      return fromCache(error, pick)
    }
  }

  function bestEffort(action: () => void): void {
    try {
      action()
    } catch {
      // The cache is a convenience: a refused or damaged cache never fails a confirmed write.
    }
  }

  async function write(action: () => Promise<void>, updateCache: (account: string) => void) {
    try {
      await action()
    } catch (error) {
      if (error instanceof RepositoryError && error.code === 'session-expired') {
        status.set({ sessionExpired: true })
      }
      throw error
    }
    const account = confirmedAccount
    // Detached: the write is confirmed, so it resolves now whatever the cache step does.
    if (account !== null) void refreshCache(account, updateCache)
  }

  /**
   * The server takes the account from the token, which may have changed since the last read, so
   * the cache is updated only when `me()` still names the account the cache belongs to. Never
   * rejects.
   */
  async function refreshCache(account: string, updateCache: (account: string) => void) {
    try {
      const current = await api.me()
      if (current !== account) {
        confirmedAccount = current
        bestEffort(() => {
          cache.rememberAccount(current)
        })
        return
      }
      bestEffort(() => {
        updateCache(account)
      })
    } catch {
      // Without a confirmed account the cache stays as it was.
    }
  }

  function checked(trip: Trip): Trip {
    const result = tripSchema.safeParse(trip)
    if (!result.success) throw new RepositoryError('invalid-trip', result.error.message)
    return result.data
  }

  return {
    async accountId() {
      try {
        const account = await api.me()
        confirmedAccount = account
        cache.rememberAccount(account)
        return account
      } catch (error) {
        const remembered = cache.lastAccount()
        if (isUnreachable(error) && remembered !== null) return remembered
        throw error
      }
    },

    listTrips() {
      return read(
        async (account) => {
          const trips = await api.list()
          bestEffort(() => {
            cache.write(account, trips, now().toISOString())
          })
          return trips
        },
        (trips) => trips,
      )
    },

    getTrip(id: Id) {
      return read(
        async (account) => {
          const trip = await api.get(id)
          if (trip) {
            bestEffort(() => {
              cache.upsert(account, trip)
            })
          }
          return trip
        },
        (trips) => trips.find((trip) => trip.id === id),
      )
    },

    async saveTrip(trip: Trip, options?: WriteOptions) {
      const valid = checked(trip)
      await write(
        () => api.put(valid, options?.expectedUpdatedAt),
        (account) => {
          cache.upsert(account, valid)
        },
      )
    },

    async deleteTrip(id: Id, options?: WriteOptions) {
      await write(
        () => api.remove(id, options?.expectedUpdatedAt),
        (account) => {
          cache.remove(account, id)
        },
      )
    },

    async importTrips(writes: readonly ImportWrite[], options?: ImportOptions) {
      const valid = writes.map((importWrite) => ({
        trip: checked(importWrite.trip),
        expectedUpdatedAt: importWrite.expectedUpdatedAt,
      }))
      await write(
        () => api.importAll(valid, options?.importId),
        (account) => {
          for (const { trip } of valid) cache.upsert(account, trip)
        },
      )
    },

    setAsideDamagedData() {
      const account = cache.lastAccount()
      return account === null ? Promise.resolve(null) : cache.setAside(account)
    },

    lastExportAt: () => local.lastExportAt(),
    recordExport: (at) => local.recordExport(at),
  }
}
