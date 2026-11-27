import { tripSchema, type Trip } from '../domain'
import {
  CURRENT_SCHEMA_VERSION,
  parseStoredData,
  serializeStoredData,
  type StoredData,
} from './storedData'

/** A sanity guard only: UTF-8 file size and browser storage quotas are counted differently. */
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024

export type BackupRejection =
  | { kind: 'not-a-backup' }
  | { kind: 'newer-version' }
  | { kind: 'invalid'; tripName: string | null }
  | { kind: 'empty' }
  | { kind: 'too-large' }

export type BackupParseResult =
  { ok: true; trips: Trip[] } | { ok: false; rejection: BackupRejection }

function reject(rejection: BackupRejection): BackupParseResult {
  return { ok: false, rejection }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The trip's `name`, else its `destination`, when it is a non-empty string. */
function labelOf(rawTrip: unknown): string | null {
  if (!isRecord(rawTrip)) return null
  for (const candidate of [rawTrip.name, rawTrip.destination]) {
    if (typeof candidate === 'string' && candidate !== '') return candidate
  }
  return null
}

/** Names the trip that makes an otherwise well-formed envelope invalid. */
function findFailingTripName(rawTrips: readonly unknown[]): string | null {
  const failing = rawTrips.find((raw) => !tripSchema.safeParse(raw).success)
  if (failing !== undefined) return labelOf(failing)

  const seen = new Set<unknown>()
  for (const raw of rawTrips) {
    const id = isRecord(raw) ? raw.id : undefined
    if (seen.has(id)) {
      const first = rawTrips.find((other) => isRecord(other) && other.id === id)
      return labelOf(first)
    }
    seen.add(id)
  }
  return null
}

/** The raw trips of a well-formed envelope (integer version, trips array), else `null`. */
function readRawTrips(text: string): readonly unknown[] | null {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return null
  }
  if (!isRecord(json) || !Array.isArray(json.trips)) return null
  const version = json.schemaVersion
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return null
  return json.trips as unknown[]
}

/** Turns backup file text into validated trips, or says why it was rejected. */
export function parseBackup(text: string): BackupParseResult {
  const parsed = parseStoredData(text)
  if (parsed.ok) {
    return parsed.data.trips.length === 0
      ? reject({ kind: 'empty' })
      : { ok: true, trips: parsed.data.trips }
  }
  if (parsed.reason === 'invalid-json') return reject({ kind: 'not-a-backup' })
  if (parsed.reason === 'unsupported-version') return reject({ kind: 'newer-version' })

  const rawTrips = readRawTrips(text)
  if (rawTrips === null) return reject({ kind: 'not-a-backup' })
  return reject({ kind: 'invalid', tripName: findFailingTripName(rawTrips) })
}

/** The stored envelope at the current version, ready to download. */
export function serializeBackup(trips: readonly Trip[]): string {
  const data: StoredData = { schemaVersion: CURRENT_SCHEMA_VERSION, trips: [...trips] }
  return serializeStoredData(data)
}
