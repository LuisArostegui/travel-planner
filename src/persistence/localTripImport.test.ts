import { beforeEach, describe, expect, it } from 'vitest'
import { createTrip, localFingerprint, type Trip } from '../domain'
import { createFakeTripApi } from '../test/fakeTripApi'
import { testDeps } from '../test/fixtures'
import { memoryStore } from '../test/memoryStore'
import { DEFAULT_STORAGE_KEY } from './keyValueTripRepository'
import { createLocalTripImport, importPlanKey, importedKey } from './localTripImport'
import { createSyncSession } from './syncSession'
import { serializeStoredData } from './storedData'

const copyName = (name: string) => `${name} (copia)`

describe('local trip import', () => {
  let fakeApi: ReturnType<typeof createFakeTripApi>
  let store: ReturnType<typeof memoryStore>
  let session: ReturnType<typeof createSyncSession>
  let lisbon: Trip
  let porto: Trip

  /** The fake API's one-shot faults hit the first request; these aim them at the import POST. */
  let armed: { kind: 'fail'; status: number } | { kind: 'lose' } | null = null
  const armedFetch: typeof fetch = (input, init) => {
    const method = input instanceof Request ? input.method : (init?.method ?? 'GET')
    if (armed !== null && method === 'POST') {
      if (armed.kind === 'fail') fakeApi.failNext(armed.status)
      else fakeApi.loseNextResponse()
      armed = null
    }
    return fakeApi.fetch(input, init)
  }
  const failNextImport = (status: number) => {
    armed = { kind: 'fail', status }
  }
  const loseNextImport = () => {
    armed = { kind: 'lose' }
  }

  function seedLegacy(trips: Trip[]) {
    store.setItem(DEFAULT_STORAGE_KEY, serializeStoredData({ schemaVersion: 2, trips }))
  }

  beforeEach(() => {
    armed = null
    fakeApi = createFakeTripApi({ accountId: 'acct-a' })
    store = memoryStore()
    const deps = testDeps()
    lisbon = createTrip({ destination: 'Lisboa' }, deps)
    porto = createTrip({ destination: 'Oporto' }, deps)
    seedLegacy([lisbon, porto])
    session = createSyncSession({ fetch: armedFetch, store })
  })

  it('reviews local trips not in the account and imports them on request', async () => {
    expect((await session.localImport.review()).pending).toEqual([lisbon, porto])
    expect(fakeApi.requests.filter((r) => r.method !== 'GET')).toEqual([])
    await expect(session.localImport.run({}, copyName)).resolves.toMatchObject({ status: 'done' })
    expect(await session.repository.listTrips()).toEqual([lisbon, porto])
    expect((await session.localImport.review()).pending).toEqual([])
  })

  it('a retry after a lost response leaves each trip exactly once', async () => {
    loseNextImport()
    await expect(session.localImport.run({}, copyName)).rejects.toMatchObject({ code: 'offline' })
    expect((await session.localImport.review()).retry).toBe(true)
    await expect(session.localImport.run({}, copyName)).resolves.toMatchObject({ status: 'done' })
    expect((await session.repository.listTrips()).map((t) => t.id)).toEqual([lisbon.id, porto.id])
  })

  async function accountWith(trip: Trip) {
    const other = createSyncSession({ fetch: fakeApi.fetch, store: memoryStore() })
    await other.repository.saveTrip(trip)
  }

  it('a retry after a lost response and an edit elsewhere of the copy keeps exactly one copy', async () => {
    await accountWith({ ...lisbon, updatedAt: '2026-05-01T00:00:00.000Z' })
    loseNextImport()
    await expect(session.localImport.run({ [lisbon.id]: 'copy' }, copyName)).rejects.toMatchObject({
      code: 'offline',
    })
    const copy = (await session.repository.listTrips()).find((t) => t.name === 'Lisboa (copia)')
    if (!copy) throw new Error('copy missing')
    await accountWith({
      ...copy,
      destination: 'Lisboa editada',
      updatedAt: '2026-07-01T00:00:00.000Z',
    })
    await expect(session.localImport.run({ [lisbon.id]: 'copy' }, copyName)).resolves.toMatchObject(
      { status: 'done' },
    )
    const trips = await session.repository.listTrips()
    expect(trips.filter((t) => t.name === 'Lisboa (copia)')).toHaveLength(1)
    expect(trips.find((t) => t.id === copy.id)?.destination).toBe('Lisboa editada')
    expect((await session.localImport.review()).pending).toEqual([])
  })

  it('a retry after a failure resends the same plan, copy ids included', async () => {
    await accountWith({ ...lisbon, updatedAt: '2026-05-01T00:00:00.000Z' })
    failNextImport(500)
    await expect(session.localImport.run({}, copyName)).rejects.toThrow()
    await session.localImport.run({}, copyName)
    const bodies = await Promise.all(
      fakeApi.requests
        .filter((r) => r.method === 'POST')
        .map((r) => r.json() as Promise<{ writes: { trip: Trip }[] }>),
    )
    expect(bodies).toHaveLength(2)
    expect(bodies[1]).toEqual(bodies[0])
    const copies = (await session.repository.listTrips()).filter((t) => t.name === 'Lisboa (copia)')
    expect(copies).toHaveLength(1)
    expect(copies[0]?.id).toBe(bodies[0]?.writes[0]?.trip.id)
  })

  it('conflicting ids follow the copy / replace choice', async () => {
    const v2 = { ...lisbon, updatedAt: '2026-05-01T00:00:00.000Z', notes: [] }
    await accountWith(v2)
    await session.localImport.run({ [lisbon.id]: 'replace' }, copyName)
    const stored = await session.repository.getTrip(lisbon.id)
    expect(stored?.destination).toBe('Lisboa')
    expect(Date.parse(stored?.updatedAt ?? '')).toBeGreaterThan(Date.parse(v2.updatedAt))

    // copy choice, on a fresh account
    fakeApi.setAccount('acct-c')
    await accountWith(v2)
    await session.localImport.run({ [lisbon.id]: 'copy' }, copyName)
    const trips = await session.repository.listTrips()
    expect(trips.filter((t) => t.destination === 'Lisboa')).toHaveLength(2)
    expect(trips.map((t) => t.name)).toContain('Lisboa (copia)')
  })

  it('replace is guarded by the account version that was reviewed, not the one at submit time', async () => {
    const v2 = { ...lisbon, updatedAt: '2026-05-01T00:00:00.000Z', notes: [] }
    await accountWith(v2)
    const review = await session.localImport.review()
    const theirs = { ...v2, updatedAt: '2026-06-01T00:00:00.000Z', name: 'Otro dispositivo' }
    await accountWith(theirs)
    const writesBefore = fakeApi.requests.filter((r) => r.method !== 'GET').length
    await expect(
      session.localImport.run({ [lisbon.id]: 'replace' }, copyName, review.existing),
    ).resolves.toMatchObject({ status: 'replan' })
    expect(fakeApi.requests.filter((r) => r.method !== 'GET')).toHaveLength(writesBefore)
    expect(await session.repository.getTrip(lisbon.id)).toMatchObject({ name: 'Otro dispositivo' })
    expect(store.getItem(importPlanKey('acct-a')) ?? '').toBe('')
  })

  it('replace goes through when the account trip is the one that was reviewed', async () => {
    const v2 = { ...lisbon, updatedAt: '2026-05-01T00:00:00.000Z', notes: [] }
    await accountWith(v2)
    const review = await session.localImport.review()
    await expect(
      session.localImport.run({ [lisbon.id]: 'replace' }, copyName, review.existing),
    ).resolves.toMatchObject({ status: 'done' })
    expect((await session.repository.getTrip(lisbon.id))?.destination).toBe('Lisboa')
  })

  it('a retry rejected as stale drops the plan and asks to plan again', async () => {
    await accountWith({ ...lisbon, updatedAt: '2026-05-01T00:00:00.000Z' })
    failNextImport(500)
    await expect(session.localImport.run({ [lisbon.id]: 'replace' }, copyName)).rejects.toThrow()
    const theirs = { ...lisbon, updatedAt: '2026-06-01T00:00:00.000Z', name: 'Otro dispositivo' }
    await accountWith(theirs)
    await expect(session.localImport.run({}, copyName)).resolves.toMatchObject({
      status: 'replan',
    })
    expect((await session.localImport.review()).retry).toBe(false)
    expect((await session.repository.getTrip(lisbon.id))?.name).toBe('Otro dispositivo')
  })

  it('a changed legacy document drops the saved plan', async () => {
    failNextImport(500)
    await expect(session.localImport.run({}, copyName)).rejects.toThrow()
    seedLegacy([lisbon])
    await expect(session.localImport.run({}, copyName)).resolves.toMatchObject({
      status: 'replan',
      review: { retry: false, pending: [lisbon] },
    })
    expect(fakeApi.requests.filter((r) => r.method === 'POST')).toHaveLength(1)
  })

  it('a saved plan for one account is never sent for another', async () => {
    failNextImport(500)
    await expect(session.localImport.run({}, copyName)).rejects.toThrow()
    fakeApi.setAccount('acct-b')
    expect(await session.localImport.review()).toMatchObject({
      retry: false,
      pending: [lisbon, porto],
    })
  })

  it('discards a malformed saved plan and imported record', async () => {
    store.setItem(importPlanKey('acct-a'), '{"fingerprint": 1}')
    store.setItem(importedKey('acct-a'), 'not json')
    expect(await session.localImport.review()).toMatchObject({
      retry: false,
      pending: [lisbon, porto],
    })
    await expect(session.localImport.run({}, copyName)).resolves.toMatchObject({ status: 'done' })
  })

  it('an unreadable legacy document has no pending trips', async () => {
    store.setItem(DEFAULT_STORAGE_KEY, '{broken')
    expect((await session.localImport.review()).pending).toEqual([])
  })

  it('trips imported as a copy or edited later are not offered again', async () => {
    await accountWith({ ...lisbon, updatedAt: '2026-05-01T00:00:00.000Z' })
    await session.localImport.run({}, copyName) // lisbon imported as a copy, porto as is
    const stored = await session.repository.getTrip(porto.id)
    if (!stored) throw new Error('porto missing')
    await session.repository.saveTrip({
      ...stored,
      name: 'Editado',
      updatedAt: '2027-01-01T00:00:00.000Z',
    })
    expect((await session.localImport.review()).pending).toEqual([])
  })

  it('a double click imports each trip once and shares the result', async () => {
    await accountWith({ ...lisbon, updatedAt: '2026-05-01T00:00:00.000Z' })
    const choices = { [lisbon.id]: 'copy' } as const
    const results = await Promise.all([
      session.localImport.run(choices, copyName),
      session.localImport.run(choices, copyName),
    ])
    expect(results.map((r) => r.status)).toEqual(['done', 'done'])
    const trips = await session.repository.listTrips()
    expect(trips.filter((t) => t.name === 'Lisboa (copia)')).toHaveLength(1)
  })

  it('uses a plan another tab saved while the account was loading', async () => {
    await accountWith({ ...lisbon, updatedAt: '2026-05-01T00:00:00.000Z' })
    const copyId = '00000000-0000-4000-8000-0000000000aa'
    const stamp = '2026-04-01T00:00:00.000Z'
    const copy = {
      ...lisbon,
      id: copyId,
      name: 'Lisboa (copia)',
      createdAt: stamp,
      updatedAt: stamp,
    }
    const plan = {
      importId: '00000000-0000-4000-8000-0000000000bb',
      fingerprint: localFingerprint([lisbon, porto]),
      writes: [
        { trip: copy, expectedUpdatedAt: null },
        { trip: porto, expectedUpdatedAt: null },
      ],
      sources: [lisbon, porto].map(({ id, updatedAt }) => ({ id, updatedAt })),
    }
    const inner = session.repository
    const racing = createLocalTripImport({
      store,
      accountId: () => Promise.resolve('acct-a'),
      repository: {
        ...inner,
        async listTrips() {
          const trips = await inner.listTrips()
          store.setItem(importPlanKey('acct-a'), JSON.stringify(plan))
          return trips
        },
      },
    })
    await expect(racing.run({ [lisbon.id]: 'copy' }, copyName)).resolves.toMatchObject({
      status: 'done',
    })
    const copies = (await inner.listTrips()).filter((t) => t.name === 'Lisboa (copia)')
    expect(copies.map((t) => t.id)).toEqual([copyId])
  })

  it('never writes travel-planner:data', async () => {
    const before = store.entries.get(DEFAULT_STORAGE_KEY)
    failNextImport(500)
    await expect(session.localImport.run({}, copyName)).rejects.toThrow()
    await session.localImport.run({}, copyName)
    expect(store.entries.get(DEFAULT_STORAGE_KEY)).toBe(before)
  })
})
