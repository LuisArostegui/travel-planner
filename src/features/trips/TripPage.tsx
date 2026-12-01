import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { useTripRepository } from '../../app/repositoryContext'
import { isTripId } from '../../domain'
import { BackLink } from '../../shared/BackLink'
import { PageTitle } from '../../shared/PageTitle'
import { LoadingMessage } from '../../shared/StatusMessage'
import { strings } from '../../shared/strings'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { useLoad } from '../../shared/useLoad'
import { storageProblemCopy } from './storageCopy'
import { StorageProblem } from './StorageProblem'
import { TripItinerary } from './TripItinerary'

/** Trip detail (`/trips/:tripId`): the itinerary of the trip. */
export function TripPage() {
  const { tripId = '' } = useParams()
  // A malformed id can never match a trip: skip the read and the loading state.
  if (!isTripId(tripId)) return <TripNotFound />
  return <LoadedTrip tripId={tripId} />
}

function LoadedTrip({ tripId }: { tripId: string }) {
  const repository = useTripRepository()
  // "Recargar el viaje" bumps the counter: the trip is read again and the itinerary restarts.
  const [reloads, setReloads] = useState(0)
  const trip = useLoad(`trip:${tripId}:${String(reloads)}`, () => repository.getTrip(tripId))
  const refocus = useRef(false)
  // A refresh found the trip deleted elsewhere. Focus follows to the not-found heading only when
  // it was on the page that went away.
  const [gone, setGone] = useState<{ hadFocus: boolean } | null>(null)
  const onGone = useCallback(() => {
    setGone({ hadFocus: document.activeElement?.closest('main') != null })
  }, [])

  useEffect(() => {
    if (gone?.hadFocus) document.querySelector<HTMLElement>('main h1')?.focus()
  }, [gone])

  useEffect(() => {
    // The reload button unmounted with the old itinerary.
    if (refocus.current && trip.status !== 'loading') {
      refocus.current = false
      // Where the view lands: today's heading (the itinerary scrolls there), else the
      // destination, else the view's own heading, else the page itself. Never the body.
      const target =
        document.querySelector<HTMLElement>('main [data-today]') ??
        document.querySelector<HTMLElement>('main h1') ??
        document.querySelector<HTMLElement>('main h2') ??
        document.querySelector<HTMLElement>('main')
      target?.focus({ preventScroll: true })
    }
  }, [trip.status])

  if (trip.status === 'loading') return <LoadingMessage>{strings.trip.loading}</LoadingMessage>
  if (trip.status === 'error') return <TripLoadError error={trip.error} />
  if (!trip.data || gone) return <TripNotFound />
  return (
    <TripItinerary
      key={reloads}
      trip={trip.data}
      onGone={onGone}
      onReload={() => {
        refocus.current = true
        setReloads((n) => n + 1)
      }}
    />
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
