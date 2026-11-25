import { Link } from 'react-router'
import { ErrorMessage } from '../../shared/StatusMessage'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { writeFailureText } from './storageCopy'
import type { ShownFailure } from './useTripWrites'

const copy = strings.activity

/** Heading and texts for the failure that is not a conflict (the delete dialog has its own). */
export interface FailureTitles {
  title: string
  kept: string
  fallback: string
}

const saveFailureTitles: FailureTitles = {
  title: copy.saveErrorTitle,
  kept: copy.saveErrorKept,
  fallback: copy.saveErrorBody,
}

/** The alert for a refused write: changed elsewhere, deleted elsewhere, or any other failure. */
export function WriteFailureMessage({
  failure,
  onReload,
  titles = saveFailureTitles,
}: {
  failure: ShownFailure
  onReload: () => void
  titles?: FailureTitles
}) {
  if (failure.kind === 'gone') {
    return (
      <ErrorMessage title={copy.goneTitle} className="mt-3">
        {copy.goneBody}
        <span className="mt-2 flex">
          <Link to="/" className="flex min-h-11 items-center font-bold underline">
            {copy.goToTrips}
          </Link>
        </span>
      </ErrorMessage>
    )
  }
  if (failure.kind === 'stale') {
    return (
      <ErrorMessage title={copy.staleTitle} className="mt-3">
        {copy.staleBody}
        <span className="mt-2 flex">
          <button
            type="button"
            onClick={onReload}
            className={`${ui.secondaryAction} border-2 border-grava`}
          >
            {copy.reload}
          </button>
        </span>
      </ErrorMessage>
    )
  }
  return (
    <ErrorMessage title={titles.title} className="mt-3">
      {writeFailureText(failure.error, titles.kept, titles.fallback)}
    </ErrorMessage>
  )
}
