import { formatCopyTime } from '../shared/format'
import { strings } from '../shared/strings'
import { useOnlineStatus } from '../shared/useOnlineStatus'
import { useSyncStatus } from './syncContext'

/**
 * Discreet bar shown while offline or while the trips on screen come from the cached copy, even
 * when the browser still reports a connection. The icon is decorative; the text carries the meaning.
 */
export function OfflineNotice() {
  const online = useOnlineStatus()
  const { cachedAt } = useSyncStatus()
  // The live region stays mounted and only its content changes, so screen readers announce it.
  return (
    <div role="status">
      {(!online || cachedAt !== null) && (
        <p className="mt-3 flex items-start gap-3 rounded-xl border border-grava bg-senal-clara p-3 text-meta text-abismo">
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className="mt-0.5 size-5 shrink-0 fill-none stroke-current"
            strokeWidth="1.8"
            strokeLinecap="round"
          >
            <path d="M2.5 8.2a11 11 0 0 1 15 0M5.2 11.2a7 7 0 0 1 9.6 0M8 14.1a3 3 0 0 1 4 0" />
            <path d="M3 3l14 14" />
          </svg>
          <span className="min-w-0 wrap-break-word">
            {cachedAt !== null
              ? strings.sync.offlineCopy(formatCopyTime(cachedAt))
              : strings.offline.notice}
          </span>
        </p>
      )}
    </div>
  )
}
