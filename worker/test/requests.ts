import type { Trip } from '../../src/domain/index.ts'
import type { TestApi } from './harness.ts'

const JSON_HEADERS = { 'content-type': 'application/json' }

/** Request helpers shared by the API test files. Bodies are sent as JSON, as the client does. */
export function client(api: TestApi) {
  return {
    put(trip: Trip, options: { as: string; expectedUpdatedAt?: string | null }) {
      const body: Record<string, unknown> = { trip }
      if (options.expectedUpdatedAt !== undefined)
        body.expectedUpdatedAt = options.expectedUpdatedAt
      return api.fetch(`/api/trips/${trip.id}`, {
        method: 'PUT',
        as: options.as,
        headers: JSON_HEADERS,
        body: JSON.stringify(body),
      })
    },
    del(id: string, options: { as: string; expectedUpdatedAt?: string | null }) {
      return api.fetch(`/api/trips/${id}`, {
        method: 'DELETE',
        as: options.as,
        ...(options.expectedUpdatedAt !== undefined
          ? {
              headers: JSON_HEADERS,
              body: JSON.stringify({ expectedUpdatedAt: options.expectedUpdatedAt }),
            }
          : {}),
      })
    },
    post(path: string, body: unknown, as: string) {
      return api.fetch(path, {
        method: 'POST',
        as,
        headers: JSON_HEADERS,
        body: JSON.stringify(body),
      })
    },
    async list(as: string): Promise<Trip[]> {
      const response = await api.fetch('/api/trips', { as })
      return (await response.json<{ trips: Trip[] }>()).trips
    },
  }
}

let counter = 0
export function freshAccount(prefix: string): string {
  counter += 1
  return `${prefix}-${crypto.randomUUID()}-${String(counter)}`
}
