import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { useTripRepository } from '../../app/repositoryContext'
import { describeWriteFailure } from '../../persistence'
import {
  groupTrips,
  localIsoDate,
  tripDayCount,
  tripDayNumber,
  tripDisplayName,
  type IsoDate,
  type Trip,
} from '../../domain'
import { formatTripDates } from '../../shared/format'
import { PageTitle } from '../../shared/PageTitle'
import { LoadingMessage } from '../../shared/StatusMessage'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { useLoad } from '../../shared/useLoad'
import { useRefreshOnReturn } from '../../shared/useRefreshOnReturn'
import { LocalImportNotice } from '../sync/LocalImportNotice'
import { ExportButton } from '../backup/ExportButton'
import { ImportButton } from '../backup/ImportButton'
import { LastBackup } from '../backup/LastBackup'
import { StorageProblem } from './StorageProblem'
import { UndoToast } from './recentlyDeleted'
import { useRecentlyDeleted } from './recentlyDeletedContext'

/**
 * Used until the toast is measured (first frame, or no ResizeObserver): roughly the offer toast's
 * height plus its offset above the bottom, so the last card is never covered meanwhile.
 */
const FALLBACK_CLEARANCE_PX = 160
/** Gap between the last card and the toast, one step of the 4 px scale (16). */
const CLEARANCE_GAP_PX = 16

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/**
 * My trips (`/`). Trips are grouped into in progress, upcoming, undated and past (D-29), and
 * trips in progress come first with "Ver hoy" (D-35). Today is the device's local date,
 * worked out once per render and passed to the pure `groupTrips`.
 */
