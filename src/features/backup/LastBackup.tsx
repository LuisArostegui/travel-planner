import { useTripRepository } from '../../app/repositoryContext'
import { daysSinceBackup, localIsoDate } from '../../domain'
import { strings } from '../../shared/strings'
import { useLoad } from '../../shared/useLoad'

/** When the last full backup was made, in calendar days. `refreshKey` reloads it after an export. */
export function LastBackup({
  refreshKey,
  className = '',
}: {
  refreshKey: unknown
  className?: string
}) {
  const repository = useTripRepository()
  const last = useLoad(`last-export:${String(refreshKey)}`, () => repository.lastExportAt())
  // Nothing while loading; an unreadable value already reads as "none" in the repository.
  if (last.status !== 'success') return null
  const days = daysSinceBackup(last.data, localIsoDate(new Date()))
  return <p className={`text-meta text-pizarra ${className}`}>{strings.backup.lastBackup(days)}</p>
}
