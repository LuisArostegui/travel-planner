import { z } from 'zod'
import {
  acceptsClientVersion,
  importWriteSchema,
  SCHEMA_VERSION_HEADER,
  tripSchema,
} from '../domain'
import { createKeyValueTripRepository } from '../persistence/keyValueTripRepository'
import { RepositoryError, type TripRepository } from '../persistence/TripRepository'
import { memoryStore } from './memoryStore'

const putBodySchema = z.object({
  trip: z.unknown(),
  expectedUpdatedAt: z.string().nullable().optional(),
})
const deleteBodySchema = z.object({ expectedUpdatedAt: z.string().nullable().optional() })
const importBodySchema = z.object({ writes: z.array(z.unknown()), importId: z.uuid().optional() })

function json(status: number, body?: unknown): Response {
  const headers = { 'cache-control': 'no-store' }
  return body === undefined
    ? new Response(null, { status, headers })
    : Response.json(body, { status, headers })
}

/** What Cloudflare Access answers to a request without a session when redirects are manual. */
function opaqueRedirect(): Response {
  // Like the browser's: type `opaqueredirect`, status 0, not ok.
  return Object.defineProperties(new Response(null), {
    type: { value: 'opaqueredirect' },
    status: { value: 0 },
    ok: { value: false },
  })
}

/**
 * A fake `fetch` for `/api/*` with the statuses and bodies of the Worker, backed by the same
 * storage rules (`createKeyValueTripRepository`) per account.
 */
export function createFakeTripApi(options: { accountId?: string } = {}) {
  let account = options.accountId ?? 'acct-a'
  let offline = false
  let expired = false
  let nextStatus: number | null = null
  let loseNext = false
  let meGate: Promise<void> | null = null
  const repositories = new Map<string, TripRepository>()
  const requests: Request[] = []

  function repository(): TripRepository {
    let repo = repositories.get(account)
    if (!repo) {
      repo = createKeyValueTripRepository(memoryStore())
      repositories.set(account, repo)
    }
    return repo
  }

  async function bodyOf(request: Request): Promise<{ ok: true; value: unknown } | { ok: false }> {
    const text = await request.text()
    if (text.trim() === '') return { ok: true, value: undefined }
    try {
      return { ok: true, value: JSON.parse(text) as unknown }
    } catch {
      return { ok: false }
    }
  }

  async function applyWrite(action: () => Promise<void>): Promise<Response> {
    try {
      await action()
      return json(204)
    } catch (error) {
      if (error instanceof RepositoryError && error.code === 'conflict') {
        return json(409, { error: 'conflict', reason: error.reason })
      }
      if (error instanceof RepositoryError && error.code === 'invalid-trip') {
        return json(400, { error: 'invalid-trip' })
      }
      return json(500, { error: 'server' })
    }
  }

  /** Like the Worker, a write that does not declare a current schema version is refused. */
  function outdated(request: Request): boolean {
    return !acceptsClientVersion(request.headers.get(SCHEMA_VERSION_HEADER))
  }

  async function route(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url)
    const method = request.method
    const repo = repository()

    if (pathname === '/api/me') {
      if (meGate) await meGate
      return method === 'GET' ? json(200, { accountId: account }) : json(405)
    }
    if (pathname === '/api/trips') {
      return method === 'GET' ? json(200, { trips: await repo.listTrips() }) : json(405)
    }
    const tripPath = /^\/api\/trips\/([^/]+)$/.exec(pathname)
    if (tripPath) {
      const id = decodeURIComponent(tripPath[1] ?? '')
      if (method === 'GET') {
        const trip = await repo.getTrip(id)
        return trip ? json(200, { trip }) : json(404, { error: 'not-found' })
      }
      if (method === 'PUT') {
        if (outdated(request)) return json(426, { error: 'outdated-client' })
        const body = await bodyOf(request)
        const envelope = body.ok ? putBodySchema.safeParse(body.value) : undefined
        if (!envelope?.success) return json(400, { error: 'invalid-trip' })
        const trip = tripSchema.safeParse(envelope.data.trip)
        if (!trip.success || trip.data.id !== id) return json(400, { error: 'invalid-trip' })
        const { expectedUpdatedAt } = envelope.data
        return applyWrite(() =>
          repo.saveTrip(
            trip.data,
            expectedUpdatedAt === undefined ? undefined : { expectedUpdatedAt },
          ),
        )
      }
      if (method === 'DELETE') {
        if (outdated(request)) return json(426, { error: 'outdated-client' })
        const body = await bodyOf(request)
        let expected: string | null | undefined
        if (body.ok && body.value !== undefined) {
          const envelope = deleteBodySchema.safeParse(body.value)
          if (!envelope.success) return json(400, { error: 'invalid-trip' })
          expected = envelope.data.expectedUpdatedAt
        } else if (!body.ok) {
          return json(400, { error: 'invalid-trip' })
        }
        return applyWrite(() =>
          repo.deleteTrip(id, expected === undefined ? undefined : { expectedUpdatedAt: expected }),
        )
      }
      return json(405)
    }
    if (pathname === '/api/import') {
      if (method !== 'POST') return json(405)
      if (outdated(request)) return json(426, { error: 'outdated-client' })
      const body = await bodyOf(request)
      const envelope = body.ok ? importBodySchema.safeParse(body.value) : undefined
      if (!envelope?.success) return json(400, { error: 'invalid-trip' })
      const writes = z.array(importWriteSchema).safeParse(envelope.data.writes)
      if (!writes.success) return json(400, { error: 'invalid-trip' })
      const { importId } = envelope.data
      return applyWrite(() =>
        repo.importTrips(writes.data, importId === undefined ? undefined : { importId }),
      )
    }
    return json(404, { error: 'not-found' })
  }

  const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = new Request(
      input instanceof Request ? input : new URL(String(input), 'http://localhost'),
      init,
    )
    requests.push(request.clone())
    if (offline) throw new TypeError('Failed to fetch')
    if (expired) return opaqueRedirect()
    if (nextStatus !== null) {
      const status = nextStatus
      nextStatus = null
      return json(status, { error: 'server' })
    }
    const response = await route(request)
    if (loseNext) {
      loseNext = false
      throw new TypeError('Failed to fetch')
    }
    return response
  }

  return {
    fetch: fakeFetch,
    requests,
    setAccount(id: string) {
      account = id
    },
    setOffline(on: boolean) {
      offline = on
    },
    expireSession(on: boolean) {
      expired = on
    },
    failNext(status: number) {
      nextStatus = status
    },
    /** Holds every `/api/me` answer until the returned function is called. */
    holdMe(): () => void {
      let release = () => {}
      meGate = new Promise<void>((resolve) => {
        release = resolve
      })
      return () => {
        meGate = null
        release()
      }
    },
    /** Applies the next request, then rejects as a dropped connection would. */
    loseNextResponse() {
      loseNext = true
    },
  }
}
