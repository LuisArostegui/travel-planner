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

  const versionsOf = async (ids: readonly Id[]): Promise<Map<Id, { updatedAt: string }>> => {
    const results = await db.batch<{ id: string; updated_at: string }>(
      ids.map((id) =>
        db
          .prepare('SELECT id, updated_at FROM trips WHERE account_id = ? AND id = ?')
          .bind(accountId, id),
      ),
    )
    const versions = new Map<Id, { updatedAt: string }>()
    for (const result of results) {
      for (const row of result.results) versions.set(row.id, { updatedAt: row.updated_at })
    }
    return versions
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

    async importAll(writes: readonly ImportWrite[]): Promise<WriteOutcome> {
      if (writes.length === 0) return OK
      const firstFailure = (
        pending: readonly ImportWrite[],
        stored: Map<Id, { updatedAt: string }>,
      ): GuardFailure | null => {
        for (const write of pending) {
          const reason = guardFailure(stored.get(write.trip.id), write.expectedUpdatedAt)
          if (reason) return reason
        }
        return null
      }
      const pendingFrom = (stored: Map<Id, { updatedAt: string }>) =>
        writes.filter((write) => !alreadyApplied(stored.get(write.trip.id), write))

      const stored = await versionsOf(writes.map((write) => write.trip.id))
      const pending = pendingFrom(stored)
      const failure = firstFailure(pending, stored)
      if (failure) return { ok: false, reason: failure }
      if (pending.length === 0) return OK

      // The guards run again inside the batch. A failing guard raises a SQLite error, which
      // makes D1 roll the whole batch back, so a concurrent change never half-applies it.
      const guards = pending.map((write) =>
        write.expectedUpdatedAt === null
          ? db
              .prepare(
                `SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM trips WHERE account_id = ? AND id = ?)
                 THEN 1 ELSE json('guard-failed') END`,
              )
              .bind(accountId, write.trip.id)
          : db
              .prepare(
                `SELECT CASE WHEN EXISTS (SELECT 1 FROM trips WHERE account_id = ? AND id = ? AND updated_at = ?)
                 THEN 1 ELSE json('guard-failed') END`,
              )
              .bind(accountId, write.trip.id, write.expectedUpdatedAt),
      )
      const statements = pending.map((write) =>
        write.expectedUpdatedAt === null
          ? insert(write.trip)
          : guardedUpdate(write.trip, write.expectedUpdatedAt),
      )
      try {
        await db.batch([...guards, ...statements])
        return OK
      } catch (error) {
        const latest = await versionsOf(writes.map((write) => write.trip.id))
        const latestPending = pendingFrom(latest)
        if (latestPending.length === 0) return OK
        const reason = firstFailure(latestPending, latest)
        if (reason) return { ok: false, reason }
        throw error
      }
    },
  }
}
