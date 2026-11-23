import { tripSchema, type Id, type Trip } from '../domain'
import { parseStoredData, serializeStoredData, type StoredData } from './storedData'
import { RepositoryError, type TripRepository } from './TripRepository'

/** The subset of the Web Storage API the adapter needs; `localStorage` satisfies it. */
export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const DEFAULT_STORAGE_KEY = 'travel-planner:data'

/**
 * Minimal adapter that keeps every trip in one versioned JSON document under one key.
 * It exists to exercise the contract; recovery and save-failure handling arrive in TP-11.
 */
export function createKeyValueTripRepository(
  store: KeyValueStore,
  key: string = DEFAULT_STORAGE_KEY,
): TripRepository {
  function read(): StoredData {
    let raw: string | null
    try {
      raw = store.getItem(key)
    } catch (cause) {
      throw new RepositoryError('unavailable', 'Storage cannot be read', { cause })
    }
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
      throw new RepositoryError('write-failed', 'Storage refused the write', { cause })
    }
  }

  return {
    listTrips() {
      return Promise.resolve().then(() => read().trips)
    },

    getTrip(id: Id) {
      return Promise.resolve().then(() => read().trips.find((trip) => trip.id === id))
    },

    saveTrip(trip: Trip) {
      return Promise.resolve().then(() => {
        const result = tripSchema.safeParse(trip)
        if (!result.success) {
          throw new RepositoryError('invalid-trip', result.error.message)
        }
        const data = read()
        const index = data.trips.findIndex((t) => t.id === trip.id)
        const trips =
          index === -1 ? [...data.trips, result.data] : data.trips.with(index, result.data)
        write({ ...data, trips })
      })
    },

    deleteTrip(id: Id) {
      return Promise.resolve().then(() => {
        const data = read()
        const trips = data.trips.filter((trip) => trip.id !== id)
        if (trips.length !== data.trips.length) write({ ...data, trips })
      })
    },
  }
}
