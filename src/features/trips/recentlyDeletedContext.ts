import { createContext, useContext } from 'react'
import type { Trip } from '../../domain'

/** How long a deleted trip can be brought back. */
export const UNDO_WINDOW_MS = 10_000

/**
 * `restoring` while the first write runs; `failed` after it was refused (no countdown: retry or
 * close); `retrying` while a retry runs.
 */
export type UndoStatus = 'offer' | 'restoring' | 'failed' | 'retrying'

export interface RecentlyDeleted {
  status: UndoStatus
  /** The trip that can still be restored, if any. */
  trip: Trip | null
  /** The last restore rejection while `status` is `failed` or `retrying`, else `null`. */
  error: unknown
  /** True when the last deletion was made without a time limit; prefills the dialog's checkbox. */
  noTimeLimit: boolean
  /**
   * Offers to undo this deletion; replaces any previous offer and restarts the 10 s window.
   * With `timeLimit: false` no countdown runs: the offer stays until it is closed (WCAG 2.2.1).
   */
  remember: (trip: Trip, options?: { timeLimit?: boolean }) => void
  /** Stops the countdown, then saves the trip. Resolves with it and forgets it; rejects and keeps it without countdown. */
  restore: () => Promise<Trip>
  dismiss: () => void
  pause: () => void
  /** Restarts with the remaining time; no-op while restoring or after a failure. */
  resume: () => void
}

export const RecentlyDeletedContext = createContext<RecentlyDeleted | null>(null)

/** The undo offer for the last deleted trip; kept in memory only, never in storage. */
export function useRecentlyDeleted(): RecentlyDeleted {
  const value = useContext(RecentlyDeletedContext)
  if (!value) throw new Error('useRecentlyDeleted must be used inside RecentlyDeletedProvider')
  return value
}
