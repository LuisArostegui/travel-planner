import { BackLink } from '../../shared/BackLink'
import { PageTitle } from '../../shared/PageTitle'
import { strings } from '../../shared/strings'
import { useDocumentTitle } from '../../shared/useDocumentTitle'

/** New trip (`/trips/new`). The form and its validation arrive in TP-09. */
export function NewTripPage() {
  useDocumentTitle(strings.newTrip.title)

  return (
    <>
      <BackLink />
      <PageTitle className="mt-4 font-display text-section">{strings.newTrip.title}</PageTitle>
      <p className="mt-4 max-w-prose text-pizarra">{strings.newTrip.comingSoon}</p>
    </>
  )
}
