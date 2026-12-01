import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startApi, type TestApi } from './test/harness.ts'
import { client, freshAccount } from './test/requests.ts'
import { lisbon } from './test/trips.ts'

let api: TestApi
let c: ReturnType<typeof client>

beforeAll(async () => {
  api = await startApi()
  c = client(api)
})
afterAll(async () => {
  await api.close()
})

describe('account isolation', () => {
  it('requests without a valid token get 401 and no data', async () => {
    await c.put(lisbon, { as: freshAccount('a') })
    for (const [method, path] of [
      ['GET', '/api/trips'],
      ['GET', `/api/trips/${lisbon.id}`],
      ['PUT', `/api/trips/${lisbon.id}`],
      ['DELETE', `/api/trips/${lisbon.id}`],
      ['POST', '/api/import'],
      ['GET', '/api/me'],
    ] as const) {
      const res = await api.fetch(path, { method })
      expect(res.status).toBe(401)
      expect(await res.text()).not.toContain('Lisboa')
    }
  })

  it('account B cannot list, read, save over, delete or import over account A trips', async () => {
    const a = freshAccount('a')
    const b = freshAccount('b')
    await c.put(lisbon, { as: a })
    expect(await c.list(b)).toEqual([])
    expect((await api.fetch(`/api/trips/${lisbon.id}`, { as: b })).status).toBe(404)
    expect(
      await (
        await c.put({ ...lisbon, destination: 'B' }, { as: b, expectedUpdatedAt: lisbon.updatedAt })
      ).json(),
    ).toEqual({ error: 'conflict', reason: 'gone' })
    expect((await c.del(lisbon.id, { as: b, expectedUpdatedAt: lisbon.updatedAt })).status).toBe(
      409,
    )
    expect((await c.del(lisbon.id, { as: b })).status).toBe(204)
    expect(
      (
        await c.post(
          '/api/import',
          {
            writes: [
              { trip: { ...lisbon, destination: 'B' }, expectedUpdatedAt: lisbon.updatedAt },
            ],
          },
          b,
        )
      ).status,
    ).toBe(409)
    expect(
      (await c.put({ ...lisbon, destination: 'B' }, { as: b, expectedUpdatedAt: null })).status,
    ).toBe(204)
    expect(await c.list(a)).toEqual([lisbon])
  })

  it('a token for account A with a cookie for another dev account still resolves to A', async () => {
    const a = freshAccount('a')
    const res = await api.fetch('/api/me', { as: a, headers: { cookie: 'tp-dev-account=other' } })
    expect(await res.json()).toEqual({ accountId: a })
  })
})
