import { z } from 'zod'
import {
  importWriteSchema,
  SCHEMA_VERSION,
  SCHEMA_VERSION_HEADER,
  tripSchema,
  type Id,
  type ImportWrite,
  type Trip,
} from '../domain'
import { RepositoryError } from './TripRepository'

export interface ApiClient {
  /** The account id of the signed-in person. */
  me(): Promise<string>
  list(): Promise<Trip[]>
  get(id: Id): Promise<Trip | undefined>
  put(trip: Trip, expected?: string | null): Promise<void>
  remove(id: Id, expected?: string | null): Promise<void>
  /** `importId` is the import receipt (`ImportOptions`); left out, the body has none. */
  importAll(writes: readonly ImportWrite[], importId?: string): Promise<void>
}

const TIMEOUT_MS = 20_000

const meSchema = z.object({ accountId: z.string().min(1) })
const listSchema = z.object({ trips: z.array(tripSchema) })
const tripBodySchema = z.object({ trip: tripSchema })
const conflictSchema = z.object({ reason: z.enum(['stale', 'gone', 'exists']) })

type Kind = 'read' | 'write'

function serverFailure(kind: Kind, message: string, cause?: unknown): RepositoryError {
  const options = cause === undefined ? {} : { cause }
  return kind === 'read'
    ? new RepositoryError('unavailable', message, { ...options, reason: 'server' })
    : new RepositoryError('write-failed', message, { ...options, reason: 'server' })
}

async function readJson(response: Response, kind: Kind): Promise<unknown> {
  try {
    return await response.json()
  } catch (cause) {
    throw serverFailure(kind, 'The server answered with an unreadable body', cause)
  }
}

function parse<T>(schema: z.ZodType<T>, value: unknown, kind: Kind): T {
  const result = schema.safeParse(value)
  if (!result.success) throw serverFailure(kind, 'The server answered with unexpected data')
  return result.data
}

/** Maps a non-2xx answer to the error the repository contract names. */
async function failure(response: Response, kind: Kind): Promise<RepositoryError> {
  if (response.type === 'opaqueredirect' || response.status === 401) {
    return new RepositoryError('session-expired', 'The sign-in session ended')
  }
  if (response.status === 409) {
    const body = conflictSchema.safeParse(await readJson(response, kind).catch(() => undefined))
    if (!body.success) return serverFailure(kind, 'The server reported an unreadable conflict')
    return new RepositoryError('conflict', `Stored trip is not as expected: ${body.data.reason}`, {
      reason: body.data.reason,
    })
  }
  if (response.status === 400) return new RepositoryError('invalid-trip', 'The server refused it')
  if (response.status === 426 && kind === 'write') {
    return new RepositoryError('write-failed', 'This app version is older than the server', {
      reason: 'outdated',
    })
  }
  return serverFailure(kind, `The server answered ${String(response.status)}`)
}

/**
 * The typed edge to `/api/*`. Every request uses `redirect: 'manual'`, so an Access redirect to
 * the sign-in page is seen as such instead of being followed to a 200 HTML page.
 */
export function createApiClient(fetchFn: typeof fetch): ApiClient {
  async function send(
    path: string,
    kind: Kind,
    init: { method?: string; body?: unknown } = {},
  ): Promise<Response> {
    const hasBody = init.body !== undefined
    let response: Response
    try {
      response = await fetchFn(path, {
        method: init.method ?? 'GET',
        headers: {
          accept: 'application/json',
          ...(hasBody ? { 'content-type': 'application/json' } : {}),
          ...(kind === 'write' ? { [SCHEMA_VERSION_HEADER]: String(SCHEMA_VERSION) } : {}),
        },
        ...(hasBody ? { body: JSON.stringify(init.body) } : {}),
        redirect: 'manual',
        credentials: 'same-origin',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch (cause) {
      // A timed-out write may or may not have been applied, so it is a failure, not "offline".
      if (kind === 'write' && cause instanceof DOMException && cause.name === 'TimeoutError') {
        throw serverFailure(kind, 'The server did not answer in time', cause)
      }
      throw new RepositoryError('offline', 'The server cannot be reached', { cause })
    }
    if (response.type === 'opaqueredirect') {
      throw new RepositoryError('session-expired', 'The sign-in session ended')
    }
    return response
  }

  const tripPath = (id: Id) => `/api/trips/${encodeURIComponent(id)}`

  /** Only 204 means the Worker saved it; any other 2xx came from something else, such as a proxy. */
  async function expectNoContent(response: Response): Promise<void> {
    if (response.status === 204) return
    if (!response.ok) throw await failure(response, 'write')
    throw serverFailure('write', `The server answered ${String(response.status)} instead of 204`)
  }

  return {
    async me() {
      const response = await send('/api/me', 'read')
      if (!response.ok) throw await failure(response, 'read')
      return parse(meSchema, await readJson(response, 'read'), 'read').accountId
    },

    async list() {
      const response = await send('/api/trips', 'read')
      if (!response.ok) throw await failure(response, 'read')
      return parse(listSchema, await readJson(response, 'read'), 'read').trips
    },

    async get(id) {
      const response = await send(tripPath(id), 'read')
      if (response.status === 404) return undefined
      if (!response.ok) throw await failure(response, 'read')
      return parse(tripBodySchema, await readJson(response, 'read'), 'read').trip
    },

    async put(trip, expected) {
      await expectNoContent(
        await send(tripPath(trip.id), 'write', {
          method: 'PUT',
          body: { trip, expectedUpdatedAt: expected },
        }),
      )
    },

    async remove(id, expected) {
      await expectNoContent(
        await send(tripPath(id), 'write', {
          method: 'DELETE',
          ...(expected === undefined ? {} : { body: { expectedUpdatedAt: expected } }),
        }),
      )
    },

    async importAll(writes, importId) {
      const checked = z.array(importWriteSchema).safeParse(writes)
      if (!checked.success) throw new RepositoryError('invalid-trip', checked.error.message)
      const body =
        importId === undefined ? { writes: checked.data } : { writes: checked.data, importId }
      await expectNoContent(await send('/api/import', 'write', { method: 'POST', body }))
    },
  }
}
