import { z } from 'zod'
import type { ImportWrite } from './backup'
import type { Id } from './ids'
import { tripSchema, type Trip } from './schema'

/** Why a guarded write is refused: changed elsewhere, deleted elsewhere, or already there. */
export type GuardFailure = 'stale' | 'gone' | 'exists'

/** The identity and concurrency version of a trip, without its content. */
export interface TripVersion {
  id: Id
  updatedAt: string
}

export const tripVersionSchema: z.ZodType<TripVersion> = z.object({
  id: z.string(),
  updatedAt: z.string(),
})

/**
 * The shared `WriteOptions` rule. `undefined` is an unguarded write; `null` requires no stored
 * trip; a string requires a stored trip with exactly that `updatedAt`.
 */
export function guardFailure(
  stored: Pick<Trip, 'updatedAt'> | undefined,
  expected: string | null | undefined,
): GuardFailure | null {
  if (expected === undefined) return null
  if (expected === null) return stored ? 'exists' : null
  if (!stored) return 'gone'
  return stored.updatedAt === expected ? null : 'stale'
}

/** Same stored content; parsing normalises key order so a structural copy compares equal. */
function sameContent(a: Trip, b: Trip): boolean {
  return JSON.stringify(tripSchema.parse(a)) === JSON.stringify(tripSchema.parse(b))
}

/**
 * An import write that was already applied: the stored trip is exactly the written trip. The
 * stamp alone is not enough, since two devices replacing one version can stamp the same time.
 */
export function alreadyApplied(stored: Trip | undefined, write: ImportWrite): boolean {
  return stored !== undefined && sameContent(stored, write.trip)
}

function versionKey(version: TripVersion): string {
  return `${version.id}@${version.updatedAt}`
}

/** Local trips not yet in the account: neither recorded as imported nor stored with the same version. */
export function pendingLocalTrips(
  local: readonly Trip[],
  account: readonly Trip[],
  imported: readonly TripVersion[],
): Trip[] {
  const known = new Set([...account, ...imported].map(versionKey))
  return local.filter((trip) => !known.has(versionKey(trip)))
}

/** A stable text for the set of local trip versions, whatever their order. */
export function localFingerprint(local: readonly Trip[]): string {
  return local.map(versionKey).sort().join('\n')
}

/** The stored schema version this build reads and writes. */
export const SCHEMA_VERSION = 3

/** The request header a client uses to say which schema version it writes. */
export const SCHEMA_VERSION_HEADER = 'x-schema-version'

/** A client may write only when it declares a plain positive integer at least the current version. */
export function acceptsClientVersion(header: string | null): boolean {
  return header !== null && /^[1-9]\d*$/.test(header) && Number(header) >= SCHEMA_VERSION
}
