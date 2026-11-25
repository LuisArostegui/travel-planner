import { tripSchema, type Id, type Trip } from '../domain'
import { parseStoredData, serializeStoredData, type StoredData } from './storedData'
import {
  RepositoryError,
  type ConflictReason,
  type TripRepository,
  type WriteOptions,
} from './TripRepository'

/** The subset of the Web Storage API the adapter needs; `localStorage` satisfies it. */
export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export const DEFAULT_STORAGE_KEY = 'travel-planner:data'

/** Where damaged data is copied before the main key is cleared. */
export function damagedDataKey(key: string, at: Date): string {
  return `${key}:damaged-${at.toISOString()}`
}

function isQuotaError(cause: unknown): boolean {
  if (typeof cause !== 'object' || cause === null) return false
  const { name, code } = cause as { name?: unknown; code?: unknown }
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    code === 22 ||
    code === 1014
  )
}

/** Throws `conflict` when the stored trip is not in the state the caller expected. */
function check(data: StoredData, id: Id, expected: string | null | undefined): void {
  if (expected === undefined) return
  const stored = data.trips.find((trip) => trip.id === id)
  let reason: ConflictReason | undefined
  if (expected === null) {
    if (stored) reason = 'exists'
  } else if (!stored) {
    reason = 'gone'
  } else if (stored.updatedAt !== expected) {
    reason = 'stale'
  }
  if (reason)
    throw new RepositoryError('conflict', `Stored trip is not as expected: ${reason}`, { reason })
}

/**
 * Adapter that keeps every trip in one versioned JSON document under one key. Guarded
 * writes check the stored version in the same synchronous step as the read and the write.
 */
export function createKeyValueTripRepository(
  store: KeyValueStore,
  key: string = DEFAULT_STORAGE_KEY,
): TripRepository {
  function readRaw(): string | null {
    try {
      return store.getItem(key)
    } catch (cause) {
      throw new RepositoryError('unavailable', 'Storage cannot be read', { cause })
    }
  }

  function read(): StoredData {
    const raw = readRaw()
    const parsed = parseStoredData(raw)
    if (!parsed.ok) {
      const code = parsed.reason === 'unsupported-version' ? 'unsupported-version' : 'corrupt-data'
      throw new RepositoryError(code, parsed.detail)
    }
    return parsed.data
  }

  function write(data: StoredData): void {
    try {
      store.setItem(key, serializeStoredData(data))
    } catch (cause) {
      throw new RepositoryError('write-failed', 'Storage refused the write', {
        cause,
        reason: isQuotaError(cause) ? 'quota' : 'blocked',
      })
    }
  }

  return {
    listTrips() {
      return Promise.resolve().then(() => read().trips)
    },

    getTrip(id: Id) {
      return Promise.resolve().then(() => read().trips.find((trip) => trip.id === id))
    },

    saveTrip(trip: Trip, options?: WriteOptions) {
      return Promise.resolve().then(() => {
        const result = tripSchema.safeParse(trip)
        if (!result.success) {
          throw new RepositoryError('invalid-trip', result.error.message)
        }
        const data = read()
        check(data, trip.id, options?.expectedUpdatedAt)
        const index = data.trips.findIndex((t) => t.id === trip.id)
        const trips =
          index === -1 ? [...data.trips, result.data] : data.trips.with(index, result.data)
        write({ ...data, trips })
      })
    },

    deleteTrip(id: Id, options?: WriteOptions) {
      return Promise.resolve().then(() => {
        const data = read()
        check(data, id, options?.expectedUpdatedAt)
        const trips = data.trips.filter((trip) => trip.id !== id)
        if (trips.length !== data.trips.length) write({ ...data, trips })
      })
    },

    setAsideDamagedData() {
      return Promise.resolve().then(() => {
        const raw = readRaw()
        const parsed = parseStoredData(raw)
        if (parsed.ok || parsed.reason === 'unsupported-version' || raw === null) return null

        const copyKey = damagedDataKey(key, new Date())
        try {
          store.setItem(copyKey, raw)
        } catch (cause) {
          throw new RepositoryError('write-failed', 'Storage refused the copy of damaged data', {
            cause,
            reason: isQuotaError(cause) ? 'quota' : 'blocked',
          })
        }
        // Another tab may have saved a valid document since the read: keep it, keep the copy.
        if (readRaw() !== raw) return { key: copyKey }
        try {
          store.removeItem(key)
        } catch (cause) {
          throw new RepositoryError('write-failed', 'Storage refused to clear damaged data', {
            cause,
            reason: 'blocked',
          })
        }
        return { key: copyKey }
      })
    },
  }
}
