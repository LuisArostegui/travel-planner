import { useContext, useEffect, useRef, useState } from 'react'
import { useTripRepository } from '../../app/repositoryContext'
import { SyncContext } from '../../app/syncContext'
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
 *
 * When `options.refresh` changes the trip is read again and adopted if it differs, but never
 * while a write is pending or while `options.hold` is true (a form is open): the open form keeps
 * the version it was built on, so its save reports the conflict instead of overwriting it. A
 * trip read from the offline cache is never adopted either: it may be older than the one shown.
 * When an online refresh finds no trip, under the same conditions, `gone` turns true.
 */
export function useTripWrites(
  initial: Trip,
  options: { refresh?: number; hold?: boolean | (() => boolean) } = {},
): {
  trip: Trip
  pending: boolean
  write: (next: Trip) => Promise<WriteResult>
  /** Counts the newer versions adopted from a refresh, so callers can drop what was built on the old one. */
  adopted: number
  /** An online refresh found the trip deleted elsewhere while nothing was being edited. */
  gone: boolean
} {
  const repository = useTripRepository()
  const { status } = useContext(SyncContext)
  const [trip, setTrip] = useState(initial)
  const [pending, setPending] = useState(false)
  const [adopted, setAdopted] = useState(0)
  const [gone, setGone] = useState(false)
  const current = useRef(initial)
  const busy = useRef(false)
  const writes = useRef(0)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const { refresh = 0, hold = false } = options
  // Latest `hold`, read when the refresh starts and again when it arrives.
  const holdRef = useRef(hold)
  useEffect(() => {
    holdRef.current = hold
  })
  const isHeld = () => (typeof holdRef.current === 'function' ? holdRef.current() : holdRef.current)
  const first = useRef(refresh)
  useEffect(() => {
    if (refresh === first.current) return
    first.current = refresh
    // A refresh requested while a write is pending or a form is open is dropped on purpose
    // (D-94): the next return to the app asks again.
    if (busy.current || isHeld()) return
    const id = current.current.id
    const writesAtStart = writes.current
    let active = true
    repository.getTrip(id).then(
      (latest) => {
        // Re-check: a write or an opened form since the read began also blocks the swap.
        // A write since the read began makes the snapshot older than what the page shows.
        if (!active || busy.current || writes.current !== writesAtStart || isHeld()) return
        // Read from the cached copy (offline or session expired): it can be older than the page.
        if (status.get().cachedAt !== null) return
        if (!latest) {
          setGone(true)
          return
        }
        if (latest.updatedAt === current.current.updatedAt) return
        current.current = latest
        setTrip(latest)
        setAdopted((n) => n + 1)
      },
      () => {},
    )
    return () => {
      active = false
    }
  }, [refresh, repository, status])

  async function write(next: Trip): Promise<WriteResult> {
    if (busy.current) return { ok: false, failure: { kind: 'busy' } }
    busy.current = true
    writes.current += 1
    setPending(true)
    try {
      // The event handler built next from the rendered trip, even if a refresh just queued a new one.
      await repository.saveTrip(next, { expectedUpdatedAt: trip.updatedAt })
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

  return { trip, pending, write, adopted, gone }
}
