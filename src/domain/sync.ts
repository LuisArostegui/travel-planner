import { z } from 'zod'
import type { ImportWrite } from './backup'
import type { Id } from './ids'
import type { Trip } from './schema'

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

/** An import write that was already applied: the stored trip has exactly the written version. */
export function alreadyApplied(
  stored: Pick<Trip, 'updatedAt'> | undefined,
  write: ImportWrite,
): boolean {
  return stored !== undefined && stored.updatedAt === write.trip.updatedAt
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
