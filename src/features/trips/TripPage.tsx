import { useParams } from 'react-router'
import { useTripRepository } from '../../app/repositoryContext'
import { tripDays, tripDisplayName, type Trip } from '../../domain'
import { BackLink } from '../../shared/BackLink'
import { formatTripDates } from '../../shared/format'
import { PageTitle } from '../../shared/PageTitle'
import { ErrorMessage, LoadingMessage } from '../../shared/StatusMessage'
import { strings } from '../../shared/strings'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { useLoad } from '../../shared/useLoad'

/** Trip detail (`/trips/:tripId`). The route itinerary arrives in TP-12. */
export function TripPage() {
  const { tripId = '' } = useParams()
  const repository = useTripRepository()
  const trip = useLoad(`trip:${tripId}`, () => repository.getTrip(tripId))

  if (trip.status === 'loading') return <LoadingMessage>{strings.trip.loading}</LoadingMessage>
  if (trip.status === 'error') {
    return (
      <>
        <BackLink />
        <ErrorMessage title={strings.loadError.title}>{strings.loadError.body}</ErrorMessage>
      </>
    )
  }
  if (!trip.data) return <TripNotFound />
  return <TripSummary trip={trip.data} />
}

function TripSummary({ trip }: { trip: Trip }) {
  const name = tripDisplayName(trip)
  useDocumentTitle(name)

  return (
    <>
      <BackLink />
      <PageTitle className="mt-4 font-display text-destination break-words">{name}</PageTitle>
      <p className="mt-4 text-meta text-pizarra tabular-nums">
        {trip.dates
          ? `${formatTripDates(trip.dates)} · ${strings.trip.dayCount(tripDays(trip).length)}`
          : strings.trip.undated}
      </p>
    </>
  )
}

function TripNotFound() {
  useDocumentTitle(strings.trip.notFoundTitle)

  return (
    <>
      <BackLink />
      <PageTitle className="mt-4 font-display text-section">{strings.trip.notFoundTitle}</PageTitle>
      <p className="mt-2 text-pizarra">{strings.trip.notFoundBody}</p>
    </>
  )
}
