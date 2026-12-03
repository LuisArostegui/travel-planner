import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { dayMapLine, dayMapPins, type MapStop } from '../../domain'
import { AlertIcon } from '../../shared/StatusMessage'
import { strings } from '../../shared/strings'
import type { DayMapHandle } from './leafletMap'

const copy = strings.dayMap

const zoomButton =
  'flex size-11 items-center justify-center rounded-xl border-2 border-abismo bg-papel'

function ZoomIcon({ plus }: { plus: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-5 fill-none stroke-abismo stroke-3"
      strokeLinecap="round"
    >
      <path d={plus ? 'M12 5v14M5 12h14' : 'M5 12h14'} />
    </svg>
  )
}

/**
 * The map of one day's located stops (TP-30). Leaflet loads on demand, only while online and
 * only when the day has a pin; the zoom buttons and the credit are React's, over the map.
 * A map that is already on screen stays through an offline period and refreshes on return.
 */
export function DayMapCanvas({
  stops,
  dayNumber,
  online,
}: {
  stops: readonly MapStop[]
  dayNumber: number
  online: boolean
}) {
  const container = useRef<HTMLDivElement>(null)
  const zoomControls = useRef<HTMLDivElement>(null)
  const credit = useRef<HTMLSpanElement>(null)
  const map = useRef<DayMapHandle>(undefined)
  const wasOnline = useRef(online)
  const [failed, setFailed] = useState(false)
  const [ready, setReady] = useState(false)
  const pins = useMemo(() => dayMapPins(stops), [stops])
  const line = useMemo(() => dayMapLine(stops), [stops])

  // Created inside the import's chain, so a throwing map shows the message instead of crashing.
  useEffect(() => {
    if (!online || map.current) return
    let cancelled = false
    import('./leafletMap')
      .then(({ createDayMap }) => {
        const element = container.current
        if (cancelled || !element) return
        // The controls go on screen first: the map measures them to keep its markers clear.
        flushSync(() => {
          setReady(true)
        })
        const controls = [zoomControls.current, credit.current].filter(
          (control) => control !== null,
        )
        map.current = createDayMap(element, { pins, line }, setFailed, controls)
        setFailed(false)
      })
      .catch(() => {
        if (cancelled) return
        setReady(false)
        setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [online, pins, line])

  useEffect(() => {
    if (online && !wasOnline.current) map.current?.refresh()
    wasOnline.current = online
  }, [online])

  useEffect(
    () => () => {
      map.current?.destroy()
      map.current = undefined
    },
    [],
  )

  return (
    <div className="flex flex-col gap-3">
      <div className="relative h-72 max-h-[60dvh] rounded-2xl border-2 border-grava bg-niebla md:h-96">
        {/* Leaflet owns this element; `isolate` keeps the map's inner z-indexes inside it. Its
            stylesheet clips the tiles to the corners and this box does not clip, so the focus
            outline stays visible. */}
        <div
          ref={container}
          role="group"
          aria-label={copy.mapLabel(dayNumber)}
          className="absolute inset-0 isolate rounded-2xl"
        />
        {!online && !ready && (
          <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-pizarra">
            {strings.offline.mapsNeedConnection}
          </p>
        )}
        {ready && (
          <>
            <div ref={zoomControls} className="absolute top-2 right-2 z-10 flex flex-col gap-2">
              <button
                type="button"
                aria-label={copy.zoomIn}
                onClick={() => map.current?.zoomIn()}
                className={zoomButton}
              >
                <ZoomIcon plus />
              </button>
              <button
                type="button"
                aria-label={copy.zoomOut}
                onClick={() => map.current?.zoomOut()}
                className={zoomButton}
              >
                <ZoomIcon plus={false} />
              </button>
            </div>
            {/* The hit area is 44 px; the visible credit stays small in the corner. */}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noopener noreferrer"
              className="absolute right-0 bottom-0 z-10 flex min-h-11 min-w-11 items-end justify-end rounded-br-xl"
            >
              <span
                ref={credit}
                className="flex min-h-6 items-center rounded-tl-xl rounded-br-xl bg-papel px-2 text-label underline"
              >
                {copy.attribution}
              </span>
            </a>
          </>
        )}
      </div>
      {!online && ready && (
        <p role="status" className="text-meta text-pizarra">
          {strings.offline.mapsNeedConnection}
        </p>
      )}
      {failed && online && (
        <p
          role="alert"
          className="flex gap-3 rounded-xl border-l-4 border-alerta bg-alerta-clara p-4 text-alerta"
        >
          <AlertIcon />
          {copy.failed}
        </p>
      )}
    </div>
  )
}
