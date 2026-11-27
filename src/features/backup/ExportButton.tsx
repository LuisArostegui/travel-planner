import { useRef, useState } from 'react'
import { useTripRepository } from '../../app/repositoryContext'
import { backupFileName, localIsoDate, type Id, type Trip } from '../../domain'
import { RepositoryError, serializeBackup } from '../../persistence'
import { ErrorMessage } from '../../shared/StatusMessage'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { writeFailureText } from '../trips/storageCopy'
import { downloadText } from './download'

type Scope = { tripId: Id } | 'all'

/**
 * Downloads one trip or every trip as a backup file. The data is read from the repository at
 * click time, not from what the screen last showed. Only "all" counts as a full backup and
 * records its time. The button never takes focus away: the result is a status or an alert.
 */
export function ExportButton({
  scope,
  onExported,
  className = '',
}: {
  scope: Scope
  onExported?: () => void
  className?: string
}) {
  const repository = useTripRepository()
  const [result, setResult] = useState<'done' | { error: unknown } | null>(null)
  const busy = useRef(false)

  async function exportNow() {
    if (busy.current) return
    busy.current = true
    setResult(null)
    try {
      const trips = await readTrips()
      const today = localIsoDate(new Date())
      const destination = scope === 'all' ? null : (trips[0]?.destination ?? null)
      downloadText(backupFileName(destination, today), serializeBackup(trips))
      if (scope === 'all') {
        // A failed write of the time is silent in the adapter: the download already happened.
        await repository.recordExport(new Date().toISOString())
        onExported?.()
      }
      setResult('done')
    } catch (error) {
      setResult({ error })
    } finally {
      busy.current = false
    }
  }

  async function readTrips(): Promise<Trip[]> {
    if (scope === 'all') return repository.listTrips()
    const trip = await repository.getTrip(scope.tripId)
    // Deleted elsewhere since the screen loaded: same copy as any other refused write.
    if (!trip) throw new RepositoryError('conflict', 'trip not found', { reason: 'gone' })
    return [trip]
  }

  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 ${className}`}>
      <button
        type="button"
        onClick={() => {
          void exportNow()
        }}
        className={`${ui.secondaryAction} border-2 border-grava`}
      >
        {scope === 'all' ? strings.backup.exportAll : strings.backup.exportOne}
      </button>
      <p role="status" className="text-meta text-pizarra">
        {result === 'done' ? strings.backup.exported : ''}
      </p>
      {typeof result === 'object' && result && (
        <ErrorMessage title={strings.backup.exportFailedTitle} className="basis-full">
          {writeFailureText(result.error, '', strings.backup.exportFailed)}
        </ErrorMessage>
      )}
    </div>
  )
}
