import { z } from 'zod'
import {
  acceptsClientVersion,
  importWriteSchema,
  SCHEMA_VERSION_HEADER,
  tripSchema,
  type Trip,
} from '../src/domain/index.ts'
import type { Env } from './env.ts'
import { resolveAccount } from './auth.ts'
import { CorruptRowError, createTripStore, type WriteOutcome } from './tripStore.ts'

/** The same limit as `MAX_BACKUP_BYTES` on the client. */
export const MAX_BODY_BYTES = 20 * 1024 * 1024
/** Per serialized trip, below D1's 2,000,000-byte row limit. */
export const MAX_TRIP_BYTES = 1_000_000

const encoder = new TextEncoder()

function json(status: number, body?: unknown): Response {
  const headers = { 'cache-control': 'no-store' }
  if (body === undefined) return new Response(null, { status, headers })
  return Response.json(body, { status, headers })
}

const notFound = () => json(404, { error: 'not-found' })
const invalid = () => json(400, { error: 'invalid-trip' })
const tooLarge = () => json(413, { error: 'too-large' })
const unsupportedMedia = () => json(415, { error: 'unsupported-media-type' })
const outdatedClient = () => json(426, { error: 'outdated-client' })

/** A write from a client that does not declare a current schema version could drop newer fields. */
function outdated(request: Request): boolean {
  return !acceptsClientVersion(request.headers.get(SCHEMA_VERSION_HEADER))
}

/**
 * Only a JSON body is accepted on writes. A cross-site HTML form can send text/plain or form
 * data without a CORS preflight, but never application/json.
 */
function declaresJson(request: Request): boolean {
  const mediaType = (request.headers.get('content-type') ?? '').split(';')[0]
  return mediaType?.trim().toLowerCase() === 'application/json'
}

const WRITE_METHODS = new Set(['POST', 'PUT', 'DELETE', 'PATCH'])
const ALLOWED_FETCH_SITES = new Set(['same-origin', 'none'])

/** A write sent by a page on another origin, when the browser says so. */
function crossSiteWrite(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site')
  return WRITE_METHODS.has(request.method) && site !== null && !ALLOWED_FETCH_SITES.has(site)
}

function outcome(result: WriteOutcome): Response {
  return result.ok ? json(204) : json(409, { error: 'conflict', reason: result.reason })
}

type Body = { ok: true; text: string } | { ok: false; response: Response }

/** Reads the body as text and refuses anything over the limit, however it is declared. */
async function readBody(request: Request): Promise<Body> {
  const declared = Number(request.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES)
    return { ok: false, response: tooLarge() }
  if (!request.body) return { ok: true, text: '' }
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const result: ReadableStreamReadResult<Uint8Array> = await reader.read()
    if (result.done) break
    const value = result.value
    size += value.byteLength
    if (size > MAX_BODY_BYTES) {
      await reader.cancel()
      return { ok: false, response: tooLarge() }
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return { ok: true, text: new TextDecoder().decode(bytes) }
}

function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch {
    return { ok: false }
  }
}

const expectedSchema = z.string().nullable().optional()
const putBodySchema = z.object({ trip: z.unknown(), expectedUpdatedAt: expectedSchema })
const deleteBodySchema = z.object({ expectedUpdatedAt: expectedSchema })
const importBodySchema = z.object({ writes: z.array(z.unknown()), importId: z.uuid().optional() })

function tripTooLarge(trip: Trip): boolean {
  return encoder.encode(JSON.stringify(trip)).byteLength > MAX_TRIP_BYTES
}

async function route(request: Request, env: Env, accountId: string): Promise<Response> {
  const { pathname } = new URL(request.url)
  const method = request.method
  const store = createTripStore(env.DB, accountId)

  if (pathname === '/api/me') {
    return method === 'GET' ? json(200, { accountId }) : json(405)
  }

  if (pathname === '/api/trips') {
    return method === 'GET' ? json(200, { trips: await store.list() }) : json(405)
  }

  const tripPath = /^\/api\/trips\/([^/]+)$/.exec(pathname)
  if (tripPath) {
    let id: string
    try {
      id = decodeURIComponent(tripPath[1] ?? '')
    } catch {
      return notFound()
    }
    if (method === 'GET') {
      const trip = await store.get(id)
      return trip ? json(200, { trip }) : notFound()
    }
    if (method === 'PUT') {
      if (outdated(request)) return outdatedClient()
      if (!declaresJson(request)) return unsupportedMedia()
      const body = await readBody(request)
      if (!body.ok) return body.response
      const raw = parseJson(body.text)
      const envelope = raw.ok ? putBodySchema.safeParse(raw.value) : undefined
      if (!envelope?.success) return invalid()
      const trip = tripSchema.safeParse(envelope.data.trip)
      if (!trip.success || trip.data.id !== id) return invalid()
      if (tripTooLarge(trip.data)) return tooLarge()
      return outcome(await store.save(trip.data, envelope.data.expectedUpdatedAt))
    }
    if (method === 'DELETE') {
      if (outdated(request)) return outdatedClient()
      const body = await readBody(request)
      if (!body.ok) return body.response
      let expected: string | null | undefined
      if (body.text.trim() !== '') {
        if (!declaresJson(request)) return unsupportedMedia()
        const raw = parseJson(body.text)
        const envelope = raw.ok ? deleteBodySchema.safeParse(raw.value) : undefined
        if (!envelope?.success) return invalid()
        expected = envelope.data.expectedUpdatedAt
      }
      return outcome(await store.remove(id, expected))
    }
    return json(405)
  }

  if (pathname === '/api/import') {
    if (method !== 'POST') return json(405)
    if (outdated(request)) return outdatedClient()
    if (!declaresJson(request)) return unsupportedMedia()
    const body = await readBody(request)
    if (!body.ok) return body.response
    const raw = parseJson(body.text)
    const envelope = raw.ok ? importBodySchema.safeParse(raw.value) : undefined
    if (!envelope?.success) return invalid()
    const writes = z.array(importWriteSchema).safeParse(envelope.data.writes)
    if (!writes.success) return invalid()
    const ids = writes.data.map((write) => write.trip.id)
    if (new Set(ids).size !== ids.length) return invalid()
    if (writes.data.some((write) => tripTooLarge(write.trip))) return tooLarge()
    return outcome(await store.importAll(writes.data, envelope.data.importId))
  }

  return notFound()
}

/** The trips API. The account comes only from the verified Access token. */
export async function handleApi(request: Request, env: Env): Promise<Response> {
  if (crossSiteWrite(request)) return json(403, { error: 'forbidden' })
  const auth = await resolveAccount(request, env)
  if (!auth.ok) return json(auth.status, { error: auth.status === 401 ? 'unauthorized' : 'server' })
  try {
    return await route(request, env, auth.accountId)
  } catch (error) {
    // The message may quote a stored row, so only its kind is logged and nothing is returned.
    console.error('API failure', error instanceof CorruptRowError ? 'corrupt-row' : 'error')
    return json(500, { error: 'server' })
  }
}
