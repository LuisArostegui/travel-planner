import { useId } from 'react'
import { linkDomain, type Link } from '../../domain'
import { strings } from '../../shared/strings'
import { useOnlineStatus } from '../../shared/useOnlineStatus'

function ExternalIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-4 shrink-0 fill-none stroke-current stroke-2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </svg>
  )
}

/**
 * Saved links (TP-22), in their order: the label, or the domain when there is none. Each opens
 * in a new tab with `rel="noopener noreferrer"`. Reused by stays in TP-23.
 */
export function LinkList({ links }: { links: readonly Link[] }) {
  const titleId = useId()
  const offlineId = useId()
  const online = useOnlineStatus()
  if (links.length === 0) return null
  return (
    <div>
      <p id={titleId} className="text-meta font-bold">
        {strings.links.savedTitle}
      </p>
      {!online && (
        <p id={offlineId} className="text-meta text-pizarra">
          {strings.offline.linksNeedConnection}
        </p>
      )}
      <ul role="list" aria-labelledby={titleId} className="flex flex-col">
        {links.map((link) => (
          <li key={link.id}>
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-describedby={online ? undefined : offlineId}
              className="inline-flex min-h-11 items-center gap-2 font-bold underline underline-offset-4 wrap-anywhere"
            >
              <span>
                {link.label ?? linkDomain(link.url)}
                {link.label && (
                  <span className="font-normal text-pizarra"> · {linkDomain(link.url)}</span>
                )}
              </span>
              <ExternalIcon /> <span className="sr-only">{strings.newTab}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}
