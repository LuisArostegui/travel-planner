import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { useTripRepository } from '../../app/repositoryContext'
import { tripDisplayName, tripSchema, type Trip } from '../../domain'
import { describeWriteFailure, RepositoryError } from '../../persistence'
import { AlertIcon } from '../../shared/StatusMessage'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { writeFailureText } from './storageCopy'
import {
  RecentlyDeletedContext,
  UNDO_WINDOW_MS,
  useRecentlyDeleted,
  type RecentlyDeleted,
  type UndoStatus,
} from './recentlyDeletedContext'

/** Same stored shape; parsing normalises key order so a structural copy compares equal. */
function sameTrip(a: Trip, b: Trip): boolean {
  return JSON.stringify(tripSchema.parse(a)) === JSON.stringify(tripSchema.parse(b))
}

/**
 * Holds the last deleted trip in memory for 10 seconds (or until closed, if the person chose no time limit) so it can be restored (D-xx undo).
 * The countdown can pause (focus or pointer in the toast) and resumes with the time left,
 * and it never runs while a restore is writing or after one failed, so the trip is never
 * dropped before the write settles and a failure always has something to retry.
 */
export function RecentlyDeletedProvider({ children }: { children: ReactNode }) {
  const repository = useTripRepository()
  const [trip, setTrip] = useState<Trip | null>(null)
  const [status, setStatus] = useState<UndoStatus>('offer')
  const [error, setError] = useState<unknown>(null)
  const [noTimeLimit, setNoTimeLimit] = useState(false)
  const noLimit = useRef(false)
  const tripRef = useRef<Trip | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const remainingMs = useRef(UNDO_WINDOW_MS)
  const startedAt = useRef(0)
  const locked = useRef(false)
  const restoring = useRef<Promise<Trip> | null>(null)

  const stop = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = undefined
  }, [])

  const forget = useCallback(() => {
    stop()
    locked.current = false
    tripRef.current = null
    setStatus('offer')
    setError(null)
    setTrip(null)
  }, [stop])

  const start = useCallback(() => {
    stop()
    startedAt.current = Date.now()
    timer.current = setTimeout(forget, remainingMs.current)
  }, [stop, forget])

  const remember = useCallback(
    (next: Trip, options?: { timeLimit?: boolean }) => {
      const limitless = options?.timeLimit === false
      stop()
      noLimit.current = limitless
      setNoTimeLimit(limitless)
      tripRef.current = next
      restoring.current = null
      locked.current = false
      remainingMs.current = UNDO_WINDOW_MS
      setStatus('offer')
      setError(null)
      setTrip(next)
      if (!limitless) start()
    },
    [start, stop],
  )

  const pause = useCallback(() => {
    if (timer.current === undefined) return
    stop()
    remainingMs.current = Math.max(0, remainingMs.current - (Date.now() - startedAt.current))
  }, [stop])

  const resume = useCallback(() => {
    if (!tripRef.current || noLimit.current || locked.current || timer.current !== undefined) return
    start()
  }, [start])

  const restore = useCallback((): Promise<Trip> => {
    const current = tripRef.current
    if (!current) return Promise.reject(new Error('Nothing to restore'))
    if (restoring.current) return restoring.current
    stop()
    locked.current = true
    setStatus((previous) => (previous === 'offer' ? 'restoring' : 'retrying'))
    const write = repository
      .saveTrip(current, { expectedUpdatedAt: null })
      .catch(async (error: unknown) => {
        // An identical trip already stored (an earlier write that looked lost) counts as restored.
        if (
          error instanceof RepositoryError &&
          error.code === 'conflict' &&
          error.reason === 'exists'
        ) {
          const stored = await repository.getTrip(current.id)
          if (stored && sameTrip(stored, current)) return
        }
        throw error
      })
    const attempt: Promise<Trip> = write.then(
      () => {
        if (restoring.current === attempt) restoring.current = null
        if (tripRef.current === current) forget()
        return current
      },
      (failure: unknown) => {
        if (restoring.current === attempt) restoring.current = null
        if (tripRef.current === current) {
          setError(failure)
          setStatus('failed')
        }
        throw failure
      },
    )
    restoring.current = attempt
    return attempt
  }, [repository, stop, forget])

  useEffect(() => stop, [stop])

  const value = useMemo<RecentlyDeleted>(
    () => ({
      status,
      trip,
      error,
      noTimeLimit,
      remember,
      restore,
      dismiss: forget,
      pause,
      resume,
    }),
    [status, trip, error, noTimeLimit, remember, restore, forget, pause, resume],
  )

  return <RecentlyDeletedContext value={value}>{children}</RecentlyDeletedContext>
}

