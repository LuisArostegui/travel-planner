import { RepositoryError } from './TripRepository'

/** The user-facing cause of a failed read or write; each kind has its own copy. */
export type WriteFailureKind =
  | 'full'
  | 'blocked'
  | 'unreadable'
  | 'conflict'
  | 'offline'
  | 'session-expired'
  | 'server'
  | 'outdated'
  | 'other'

export function describeWriteFailure(error: unknown): WriteFailureKind {
  if (!(error instanceof RepositoryError)) return 'other'
  switch (error.code) {
    case 'write-failed':
      if (error.reason === 'server') return 'server'
      if (error.reason === 'outdated') return 'outdated'
      return error.reason === 'quota' ? 'full' : 'blocked'
    case 'unavailable':
      return error.reason === 'server' ? 'server' : 'blocked'
    case 'offline':
      return 'offline'
    case 'session-expired':
      return 'session-expired'
    case 'corrupt-data':
    case 'unsupported-version':
      return 'unreadable'
    case 'conflict':
      return 'conflict'
    default:
      return 'other'
  }
}
