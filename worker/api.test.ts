import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startApi, type TestApi } from './test/harness.ts'
import { client, freshAccount, VERSION_HEADERS } from './test/requests.ts'
import { lisbon, porto } from './test/trips.ts'

let api: TestApi
let c: ReturnType<typeof client>

beforeAll(async () => {
  api = await startApi()
  c = client(api)
})
afterAll(async () => {
  await api.close()
})

describe('trips API', () => {
  it('GET /api/me returns the token sub', async () => {
    expect(await (await api.fetch('/api/me', { as: 'acct-a' })).json()).toEqual({
      accountId: 'acct-a',
    })
  })

  it('saves, lists and reads a trip', async () => {
    const a = freshAccount('a')
    expect((await c.put(lisbon, { as: a, expectedUpdatedAt: null })).status).toBe(204)
    expect(await (await api.fetch('/api/trips', { as: a })).json()).toEqual({ trips: [lisbon] })
    expect(await (await api.fetch(`/api/trips/${lisbon.id}`, { as: a })).json()).toEqual({
      trip: lisbon,
    })
    expect((await api.fetch(`/api/trips/${porto.id}`, { as: a })).status).toBe(404)
  })

  it('an unguarded save replaces the stored trip', async () => {
    const a = freshAccount('a')
    await c.put(lisbon, { as: a })
    const edited = { ...lisbon, destination: 'Lisboa 2', updatedAt: '2026-05-03T10:00:00.000Z' }
    expect((await c.put(edited, { as: a })).status).toBe(204)
    expect(await c.list(a)).toEqual([edited])
  })

  it('a guarded save with the stored version succeeds', async () => {
    const a = freshAccount('a')
    await c.put(lisbon, { as: a })
    const edited = { ...lisbon, destination: 'Lisboa 2', updatedAt: '2026-05-03T10:00:00.000Z' }
    expect((await c.put(edited, { as: a, expectedUpdatedAt: lisbon.updatedAt })).status).toBe(204)
    expect(await c.list(a)).toEqual([edited])
  })

  it('a guarded save against another version answers 409 stale and keeps the stored trip', async () => {
    const a = freshAccount('a')
    await c.put(lisbon, { as: a })
    const res = await c.put(
      { ...lisbon, destination: 'Otro' },
      { as: a, expectedUpdatedAt: '2000-01-01T00:00:00.000Z' },
    )
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'conflict', reason: 'stale' })
    expect(await (await api.fetch(`/api/trips/${lisbon.id}`, { as: a })).json()).toEqual({
      trip: lisbon,
    })
  })

  it('a guarded save of a deleted trip answers 409 gone', async () => {
    const a = freshAccount('a')
    const res = await c.put(lisbon, { as: a, expectedUpdatedAt: lisbon.updatedAt })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'conflict', reason: 'gone' })
  })

  it('a create of an existing id answers 409 exists', async () => {
    const a = freshAccount('a')
    await c.put(lisbon, { as: a })
    const res = await c.put({ ...lisbon, destination: 'Otro' }, { as: a, expectedUpdatedAt: null })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'conflict', reason: 'exists' })
    expect(await c.list(a)).toEqual([lisbon])
  })

  it('a guarded delete answers 409 stale with another version and 204 with the stored one', async () => {
    const a = freshAccount('a')
    await c.put(lisbon, { as: a })
    const stale = await c.del(lisbon.id, { as: a, expectedUpdatedAt: '2000-01-01T00:00:00.000Z' })
    expect(stale.status).toBe(409)
    expect(await stale.json()).toEqual({ error: 'conflict', reason: 'stale' })
    expect((await c.del(lisbon.id, { as: a, expectedUpdatedAt: lisbon.updatedAt })).status).toBe(
      204,
    )
    expect(await c.list(a)).toEqual([])
    const gone = await c.del(lisbon.id, { as: a, expectedUpdatedAt: lisbon.updatedAt })
    expect(await gone.json()).toEqual({ error: 'conflict', reason: 'gone' })
  })

  it('rejects an invalid trip with 400 and writes nothing', async () => {
    const a = freshAccount('a')
    const res = await c.put({ ...lisbon, destination: '' }, { as: a })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid-trip' })
    expect(await c.list(a)).toEqual([])
  })

  it('rejects a body whose trip id differs from the path with 400', async () => {
    const a = freshAccount('a')
    const res = await api.fetch(`/api/trips/${porto.id}`, {
      method: 'PUT',
      as: a,
      headers: { ...VERSION_HEADERS, 'content-type': 'application/json' },
      body: JSON.stringify({ trip: lisbon }),
    })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid-trip' })
    expect(await c.list(a)).toEqual([])
  })

  it('rejects a body over 20 MiB with 413', async () => {
    const a = freshAccount('a')
    const res = await api.fetch(`/api/trips/${lisbon.id}`, {
      method: 'PUT',
      as: a,
      headers: { ...VERSION_HEADERS, 'content-type': 'application/json' },
      body: 'x'.repeat(20 * 1024 * 1024 + 1),
    })
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'too-large' })
  })

  it('rejects a trip over 1,000,000 bytes with 413', async () => {
    const a = freshAccount('a')
    const big = {
      ...lisbon,
      notes: [
        {
          id: '33333333-3333-4333-8333-333333333333',
          text: 'x'.repeat(1_000_000),
          createdAt: lisbon.createdAt,
        },
      ],
    }
    const res = await c.put(big, { as: a })
    expect(res.status).toBe(413)
    expect(await c.list(a)).toEqual([])
  })

  it('an import with a stale second guard stores nothing', async () => {
    const a = freshAccount('a')
    await c.put(lisbon, { as: a })
    const res = await c.post(
      '/api/import',
      {
        writes: [
          { trip: porto, expectedUpdatedAt: null },
          {
            // A new version: with lisbon's own updatedAt the write would count as already applied.
            trip: { ...lisbon, destination: 'Otro', updatedAt: '2026-06-01T00:00:00.000Z' },
            expectedUpdatedAt: '2000-01-01T00:00:00.000Z',
          },
        ],
      },
      a,
    )
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'conflict', reason: 'stale' })
    expect(await c.list(a)).toEqual([lisbon])
  })

  it('a failing guard inside a D1 batch rolls back the writes before it', async () => {
    const a = freshAccount('a')
    const insert = api.db
      .prepare('INSERT INTO trips (account_id, id, updated_at, data) VALUES (?, ?, ?, ?)')
      .bind(a, porto.id, porto.updatedAt, JSON.stringify(porto))
    const guard = api.db.prepare("SELECT CASE WHEN 0 THEN 1 ELSE json('guard-failed') END")
    await expect(api.db.batch([insert, guard])).rejects.toThrow()
    expect(await c.list(a)).toEqual([])
  })

  it('an import repeated after a lost response succeeds and stores each trip once', async () => {
    const a = freshAccount('a')
    const body = { writes: [{ trip: porto, expectedUpdatedAt: null }] }
    expect((await c.post('/api/import', body, a)).status).toBe(204)
    expect((await c.post('/api/import', body, a)).status).toBe(204)
    expect(await c.list(a)).toEqual([porto])
  })

  it('a second replacement of the same version with the same stamp answers 409 stale', async () => {
    const a = freshAccount('a')
    await c.put(lisbon, { as: a })
    const stamp = '2026-06-01T00:00:00.000Z'
    const first = { ...lisbon, destination: 'Primera', updatedAt: stamp }
    const second = { ...lisbon, destination: 'Segunda', updatedAt: stamp }
    const write = (trip: typeof lisbon) => ({
      writes: [{ trip, expectedUpdatedAt: lisbon.updatedAt }],
    })
    expect((await c.post('/api/import', write(first), a)).status).toBe(204)
    const res = await c.post('/api/import', write(second), a)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'conflict', reason: 'stale' })
    expect(await c.list(a)).toEqual([first])
  })

  it('an import repeated with its importId answers 204 without writing, even after an edit', async () => {
    const a = freshAccount('a')
    const importId = crypto.randomUUID()
    const body = { importId, writes: [{ trip: porto, expectedUpdatedAt: null }] }
    expect((await c.post('/api/import', body, a)).status).toBe(204)
    const edited = {
      ...porto,
      destination: 'Oporto editado',
      updatedAt: '2026-07-01T00:00:00.000Z',
    }
    expect((await c.put(edited, { as: a, expectedUpdatedAt: porto.updatedAt })).status).toBe(204)
    expect((await c.post('/api/import', body, a)).status).toBe(204)
    expect(await c.list(a)).toEqual([edited])
  })

  it("another account's import receipt does not count", async () => {
    const a = freshAccount('a')
    const b = freshAccount('b')
    const importId = crypto.randomUUID()
    const body = { importId, writes: [{ trip: porto, expectedUpdatedAt: null }] }
    expect((await c.post('/api/import', body, a)).status).toBe(204)
    expect((await c.post('/api/import', body, b)).status).toBe(204)
    expect(await c.list(b)).toEqual([porto])
  })

  it('an import with an importId that is not a uuid answers 400', async () => {
    const a = freshAccount('a')
    const res = await c.post(
      '/api/import',
      { importId: 'not-a-uuid', writes: [{ trip: porto, expectedUpdatedAt: null }] },
      a,
    )
    expect(res.status).toBe(400)
    expect(await c.list(a)).toEqual([])
  })

  it('an import replaces a trip at its expected version', async () => {
    const a = freshAccount('a')
    await c.put(lisbon, { as: a })
    const replaced = { ...lisbon, destination: 'Nueva', updatedAt: '2026-06-01T00:00:00.000Z' }
    const res = await c.post(
      '/api/import',
      {
        writes: [
          { trip: replaced, expectedUpdatedAt: lisbon.updatedAt },
          { trip: porto, expectedUpdatedAt: null },
        ],
      },
      a,
    )
    expect(res.status).toBe(204)
    expect(await c.list(a)).toEqual([porto, replaced].sort((x, y) => x.id.localeCompare(y.id)))
  })

  it('an import creating an existing id answers 409 exists', async () => {
    const a = freshAccount('a')
    await c.put(lisbon, { as: a })
    const res = await c.post(
      '/api/import',
      {
        writes: [
          {
            trip: { ...lisbon, destination: 'Otro', updatedAt: '2026-06-01T00:00:00.000Z' },
            expectedUpdatedAt: null,
          },
        ],
      },
      a,
    )
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'conflict', reason: 'exists' })
  })

  it('an import with a repeated trip id answers 400', async () => {
    const a = freshAccount('a')
    const res = await c.post(
      '/api/import',
      {
        writes: [
          { trip: porto, expectedUpdatedAt: null },
          { trip: porto, expectedUpdatedAt: null },
        ],
      },
      a,
    )
    expect(res.status).toBe(400)
    expect(await c.list(a)).toEqual([])
  })

  it('a stored row that fails the schema answers 500 without data', async () => {
    const a = freshAccount('a')
    await c.put(lisbon, { as: a })
    await api.db.prepare('UPDATE trips SET data = ? WHERE account_id = ?').bind('{"x":1}', a).run()
    const res = await api.fetch('/api/trips', { as: a })
    expect(res.status).toBe(500)
    expect(await res.text()).not.toContain('trips')
  })

  it('answers 500 when the Access configuration is missing', async () => {
    const bare = await startApi({})
    try {
      expect((await bare.fetch('/api/me', { as: 'x' })).status).toBe(500)
    } finally {
      await bare.close()
    }
  })

  it('unknown /api paths answer 404 and wrong methods 405', async () => {
    const a = freshAccount('a')
    const unknown = await api.fetch('/api/nope', { as: a })
    expect(unknown.status).toBe(404)
    expect(await unknown.json()).toEqual({ error: 'not-found' })
    expect((await api.fetch('/api/me', { as: a, method: 'POST' })).status).toBe(405)
    expect((await api.fetch('/api/trips', { as: a, method: 'DELETE' })).status).toBe(405)
    expect((await api.fetch(`/api/trips/${lisbon.id}`, { as: a, method: 'POST' })).status).toBe(405)
    expect((await api.fetch('/api/import', { as: a })).status).toBe(405)
  })

  it('refuses a write whose body is not declared as JSON with 415 and writes nothing', async () => {
    const a = freshAccount('a')
    const writes = [
      ['PUT', `/api/trips/${lisbon.id}`, JSON.stringify({ trip: lisbon })],
      [
        'POST',
        '/api/import',
        JSON.stringify({ writes: [{ trip: porto, expectedUpdatedAt: null }] }),
      ],
      ['DELETE', `/api/trips/${lisbon.id}`, JSON.stringify({ expectedUpdatedAt: null })],
    ] as const
    for (const [method, path, body] of writes) {
      for (const contentType of ['text/plain', 'application/x-www-form-urlencoded', undefined]) {
        const headers: Record<string, string> = {
          ...VERSION_HEADERS,
          ...(contentType ? { 'content-type': contentType } : {}),
        }
        // A string body defaults to text/plain, which is what a cross-site form can send.
        const res = await api.fetch(path, { method, as: a, headers, body })
        expect(res.status).toBe(415)
        expect(res.headers.get('cache-control')).toBe('no-store')
      }
    }
    expect(await c.list(a)).toEqual([])
  })

  it('accepts JSON with a charset parameter', async () => {
    const a = freshAccount('a')
    const res = await api.fetch(`/api/trips/${lisbon.id}`, {
      method: 'PUT',
      as: a,
      headers: { ...VERSION_HEADERS, 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ trip: lisbon }),
    })
    expect(res.status).toBe(204)
  })

  it('a delete without a body needs no content type', async () => {
    const a = freshAccount('a')
    await c.put(lisbon, { as: a })
    expect(
      (
        await api.fetch(`/api/trips/${lisbon.id}`, {
          method: 'DELETE',
          as: a,
          headers: VERSION_HEADERS,
        })
      ).status,
    ).toBe(204)
  })

  it('refuses a cross-site write with 403 and writes nothing', async () => {
    const a = freshAccount('a')
    for (const site of ['cross-site', 'same-site']) {
      const res = await api.fetch(`/api/trips/${lisbon.id}`, {
        method: 'PUT',
        as: a,
        headers: {
          ...VERSION_HEADERS,
          'content-type': 'application/json',
          'sec-fetch-site': site,
        },
        body: JSON.stringify({ trip: lisbon }),
      })
      expect(res.status).toBe(403)
      expect(res.headers.get('cache-control')).toBe('no-store')
    }
    expect(await c.list(a)).toEqual([])
    for (const site of ['same-origin', 'none']) {
      const res = await api.fetch(`/api/trips/${lisbon.id}`, {
        method: 'PUT',
        as: a,
        headers: {
          ...VERSION_HEADERS,
          'content-type': 'application/json',
          'sec-fetch-site': site,
        },
        body: JSON.stringify({ trip: lisbon }),
      })
      expect(res.status).toBe(204)
    }
  })

  it('every API response is no-store', async () => {
    const a = freshAccount('a')
    const responses = [
      await api.fetch('/api/me', { as: a }),
      await api.fetch('/api/trips', { as: a }),
      await api.fetch(`/api/trips/${lisbon.id}`, { as: a }),
      await c.put(lisbon, { as: a }),
      await api.fetch('/api/nope', { as: a }),
      await api.fetch('/api/me'),
    ]
    for (const res of responses) expect(res.headers.get('cache-control')).toBe('no-store')
  })
})

