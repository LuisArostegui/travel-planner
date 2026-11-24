import { Link, useParams } from 'react-router'
import { useTripRepository } from '../../app/repositoryContext'
import { tripDayCount, tripDisplayName, type Trip } from '../../domain'
import { BackLink } from '../../shared/BackLink'
import { formatTripDates } from '../../shared/format'
import { PageTitle } from '../../shared/PageTitle'
import { LoadingMessage } from '../../shared/StatusMessage'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { useLoad } from '../../shared/useLoad'
import { storageProblemCopy } from './storageCopy'
import { StorageProblem } from './StorageProblem'

/** Trip detail (`/trips/:tripId`). The route itinerary arrives in TP-12. */
export function TripPage() {
  const { tripId = '' } = useParams()
  const repository = useTripRepository()
  const trip = useLoad(`trip:${tripId}`, () => repository.getTrip(tripId))

  if (trip.status === 'loading') return <LoadingMessage>{strings.trip.loading}</LoadingMessage>
  if (trip.status === 'error') return <TripLoadError error={trip.error} />
  if (!trip.data) return <TripNotFound />
  return <TripSummary trip={trip.data} />
}

function TripSummary({ trip }: { trip: Trip }) {
  const name = tripDisplayName(trip)
  useDocumentTitle(name)

  return (
    <>
      <BackLink />
      <PageTitle className="mt-4 font-display text-destination wrap-anywhere">{name}</PageTitle>
      <p className="mt-4 text-meta text-pizarra tabular-nums">
        {trip.dates
          ? `${formatTripDates(trip.dates)} · ${strings.trip.dayCount(tripDayCount(trip))}`
          : strings.trip.undated}
      </p>
      <Link
        to={`/trips/${trip.id}/edit`}
        className={`${ui.secondaryAction} mt-4 border-2 border-grava`}
      >
        {strings.trip.edit} <span className="sr-only">{name}</span>
      </Link>
    </>
  )
}

export function TripLoadError({ error }: { error?: unknown }) {
  useDocumentTitle(storageProblemCopy(error)?.title ?? strings.trip.loadErrorTitle)

  return (
    <>
      <BackLink />
      <StorageProblem
        error={error}
        fallbackTitle={strings.trip.loadErrorTitle}
        fallbackBody={strings.loadError.body}
      />
    </>
  )
}

export function TripNotFound() {
  useDocumentTitle(strings.trip.notFoundTitle)

  return (
    <>
      <BackLink />
      <PageTitle className="mt-4 font-display text-section">{strings.trip.notFoundTitle}</PageTitle>
      <p className="mt-2 text-pizarra">{strings.trip.notFoundBody}</p>
    </>
  )
}
