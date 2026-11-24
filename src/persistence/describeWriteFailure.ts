import { RepositoryError } from './TripRepository'

/** The user-facing cause of a failed read or write; each kind has its own copy. */
export type WriteFailureKind = 'full' | 'blocked' | 'unreadable' | 'conflict' | 'other'

export function describeWriteFailure(error: unknown): WriteFailureKind {
  if (!(error instanceof RepositoryError)) return 'other'
  switch (error.code) {
    case 'write-failed':
      return error.reason === 'quota' ? 'full' : 'blocked'
    case 'unavailable':
      return 'blocked'
    case 'corrupt-data':
    case 'unsupported-version':
      return 'unreadable'
    case 'conflict':
      return 'conflict'
    default:
      return 'other'
  }
}