describe('schema version on writes', () => {
  const putRaw = (as: string, headers: Record<string, string>) =>
    api.fetch(`/api/trips/${lisbon.id}`, {
      method: 'PUT',
      as,
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ trip: lisbon }),
    })
  const deleteRaw = (as: string, headers: Record<string, string>) =>
    api.fetch(`/api/trips/${lisbon.id}`, { method: 'DELETE', as, headers })
  const importRaw = (as: string, headers: Record<string, string>) =>
    api.fetch('/api/import', {
      method: 'POST',
      as,
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ writes: [{ trip: porto, expectedUpdatedAt: null }] }),
    })

  it('refuses a PUT, DELETE or import without the version with 426 and writes nothing', async () => {
    const a = freshAccount('a')
    await c.put(lisbon, { as: a })
    const before = await c.list(a)
    for (const res of [await putRaw(a, {}), await deleteRaw(a, {}), await importRaw(a, {})]) {
      expect(res.status).toBe(426)
      expect(await res.json()).toEqual({ error: 'outdated-client' })
      expect(res.headers.get('cache-control')).toBe('no-store')
    }
    expect(await c.list(a)).toEqual(before)
  })

  it('refuses an older or malformed version', async () => {
    const a = freshAccount('a')
    for (const version of ['2', 'abc', '0', '', '3.5']) {
      const headers = { 'x-schema-version': version }
      for (const res of [await putRaw(a, headers), await deleteRaw(a, headers)]) {
        expect(res.status).toBe(426)
      }
    }
    expect(await c.list(a)).toEqual([])
  })

  it('accepts the current and a newer version', async () => {
    const a = freshAccount('a')
    for (const version of ['3', '4']) {
      expect((await putRaw(a, { 'x-schema-version': version })).status).toBe(204)
    }
    expect((await importRaw(a, { 'x-schema-version': '4' })).status).toBe(204)
  })

  it('refuses an import from an older version', async () => {
    const a = freshAccount('a')
    expect((await importRaw(a, { 'x-schema-version': '2' })).status).toBe(426)
    expect(await c.list(a)).toEqual([])
  })

  it('reads need no version', async () => {
    const a = freshAccount('a')
    await c.put(lisbon, { as: a })
    expect((await api.fetch('/api/trips', { as: a })).status).toBe(200)
    expect((await api.fetch(`/api/trips/${lisbon.id}`, { as: a })).status).toBe(200)
  })

  it('auth and method checks come first', async () => {
    const a = freshAccount('a')
    const anonymous = await api.fetch(`/api/trips/${lisbon.id}`, { method: 'PUT' })
    expect(anonymous.status).toBe(401)
    expect((await api.fetch('/api/me', { as: a, method: 'POST' })).status).toBe(405)
    expect((await api.fetch('/api/import', { as: a })).status).toBe(405)
    const noToken = (path: string, init: RequestInit) => api.fetch(path, init)
    const del = await noToken(`/api/trips/${lisbon.id}`, { method: 'DELETE' })
    expect(del.status).toBe(401)
    const imp = await noToken('/api/import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
    expect(imp.status).toBe(401)
  })

  it('the cross-site check comes before the version check', async () => {
    const a = freshAccount('a')
    const res = await putRaw(a, { 'sec-fetch-site': 'cross-site' })
    expect(res.status).toBe(403)
  })

  it('the version check comes before the content type and body checks', async () => {
    const a = freshAccount('a')
    const text = await api.fetch(`/api/trips/${lisbon.id}`, {
      method: 'PUT',
      as: a,
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify({ trip: lisbon }),
    })
    expect(text.status).toBe(426)
    const big = await api.fetch(`/api/trips/${lisbon.id}`, {
      method: 'PUT',
      as: a,
      headers: { 'content-type': 'application/json' },
      body: 'x'.repeat(20 * 1024 * 1024 + 1),
    })
    expect(big.status).toBe(426)
    expect(await c.list(a)).toEqual([])
  })
})
