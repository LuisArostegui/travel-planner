import { useId, useRef, useState, type KeyboardEvent } from 'react'
import {
  formatCoordinates,
  mapsLinks,
  readableLocation,
  type Location,
  type MapsLinks,
} from '../../domain'
import { strings } from '../../shared/strings'
import { useOnlineStatus } from '../../shared/useOnlineStatus'
import { ui } from '../../shared/ui'

const copy = strings.location
const APPS: readonly (keyof MapsLinks)[] = ['google', 'apple', 'waze']
const pill =
  'inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-abismo bg-papel px-4 font-bold'

/**
 * A saved location (TP-20): its address or coordinates, "Abrir en…" with Google Maps, Apple
 * Maps and Waze (web links that open the app when installed), and "Copiar coordenadas" when
 * there are coordinates. Escape closes the list and returns focus to its button without
 * reaching the surrounding form. Reused by stays in TP-23.
 */
export function LocationActions({
  location,
  announce,
}: {
  location: Location
  announce: (text: string) => void
}) {
  const labelId = useId()
  const listId = useId()
  const toggleId = useId()
  const offlineId = useId()
  const online = useOnlineStatus()
  const toggle = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [copyNote, setCopyNote] = useState('')
  // A stored location with only a maps link is read with the field's parser (schema v1).
  const readable = readableLocation(location)
  const links = mapsLinks(readable)
  const { coordinates, address } = readable
  if (!links) return null

  const coordinatesText = coordinates ? formatCoordinates(coordinates) : undefined

  async function copyCoordinates() {
    if (!coordinatesText) return
    let text: string
    try {
      await navigator.clipboard.writeText(coordinatesText)
      text = copy.copied
    } catch {
      text = copy.copyFailed(coordinatesText)
    }
    announce(text)
    setCopyNote(text)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      toggle.current?.focus()
    }
  }

  return (
    <div className="flex flex-col gap-2" onKeyDown={onKeyDown}>
      <div id={labelId}>
        {address && <p className="font-bold wrap-anywhere">{address}</p>}
        {coordinatesText && (
          <p className={address ? 'text-meta text-pizarra tabular-nums' : 'font-bold tabular-nums'}>
            {coordinatesText}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          ref={toggle}
          id={toggleId}
          type="button"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-describedby={online ? labelId : `${labelId} ${offlineId}`}
          onClick={() => {
            setOpen((current) => !current)
          }}
          className={`${ui.secondaryAction} border-2 border-grava`}
        >
          {copy.openIn}
        </button>
        {coordinatesText && (
          <button
            type="button"
            onClick={() => void copyCoordinates()}
            aria-describedby={labelId}
            className={`${ui.secondaryAction} border-2 border-grava`}
          >
            {copy.copyCoordinates}
          </button>
        )}
      </div>
      {!online && (
        <p id={offlineId} className="text-meta text-pizarra">
          {strings.offline.mapsNeedConnection}
        </p>
      )}
      {open && (
        <ul id={listId} role="list" aria-labelledby={toggleId} className="flex flex-wrap gap-2">
          {APPS.map((app) => (
            <li key={app}>
              <a
                href={links[app]}
                target="_blank"
                rel="noopener noreferrer"
                aria-describedby={online ? undefined : offlineId}
                className={pill}
              >
                {copy.apps[app]} <span className="sr-only">{strings.newTab}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {copyNote && (
        <p aria-hidden="true" className="text-meta text-pizarra">
          {copyNote}
        </p>
      )}
    </div>
  )
}