export function HomePage() {
  useDocumentTitle(strings.home.title)
  const repository = useTripRepository()
  const [refresh, setRefresh] = useState(0)
  const [backupKey, setBackupKey] = useState(0)
  const [restored, setRestored] = useState<Trip | null>(null)
  const [imported, setImported] = useState<Trip[] | null>(null)
  // The trip whose link takes focus once after an import; cleared so later reloads leave focus alone.
  const [focusImported, setFocusImported] = useState<string | null>(null)
  // Written trips waiting one commit before they are announced, so a repeat import with the same
  // count still changes the live region's text.
  const [toAnnounce, setToAnnounce] = useState<Trip[] | null>(null)
  // Count of trips just added from this device to the account, announced in the status below.
  const [localNote, setLocalNote] = useState(0)
  const [localToAnnounce, setLocalToAnnounce] = useState<number | null>(null)
  // Reloads after a local import go through `useLoad`'s refresh, so the list never flashes the loading state.
  const [importReloads, setImportReloads] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  // While a backup import dialog is open, the branch that holds its button stays on screen even
  // if a refresh adds the first trip or removes the last one, so the dialog keeps its file.
  const [importFrom, setImportFrom] = useState<'empty' | 'list' | null>(null)
  const { trip: offered } = useRecentlyDeleted()
  const [toastCovers, setToastCovers] = useState<number | null>(null)
  const location = useLocation()
  // The key changes on every navigation, so reaching `/` again (even from `/`) reloads the list.
  const returned = useRefreshOnReturn()
  const trips = useLoad(
    `trips:${location.key}:${String(refresh)}`,
    () => repository.listTrips(),
    returned + importReloads,
  )
  // The flag is `true` when data was set aside and `false` when there was nothing to set aside.
  const hasReset = isObject(location.state) && typeof location.state.storageReset === 'boolean'
  const wasReset = isObject(location.state) && location.state.storageReset === true
  // A stale flag (Back or reload) must not contradict a list that fails to load again.
  const loaded = trips.status === 'success'
  // The live region mounts empty and gets its text one commit later, so it is announced.
  const [ready, setReady] = useState(false)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- deliberate second commit
    setReady(true)
  }, [])

  // After "Empezar de nuevo" (whatever it found) focus the heading once per navigation, when the
  // list has settled. The ref keeps later reloads on the same navigation (Deshacer) from taking
  // focus back. The flag lives in history state, so Back or a reload to this entry repeats it.
  const focusedKey = useRef<string | null>(null)
  useEffect(() => {
    if (!hasReset || !loaded || focusedKey.current === location.key) return
    focusedKey.current = location.key
    document.querySelector<HTMLElement>('main h1')?.focus()
  }, [location.key, hasReset, loaded])

  // After an undo the list reloads; the restored trip's link takes focus so the user lands on it.
  useEffect(() => {
    if (trips.status !== 'success' || !restored) return
    list.current?.querySelector<HTMLAnchorElement>(`a[href="/trips/${restored.id}"]`)?.focus()
  }, [trips.status, restored])

  // Same after an import: the first imported trip's link takes focus once the list is back, and
  // only once, so a later reload does not take focus back.
  useEffect(() => {
    if (trips.status !== 'success' || !focusImported) return
    list.current?.querySelector<HTMLAnchorElement>(`a[href="/trips/${focusImported}"]`)?.focus()
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot focus target
    setFocusImported(null)
  }, [trips.status, focusImported])

  // Second commit of an import: the cleared region gets its text, so it is announced every time.
  useEffect(() => {
    if (!toAnnounce) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- deliberate second commit
    setImported(toAnnounce)
    setToAnnounce(null)
  }, [toAnnounce])

  // Same two-commit pattern for a local import, so a repeat with the same count is announced again.
  useEffect(() => {
    if (localToAnnounce === null) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- deliberate second commit
    setLocalNote(localToAnnounce)
    setLocalToAnnounce(null)
  }, [localToAnnounce])

  function handleImported(written: Trip[]) {
    // The list unmounts while it reloads: park focus on the heading until the link exists.
    document.querySelector<HTMLElement>('main h1')?.focus()
    setRestored(null)
    setLocalNote(0)
    setLocalToAnnounce(null)
    setImported(null)
    setToAnnounce(written)
    setFocusImported(written[0]?.id ?? null)
    setRefresh((n) => n + 1)
  }

  const hasTrips = trips.status === 'success' && trips.data.length > 0
  const showList = importFrom === null ? hasTrips : importFrom === 'list'
  const shownList = useRef(showList)
  useLayoutEffect(() => {
    const swapped = shownList.current !== showList
    shownList.current = showList
    const active = document.activeElement
    if (swapped && (active === null || active === document.body)) {
      document.querySelector<HTMLElement>('main h1')?.focus()
    }
  }, [showList])

  return (
    <>
      <PageTitle className="font-display text-section">{strings.home.title}</PageTitle>
      <p className="mt-1 text-meta text-pizarra">{strings.home.intro}</p>

      {/* The notice already moved focus to the heading; only the list needs to reload. */}
      <LocalImportNotice
        onImported={(written) => {
          // The most recent event wins: clear the backup message, then announce this one.
          setImported(null)
          setToAnnounce(null)
          setLocalNote(0)
          setLocalToAnnounce(written.length)
          setImportReloads((n) => n + 1)
        }}
      />

      {/* Right after the intro in DOM order so keyboard users reach Deshacer before the trip links. */}
      <UndoToast
        onClearance={setToastCovers}
        onRestoreFailed={(error) => {
          // Unreadable data: reload the list in place so the recovery panel shows. A page reload
          // would lose the deleted trip, which only lives in memory.
          if (describeWriteFailure(error) === 'unreadable') setRefresh((n) => n + 1)
        }}
        onRestored={(trip) => {
          // The list unmounts while it reloads: park focus on the heading until the link exists.
          document.querySelector<HTMLElement>('main h1')?.focus()
          setImported(null)
          setToAnnounce(null)
          setLocalNote(0)
          setLocalToAnnounce(null)
          setFocusImported(null)
          setRestored(trip)
          setRefresh((n) => n + 1)
        }}
      />

      {trips.status === 'loading' && <LoadingMessage>{strings.home.loading}</LoadingMessage>}
      {trips.status === 'error' && (
        <StorageProblem
          error={trips.error}
          fallbackTitle={strings.loadError.title}
          fallbackBody={strings.loadError.body}
        />
      )}
      {/* One wrapper for loading and loaded, so the import status stays mounted while the list reloads. */}
      <div ref={list}>
        {/* A single picker owns the file and its feedback across both home layouts. */}
        {(loaded || importFrom !== null) && (
          <section
            aria-labelledby={showList ? undefined : 'empty-title'}
            className={showList ? undefined : 'mt-12 max-w-2xl'}
          >
            {!showList && <EmptyStateIntro />}
            <div
              className={
                showList
                  ? 'mt-4 flex flex-wrap items-center gap-x-4 gap-y-2'
                  : 'mt-6 flex flex-col items-start gap-3 md:flex-row md:items-center'
              }
            >
              {showList ? (
                <>
                  {/* Own line on phones, so both backup buttons stay side by side. */}
                  <LastBackup refreshKey={backupKey} className="max-md:basis-full" />
                  <ExportButton
                    inRow
                    scope="all"
                    onExported={() => {
                      setBackupKey((n) => n + 1)
                    }}
                  />
                </>
              ) : (
                <Link to="/trips/new" className={`${ui.primaryAction} hidden md:inline-flex`}>
                  {strings.nav.newTrip}
                </Link>
              )}
              <ImportButton
                inRow={showList}
                label={showList ? strings.backup.importOpen : strings.backup.importEmpty}
                onImported={handleImported}
                onDialogChange={(open) => {
                  // A refresh can change the layout revealed when the dialog closes.
                  if (!open && showList !== hasTrips) {
                    document.querySelector<HTMLElement>('main h1')?.focus()
                  }
                  setImportFrom(open ? (showList ? 'list' : 'empty') : null)
                }}
              />
            </div>
          </section>
        )}
        {/* The import result stays visible: a replacement can leave the list looking the same. */}
        {/* Always rendered (no `display: none` while empty), so screen readers announce the text. */}
        <p role="status" className="mt-2 text-meta text-pizarra empty:mt-0">
          {ready && imported
            ? strings.backup.imported(imported.length)
            : ready && localNote > 0
              ? strings.sync.import.done(localNote)
              : ''}
        </p>
        {trips.status === 'success' && showList && <TripGroupsView trips={trips.data} />}
      </div>

      {/* The toast is fixed, so reserve its height after the list to keep the last card reachable. */}
      {offered && (
        <div
          aria-hidden="true"
          data-testid="toast-clearance"
          style={{ height: (toastCovers || FALLBACK_CLEARANCE_PX) + CLEARANCE_GAP_PX }}
        />
      )}

      <p role="status" className="sr-only">
        {!ready
          ? ''
          : restored
            ? strings.undoDelete.restored(tripDisplayName(restored))
            : wasReset && trips.status === 'success' && trips.data.length === 0
              ? strings.storage.reset.done
              : ''}
      </p>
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

/** Decorative route from the canvas: a yellow first station, then two white ones on a dashed line. */
function EmptyRoute() {
  return (
    <div aria-hidden="true" className="relative flex w-full max-w-90 items-center justify-between">
      <span className="absolute inset-x-3 top-1/2 border-t-4 border-dashed border-grava" />
      <span className="relative size-8 rounded-full border-4 border-abismo bg-senal" />
      <span className="relative size-5 rounded-full border-2 border-abismo bg-papel" />
      <span className="relative size-5 rounded-full border-2 border-abismo bg-papel" />
    </div>
  )
}

function EmptyStateIntro() {
  return (
    <>
      <EmptyRoute />
      <h2 id="empty-title" className="mt-6 font-display text-card text-balance wrap-anywhere">
        {strings.home.emptyTitle}
      </h2>
      <p className="mt-4 text-body">{strings.home.emptyBody}</p>
      <p className="mt-2 text-meta text-pizarra">{strings.home.storageNote}</p>
    </>
  )
}

const groupOrder = ['inProgress', 'upcoming', 'undated', 'past'] as const

function TripGroupsView({ trips }: { trips: Trip[] }) {
  const today = localIsoDate(new Date())
  const groups = groupTrips(trips, today)

  return (
    <div>
      {groupOrder
        .filter((key) => groups[key].length > 0)
        .map((key) => (
          <section key={key} aria-labelledby={`group-${key}`} className="mt-12 first:mt-8">
            <h2 id={`group-${key}`} className="font-display text-day">
              {strings.home.groups[key]}
            </h2>
            {/* In-progress cards stack in one column: their destination needs the full width. */}
            <ul
              className={`mt-4 grid grid-cols-1 gap-3 ${key === 'inProgress' ? '' : 'md:grid-cols-2'}`}
            >
              {groups[key].map((trip) => (
                // In two-column groups a lone last card spans both, as the canvas draws single cards.
                <li
                  key={trip.id}
                  className={`min-w-0 ${key === 'inProgress' ? '' : 'md:last:odd:col-span-2'}`}
                >
                  {key === 'inProgress' ? (
                    <InProgressCard trip={trip} today={today} />
                  ) : (
                    <TripCard trip={trip} variant={key} />
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
    </div>
  )
}

function InProgressCard({ trip, today }: { trip: Trip; today: IsoDate }) {
  const name = tripDisplayName(trip)
  const day = tripDayNumber(trip, today)
  const total = tripDayCount(trip)

  return (
    <div className="rounded-3xl bg-papel p-6 ring-3 ring-abismo">
      <Link to={`/trips/${trip.id}`} className="group block rounded-xl">
        {day !== null && (
          <span className="inline-flex min-h-8 items-center gap-2 rounded-full bg-senal-clara px-3 text-label font-bold">
            <span
              aria-hidden="true"
              className="size-3 rounded-full border-2 border-abismo bg-senal"
            />
            {strings.home.todayTag(day, total)}
          </span>
        )}
        <h3 className="mt-4 font-display text-destination wrap-anywhere group-hover:underline">
          {name}
        </h3>
        <span className="mt-2 block text-body tabular-nums">
          {trip.dates ? formatTripDates(trip.dates) : strings.trip.undated}
        </span>
      </Link>
      <Link
        to={`/trips/${trip.id}`}
        className={`${ui.primaryAction} mt-6 flex w-full md:inline-flex md:w-auto`}
      >
        <span>
          {strings.home.seeToday}{' '}
          <span className="sr-only">{strings.home.seeTodayContext(name)}</span>
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-5 fill-none stroke-senal"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      </Link>
    </div>
  )
}

const cardVariants = {
  upcoming: { box: 'bg-papel', name: 'text-card' },
  undated: { box: 'border-2 border-dashed border-grava', name: 'text-card' },
  past: { box: 'bg-pasado', name: 'text-section' },
} as const

/**
 * `grid-cols-1` sizes the mobile column to the viewport (`minmax(0, 1fr)`) instead of to the
 * longest word, and names wrap anywhere, so a long unbroken name never widens the page.
 */
function TripCard({ trip, variant }: { trip: Trip; variant: keyof typeof cardVariants }) {
  const styles = cardVariants[variant]
  return (
    <Link to={`/trips/${trip.id}`} className={`group block h-full rounded-2xl p-6 ${styles.box}`}>
      <h3 className={`font-display ${styles.name} wrap-anywhere group-hover:underline`}>
        {tripDisplayName(trip)}
      </h3>
      <span className="mt-2 block text-meta tabular-nums text-pizarra">
        {trip.dates ? formatTripDates(trip.dates) : strings.trip.undated}
      </span>
    </Link>
  )
}
