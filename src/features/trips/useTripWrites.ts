import { useEffect, useRef, useState } from 'react'
import { useTripRepository } from '../../app/repositoryContext'
import type { Trip } from '../../domain'
import { RepositoryError } from '../../persistence'

/** Why a write did not happen. `busy` means another write was pending: callers ignore it. */
export type WriteFailure =
  { kind: 'stale' } | { kind: 'gone' } | { kind: 'busy' } | { kind: 'other'; error: unknown }

/** A failure worth showing: everything except `busy`. */
export type ShownFailure = Exclude<WriteFailure, { kind: 'busy' }>

export type WriteResult = { ok: true } | { ok: false; failure: WriteFailure }

/**
 * The trip as the page currently knows it, and the only way to change it. Every write is
 * guarded by the version the page last saw (`expectedUpdatedAt`), so a change made in another
 * tab is refused instead of overwritten. Nothing is shown as saved before the write resolves:
 * `trip` only moves to `next` after a successful save, so the following write carries the new
 * version. One write at a time; `pending` locks the rest of the page meanwhile.
 */
export function useTripWrites(initial: Trip): {
  trip: Trip
  pending: boolean
  write: (next: Trip) => Promise<WriteResult>
} {
  const repository = useTripRepository()
  const [trip, setTrip] = useState(initial)
  const [pending, setPending] = useState(false)
  const current = useRef(initial)
  const busy = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  async function write(next: Trip): Promise<WriteResult> {
    if (busy.current) return { ok: false, failure: { kind: 'busy' } }
    busy.current = true
    setPending(true)
    try {
      await repository.saveTrip(next, { expectedUpdatedAt: current.current.updatedAt })
      current.current = next
      if (mounted.current) setTrip(next)
      return { ok: true }
    } catch (error) {
      if (
        error instanceof RepositoryError &&
        error.code === 'conflict' &&
        (error.reason === 'stale' || error.reason === 'gone')
      ) {
        return {
          ok: false,
          failure: error.reason === 'stale' ? { kind: 'stale' } : { kind: 'gone' },
        }
      }
      return { ok: false, failure: { kind: 'other', error } }
    } finally {
      busy.current = false
      if (mounted.current) setPending(false)
    }
  }

  return { trip, pending, write }
}
