import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ImportWrite, Trip } from '../src/domain/index.ts'
import { startApi, type TestApi } from './test/harness.ts'
import { freshAccount } from './test/requests.ts'
import { lisbon, porto } from './test/trips.ts'
import { createTripStore } from './tripStore.ts'

let api: TestApi

beforeAll(async () => {
  api = await startApi()
})
afterAll(async () => {
  await api.close()
})

/**
 * An import must stay a few D1 queries whatever its size. A `db.batch()` call counts as one query
 * against the per-invocation limit, whatever its statement count (Cloudflare D1 limits, "Batch
 * limits"), so only statements run on their own count one each.
 */
const IMPORT_QUERY_BUDGET = 5

/** Wraps the D1 binding to count queries and optionally run code before the first batch. */
function instrumented(db: D1Database, beforeBatch?: () => Promise<void>) {
  const counter = { queries: 0 }
  const wrapped = new Proxy(db, {
    get(target, property) {
      if (property === 'prepare') {
        return (query: string) => {
          // Counted as one query each; a batch gives back its statements' counts below.
          counter.queries += 1
          return target.prepare(query)
        }
      }
      if (property === 'batch') {
        return async (statements: D1PreparedStatement[]) => {
          counter.queries += 1 - statements.length
          const hook = beforeBatch
          beforeBatch = undefined
          if (hook) await hook()
          return target.batch(statements)
        }
      }
      const value: unknown = Reflect.get(target, property)
      return typeof value === 'function'
        ? (value as (...args: unknown[]) => unknown).bind(target)
        : value
    },
  })
  return { db: wrapped, counter }
}

function tripNumber(index: number): Trip {
  const suffix = String(index).padStart(12, '0')
  return {
    ...porto,
    id: `44444444-4444-4444-8444-${suffix}`,
    destination: `Destino ${String(index)}`,
  }
}

async function storedVersions(account: string): Promise<string[]> {
  return (await createTripStore(api.db, account).list()).map((trip) => trip.destination)
}

describe('trip store imports', () => {
  it('imports 40 trips in a few queries', async () => {
    const account = freshAccount('a')
    const writes: ImportWrite[] = Array.from({ length: 40 }, (_, index) => ({
      trip: tripNumber(index),
      expectedUpdatedAt: null,
    }))
    const { db, counter } = instrumented(api.db)
    expect(await createTripStore(db, account).importAll(writes)).toEqual({ ok: true })
    expect(counter.queries).toBeLessThanOrEqual(IMPORT_QUERY_BUDGET)
    expect(await storedVersions(account)).toHaveLength(40)
  })

  it('a failed import of 40 trips is classified in a few queries', async () => {
    const account = freshAccount('a')
    const writes: ImportWrite[] = Array.from({ length: 40 }, (_, index) => ({
      trip: tripNumber(index),
      expectedUpdatedAt: null,
    }))
    const last = { ...tripNumber(39), updatedAt: '2026-07-01T00:00:00.000Z' }
    // The last trip appears between the pre-read and the batch, so only the in-batch guard sees it.
    const { db, counter } = instrumented(api.db, async () => {
      await createTripStore(api.db, account).save(last, null)
    })
    expect(await createTripStore(db, account).importAll(writes)).toEqual({
      ok: false,
      reason: 'exists',
    })
    expect(counter.queries).toBeLessThanOrEqual(IMPORT_QUERY_BUDGET)
    expect(await storedVersions(account)).toEqual([last.destination])
  })

  it('the in-batch guard stops a change made after the pre-read and rolls the batch back', async () => {
    const account = freshAccount('a')
    const store = createTripStore(api.db, account)
    await store.save(lisbon, null)
    const concurrent = {
      ...lisbon,
      destination: 'Otro dispositivo',
      updatedAt: '2026-07-01T00:00:00.000Z',
    }
    const { db } = instrumented(api.db, async () => {
      await store.save(concurrent, lisbon.updatedAt)
    })
    const replaced = { ...lisbon, destination: 'Importado', updatedAt: '2026-06-01T00:00:00.000Z' }
    expect(
      await createTripStore(db, account).importAll([
        { trip: porto, expectedUpdatedAt: null },
        { trip: replaced, expectedUpdatedAt: lisbon.updatedAt },
      ]),
    ).toEqual({ ok: false, reason: 'stale' })
    expect(await storedVersions(account)).toEqual(['Otro dispositivo'])
  })
})
