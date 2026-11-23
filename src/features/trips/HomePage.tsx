import { Link } from 'react-router'
import { useTripRepository } from '../../app/repositoryContext'
import { tripDisplayName, type Trip } from '../../domain'
import { formatTripDates } from '../../shared/format'
import { PageTitle } from '../../shared/PageTitle'
import { ErrorMessage, LoadingMessage } from '../../shared/StatusMessage'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { useLoad } from '../../shared/useLoad'

/** My trips (`/`). Grouping by in progress, upcoming, undated and past arrives in TP-08. */
export function HomePage() {
  useDocumentTitle(strings.home.title)
  const repository = useTripRepository()
  const trips = useLoad('trips', () => repository.listTrips())

  return (
    <>
      <PageTitle className="font-display text-section">{strings.home.title}</PageTitle>
      <p className="mt-1 text-meta text-pizarra">{strings.home.intro}</p>

      {trips.status === 'loading' && <LoadingMessage>{strings.home.loading}</LoadingMessage>}
      {trips.status === 'error' && (
        <ErrorMessage title={strings.loadError.title}>{strings.loadError.body}</ErrorMessage>
      )}
      {trips.status === 'success' &&
        (trips.data.length === 0 ? <EmptyState /> : <TripList trips={trips.data} />)}

      {/* Mobile keeps "Nuevo viaje" as a fixed bottom button; desktop has it in the header. */}
      <Link
        to="/trips/new"
        className={`${ui.primaryAction} fixed inset-x-4 bottom-4 z-10 flex shadow-lg md:hidden`}
      >
        {strings.nav.newTrip}
      </Link>
    </>
  )
}

function EmptyState() {
  return (
    <section
      aria-labelledby="empty-title"
      className="mt-8 rounded-2xl border-2 border-dashed border-grava bg-papel p-8"
    >
      <h2 id="empty-title" className="font-display text-card">
        {strings.home.emptyTitle}
      </h2>
      <p className="mt-2 text-pizarra">{strings.home.emptyBody}</p>
      <Link to="/trips/new" className={`${ui.primaryAction} mt-6 hidden md:inline-flex`}>
        {strings.nav.newTrip}
      </Link>
    </section>
  )
}

function TripList({ trips }: { trips: Trip[] }) {
  return (
    <ul aria-label={strings.home.tripsLabel} className="mt-8 grid gap-3 md:grid-cols-2">
      {trips.map((trip) => (
        <li key={trip.id}>
          <Link
            to={`/trips/${trip.id}`}
            className="block rounded-2xl bg-papel p-6 hover:text-transport"
          >
            <span className="block font-display text-card">{tripDisplayName(trip)}</span>
            <span className="mt-2 block text-meta text-pizarra">
              {trip.dates ? formatTripDates(trip.dates) : strings.trip.undated}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
