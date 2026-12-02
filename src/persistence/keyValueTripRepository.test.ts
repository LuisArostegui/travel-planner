import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTrip } from '../domain'
import { testDeps, withoutChecklist } from '../test/fixtures'
import { memoryStore } from '../test/memoryStore'
import {
  createKeyValueTripRepository,
  DEFAULT_STORAGE_KEY,
  damagedDataKey,
  lastExportKey,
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
    expect(stored).toEqual({ schemaVersion: 3, trips: [trip] })
  })

  it('keeps the stored data untouched when it is corrupt', async () => {
    const corrupt = '{"schemaVersion":1,"trips":"nope"}'
    const store = memoryStore({ [DEFAULT_STORAGE_KEY]: corrupt })

    await expect(createKeyValueTripRepository(store).saveTrip(trip)).rejects.toThrow()
    expect(store.entries.get(DEFAULT_STORAGE_KEY)).toBe(corrupt)
  })

  it('reads a version 1 document without touching its bytes, and writes version 3 on save', async () => {
    const v1 = JSON.stringify({ schemaVersion: 1, trips: [withoutChecklist(trip)] })
    const store = memoryStore({ [DEFAULT_STORAGE_KEY]: v1 })
    const repository = createKeyValueTripRepository(store)

    expect(await repository.listTrips()).toEqual([{ ...trip, checklist: [] }])
    expect(store.entries.get(DEFAULT_STORAGE_KEY)).toBe(v1)

    await repository.saveTrip({ ...trip, checklist: [] })
    const stored: unknown = JSON.parse(store.entries.get(DEFAULT_STORAGE_KEY) ?? 'null')
    expect(stored).toMatchObject({ schemaVersion: 3 })
  })

  it('reads a version 2 document without touching its bytes, and writes version 3 on save', async () => {
    const v2 = JSON.stringify({ schemaVersion: 2, trips: [trip] })
    const store = memoryStore({ [DEFAULT_STORAGE_KEY]: v2 })
    const repository = createKeyValueTripRepository(store)

    expect(await repository.listTrips()).toEqual([trip])
    expect(store.entries.get(DEFAULT_STORAGE_KEY)).toBe(v2)

    await repository.saveTrip(trip)
    const stored: unknown = JSON.parse(store.entries.get(DEFAULT_STORAGE_KEY) ?? 'null')
    expect(stored).toMatchObject({ schemaVersion: 3 })
  })

  it('reports data from a newer version separately from corruption', async () => {
    const store = memoryStore({ [DEFAULT_STORAGE_KEY]: '{"schemaVersion":4,"trips":[]}' })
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
      }
      await expect(createKeyValueTripRepository(store).saveTrip(trip)).rejects.toMatchObject({
        code: 'write-failed',
        reason,
      })
    }
  })

  it('a quota error on import rejects write-failed quota and keeps the stored text', async () => {
    const store = memoryStore()
    await createKeyValueTripRepository(store).saveTrip(trip)
    const before = store.entries.get(DEFAULT_STORAGE_KEY)
    const full: KeyValueStore = {
      getItem: (k) => store.getItem(k),
      setItem: () => {
        throw new DOMException('Full', 'QuotaExceededError')
      },
    }
    const replaced = {
      ...trip,
      destination: 'Lisboa centro',
      updatedAt: '2026-03-05T00:00:00.000Z',
    }

    await expect(
      createKeyValueTripRepository(full).importTrips([
        { trip: replaced, expectedUpdatedAt: trip.updatedAt },
      ]),
    ).rejects.toMatchObject({ code: 'write-failed', reason: 'quota' })
    expect(store.entries.get(DEFAULT_STORAGE_KEY)).toBe(before)
  })

  it('reads a garbage last-export value as none and ignores a refused record', async () => {
    const store = memoryStore({ [lastExportKey(DEFAULT_STORAGE_KEY)]: 'garbage' })
    await expect(createKeyValueTripRepository(store).lastExportAt()).resolves.toBeNull()

    const blocked: KeyValueStore = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('Full', 'QuotaExceededError')
      },
    }
    await expect(
      createKeyValueTripRepository(blocked).recordExport('2026-11-27T10:00:00.000Z'),
    ).resolves.toBeUndefined()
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

    const newer = '{"schemaVersion":4,"trips":[]}'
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

      const result = await createKeyValueTripRepository(store, 'custom:key').setAsideDamagedData()

      expect(result?.key).toMatch(/^custom:key:damaged-2026-11-24T10:00:00\.000Z-[0-9a-f]{8}$/)
      expect(store.entries.get(result?.key ?? '')).toBe(raw)
      expect(store.entries.get('custom:key:set-aside')).toBe(result?.key)
      expect(damagedDataKey('custom:key', new Date('2026-11-24T10:00:00.000Z'))).toMatch(
        /^custom:key:damaged-2026-11-24T10:00:00\.000Z-[0-9a-f]{8}$/,
      )
    })

    it('never sets aside data from a newer version', async () => {
      const store = memoryStore({ [DEFAULT_STORAGE_KEY]: '{"schemaVersion":4,"trips":[]}' })

      await expect(createKeyValueTripRepository(store).setAsideDamagedData()).resolves.toBeNull()
      expect(store.entries.size).toBe(1)
    })

    it('a failed copy keeps the damaged data in place and rejects write-failed with quota', async () => {
      const raw = '{"schemaVersion":1,"trips":[{'
      const base = memoryStore({ [DEFAULT_STORAGE_KEY]: raw })
      const store: KeyValueStore = {
        ...base,
        setItem: () => {
          throw new DOMException('Full', 'QuotaExceededError')
        },
      }

      await expect(createKeyValueTripRepository(store).setAsideDamagedData()).rejects.toMatchObject(
        { code: 'write-failed', reason: 'quota' },
      )
      expect(base.entries.get(DEFAULT_STORAGE_KEY)).toBe(raw)
      expect([...base.entries.keys()]).toEqual([DEFAULT_STORAGE_KEY])
    })

    it('a failed marker write keeps the copy, rejects write-failed and still shows the data as damaged', async () => {
      const raw = '{"schemaVersion":1,"trips":[{'
      const base = memoryStore({ [DEFAULT_STORAGE_KEY]: raw })
      const store: KeyValueStore = {
        ...base,
        setItem: (key, value) => {
          if (key === `${DEFAULT_STORAGE_KEY}:set-aside`) {
            throw new DOMException('Blocked', 'SecurityError')
          }
          base.setItem(key, value)
        },
      }
      const repository = createKeyValueTripRepository(store)

      await expect(repository.setAsideDamagedData()).rejects.toMatchObject({
        code: 'write-failed',
        reason: 'blocked',
      })
      const copies = [...base.entries.keys()].filter((k) =>
        k.startsWith(`${DEFAULT_STORAGE_KEY}:damaged-`),
      )
      expect(copies).toHaveLength(1)
      expect(base.entries.get(copies[0] ?? '')).toBe(raw)
      expect(base.entries.get(DEFAULT_STORAGE_KEY)).toBe(raw)
      await expect(repository.listTrips()).rejects.toMatchObject({ code: 'corrupt-data' })
    })

    it('set-aside never deletes or overwrites the main key', async () => {
      const raw = '{"schemaVersion":1,"trips":[{'
      const store = memoryStore({ [DEFAULT_STORAGE_KEY]: raw })
      const repository = createKeyValueTripRepository(store)

      await repository.setAsideDamagedData()

      expect(store.entries.get(DEFAULT_STORAGE_KEY)).toBe(raw)
      await expect(repository.listTrips()).resolves.toEqual([])
    })

    it('a save from another tab after the set-aside is kept and read', async () => {
      const raw = '{"schemaVersion":1,"trips":[{'
      const store = memoryStore({ [DEFAULT_STORAGE_KEY]: raw })
      const tabA = createKeyValueTripRepository(store)
      const tabB = createKeyValueTripRepository(store)

      const result = await tabA.setAsideDamagedData()
      await tabB.saveTrip(trip)

      await expect(tabA.listTrips()).resolves.toEqual([trip])
      expect(store.entries.get(result?.key ?? '')).toBe(raw)
    })

    it('the first save after a set-aside replaces the damaged text and keeps the copy', async () => {
      const raw = '{"schemaVersion":1,"trips":[{'
      const store = memoryStore({ [DEFAULT_STORAGE_KEY]: raw })
      const repository = createKeyValueTripRepository(store)

      const result = await repository.setAsideDamagedData()
      await repository.saveTrip(trip)

      const stored: unknown = JSON.parse(store.entries.get(DEFAULT_STORAGE_KEY) ?? 'null')
      expect(stored).toEqual({ schemaVersion: 3, trips: [trip] })
      expect(store.entries.get(result?.key ?? '')).toBe(raw)
      await expect(repository.listTrips()).resolves.toEqual([trip])
    })

    it('ignores a marker whose side key is missing', async () => {
      const raw = '{"schemaVersion":1,"trips":[{'
      const store = memoryStore({
        [DEFAULT_STORAGE_KEY]: raw,
        [`${DEFAULT_STORAGE_KEY}:set-aside`]: `${DEFAULT_STORAGE_KEY}:damaged-gone`,
      })

      await expect(createKeyValueTripRepository(store).listTrips()).rejects.toMatchObject({
        code: 'corrupt-data',
      })
    })

    it('reads a valid document without consulting the marker', async () => {
      const base = memoryStore()
      await createKeyValueTripRepository(base).saveTrip(trip)
      const reads: string[] = []
      const store: KeyValueStore = {
        ...base,
        getItem: (k) => {
          reads.push(k)
          return base.getItem(k)
        },
      }

      await expect(createKeyValueTripRepository(store).listTrips()).resolves.toEqual([trip])
      expect(reads).toEqual([DEFAULT_STORAGE_KEY])
    })

    it('newer-version data with a matching marker still rejects unsupported-version', async () => {
      const newer = '{"schemaVersion":4,"trips":[]}'
      const copyKey = `${DEFAULT_STORAGE_KEY}:damaged-x`
      const store = memoryStore({
        [DEFAULT_STORAGE_KEY]: newer,
        [copyKey]: newer,
        [`${DEFAULT_STORAGE_KEY}:set-aside`]: copyKey,
      })

      await expect(createKeyValueTripRepository(store).listTrips()).rejects.toMatchObject({
        code: 'unsupported-version',
      })
    })

    it('ignores a marker that does not point at a damaged-data side key', async () => {
      const raw = '{"schemaVersion":1,"trips":[{'
      const store = memoryStore({
        [DEFAULT_STORAGE_KEY]: raw,
        [`${DEFAULT_STORAGE_KEY}:set-aside`]: DEFAULT_STORAGE_KEY,
      })

      await expect(createKeyValueTripRepository(store).listTrips()).rejects.toMatchObject({
        code: 'corrupt-data',
      })
    })

    it('a second set-aside of the same damaged text makes no new copy and writes nothing', async () => {
      const raw = '{"schemaVersion":1,"trips":[{'
      const base = memoryStore({ [DEFAULT_STORAGE_KEY]: raw })
      const first = await createKeyValueTripRepository(base).setAsideDamagedData()
      const full: KeyValueStore = {
        ...base,
        setItem: () => {
          throw new DOMException('Full', 'QuotaExceededError')
        },
      }

      await expect(createKeyValueTripRepository(full).setAsideDamagedData()).resolves.toEqual({
        key: first?.key,
      })
      expect(base.entries.size).toBe(3)
    })

    it('two set-asides at the same instant keep both copies', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-11-24T10:00:00.000Z'))
      const first = '{"schemaVersion":1,"trips":[{'
      const second = '{"schemaVersion":1,"trips":"nope"}'
      const store = memoryStore({ [DEFAULT_STORAGE_KEY]: first })
      const repository = createKeyValueTripRepository(store)

      const a = await repository.setAsideDamagedData()
      store.setItem(DEFAULT_STORAGE_KEY, second)
      const b = await repository.setAsideDamagedData()

      expect(a?.key).not.toBe(b?.key)
      expect(store.entries.get(a?.key ?? '')).toBe(first)
      expect(store.entries.get(b?.key ?? '')).toBe(second)
    })

    it('an unreadable store cannot be set aside', async () => {
      const store: KeyValueStore = {
        getItem: () => {
          throw new DOMException('Blocked', 'SecurityError')
        },
        setItem: () => undefined,
      }

      await expect(createKeyValueTripRepository(store).setAsideDamagedData()).rejects.toMatchObject(
        { code: 'unavailable' },
      )
    })
  })
})
