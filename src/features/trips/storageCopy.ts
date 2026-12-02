import type { ShownFailure } from './useTripWrites'
import { describeWriteFailure, RepositoryError } from '../../persistence'
import { strings } from '../../shared/strings'

export type StorageProblemCopy = { title: string; body: string; canReset: boolean }

/** Copy for a failed read, or `null` when the error is not a storage problem (use the fallback). */
export function storageProblemCopy(error: unknown): StorageProblemCopy | null {
  if (!(error instanceof RepositoryError)) return null
  const { corruptData, unsupportedVersion, unavailable } = strings.storage.problems
  switch (error.code) {
    case 'corrupt-data':
      return { ...corruptData, canReset: true }
    case 'unsupported-version':
      return { ...unsupportedVersion, canReset: false }
    case 'offline':
      return { ...strings.sync.needsConnection, canReset: false }
    case 'session-expired':
      return { ...strings.sync.sessionExpiredProblem, canReset: false }
    case 'unavailable':
      if (error.reason === 'server') return null
      return { ...unavailable, canReset: false }
    default:
      return null
  }
}

/** What was kept plus the cause of a failed write; the fallback when the cause has no own copy. */
/** One line for the page notice when a write from the route, a stay or trip info fails. */
export function writeFailureNotice(failure: ShownFailure): string {
  if (failure.kind === 'stale')
    return `${strings.activity.staleTitle}. ${strings.activity.staleBody}`
  if (failure.kind === 'gone') return `${strings.activity.goneTitle}. ${strings.activity.goneBody}`
  return writeFailureText(failure.error, '', strings.notice.failed) || strings.notice.failed
}

export function writeFailureText(error: unknown, kept: string, fallback: string): string {
  const kind = describeWriteFailure(error)
  if (kind === 'full' || kind === 'blocked' || kind === 'unreadable') {
    return `${kept} ${strings.storage.writeFailure[kind]}`.trim()
  }
  if (
    kind === 'offline' ||
    kind === 'session-expired' ||
    kind === 'server' ||
    kind === 'outdated'
  ) {
    return `${kept} ${strings.sync.writeFailure[kind]}`.trim()
  }
  return fallback
}
