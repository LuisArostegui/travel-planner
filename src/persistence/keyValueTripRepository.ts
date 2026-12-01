import { z } from 'zod'
import {
  alreadyApplied,
  guardFailure,
  tripSchema,
  type Id,
  type ImportWrite,
  type Trip,
} from '../domain'
import {
  emptyStoredData,
  parseStoredData,
  serializeStoredData,
  type StoredData,
} from './storedData'
import {
  RepositoryError,
  type ImportOptions,
  type TripRepository,
  type WriteOptions,
} from './TripRepository'

/** The subset of the Web Storage API the adapter needs; `localStorage` satisfies it. */
export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const DEFAULT_STORAGE_KEY = 'travel-planner:data'

/** Where damaged data is copied; the random suffix keeps copies made at the same instant apart. */
export function damagedDataKey(key: string, at: Date): string {
  const suffix = crypto.randomUUID().slice(0, 8)
  return `${key}:damaged-${at.toISOString()}-${suffix}`
}

/** Holds the side key of the last set-aside, so a damaged main value equal to it reads as empty. */
export function setAsideMarkerKey(key: string): string {
  return `${key}:set-aside`
}

/** Holds the time of the last export, beside the main document so it never changes its shape. */
export function lastExportKey(key: string): string {
  return `${key}:last-export`
}

/** Holds the ids of the imports already stored (`ImportOptions`), beside the main document. */
export function importReceiptsKey(key: string): string {
  return `${key}:import-receipts`
}

const importReceiptsSchema = z.array(z.uuid())

const MAX_COPY_KEY_ATTEMPTS = 5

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
  const reason = guardFailure(
    data.trips.find((trip) => trip.id === id),
    expected,
  )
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
  function readItem(itemKey: string): string | null {
    try {
      return store.getItem(itemKey)
    } catch (cause) {
      throw new RepositoryError('unavailable', 'Storage cannot be read', { cause })
    }
  }

  /** The side key whose copy is exactly `raw`, per a valid marker; otherwise `null`. */
  function markedCopyOf(raw: string): string | null {
    const copyKey = readItem(setAsideMarkerKey(key))
    if (copyKey === null || !copyKey.startsWith(`${key}:damaged-`)) return null
    return readItem(copyKey) === raw ? copyKey : null
  }

  /** Receipts of stored imports; an unreadable record counts as none. */
  function readReceipts(): string[] {
    try {
      const raw = readItem(importReceiptsKey(key))
      const parsed = importReceiptsSchema.safeParse(raw === null ? [] : JSON.parse(raw))
      return parsed.success ? parsed.data : []
    } catch {
      return []
    }
  }

  function read(): StoredData {
    const raw = readItem(key)
    const parsed = parseStoredData(raw)
    if (!parsed.ok) {
      // Only damaged text can be a set-aside one: valid and newer data never read the marker.
      if (parsed.reason !== 'unsupported-version' && raw !== null && markedCopyOf(raw) !== null) {
        return emptyStoredData()
      }
      const code = parsed.reason === 'unsupported-version' ? 'unsupported-version' : 'corrupt-data'
      throw new RepositoryError(code, parsed.detail)
    }
    return parsed.data
  }

  function writeItem(itemKey: string, value: string, message: string): void {
    try {
      store.setItem(itemKey, value)
    } catch (cause) {
      throw new RepositoryError('write-failed', message, {
        cause,
        reason: isQuotaError(cause) ? 'quota' : 'blocked',
      })
    }
  }

  function write(data: StoredData): void {
    writeItem(key, serializeStoredData(data), 'Storage refused the write')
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
        const raw = readItem(key)
        const parsed = parseStoredData(raw)
        if (parsed.ok || parsed.reason === 'unsupported-version' || raw === null) return null

        const existing = markedCopyOf(raw)
        if (existing !== null) return { key: existing }

        const at = new Date()
        let copyKey = damagedDataKey(key, at)
        for (let attempt = 1; readItem(copyKey) !== null; attempt++) {
          if (attempt >= MAX_COPY_KEY_ATTEMPTS) {
            throw new RepositoryError('write-failed', 'No free side key for damaged data', {
              reason: 'blocked',
            })
          }
          copyKey = damagedDataKey(key, at)
        }
        writeItem(copyKey, raw, 'Storage refused the copy of damaged data')
        // The main key is never deleted or overwritten: another tab may save at any moment.
        writeItem(setAsideMarkerKey(key), copyKey, 'Storage refused the set-aside marker')
        return { key: copyKey }
      })
    },

    importTrips(writes: readonly ImportWrite[], options?: ImportOptions) {
      return Promise.resolve().then(() => {
        const importId = options?.importId
        if (importId !== undefined && !z.uuid().safeParse(importId).success) {
          throw new RepositoryError('invalid-trip', 'The import id is not a uuid')
        }
        const receipts = readReceipts()
        if (importId !== undefined && receipts.includes(importId)) return
        const parsed = writes.map((importWrite) => {
          const result = tripSchema.safeParse(importWrite.trip)
          if (!result.success) throw new RepositoryError('invalid-trip', result.error.message)
          return { trip: result.data, expectedUpdatedAt: importWrite.expectedUpdatedAt }
        })
        // Guards are checked against one read, so two writes for one id would both pass.
        if (new Set(parsed.map(({ trip }) => trip.id)).size !== parsed.length) {
          throw new RepositoryError('invalid-trip', 'Duplicate trip ids in one import')
        }
        const data = read()
        // A write already applied (same stored version) is skipped, so a repeated import succeeds.
        const pending = parsed.filter(
          (importWrite) =>
            !alreadyApplied(
              data.trips.find((t) => t.id === importWrite.trip.id),
              importWrite,
            ),
        )
        for (const { trip, expectedUpdatedAt } of pending) check(data, trip.id, expectedUpdatedAt)
        if (pending.length > 0) {
          const trips = [...data.trips]
          for (const { trip } of pending) {
            const index = trips.findIndex((t) => t.id === trip.id)
            if (index === -1) trips.push(trip)
            else trips[index] = trip
          }
          write({ ...data, trips })
        }
        // Written after the trips, so a receipt never stands for an import that was not stored.
        // Best effort: without it a retry is checked against the guards again.
        if (importId !== undefined) {
          try {
            store.setItem(importReceiptsKey(key), JSON.stringify([...receipts, importId]))
          } catch {
            // Storage refused the receipt; the trips are stored.
          }
        }
      })
    },

    lastExportAt() {
      return Promise.resolve().then(() => {
        try {
          const parsed = z.iso.datetime().safeParse(store.getItem(lastExportKey(key)))
          return parsed.success ? parsed.data : null
        } catch {
          return null
        }
      })
    },

    recordExport(at: string) {
      return Promise.resolve().then(() => {
        try {
          store.setItem(lastExportKey(key), at)
        } catch {
          // Best effort: a refused record only leaves the previous time in place.
        }
      })
    },
  }
}
