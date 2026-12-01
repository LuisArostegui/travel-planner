import { createKeyValueTripRepository, type KeyValueStore } from './keyValueTripRepository'
import type { TripRepository } from './TripRepository'

/**
 * `window.localStorage` behind functions, so a browser that blocks storage surfaces as an error
 * from the adapter that uses it instead of crashing on load.
 */
export function browserKeyValueStore(): KeyValueStore {
  return {
    getItem: (key) => window.localStorage.getItem(key),
    setItem: (key, value) => {
      window.localStorage.setItem(key, value)
    },
  }
}

/** The legacy repository over `window.localStorage`. */
export function createBrowserTripRepository(): TripRepository {
  return createKeyValueTripRepository(browserKeyValueStore())
}
