import type { GuardFailure, Id, ImportWrite, Trip } from '../domain'

/**
 * The only way screens read and write trips. Every operation is asynchronous so browser
 * storage, IndexedDB or an HTTP API can implement it without changing components.
 * Implementations validate data before returning it and reject with `RepositoryError`.
 */
export interface TripRepository {
  /** All trips; an empty array when nothing has been saved yet. */
  listTrips(): Promise<Trip[]>
  /** One trip, or `undefined` when no trip has that id. */
  getTrip(id: Id): Promise<Trip | undefined>
  /**
   * Creates or replaces the trip with the same id. Rejects an invalid trip without writing.
   * With `options.expectedUpdatedAt` the write is guarded by the stored version.
   */
  saveTrip(trip: Trip, options?: WriteOptions): Promise<void>
  /**
   * Removes the trip; deleting an unknown id is a no-op unless a version is expected.
   * With `options.expectedUpdatedAt` the delete is guarded by the stored version.
   */
  deleteTrip(id: Id, options?: WriteOptions): Promise<void>
  /**
   * Copies unreadable (corrupt) stored data under a separate key and marks it, so the app
   * starts empty without deleting or overwriting the main key. Resolves the side key, or
   * `null` when the data is readable or comes from a newer version (nothing is touched then).
   * Repeating it for the same damaged text resolves the existing copy and writes nothing.
   */
  setAsideDamagedData(): Promise<{ key: string } | null>
  /**
   * Validates every trip, checks every guard (`expectedUpdatedAt`, as in `WriteOptions`) and
   * writes them all in one step. A write whose trip is already stored with exactly its
   * `updatedAt` is skipped, so repeating an applied import succeeds. Any rejection (`invalid-trip`, `conflict`, `write-failed`)
   * leaves the stored data untouched. With `options.importId`, an import whose receipt is already
   * stored resolves without writing or checking guards (see `ImportOptions`).
   */
  importTrips(writes: readonly ImportWrite[], options?: ImportOptions): Promise<void>
  /** When trips were last exported, or `null` when never, unreadable or not a valid time. */
  lastExportAt(): Promise<string | null>
  /** Remembers the time of an export. Best effort: resolves even when storage refuses it. */
  recordExport(at: string): Promise<void>
}

/**
 * Optimistic-concurrency guard for writes. Leave it out for an unguarded write.
 * - a string: the trip must exist with exactly this `updatedAt`;
 * - `null`: no trip with this id may exist yet.
 */
export interface WriteOptions {
  expectedUpdatedAt?: string | null
}

/**
 * An import receipt. A successful import with an `importId` stores it with the trips, so a
 * retry after a lost response succeeds even if the imported trips were edited meanwhile.
 */
export interface ImportOptions {
  importId?: string
}

export type RepositoryErrorCode =
  /** Stored data is not valid JSON or does not match the schema. Nothing is overwritten. */
  | 'corrupt-data'
  /** Stored data was written by a newer schema version than this app understands. */
  | 'unsupported-version'
  /** The trip passed to `saveTrip` breaks a domain rule. */
  | 'invalid-trip'
  /** The storage cannot be read (blocked, private mode, unavailable). */
  | 'unavailable'
  /** The storage refused the write (quota exceeded, blocked). */
  | 'write-failed'
  /** A guarded write found the stored trip in another state than expected (see `reason`). */
  | 'conflict'
  /** The network or the server cannot be reached; the cached data may still be shown. */
  | 'offline'
  /** The sign-in session ended; the person must sign in again before saving. */
  | 'session-expired'

/** Why a guarded write conflicted: changed elsewhere, deleted elsewhere, or already there. */
export type ConflictReason = GuardFailure
/**
 * Why a write failed: out of space, blocked by the browser, refused by the server, or sent by an
 * app older than the server's schema.
 */
export type WriteFailedReason = 'quota' | 'blocked' | 'server' | 'outdated'
export type RepositoryErrorReason = ConflictReason | WriteFailedReason

export class RepositoryError extends Error {
  override readonly name = 'RepositoryError'
  readonly code: RepositoryErrorCode
  readonly reason?: RepositoryErrorReason

  constructor(
    code: RepositoryErrorCode,
    message: string,
    options?: { cause?: unknown; reason?: RepositoryErrorReason },
  ) {
    super(message, options)
    this.code = code
    if (options?.reason !== undefined) this.reason = options.reason
  }
}
