import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createTrip, type Trip } from '../domain'
import { createFakeTripApi } from '../test/fakeTripApi'
import { testDeps } from '../test/fixtures'
import { memoryStore } from '../test/memoryStore'
import { createApiClient } from './apiClient'
import { createHttpTripRepository } from './httpTripRepository'
import { createSyncStatusStore } from './syncStatus'
import { describeTripRepositoryContract } from './tripRepositoryContract'

describeTripRepositoryContract(
  'HTTP adapter',
  () => {
    const api = createFakeTripApi()
    return {
      repository: createHttpTripRepository({
        api: createApiClient(api.fetch),
        store: memoryStore(),
        status: createSyncStatusStore(),
      }),
    }
  },
  { localDocument: false },
)

describe('HTTP adapter', () => {
  const NOW = '2026-11-30T10:42:00.000Z'
  let api: ReturnType<typeof createFakeTripApi>
  let store: ReturnType<typeof memoryStore>
  let status: ReturnType<typeof createSyncStatusStore>
  let lisbon: Trip

  function build() {
    return createHttpTripRepository({
      api: createApiClient(api.fetch),
      store,
      status,
      now: () => new Date(NOW),
    })
  }

  beforeEach(() => {
    api = createFakeTripApi({ accountId: 'acct-a' })
    store = memoryStore()
    status = createSyncStatusStore()
    lisbon = createTrip(
      { destination: 'Lisboa', dates: { start: '2026-03-12', end: '2026-03-16' } },
      testDeps(),
    )
  })

  it('sends every request with redirect manual', async () => {
    const repo = build()
    await repo.listTrips()
    await repo.saveTrip(lisbon)
    await repo.importTrips([
      { trip: { ...lisbon, id: crypto.randomUUID() }, expectedUpdatedAt: null },
    ])
    await repo.deleteTrip(lisbon.id)

    expect(api.requests.length).toBeGreaterThan(3)
    expect(api.requests.every((request) => request.redirect === 'manual')).toBe(true)
  })

  it('sends every write with a body as application/json', async () => {
    const repo = build()
    await repo.saveTrip(lisbon, { expectedUpdatedAt: null })
    await repo.importTrips([
      { trip: { ...lisbon, id: crypto.randomUUID() }, expectedUpdatedAt: null },
    ])
    await repo.deleteTrip(lisbon.id, { expectedUpdatedAt: lisbon.updatedAt })

    const writes = api.requests.filter((request) => request.method !== 'GET')
    expect(writes.map((request) => request.method)).toEqual(['PUT', 'POST', 'DELETE'])
    for (const request of writes) {
      expect(request.headers.get('content-type')).toBe('application/json')
    }
  })

  it('a save answered by an Access redirect rejects session-expired, changes no cache and flags the session', async () => {
    const repo = build()
    await repo.listTrips()
    const before = store.entries.get('travel-planner:cache:acct-a')
    expect(before).toBeDefined()
    api.expireSession(true)

    await expect(repo.saveTrip(lisbon, { expectedUpdatedAt: null })).rejects.toMatchObject({
      code: 'session-expired',
    })

    expect(store.entries.get('travel-planner:cache:acct-a')).toBe(before)
    expect(status.get().sessionExpired).toBe(true)
    api.expireSession(false)
    await expect(build().listTrips()).resolves.toEqual([])
  })

  it('a save without a connection rejects offline and the trip is neither cached nor stored', async () => {
    const repo = build()
    await repo.listTrips()
    const before = store.entries.get('travel-planner:cache:acct-a')
    api.setOffline(true)

    await expect(repo.saveTrip(lisbon)).rejects.toMatchObject({ code: 'offline' })

    expect(store.entries.get('travel-planner:cache:acct-a')).toBe(before)
    api.setOffline(false)
    await expect(repo.listTrips()).resolves.toEqual([])
  })

  it('a save the server refuses with 500 rejects write-failed server', async () => {
    const repo = build()
    await repo.saveTrip(lisbon)
    api.failNext(500)

    await expect(
      repo.saveTrip({ ...lisbon, destination: 'X' }, { expectedUpdatedAt: lisbon.updatedAt }),
    ).rejects.toMatchObject({ code: 'write-failed', reason: 'server' })

    await expect(repo.listTrips()).resolves.toEqual([lisbon])
  })

  it.each([200, 201, 202])(
    'a write answered %i instead of 204 rejects write-failed server and changes no cache',
    async (code) => {
      const repo = build()
      await repo.saveTrip(lisbon)
      await repo.listTrips()
      const before = store.entries.get('travel-planner:cache:acct-a')
      api.failNext(code)

      await expect(
        repo.saveTrip({ ...lisbon, destination: 'X' }, { expectedUpdatedAt: lisbon.updatedAt }),
      ).rejects.toMatchObject({ code: 'write-failed', reason: 'server' })
      api.failNext(code)
      await expect(repo.deleteTrip(lisbon.id)).rejects.toMatchObject({
        code: 'write-failed',
        reason: 'server',
      })
      api.failNext(code)
      await expect(
        repo.importTrips([
          { trip: { ...lisbon, id: crypto.randomUUID() }, expectedUpdatedAt: null },
        ]),
      ).rejects.toMatchObject({ code: 'write-failed', reason: 'server' })

      expect(store.entries.get('travel-planner:cache:acct-a')).toBe(before)
    },
  )

  it('a 409 maps to conflict with its reason', async () => {
    const repo = build()
    await repo.saveTrip(lisbon)

    await expect(
      repo.saveTrip(lisbon, { expectedUpdatedAt: '2000-01-01T00:00:00.000Z' }),
    ).rejects.toMatchObject({ code: 'conflict', reason: 'stale' })
    await expect(
      repo.deleteTrip('00000000-0000-4000-8000-999999999999', {
        expectedUpdatedAt: lisbon.updatedAt,
      }),
    ).rejects.toMatchObject({ code: 'conflict', reason: 'gone' })
  })

  it('a save whose response is lost rejects offline, and the cache keeps the old copy', async () => {
    const repo = build()
    await repo.listTrips()
    api.loseNextResponse()

    await expect(repo.saveTrip(lisbon)).rejects.toMatchObject({ code: 'offline' })

    // The server applied it, but the device cannot know: it only learns on the next read.
    await expect(repo.listTrips()).resolves.toEqual([lisbon])
  })

  it('a confirmed save or delete updates the cache, so offline reads show the new copy', async () => {
    const repo = build()
    await repo.listTrips()
    await repo.saveTrip(lisbon)
    await vi.waitFor(() => {
      expect(store.entries.get('travel-planner:cache:acct-a')).toContain('Lisboa')
    })
    api.setOffline(true)
    await expect(repo.listTrips()).resolves.toEqual([lisbon])

    api.setOffline(false)
    await repo.deleteTrip(lisbon.id)
    await vi.waitFor(() => {
      expect(store.entries.get('travel-planner:cache:acct-a')).not.toContain('Lisboa')
    })
    api.setOffline(true)
    await expect(repo.listTrips()).resolves.toEqual([])
  })

  it('a save after the session moved to another account resolves and leaves the old cache unchanged', async () => {
    const repo = build()
    await repo.listTrips()
    const cacheA = store.entries.get('travel-planner:cache:acct-a')
    api.setAccount('acct-b')

    await expect(repo.saveTrip(lisbon)).resolves.toBeUndefined()
    // The mismatch branch remembers the new account only once the detached refresh has run.
    await vi.waitFor(() => {
      expect(store.entries.get('travel-planner:account')).toBe('acct-b')
    })

    expect(store.entries.get('travel-planner:cache:acct-a')).toBe(cacheA)
    expect(store.entries.get('travel-planner:cache:acct-b')).toBeUndefined()
  })

  it('a confirmed save resolves while the follow-up me() is still pending', async () => {
    const repo = build()
    await repo.listTrips()
    const release = api.holdMe()

    try {
      await expect(repo.saveTrip(lisbon)).resolves.toBeUndefined()
      expect(store.entries.get('travel-planner:cache:acct-a')).not.toContain('Lisboa')
    } finally {
      release()
    }
    await vi.waitFor(() => {
      expect(store.entries.get('travel-planner:cache:acct-a')).toContain('Lisboa')
    })
  })

  it('a list refreshes the cache for the account and offline reads return it read-only with its time', async () => {
    const repo = build()
    await repo.saveTrip(lisbon)
    await repo.listTrips()
    api.setOffline(true)

    await expect(repo.listTrips()).resolves.toEqual([lisbon])
    await expect(repo.getTrip(lisbon.id)).resolves.toEqual(lisbon)
    expect(status.get().cachedAt).toBe(NOW)
    await expect(
      repo.saveTrip({ ...lisbon, destination: 'X' }, { expectedUpdatedAt: lisbon.updatedAt }),
    ).rejects.toMatchObject({ code: 'offline' })
  })

  it('offline with no remembered account or no cache rejects offline', async () => {
    api.setOffline(true)
    await expect(build().listTrips()).rejects.toMatchObject({ code: 'offline' })

    api.setOffline(false)
    const repo = build()
    await repo.accountId()
    api.setOffline(true)
    await expect(repo.listTrips()).rejects.toMatchObject({ code: 'offline' })
    await expect(repo.getTrip(lisbon.id)).rejects.toMatchObject({ code: 'offline' })
  })

  it('a cold start offline uses the remembered account', async () => {
    const first = build()
    await first.saveTrip(lisbon)
    await first.listTrips()
    api.setOffline(true)

    const restarted = build()

    await expect(restarted.listTrips()).resolves.toEqual([lisbon])
    expect(status.get().cachedAt).toBe(NOW)
    await expect(restarted.accountId()).resolves.toBe('acct-a')
  })

  it('an expired session reads the cache and flags it', async () => {
    const repo = build()
    await repo.saveTrip(lisbon)
    await repo.listTrips()
    api.expireSession(true)

    await expect(repo.listTrips()).resolves.toEqual([lisbon])
    expect(status.get()).toEqual({ cachedAt: NOW, sessionExpired: true })
  })

  it('an expired session without a cached copy rejects session-expired and flags the session', async () => {
    api.expireSession(true)

    await expect(build().listTrips()).rejects.toMatchObject({ code: 'session-expired' })
    expect(status.get().sessionExpired).toBe(true)
    await expect(build().getTrip(lisbon.id)).rejects.toMatchObject({ code: 'session-expired' })
    expect(status.get().sessionExpired).toBe(true)
  })

  it('the cache of one account is never shown for another and travel-planner:data is never written', async () => {
    store.setItem('travel-planner:data', '{"legacy":true}')
    const repo = build()
    await repo.saveTrip(lisbon)
    await repo.listTrips()
    const cacheA = store.entries.get('travel-planner:cache:acct-a')

    api.setAccount('acct-b')
    await expect(repo.listTrips()).resolves.toEqual([])
    api.setOffline(true)
    await expect(repo.listTrips()).resolves.toEqual([])

    expect(store.entries.get('travel-planner:cache:acct-a')).toBe(cacheA)
    expect(store.entries.get('travel-planner:data')).toBe('{"legacy":true}')
  })

  it('coming back online clears cachedAt', async () => {
    const repo = build()
    await repo.saveTrip(lisbon)
    await repo.listTrips()
    api.setOffline(true)
    await repo.listTrips()
    expect(status.get().cachedAt).toBe(NOW)

    api.setOffline(false)
    await repo.listTrips()

    expect(status.get()).toEqual({ cachedAt: null, sessionExpired: false })
  })

  it('a server read error rejects unavailable with reason server', async () => {
    const repo = build()
    await repo.accountId()
    api.failNext(500)

    // `failNext` hits the next request, so the list itself fails after /api/me succeeded.
    await expect(repo.getTrip(lisbon.id)).rejects.toMatchObject({ code: 'unavailable' })
    api.failNext(500)
    await expect(repo.listTrips()).rejects.toMatchObject({ code: 'unavailable', reason: 'server' })
  })

  it('a response that fails the schema rejects unavailable server, not corrupt-data', async () => {
    const repo = createHttpTripRepository({
      api: createApiClient(() =>
        Promise.resolve(Response.json({ trips: [{ id: 1 }], accountId: 'acct-a' })),
      ),
      store,
      status,
    })

    await expect(repo.listTrips()).rejects.toMatchObject({
      code: 'unavailable',
      reason: 'server',
    })
  })

  it('a damaged cache rejects corrupt-data offline and can be set aside', async () => {
    const repo = build()
    await repo.listTrips()
    store.setItem('travel-planner:cache:acct-a', '{not json')
    api.setOffline(true)

    await expect(repo.listTrips()).rejects.toMatchObject({ code: 'corrupt-data' })
    await expect(repo.setAsideDamagedData()).resolves.toEqual({ key: expect.any(String) as string })
    await expect(repo.listTrips()).rejects.toMatchObject({ code: 'offline' })
  })

  it('last export time stays on the device', async () => {
    const repo = build()
    await repo.recordExport('2026-11-27T10:00:00.000Z')

    expect(store.entries.get('travel-planner:data:last-export')).toBe('2026-11-27T10:00:00.000Z')
    await expect(repo.lastExportAt()).resolves.toBe('2026-11-27T10:00:00.000Z')
    expect(api.requests).toHaveLength(0)
  })
})
