import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTrip } from '../domain'
import { testDeps } from '../test/fixtures'
import { memoryStore } from '../test/memoryStore'
import {
  createKeyValueTripRepository,
  DEFAULT_STORAGE_KEY,
  damagedDataKey,
  type KeyValueStore,
} from './keyValueTripRepository'
import { describeTripRepositoryContract } from './tripRepositoryContract'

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
      removeItem: () => undefined,
    }
    const full: KeyValueStore = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('Full', 'QuotaExceededError')
      },
      removeItem: () => undefined,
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

  it('a guarded delete expecting no trip is a no-op for a missing id and conflicts for an existing one', async () => {
    const repository = createKeyValueTripRepository(memoryStore())
    await expect(
      repository.deleteTrip(trip.id, { expectedUpdatedAt: null }),
    ).resolves.toBeUndefined()

    await repository.saveTrip(trip)
    await expect(repository.deleteTrip(trip.id, { expectedUpdatedAt: null })).rejects.toMatchObject(
      { code: 'conflict', reason: 'exists' },
    )
    await expect(repository.listTrips()).resolves.toEqual([trip])
  })

  it('classifies quota errors by name or legacy code, and anything else as blocked', async () => {
    const causes: [unknown, string][] = [
      [new DOMException('x', 'QuotaExceededError'), 'quota'],
      [{ name: 'NS_ERROR_DOM_QUOTA_REACHED' }, 'quota'],
      [Object.assign(new Error('x'), { code: 22 }), 'quota'],
      [new DOMException('x', 'SecurityError'), 'blocked'],
      ['nope', 'blocked'],
    ]
    for (const [cause, reason] of causes) {
      const store: KeyValueStore = {
        getItem: () => null,
        setItem: () => {
          throw cause
        },
        removeItem: () => undefined,
      }
      await expect(createKeyValueTripRepository(store).saveTrip(trip)).rejects.toMatchObject({
        code: 'write-failed',
        reason,
      })
    }
  })

  it('a second repository over the same store (another tab) cannot be overwritten by a stale save', async () => {
    const store = memoryStore()
    const tabA = createKeyValueTripRepository(store)
    const tabB = createKeyValueTripRepository(store)
    await tabA.saveTrip(trip)

    await tabB.saveTrip(
      { ...trip, name: 'Otra pestaña', updatedAt: '2026-12-01T10:00:00.000Z' },
      { expectedUpdatedAt: trip.updatedAt },
    )
    await expect(
      tabA.saveTrip({ ...trip, name: 'Pestaña A' }, { expectedUpdatedAt: trip.updatedAt }),
    ).rejects.toMatchObject({ code: 'conflict', reason: 'stale' })

    const stored: unknown = JSON.parse(store.entries.get(DEFAULT_STORAGE_KEY) ?? 'null')
    expect(stored).toMatchObject({ trips: [{ name: 'Otra pestaña' }] })
  })

  it('corrupt or newer data rejects before the version check', async () => {
    const corrupt = '{"schemaVersion":1,"trips":[{'
    const corruptStore = memoryStore({ [DEFAULT_STORAGE_KEY]: corrupt })
    await expect(
      createKeyValueTripRepository(corruptStore).saveTrip(trip, { expectedUpdatedAt: null }),
    ).rejects.toMatchObject({ code: 'corrupt-data' })
    expect(corruptStore.entries.get(DEFAULT_STORAGE_KEY)).toBe(corrupt)

    const newer = '{"schemaVersion":2,"trips":[]}'
    const newerStore = memoryStore({ [DEFAULT_STORAGE_KEY]: newer })
    await expect(
      createKeyValueTripRepository(newerStore).deleteTrip(trip.id, { expectedUpdatedAt: 'x' }),
    ).rejects.toMatchObject({ code: 'unsupported-version' })
    expect(newerStore.entries.get(DEFAULT_STORAGE_KEY)).toBe(newer)
  })

  describe('setting damaged data aside', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it('sets damaged data aside under a key derived from its own key', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-11-24T10:00:00.000Z'))
      const raw = '{"schemaVersion":1,"trips":[{'
      const store = memoryStore({ 'custom:key': raw })

      await expect(
        createKeyValueTripRepository(store, 'custom:key').setAsideDamagedData(),
      ).resolves.toEqual({ key: 'custom:key:damaged-2026-11-24T10:00:00.000Z' })
      expect(store.entries.get('custom:key:damaged-2026-11-24T10:00:00.000Z')).toBe(raw)
      expect(store.entries.has('custom:key')).toBe(false)
      expect(damagedDataKey('custom:key', new Date('2026-11-24T10:00:00.000Z'))).toBe(
        'custom:key:damaged-2026-11-24T10:00:00.000Z',
      )
    })

    it('never sets aside data from a newer version', async () => {
      const store = memoryStore({ [DEFAULT_STORAGE_KEY]: '{"schemaVersion":2,"trips":[]}' })

      await expect(createKeyValueTripRepository(store).setAsideDamagedData()).resolves.toBeNull()
      expect(store.entries.size).toBe(1)
    })

    it('a failed copy keeps the damaged data in place and rejects write-failed with quota', async () => {
      const raw = '{"schemaVersion":1,"trips":[{'
      const base = memoryStore({ [DEFAULT_STORAGE_KEY]: raw })
      const removeItem = vi.fn()
      const store: KeyValueStore = {
        ...base,
        setItem: () => {
          throw new DOMException('Full', 'QuotaExceededError')
        },
        removeItem,
      }

      await expect(createKeyValueTripRepository(store).setAsideDamagedData()).rejects.toMatchObject(
        { code: 'write-failed', reason: 'quota' },
      )
      expect(removeItem).not.toHaveBeenCalled()
      expect(base.entries.get(DEFAULT_STORAGE_KEY)).toBe(raw)
    })

    it('a failed clear after the copy rejects write-failed blocked and keeps both copies', async () => {
      const raw = '{"schemaVersion":1,"trips":[{'
      const base = memoryStore({ [DEFAULT_STORAGE_KEY]: raw })
      const store: KeyValueStore = {
        ...base,
        removeItem: () => {
          throw new DOMException('Blocked', 'SecurityError')
        },
      }

      await expect(createKeyValueTripRepository(store).setAsideDamagedData()).rejects.toMatchObject(
        { code: 'write-failed', reason: 'blocked' },
      )
      const copies = [...base.entries.keys()].filter((k) =>
        k.startsWith(`${DEFAULT_STORAGE_KEY}:damaged-`),
      )
      expect(copies).toHaveLength(1)
      expect(base.entries.get(copies[0] ?? '')).toBe(raw)
      expect(base.entries.get(DEFAULT_STORAGE_KEY)).toBe(raw)
    })

    it('does not clear the main key when another tab wrote between the copy and the removal', async () => {
      const raw = '{"schemaVersion":1,"trips":[{'
      const valid = JSON.stringify({ schemaVersion: 1, trips: [] })
      const base = memoryStore({ [DEFAULT_STORAGE_KEY]: raw })
      const removeItem = vi.fn()
      const store: KeyValueStore = {
        ...base,
        setItem: (key, value) => {
          base.setItem(key, value)
          if (key !== DEFAULT_STORAGE_KEY) base.setItem(DEFAULT_STORAGE_KEY, valid)
        },
        removeItem,
      }

      const result = await createKeyValueTripRepository(store).setAsideDamagedData()

      expect(result).toEqual({ key: expect.stringContaining(`${DEFAULT_STORAGE_KEY}:damaged-`) })
      expect(removeItem).not.toHaveBeenCalled()
      expect(base.entries.get(DEFAULT_STORAGE_KEY)).toBe(valid)
      expect(base.entries.get(result?.key ?? '')).toBe(raw)
    })

    it('an unreadable store cannot be set aside', async () => {
      const store: KeyValueStore = {
        getItem: () => {
          throw new DOMException('Blocked', 'SecurityError')
        },
        setItem: () => undefined,
        removeItem: () => undefined,
      }

      await expect(createKeyValueTripRepository(store).setAsideDamagedData()).rejects.toMatchObject(
        { code: 'unavailable' },
      )
    })
  })
})
