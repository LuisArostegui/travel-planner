import type { Id, Trip } from '../domain'
import {
  setAsideMarkerKey,
  createKeyValueTripRepository,
  type KeyValueStore,
} from './keyValueTripRepository'
import { emptyStoredData, parseStoredData, serializeStoredData } from './storedData'
import { RepositoryError } from './TripRepository'
import { z } from 'zod'

export const ACCOUNT_KEY = 'travel-planner:account'
export const cacheKey = (accountId: string) => `travel-planner:cache:${accountId}`
const savedAtKey = (accountId: string) => `${cacheKey(accountId)}:saved-at`

export interface OfflineCache {
  /** The account this device saw last, or `null`. */
  lastAccount(): string | null
  rememberAccount(id: string): void
  /** The cached trips of one account, or `null` when none were cached. Throws when damaged. */
  read(accountId: string): { trips: Trip[]; savedAt: string } | null
  write(accountId: string, trips: readonly Trip[], savedAt: string): void
  /** Updates one trip in an existing cache; does nothing when the account has no cache. */
  upsert(accountId: string, trip: Trip): void
  /** Removes one trip from an existing cache; does nothing when the account has no cache. */
  remove(accountId: string, id: Id): void
  setAside(accountId: string): Promise<{ key: string } | null>
}

/**
 * A read-only copy of the trips of each account, for when the server cannot be reached. It lives
 * under its own keys, never in `travel-planner:data`, and one account never reads another's.
 */
export function createOfflineCache(store: KeyValueStore): OfflineCache {
  function readItem(key: string): string | null {
    try {
      return store.getItem(key)
    } catch (cause) {
      throw new RepositoryError('unavailable', 'Storage cannot be read', { cause })
    }
  }

  function writeItem(key: string, value: string): void {
    try {
      store.setItem(key, value)
    } catch (cause) {
      throw new RepositoryError('write-failed', 'Storage refused the write', {
        cause,
        reason: 'blocked',
      })
    }
  }

  /** Damaged text that was already copied aside reads as no cache, like the main document. */
  function isSetAside(key: string, raw: string): boolean {
    const copy = readItem(setAsideMarkerKey(key))
    return copy !== null && copy.startsWith(`${key}:damaged-`) && readItem(copy) === raw
  }

  function read(accountId: string) {
    const key = cacheKey(accountId)
    const raw = readItem(key)
    if (raw === null) return null
    const parsed = parseStoredData(raw)
    if (!parsed.ok) {
      if (parsed.reason !== 'unsupported-version' && isSetAside(key, raw)) return null
      throw new RepositoryError(
        parsed.reason === 'unsupported-version' ? 'unsupported-version' : 'corrupt-data',
        parsed.detail,
      )
    }
    const savedAt = z.iso.datetime().safeParse(readItem(savedAtKey(accountId)))
    return savedAt.success ? { trips: parsed.data.trips, savedAt: savedAt.data } : null
  }

  function change(accountId: string, update: (trips: Trip[]) => Trip[]): void {
    const cached = read(accountId)
    if (cached === null) return
    writeItem(
      cacheKey(accountId),
      serializeStoredData({ ...emptyStoredData(), trips: update(cached.trips) }),
    )
  }

  return {
    lastAccount() {
      const value = readItem(ACCOUNT_KEY)
      return value !== null && value !== '' ? value : null
    },
    rememberAccount(id) {
      writeItem(ACCOUNT_KEY, id)
    },
    read,
    write(accountId, trips, savedAt) {
      writeItem(
        cacheKey(accountId),
        serializeStoredData({ ...emptyStoredData(), trips: [...trips] }),
      )
      writeItem(savedAtKey(accountId), savedAt)
    },
    upsert(accountId, trip) {
      change(accountId, (trips) =>
        trips.some((t) => t.id === trip.id)
          ? trips.map((t) => (t.id === trip.id ? trip : t))
          : [...trips, trip],
      )
    },
    remove(accountId, id) {
      change(accountId, (trips) => trips.filter((t) => t.id !== id))
    },
    setAside(accountId) {
      return createKeyValueTripRepository(store, cacheKey(accountId)).setAsideDamagedData()
    },
  }
}