const cardBase =
  'pointer-events-auto flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl p-3 pl-4 shadow-lg'

/**
 * The undo offer, shown in My trips. The polite status region is always mounted, so the
 * message is a content change that screen readers announce. It never takes focus.
 * A failed restore swaps the offer for an alert with "Volver a intentarlo" and "Cerrar".
 */
export function UndoToast({
  onRestored,
  onRestoreFailed,
  onClearance,
}: {
  onRestored: (trip: Trip) => void
  /** Gets the error of a failed restore, so the page can react (for example reload My trips). */
  onRestoreFailed?: (error: unknown) => void
  /** Gets the height the fixed toast covers, from the viewport bottom, so the page can reserve it. */
  onClearance?: (px: number) => void
}) {
  const { status, trip, error, noTimeLimit, restore, dismiss, pause, resume } = useRecentlyDeleted()
  const busy = status === 'restoring' || status === 'retrying'
  const guard = useRef(false)
  const toast = useRef<HTMLDivElement>(null)
  const fixedBar = useRef<HTMLDivElement>(null)
  const retry = useRef<HTMLButtonElement>(null)
  const focusRetry = useRef(false)
  const pointerInside = useRef(false)
  const focusInside = useRef(false)
  const failed = trip !== null && (status === 'failed' || status === 'retrying')
  // The live region mounts empty and gets its text one commit later, so it is announced.
  const [ready, setReady] = useState(false)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- deliberate second commit
    setReady(true)
  }, [])

  useLayoutEffect(() => {
    const bar = fixedBar.current
    if (!bar || !onClearance || typeof ResizeObserver === 'undefined') return
    // What the toast hides is its height plus its offset above the viewport bottom, minus the
    // bottom padding `main` already reserves (for the fixed "Nuevo viaje" button on mobile).
    const report = () => {
      const { top, height } = bar.getBoundingClientRect()
      const main = bar.closest('main')
      const reserved = main ? Number.parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0
      onClearance(height > 0 ? Math.max(0, Math.ceil(window.innerHeight - top - reserved)) : 0)
    }
    report()
    const observer = new ResizeObserver(report)
    observer.observe(bar)
    window.addEventListener('resize', report)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', report)
    }
  }, [onClearance])

  useEffect(
    () => () => {
      // Unmounting while paused would never see a blur or leave, so the offer would never expire.
      const paused = pointerInside.current || focusInside.current
      pointerInside.current = false
      focusInside.current = false
      if (paused) resume()
    },
    [resume],
  )

  useLayoutEffect(() => {
    // A new deletion starts a new offer: a restore still pending for the old trip must not block it.
    guard.current = false
    if (!trip || failed) {
      // The card that tracked pointer and focus is gone, so no blur or leave will arrive.
      pointerInside.current = false
      focusInside.current = false
    }
    if (failed && focusRetry.current) {
      focusRetry.current = false
      retry.current?.focus()
    }
  }, [trip, failed])

  function settle() {
    if (pointerInside.current || focusInside.current) pause()
    else resume()
  }

  function undo() {
    if (guard.current) return
    guard.current = true
    focusRetry.current = toast.current?.contains(document.activeElement) ?? false
    restore().then(
      (restored) => {
        guard.current = false
        onRestored(restored)
      },
      (failure: unknown) => {
        guard.current = false
        onRestoreFailed?.(failure)
      },
    )
  }

  function close(event: MouseEvent<HTMLButtonElement>) {
    const main = event.currentTarget.closest('main')
    dismiss()
    ;(main?.querySelector('h1') ?? main)?.focus()
  }

  const name = trip ? tripDisplayName(trip) : ''

  return (
    <>
      <div
        ref={fixedBar}
        className="pointer-events-none fixed inset-x-0 bottom-20 z-20 md:bottom-6"
      >
        <div className={ui.page}>
          <div role="status">
            {ready && trip && !failed && (
              <div
                ref={toast}
                className={`${cardBase} bg-abismo text-papel`}
                onPointerEnter={() => {
                  pointerInside.current = true
                  settle()
                }}
                onPointerLeave={() => {
                  pointerInside.current = false
                  settle()
                }}
                onFocus={() => {
                  focusInside.current = true
                  settle()
                }}
                onBlur={(event) => {
                  if (event.currentTarget.contains(event.relatedTarget)) return
                  focusInside.current = false
                  settle()
                }}
              >
                <p
                  title={strings.undoDelete.deleted(name)}
                  className="line-clamp-2 min-w-0 flex-1 wrap-anywhere"
                >
                  {strings.undoDelete.deleted(name)}
                </p>
                <button
                  type="button"
                  aria-disabled={busy}
                  onClick={undo}
                  className="inline-flex min-h-11 shrink-0 items-center rounded-xl bg-senal-clara px-4 font-bold text-abismo"
                >
                  {busy ? strings.undoDelete.undoing : strings.undoDelete.undo}
                </button>
                {noTimeLimit && (
                  <button
                    type="button"
                    aria-disabled={busy}
                    onClick={(event) => {
                      if (!busy) close(event)
                    }}
                    className="inline-flex min-h-11 shrink-0 items-center rounded-xl px-4 font-bold text-papel underline aria-disabled:cursor-not-allowed aria-disabled:no-underline"
                  >
                    {strings.undoDelete.close}
                  </button>
                )}
              </div>
            )}
          </div>
          {trip && failed && (
            <div
              ref={toast}
              role="alert"
              className={`${cardBase} border-l-4 border-alerta bg-alerta-clara text-alerta`}
            >
              <AlertIcon />
              <div className="min-w-0 flex-1">
                <p
                  title={strings.undoDelete.restoreErrorTitle(name)}
                  className="line-clamp-2 font-bold wrap-anywhere"
                >
                  {strings.undoDelete.restoreErrorTitle(name)}
                </p>
                <p>
                  {error instanceof RepositoryError && error.code === 'unsupported-version'
                    ? strings.storage.writeFailure.newerHere
                    : describeWriteFailure(error) === 'unreadable'
                      ? strings.storage.writeFailure.unreadableHere
                      : writeFailureText(error, '', strings.undoDelete.restoreErrorBody)}
                </p>
              </div>
              <div className="flex w-full shrink-0 flex-wrap gap-2 md:w-auto">
                <button
                  ref={retry}
                  type="button"
                  aria-disabled={busy}
                  onClick={undo}
                  className="inline-flex min-h-11 shrink-0 items-center rounded-xl bg-abismo px-4 font-bold text-papel"
                >
                  {busy ? strings.undoDelete.undoing : strings.undoDelete.retry}
                </button>
                <button
                  type="button"
                  aria-disabled={busy}
                  onClick={(event) => {
                    if (!busy) close(event)
                  }}
                  className={`${ui.secondaryAction} shrink-0 aria-disabled:cursor-not-allowed aria-disabled:text-pizarra`}
                >
                  {strings.undoDelete.close}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
