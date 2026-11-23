import { BackLink } from '../shared/BackLink'
import { PageTitle } from '../shared/PageTitle'
import { strings } from '../shared/strings'
import { useDocumentTitle } from '../shared/useDocumentTitle'

export function NotFoundPage() {
  useDocumentTitle(strings.notFound.title)

  return (
    <>
      <BackLink />
      <PageTitle className="mt-4 font-display text-section">{strings.notFound.title}</PageTitle>
      <p className="mt-2 text-pizarra">{strings.notFound.body}</p>
    </>
  )
}
