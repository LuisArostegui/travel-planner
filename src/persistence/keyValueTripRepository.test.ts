import { describe, expect, it } from 'vitest'
import { createTrip } from '../domain'
import { testDeps } from '../test/fixtures'
import {
  createKeyValueTripRepository,
  DEFAULT_STORAGE_KEY,
  type KeyValueStore,
} from './keyValueTripRepository'
import { describeTripRepositoryContract } from './tripRepositoryContract'

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & {
  entries: Map<string, string>
} {
  const entries = new Map(Object.entries(initial))
  return {
    entries,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => {
      entries.set(key, value)
    },
  }
}

describeTripRepositoryContract('Key-value adapter', () => {
  const store = memoryStore()
  return {
    repository: createKeyValueTripRepository(store),
    corruptStorage: () => {
      store.setItem(DEFAULT_STORAGE_KEY, '{"schemaVersion":1,"trips":[{')
    },
  }
})

describe('Key-value adapter storage details', () => {
  const trip = createTrip({ destination: 'Lisboa' }, testDeps())

  it('writes one versioned document under its key', async () => {
    const store = memoryStore()
    await createKeyValueTripRepository(store).saveTrip(trip)

    const stored: unknown = JSON.parse(store.entries.get(DEFAULT_STORAGE_KEY) ?? 'null')
    expect(stored).toEqual({ schemaVersion: 1, trips: [trip] })
  })

  it('keeps the stored data untouched when it is corrupt', async () => {
    const corrupt = '{"schemaVersion":1,"trips":"nope"}'
    const store = memoryStore({ [DEFAULT_STORAGE_KEY]: corrupt })

    await expect(createKeyValueTripRepository(store).saveTrip(trip)).rejects.toThrow()
    expect(store.entries.get(DEFAULT_STORAGE_KEY)).toBe(corrupt)
  })

  it('reports data from a newer version separately from corruption', async () => {
    const store = memoryStore({ [DEFAULT_STORAGE_KEY]: '{"schemaVersion":2,"trips":[]}' })
    await expect(createKeyValueTripRepository(store).listTrips()).rejects.toMatchObject({
      code: 'unsupported-version',
    })
  })

  it('reports storage that cannot be read or written', async () => {
    const blocked: KeyValueStore = {
      getItem: () => {
        throw new DOMException('Blocked', 'SecurityError')
      },
      setItem: () => undefined,
    }
    const full: KeyValueStore = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('Full', 'QuotaExceededError')
      },
    }

    await expect(createKeyValueTripRepository(blocked).listTrips()).rejects.toMatchObject({
      code: 'unavailable',
    })
    await expect(createKeyValueTripRepository(full).saveTrip(trip)).rejects.toMatchObject({
      code: 'write-failed',
    })
  })

  it('works with the browser localStorage API', async () => {
    window.localStorage.clear()
    const repository = createKeyValueTripRepository(window.localStorage, 'test:trips')
    await repository.saveTrip(trip)
    await expect(repository.listTrips()).resolves.toEqual([trip])
    window.localStorage.clear()
  })
})
