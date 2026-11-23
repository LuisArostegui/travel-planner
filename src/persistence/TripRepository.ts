import type { Id, Trip } from '../domain'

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
  /** Creates or replaces the trip with the same id. Rejects an invalid trip without writing. */
  saveTrip(trip: Trip): Promise<void>
  /** Removes the trip; deleting an unknown id is a no-op. */
  deleteTrip(id: Id): Promise<void>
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

export class RepositoryError extends Error {
  override readonly name = 'RepositoryError'
  readonly code: RepositoryErrorCode

  constructor(code: RepositoryErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.code = code
  }
}
