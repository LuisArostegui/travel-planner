import {
  alreadyApplied,
  guardFailure,
  tripSchema,
  type GuardFailure,
  type Id,
  type ImportWrite,
  type Trip,
} from '../src/domain/index.ts'

export type WriteOutcome = { ok: true } | { ok: false; reason: GuardFailure }

/** A stored row that no longer matches the trip schema. Never shown to the client. */
export class CorruptRowError extends Error {
  constructor() {
    super('A stored trip failed validation')
    this.name = 'CorruptRowError'
  }
}

const OK: WriteOutcome = { ok: true }

function parseRow(data: string): Trip {
  let json: unknown
  try {
    json = JSON.parse(data)
  } catch {
    throw new CorruptRowError()
  }
  const parsed = tripSchema.safeParse(json)
  if (!parsed.success) throw new CorruptRowError()
  return parsed.data
}

function isConstraintError(error: unknown): boolean {
  return error instanceof Error && /UNIQUE|PRIMARY KEY|constraint/i.test(error.message)
}

/** Every statement below filters by `account_id`, bound to the verified account. */
export function createTripStore(db: D1Database, accountId: string) {
  const versionOf = async (id: Id): Promise<{ updatedAt: string } | undefined> => {
    const row = await db
      .prepare('SELECT updated_at FROM trips WHERE account_id = ? AND id = ?')
      .bind(accountId, id)
      .first<{ updated_at: string }>()
    return row ? { updatedAt: row.updated_at } : undefined
  }

  /** One statement for any number of ids, so the import's query count does not grow with it. */
  const tripsOf = async (ids: readonly Id[]): Promise<Map<Id, Trip>> => {
    const { results } = await db
      .prepare(
        'SELECT id, data FROM trips WHERE account_id = ? AND id IN (SELECT value FROM json_each(?))',
      )
      .bind(accountId, JSON.stringify(ids))
      .all<{ id: string; data: string }>()
    const trips = new Map<Id, Trip>()
    for (const row of results) trips.set(row.id, parseRow(row.data))
    return trips
  }

  const insert = (trip: Trip) =>
    db
      .prepare('INSERT INTO trips (account_id, id, updated_at, data) VALUES (?, ?, ?, ?)')
      .bind(accountId, trip.id, trip.updatedAt, JSON.stringify(trip))

  const guardedUpdate = (trip: Trip, expected: string) =>
    db
      .prepare(
        'UPDATE trips SET updated_at = ?, data = ? WHERE account_id = ? AND id = ? AND updated_at = ?',
      )
      .bind(trip.updatedAt, JSON.stringify(trip), accountId, trip.id, expected)

  /** The reason a write found nothing to change, from a fresh read. */
  const classify = async (id: Id, expected: string | null | undefined): Promise<WriteOutcome> => {
    const reason = guardFailure(await versionOf(id), expected)
    // A guard that holds on the re-read means the stored trip changed in between: stale.
    return { ok: false, reason: reason ?? 'stale' }
  }

  return {
    async list(): Promise<Trip[]> {
      const { results } = await db
        .prepare('SELECT data FROM trips WHERE account_id = ? ORDER BY id')
        .bind(accountId)
        .all<{ data: string }>()
      return results.map((row) => parseRow(row.data))
    },

    async get(id: Id): Promise<Trip | undefined> {
      const row = await db
        .prepare('SELECT data FROM trips WHERE account_id = ? AND id = ?')
        .bind(accountId, id)
        .first<{ data: string }>()
      return row ? parseRow(row.data) : undefined
    },

    async save(trip: Trip, expected?: string | null): Promise<WriteOutcome> {
      if (expected === undefined) {
        await db
          .prepare(
            `INSERT INTO trips (account_id, id, updated_at, data) VALUES (?, ?, ?, ?)
             ON CONFLICT (account_id, id) DO UPDATE SET updated_at = excluded.updated_at, data = excluded.data`,
          )
          .bind(accountId, trip.id, trip.updatedAt, JSON.stringify(trip))
          .run()
        return OK
      }
      if (expected === null) {
        try {
          await insert(trip).run()
          return OK
        } catch (error) {
          if (isConstraintError(error)) return { ok: false, reason: 'exists' }
          throw error
        }
      }
      const result = await guardedUpdate(trip, expected).run()
      return result.meta.changes > 0 ? OK : classify(trip.id, expected)
    },

    async remove(id: Id, expected?: string | null): Promise<WriteOutcome> {
      if (expected === undefined) {
        await db
          .prepare('DELETE FROM trips WHERE account_id = ? AND id = ?')
          .bind(accountId, id)
          .run()
        return OK
      }
      if (expected === null) {
        // "Delete only if absent" has nothing to delete; report the trip that exists.
        return classify(id, null)
      }
      const result = await db
        .prepare('DELETE FROM trips WHERE account_id = ? AND id = ? AND updated_at = ?')
        .bind(accountId, id, expected)
        .run()
      return result.meta.changes > 0 ? OK : classify(id, expected)
    },

    /**
     * With an `importId`, a request whose receipt this account already has answers OK without
     * writing or checking guards: the import was stored before, even if its trips changed since.
     * Record the receipt in the trip batch, or by itself after finding all trips already applied.
     */
    async importAll(writes: readonly ImportWrite[], importId?: string): Promise<WriteOutcome> {
      if (writes.length === 0) return OK
      const hasReceipt = async () =>
        importId !== undefined &&
        (await db
          .prepare('SELECT 1 AS found FROM import_receipts WHERE account_id = ? AND import_id = ?')
          .bind(accountId, importId)
          .first<{ found: number }>()) !== null
      if (await hasReceipt()) return OK
      const firstFailure = (
        pending: readonly ImportWrite[],
        stored: Map<Id, Trip>,
      ): GuardFailure | null => {
        for (const write of pending) {
          const reason = guardFailure(stored.get(write.trip.id), write.expectedUpdatedAt)
          if (reason) return reason
        }
        return null
      }
      const pendingFrom = (stored: Map<Id, Trip>) =>
        writes.filter((write) => !alreadyApplied(stored.get(write.trip.id), write))

      const stored = await tripsOf(writes.map((write) => write.trip.id))
      const pending = pendingFrom(stored)
      const failure = firstFailure(pending, stored)
      if (failure) return (await hasReceipt()) ? OK : { ok: false, reason: failure }

      // A duplicate receipt rejects the batch even if edits or deletes made the guards hold again.
      const receipt =
        importId === undefined
          ? undefined
          : db
              .prepare('INSERT INTO import_receipts (account_id, import_id) VALUES (?, ?)')
              .bind(accountId, importId)
      const statements = receipt ? [receipt] : []
      if (pending.length > 0) {
        // Every guard runs again inside the batch, as one statement. A failing guard raises a
        // SQLite error, which makes D1 roll the whole batch back, so a concurrent change never
        // half-applies it. Each pair is [id, expectedUpdatedAt]; null means "must not exist yet".
        const guard = db
          .prepare(
            `SELECT CASE WHEN EXISTS (
             SELECT 1 FROM json_each(?) AS g
             WHERE CASE WHEN json_extract(g.value, '$[1]') IS NULL
               THEN EXISTS (SELECT 1 FROM trips
                 WHERE account_id = ? AND id = json_extract(g.value, '$[0]'))
               ELSE NOT EXISTS (SELECT 1 FROM trips
                 WHERE account_id = ? AND id = json_extract(g.value, '$[0]')
                   AND updated_at = json_extract(g.value, '$[1]'))
             END
           ) THEN json('guard-failed') ELSE 1 END`,
          )
          .bind(
            JSON.stringify(pending.map((write) => [write.trip.id, write.expectedUpdatedAt])),
            accountId,
            accountId,
          )
        statements.push(
          guard,
          ...pending.map((write) =>
            write.expectedUpdatedAt === null
              ? insert(write.trip)
              : guardedUpdate(write.trip, write.expectedUpdatedAt),
          ),
        )
      }
      if (statements.length === 0) return OK

      try {
        await db.batch(statements)
        return OK
      } catch (error) {
        // The same import may have been stored meanwhile by a concurrent retry.
        if (await hasReceipt()) return OK
        const latest = await tripsOf(writes.map((write) => write.trip.id))
        const latestPending = pendingFrom(latest)
        if (latestPending.length === 0) {
          // A different import may have written the same trips, without recording this receipt.
          if (receipt) {
            try {
              await receipt.run()
            } catch (receiptError) {
              if (!isConstraintError(receiptError) || !(await hasReceipt())) throw receiptError
            }
          }
          return OK
        }
        if (await hasReceipt()) return OK
        const reason = firstFailure(latestPending, latest)
        if (reason) return { ok: false, reason }
        throw error
      }
    },
  }
}
