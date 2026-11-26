import type { Id, Trip } from '../../domain'
import type { TripTab } from './TripItinerary'
import { strings } from '../../shared/strings'

/** A confirmation after a change, with "Deshacer" and "Ver en la ruta" when they apply. */
export interface Notice {
  text: string
  /** "Deshacer": rebuilds the trip from the current one, then moves focus. */
  undo?: { apply: (trip: Trip) => Trip; focus?: () => void; tab?: TripTab }
  /** "Ver en la ruta": the stop to show. */
  showOnRoute?: Id
  /** A failed write: shown as an alert, without actions. */
  tone?: 'error'
  /** Where focus goes back after "Cerrar aviso" or "Deshacer" without a focus of its own. */
  returnFocus?: HTMLElement | null
}

const action =
  'inline-flex min-h-11 items-center rounded-xl px-3 font-bold aria-disabled:cursor-not-allowed'

/**
 * Toast above the mobile tab bar (fixed at the bottom on every size). Its text sits in a live
 * region that is always mounted, so each new notice is announced; focus is never moved to it.
 * It stays until the next notice or "Cerrar aviso", so "Deshacer" has no time limit.
 */
export function TripNotice({
  notice,
  pending,
  onUndo,
  onShowOnRoute,
  onClose,
}: {
  notice: Notice | null
  pending: boolean
  onUndo: (undo: NonNullable<Notice['undo']>) => void
  onShowOnRoute: (id: Id) => void
  onClose: () => void
}) {
  const { undo, showOnRoute } = notice ?? {}
  const error = notice?.tone === 'error'
  return (
    <div
      className={
        notice
          ? 'mx-4 mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl bg-abismo p-3 pl-4 text-papel md:mx-auto md:mb-6 md:w-full md:max-w-prose'
          : ''
      }
    >
      <p role="status" className={notice && !error ? 'mr-auto font-bold' : 'sr-only'}>
        {notice && !error ? notice.text : ''}
      </p>
      {error && (
        <p role="alert" className="mr-auto font-bold">
          {notice.text}
        </p>
      )}
      {undo && (
        <button
          type="button"
          aria-disabled={pending || undefined}
          onClick={() => {
            if (!pending) onUndo(undo)
          }}
          className={`${action} underline underline-offset-4`}
        >
          {strings.notice.undo}
        </button>
      )}
      {showOnRoute && (
        <button
          type="button"
          onClick={() => {
            onShowOnRoute(showOnRoute)
          }}
          className={`${action} bg-senal text-abismo`}
        >
          {strings.notice.showOnRoute}
        </button>
      )}
      {notice && (
        <button
          type="button"
          onClick={onClose}
          aria-label={strings.notice.close}
          className={`${action} justify-center`}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-5 fill-none stroke-current stroke-2"
            strokeLinecap="round"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      )}
    </div>
  )
}
