import { z } from 'zod'
import { SCHEMA_VERSION, tripSchema, type Trip } from '../domain'

/**
 * Versioned envelope for persisted trips. The same shape will serve JSON backups (TP-15).
 * Bump `SCHEMA_VERSION` in `src/domain/sync.ts` and add a migration whenever the stored shape changes.
 */
export const CURRENT_SCHEMA_VERSION = SCHEMA_VERSION

export interface StoredData {
  schemaVersion: typeof CURRENT_SCHEMA_VERSION
  trips: Trip[]
}

const storedDataSchema = z
  .object({
    schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
    trips: z.array(tripSchema),
  })
  .refine((data) => new Set(data.trips.map((t) => t.id)).size === data.trips.length, {
    error: 'Duplicate trip ids',
    path: ['trips'],
  })

/**
 * A version 1 trip had no checklist (TP-26), so every version 1 trip reads with an empty one,
 * whatever its `checklist` key held. Anything that is not a plain object is returned as it is,
 * so validation still rejects a malformed trip.
 */
function withEmptyChecklist(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return raw
  return { ...raw, checklist: [] }
}

/**
 * Migrations from version N to N + 1, keyed by N. Each one receives unvalidated data and
 * returns the next version's shape, including its `schemaVersion`. Version 3 only adds the
 * optional `approxTime` to activities (TP-29), so the 2 → 3 migration changes no trip.
 */
const migrations: Record<number, (data: Record<string, unknown>) => Record<string, unknown>> = {
  1: (data) => ({
    ...data,
    schemaVersion: 2,
    trips: Array.isArray(data.trips)
      ? (data.trips as unknown[]).map(withEmptyChecklist)
      : data.trips,
  }),
  2: (data) => ({ ...data, schemaVersion: 3 }),
}

export type ParseResult =
  | { ok: true; data: StoredData }
  | { ok: false; reason: 'invalid-json' | 'invalid-data' | 'unsupported-version'; detail: string }

export function emptyStoredData(): StoredData {
  return { schemaVersion: CURRENT_SCHEMA_VERSION, trips: [] }
}

/** Parses raw stored text. `null` (nothing saved yet) is a valid, empty collection. */
export function parseStoredData(raw: string | null): ParseResult {
  if (raw === null) return { ok: true, data: emptyStoredData() }

  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch (error) {
    return { ok: false, reason: 'invalid-json', detail: String(error) }
  }
  return parseStoredJson(json)
}

/**
 * Validates an already-parsed JSON value at its own schema version, migrating it first. Use it
 * instead of re-serializing, which can change values (`Infinity` becomes `null`).
 */
export function parseStoredJson(json: unknown): ParseResult {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    return { ok: false, reason: 'invalid-data', detail: 'Expected an object' }
  }
  let data = json as Record<string, unknown>
  const version = data.schemaVersion
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, reason: 'invalid-data', detail: 'Missing or invalid schemaVersion' }
  }
  if (version > CURRENT_SCHEMA_VERSION) {
    return {
      ok: false,
      reason: 'unsupported-version',
      detail: `Schema version ${String(version)} is newer than ${String(CURRENT_SCHEMA_VERSION)}`,
    }
  }
  for (let v = version; v < CURRENT_SCHEMA_VERSION; v++) {
    const migrate = migrations[v]
    if (!migrate) {
      return { ok: false, reason: 'invalid-data', detail: `No migration from version ${String(v)}` }
    }
    data = migrate(data)
  }

  const result = storedDataSchema.safeParse(data)
  if (!result.success) {
    return { ok: false, reason: 'invalid-data', detail: z.prettifyError(result.error) }
  }
  return { ok: true, data: result.data }
}

export function serializeStoredData(data: StoredData): string {
  return JSON.stringify(data)
}
