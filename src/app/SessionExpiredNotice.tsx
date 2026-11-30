import { strings } from '../shared/strings'
import { ui } from '../shared/ui'
import { useSyncStatus } from './syncContext'

/**
 * Shown when the sign-in session ended. The live region stays mounted and only its content
 * changes so screen readers announce it; focus never moves.
 */
export function SessionExpiredNotice() {
  const { sessionExpired } = useSyncStatus()
  return (
    <div role="status">
      {sessionExpired && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border-3 border-alerta bg-alerta-clara p-3 text-meta text-abismo">
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className="size-5 shrink-0 fill-none stroke-current"
            strokeWidth="1.8"
            strokeLinecap="round"
          >
            <circle cx="10" cy="10" r="8" />
            <path d="M10 5.5v5M10 13.5v.01" />
          </svg>
          <p className="min-w-0 flex-1 basis-60 wrap-break-word">{strings.sync.sessionExpired}</p>
          <a href="/sign-in" className={ui.secondaryAction}>
            {strings.update.signIn}
          </a>
        </div>
      )}
    </div>
  )
}
