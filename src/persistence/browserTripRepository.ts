import { createKeyValueTripRepository, type KeyValueStore } from './keyValueTripRepository'
import type { TripRepository } from './TripRepository'

/**
 * The app's repository over `window.localStorage`. Access goes through functions, so a
 * browser that blocks storage surfaces as a `RepositoryError` instead of crashing on load.
 */
export function createBrowserTripRepository(): TripRepository {
  const store: KeyValueStore = {
    getItem: (key) => window.localStorage.getItem(key),
    setItem: (key, value) => {
      window.localStorage.setItem(key, value)
    },
    removeItem: (key) => {
      window.localStorage.removeItem(key)
    },
  }
  return createKeyValueTripRepository(store)
}
