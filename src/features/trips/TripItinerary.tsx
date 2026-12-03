import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useLocation } from 'react-router'
import {
  findActivitiesOnDay,
  findIdeas,
  isFindActive,
  dismissNight,
  isNightToCover,
  nightsToCoverCount,
  placeActivity,
  removeStay,
  restoreActivity,
  restoreStay,
  stayLanes,
  returnToIdeas,
  updateActivity,
  type DayStop,
  type Stay,
  type Activity,
  type ActivityDetails,
  tripDayCount,
  tripDays,
  tripDisplayName,
  todayInTrip,
  tripBudget,
  type Id,
  type IsoDate,
  type Trip,
  type TripDay,
} from '../../domain'
import { useFixedBarClearance } from '../../shared/useFixedBarClearance'
import { BackLink } from '../../shared/BackLink'
import { formatTripDates } from '../../shared/format'
import { TripBudgetSummary } from './TripBudgetSummary'
import { PageTitle } from '../../shared/PageTitle'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { useNow } from '../../shared/useNow'
import { CLOCK_OWNED, focusedInClockOwned, focusedWithin, lostFocus } from '../../shared/focusLoss'

import { ActivityFindBar } from './ActivityFindBar'
import { DayMapDialog } from './DayMapDialog'
import { PlaceIdeaDialog } from './PlaceIdeaDialog'
import { StayDialog, type StayDialogMode } from './StayDialog'
import { stayRangeEnds } from './stayForm'
import { writeFailureNotice } from './storageCopy'
import { PendingNights } from './PendingNights'
import { RouteDayPicker } from './RouteDayPicker'
import { TripDaySection } from './TripDaySection'
import { IDEAS_HEADING_ID, TripIdeas } from './TripIdeas'
import { TripChecklist } from './TripChecklist'
import { TripInfo } from './TripInfo'
import { ExportButton } from '../backup/ExportButton'
import { TripNotice, type Notice } from './TripNotice'
import { useActivityFind } from './useActivityFind'
import { useRefreshOnReturn } from '../../shared/useRefreshOnReturn'
import { useTripWrites, type WriteResult } from './useTripWrites'

/** Longest route drawing: 360 ms per segment plus 12 staggered steps of 90 ms (index.css). */
const ROUTE_DRAW_MS = 1500

/** A trip can span millions of days; the route draws at most this many (TP-12). */
export const ROUTE_DAY_LIMIT = 366

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false
}

/**
 * The one open panel of the page: a day's quick-add form (or Ideas' when `date` is `null`) or an
 * activity's edit form.
 */
export type OpenPanel = { kind: 'add'; date: IsoDate | null } | { kind: 'edit'; id: Id } | null

/** Mobile tabs (D-46); desktop shows every section at once. */
export type TripTab = 'route' | 'ideas' | 'info'
const TABS: readonly TripTab[] = ['route', 'ideas', 'info']

/** Focuses the card of an activity by its toggle button; true when it is on the page. */
function focusActivity(id: Id, options: { scroll?: boolean } = {}): boolean {
  const button = [...document.querySelectorAll<HTMLElement>('[data-opener]')].find(
    (element) => element.dataset.opener === `activity-${id}`,
  )
  if (!button) return false
  if (options.scroll) {
    button.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }
  button.focus({ preventScroll: options.scroll === true })
  return true
}

/**
 * Trip view: destination, dates and one section per day, with activities added in place. A
 * trip in progress opens on today (scroll, and focus when the app just navigated here) and
 * offers a "Hoy" button. `LoadedTrip` keys it by the reload counter, so "Recargar el viaje" restarts it.
 */
export function TripItinerary({
  trip: loaded,
  onReload,
  onGone,
}: {
  trip: Trip
  onReload: () => void
  /** A refresh found the trip deleted elsewhere: the page shows its not-found state. */
  onGone?: () => void
}) {
  const [panel, setPanel] = useState<OpenPanel>(null)
  // `idea` already carries the draft from its edit form; `details` is that draft, saved with the move.
  const [placing, setPlacing] = useState<{
    idea: Activity
    details: ActivityDetails
    opener: HTMLElement
  } | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [highlightedId, setHighlightedId] = useState<Id>()
  const [stayDialog, setStayDialog] = useState<{
    mode: StayDialogMode
    opener: HTMLElement
  } | null>(null)
  const [mapDialog, setMapDialog] = useState<{ day: TripDay; opener: HTMLElement } | null>(null)
  const refresh = useRefreshOnReturn()
  // A newer version is adopted only when nothing is being edited: no form or dialog is open and no
  // text field in the page has focus (D-94). Read when the refresh starts and when it arrives.
  const { trip, pending, write, adopted, gone } = useTripWrites(loaded, {
    refresh,
    hold: () =>
      panel !== null ||
      placing !== null ||
      stayDialog !== null ||
      mapDialog !== null ||
      // Any open dialog (delete confirmations included), an open edit form (notes, contacts),
      // focus inside any form (its save button included) or a focused text field. Quick-add forms
      // are always on the page, so they hold only while focused.
      !!document.querySelector(
        'dialog[open], [role="dialog"], [aria-modal="true"], [data-holds-refresh], main form:focus-within, main :is(input, textarea, select):focus',
      ),
  })
  const [status, setStatus] = useState('')
  useEffect(() => {
    if (gone) onGone?.()
  }, [gone, onGone])
  // Add buttons unmount while their form is open, so focus returns to the opener by its key.
  const openerKey = useRef<string | null>(null)
  const name = tripDisplayName(trip)
  useDocumentTitle(name)
  const location = useLocation()
  const todayRef = useRef<HTMLHeadingElement>(null)
  const findControls = useActivityFind()
  const { find } = findControls
  // An undated trip has no route: it opens on Ideas (D-29).
  const [tab, setTab] = useState<TripTab>(loaded.dates ? 'route' : 'ideas')
  // The route draws itself once, when the trip opens (D-64). Phone tabs hide the route with
  // display: none, which would restart the CSS animation on every return to "Ruta", so the
  // animation is switched off as soon as the tab changes, or once the longest stagger is over.
  const [routeDrawn, setRouteDrawn] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setRouteDrawn(true)
    }, ROUTE_DRAW_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [])
  /** Every tab change goes through here, so leaving "Ruta" ends the opening animation for good. */
  function selectTab(next: TripTab) {
    setRouteDrawn(true)
    setTab(next)
  }
  const { attachBar, style: barClearance } = useFixedBarClearance()

  const today = useNow('day').date
  const days = tripDays(trip, ROUTE_DAY_LIMIT)
  const found = todayInTrip(trip, today)
  const todayDay = found && found.number <= ROUTE_DAY_LIMIT ? found : undefined
  const total = tripDayCount(trip)
  const datedActivities = days.reduce(
    (sum, day) => sum + trip.activities.filter((a) => a.date === day.date).length,
    0,
  )
  const ideaCount = trip.activities.filter((a) => a.date === null).length
  const uncoveredCount = nightsToCoverCount(trip)
  const lanes = stayLanes(trip.stays)
  // Stays that start after the last drawn day have no row to open them from (TP-12 limit).
  const lastDrawn = days.at(-1)?.date
  const staysBeyond = lastDrawn ? trip.stays.filter((s) => s.checkIn > lastDrawn) : []
  const routeMatches = isFindActive(find)
    ? days.reduce((sum, day) => sum + findActivitiesOnDay(trip, day.date, find).length, 0)
    : datedActivities
  const ideaMatches = isFindActive(find) ? findIdeas(trip, find).length : ideaCount
  const matching = routeMatches + ideaMatches

  // Search and filters cover the route and Ideas (TP-21).
  const showBar = datedActivities + ideaCount > 0 || isFindActive(find)
  // The toolbar leaves with the find on a trip without activities (text deleted, last category
  // off, clear): focus would fall to the body, so it moves to the first day.
  const barWasShown = useRef(showBar)
  useEffect(() => {
    const was = barWasShown.current
    barWasShown.current = showBar
    if (was && !showBar && (!document.activeElement || document.activeElement === document.body)) {
      ;(document.getElementById('day-1') ?? document.getElementById(IDEAS_HEADING_ID))?.focus()
    }
  }, [showBar])

  // Once per navigation to this trip. Child effects run first, so `PageTitle` has already
  // moved focus from `main` to the `h1`; focus then follows the view to today's heading.
  // Search and filter changes replace the location with `state.find`; they are not navigation.
  // The first run after mount always lands on today: history state survives reload and Back.
  const isFindChange = useRef(false)
  const mounted = useRef(false)
  const findChange = (location.state as { find?: boolean } | null)?.find === true
  useEffect(() => {
    isFindChange.current = findChange
  })
  useEffect(() => {
    const skip = mounted.current && isFindChange.current
    mounted.current = true
    if (skip) return
    const heading = todayRef.current
    if (!heading) return
    heading.scrollIntoView({ block: 'start', behavior: 'auto' })
    const active = document.activeElement
    if (active?.tagName === 'H1' || active === heading.closest('main')) {
      heading.focus({ preventScroll: true })
    }
  }, [location.key, trip.id])

  // At midnight the clock can remove the focused control (the "Hoy" button when the trip ends,
  // or yesterday's summary): only then does focus land on today's heading, else the trip title,
  // without scrolling. Otherwise the change of day leaves focus where it is.
  // Read while rendering, before the commit, so the effect knows what this update removed.
  // Only the "Hoy" button and the summaries count; other controls are not the clock's to rescue.
  const focusedBefore = focusedInClockOwned()
  const shownToday = useRef(todayDay?.number)
  useLayoutEffect(() => {
    if (shownToday.current === todayDay?.number) return
    shownToday.current = todayDay?.number
    if (!lostFocus(focusedBefore)) return
    const target = todayRef.current ?? document.querySelector<HTMLElement>('main h1')
    target?.focus({ preventScroll: true })
  }, [todayDay?.number, focusedBefore])

  // A refresh can remove the focused night or the focused day of the selector. Read before the
  // commit, like the midnight rescue above; only focus inside those two counts, so the stay dialog
  // is never touched. Unlike at midnight, the page scrolls if the new target is off screen.
  const active = typeof document === 'undefined' ? null : document.activeElement
  const focusedPending = focusedWithin(active?.closest('[data-pending-nights]'))
  const focusedDay = focusedWithin(active?.closest('[data-day-picker]'))
  useLayoutEffect(() => {
    if (lostFocus(focusedPending)) pendingFallback()?.focus()
    if (lostFocus(focusedDay)) dayPickerFallback()?.focus()
  })

  /** Polite status for a change; cleared first so a repeated message is read again. */
  function announce(text: string) {
    flushSync(() => {
      setStatus('')
    })
    setStatus(text)
  }

  function handleOpen(next: OpenPanel, opener: HTMLElement) {
    if (pending) return
    openerKey.current = opener.dataset.opener ?? null
    setPanel(next)
  }

  function handleClose() {
    if (pending) return
    const closing = panel
    flushSync(() => {
      setPanel(null)
    })
    const opener = [...document.querySelectorAll<HTMLElement>('[data-opener]')].find(
      (element) => element.dataset.opener === openerKey.current,
    )
    if (opener) {
      opener.focus()
      return
    }
    // The card is gone (a search hid it while its panel was open): land on its day or Ideas.
    if (closing?.kind === 'edit') {
      const date = trip.activities.find((a) => a.id === closing.id)?.date
      if (date === null) {
        document.getElementById(IDEAS_HEADING_ID)?.focus()
        return
      }
      const day = days.find((d) => d.date === date)
      if (day) document.getElementById(`day-${String(day.number)}`)?.focus()
    }
  }

  /** Shows a notice; "Cerrar aviso" later returns focus to where it is now. */
  // Newer versions adopted when the current notice was shown: its "Deshacer" holds copies of the
  // older version and must not be applied over a version adopted since.
  const noticeAdopted = useRef(0)
  function showNotice(next: Notice) {
    noticeAdopted.current = adopted
    setNotice({ returnFocus: document.activeElement as HTMLElement | null, ...next })
  }

  function showFailure(result: WriteResult) {
    if (!result.ok && result.failure.kind !== 'busy') {
      showNotice({ text: writeFailureNotice(result.failure), tone: 'error' })
    }
  }

  /**
   * Writes from the sections (stops, ideas, stays, trip info). Any saved change drops the current
   * notice, so "Deshacer" never restores a copy that a later change made stale.
   */
  async function writeChange(next: Trip): Promise<WriteResult> {
    const result = await write(next)
    if (result.ok) setNotice(null)
    return result
  }

  /** Focuses an activity's card, else (hidden by a find) its day heading with a note. */
  function focusActivityOrDay(activity: Activity) {
    if (focusActivity(activity.id, { scroll: true })) return
    const day = days.find((d) => d.date === activity.date)
    if (day) document.getElementById(`day-${String(day.number)}`)?.focus()
    announce(strings.find.hidden)
  }

  /**
   * "Colocar" in the dialog: the idea joins the day; focus moves on to the next idea so sorting
   * can continue (else the previous one, else "Nueva idea"). On phones the page stays on Ideas,
   * with "Deshacer" and "Ver en la ruta" (D-31).
   */
  async function placeIdea(
    { idea, details }: { idea: Activity; details: ActivityDetails },
    date: IsoDate,
    time: string | undefined,
  ) {
    const visible = findIdeas(trip, find)
    const index = visible.findIndex((a) => a.id === idea.id)
    const next = visible[index + 1] ?? visible[index - 1]
    // The draft of the open form is saved with the move: unsaved edits are never discarded.
    const edited = updateActivity(trip, idea.id, details)
    const result = await write(placeActivity(edited, idea.id, date, time))
    if (result.ok) {
      flushSync(() => {
        setPlacing(null)
        setPanel(null)
        setHighlightedId(idea.id)
      })
      if (!next || !focusActivity(next.id)) {
        document.querySelector<HTMLElement>('[data-opener="add-idea"]')?.focus()
      }
      const day = days.find((d) => d.date === date)
      showNotice({
        text: strings.ideas.placed(day?.number ?? 0),
        undo: {
          apply: (current) => restoreActivity(current, idea),
          tab: 'ideas',
          focus: () => {
            if (!focusActivity(idea.id)) document.getElementById(IDEAS_HEADING_ID)?.focus()
          },
        },
        showOnRoute: idea.id,
      })
    }
    return result
  }

  /**
   * "Devolver a ideas" with the form's draft saved too: every field is kept; focus lands on the
   * day the activity left. "Deshacer" puts it back as edited.
   */
  async function returnActivity(
    original: Activity,
    details: ActivityDetails,
  ): Promise<WriteResult> {
    const edited = updateActivity(trip, original.id, details)
    const activity = edited.activities.find((a) => a.id === original.id) ?? original
    const result = await write(returnToIdeas(edited, original.id))
    if (result.ok) {
      flushSync(() => {
        setPanel(null)
      })
      const day = days.find((d) => d.date === activity.date)
      if (day) document.getElementById(`day-${String(day.number)}`)?.focus()
      showNotice({
        text: strings.ideas.returned,
        undo: {
          apply: (current) => restoreActivity(current, activity),
          tab: 'route',
          focus: () => {
            setHighlightedId(activity.id)
            focusActivityOrDay(activity)
          },
        },
      })
    }
    return result
  }

  /** Where focus goes when the notice's buttons leave: its return point, else the destination. */
  function focusBack(target: HTMLElement | null | undefined) {
    if (target?.isConnected) target.focus()
    else document.querySelector<HTMLElement>('main h1')?.focus()
  }

  async function undo({ apply, focus, tab: home }: NonNullable<Notice['undo']>) {
    if (noticeAdopted.current !== adopted) {
      showNotice({ text: strings.notice.undoFailed, tone: 'error' })
      return
    }
    let next: Trip
    try {
      next = apply(trip)
    } catch {
      // What the notice would restore is gone or no longer valid.
      showNotice({ text: strings.notice.undoFailed, tone: 'error' })
      return
    }
    const result = await write(next)
    if (!result.ok) {
      showFailure(result)
      return
    }
    const back = notice?.returnFocus
    flushSync(() => {
      setHighlightedId(undefined)
      setNotice({ text: strings.notice.undone, returnFocus: back ?? null })
      // On phones the restored item may live in another tab: show it before focusing it.
      if (home) selectTab(home)
    })
    if (focus) focus()
    else focusBack(back)
  }

  function closeNotice() {
    const back = notice?.returnFocus
    flushSync(() => {
      setNotice(null)
    })
    focusBack(back)
  }

  function openStay(mode: StayDialogMode, opener: HTMLElement) {
    if (!pending) setStayDialog({ mode, opener })
  }

  /** Where focus goes when a pending night is gone: the counter, or "Añadir estancia" without it. */
  function pendingFallback() {
    return (
      document.querySelector<HTMLElement>('[data-opener="pending-nights"]') ??
      document.querySelector<HTMLElement>('[data-opener="add-stay"]') ??
      document.querySelector<HTMLElement>('main h1')
    )
  }

  /** The selector's last day (its buttons are keyed by number, so only the end goes), else the route. */
  function dayPickerFallback() {
    return (
      [...document.querySelectorAll<HTMLElement>('[data-day-picker] button')].at(-1) ??
      document.getElementById('day-1') ??
      document.querySelector<HTMLElement>('main h1')
    )
  }

  /** Focus after the stay dialog goes: its opener, else the stay's first day, else the route. */
  function focusAfterStay(opener: HTMLElement | undefined, stay?: Stay) {
    if (opener?.isConnected) {
      opener.focus()
      return
    }
    // A covered night leaves the pending list: the counter is next, or "Añadir estancia" if it went too.
    if (opener?.dataset.opener?.startsWith('pending-night-')) {
      // Deleting the stay brings the night back with a new button; else the counter, else the add button.
      const next =
        document.querySelector<HTMLElement>(`[data-opener="${opener.dataset.opener}"]`) ??
        pendingFallback()
      next?.focus()
      return
    }
    const day = stay && days.find((d) => d.date === stay.checkIn)
    const target = day
      ? document.getElementById(`day-${String(day.number)}`)
      : document.querySelector<HTMLElement>('[data-opener="add-stay"]')
    target?.focus()
  }

  /** "Borrar estancia": immediate, with "Deshacer"; activities are not touched (journey 3). */
  async function deleteStay(stay: Stay): Promise<WriteResult> {
    const opener = stayDialog?.opener
    const index = trip.stays.findIndex((s) => s.id === stay.id)
    const result = await write(removeStay(trip, stay.id))
    // A failure is shown inside the sheet: the page notice is inert behind the modal.
    if (!result.ok) return result
    flushSync(() => {
      setStayDialog(null)
    })
    focusAfterStay(opener, stay)
    showNotice({
      text: strings.stays.deleted,
      undo: {
        apply: (current) => restoreStay(current, stay, index),
        tab: 'route',
        focus: () => {
          focusAfterStay(undefined, stay)
        },
      },
    })
    return result
  }

  async function dismissNightSlot(date: IsoDate) {
    const result = await writeChange(dismissNight(trip, date))
    if (!result.ok) {
      showFailure(result)
      return
    }
    const day = days.find((d) => d.date === date)
    if (day) document.getElementById(`day-${String(day.number)}`)?.focus()
    announce(strings.stays.nightDismissed)
  }

  function openMap(day: TripDay, opener: HTMLElement) {
    if (!pending) setMapDialog({ day, opener })
  }

  /** A row of the day map: the dialog is already closed, so focus lands on the route. */
  function showMapStop(stop: DayStop) {
    if (stop.kind === 'activity') {
      showOnRoute(stop.activity.id)
      return
    }
    flushSync(() => {
      selectTab('route')
    })
    const opener = document.querySelector<HTMLElement>(
      `[data-opener="stay-${stop.kind}-${stop.stay.id}"]`,
    )
    if (opener) {
      opener.scrollIntoView({
        block: 'center',
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      })
      opener.focus({ preventScroll: true })
      return
    }
    // Hidden by a search or filter: the day heading, with the note.
    const date = stop.kind === 'checkIn' ? stop.stay.checkIn : stop.stay.checkOut
    const day = days.find((d) => d.date === date)
    if (day) document.getElementById(`day-${String(day.number)}`)?.focus()
    announce(strings.find.hidden)
  }

  function showOnRoute(id: Id) {
    flushSync(() => {
      selectTab('route')
      setHighlightedId(undefined)
    })
    // A fresh highlight, so the animation runs again.
    flushSync(() => {
      setHighlightedId(id)
    })
    const activity = trip.activities.find((a) => a.id === id)
    if (activity) focusActivityOrDay(activity)
  }

  /** "Ver en Ideas" / "Ver en Ruta" from the find bar on phones: switch tab, focus its start. */
  function showIn(where: 'route' | 'ideas') {
    flushSync(() => {
      selectTab(where)
    })
    document.getElementById(where === 'ideas' ? IDEAS_HEADING_ID : 'day-1')?.focus()
  }

  function goToToday() {
    flushSync(() => {
      selectTab('route')
    })
    scrollToHeading(todayRef.current)
  }

  function goToDay(day: TripDay) {
    scrollToHeading(document.getElementById(`day-${String(day.number)}`))
  }

  /** Brings a day's heading to the top of the page and moves focus to it. */
  function scrollToHeading(heading: HTMLElement | null) {
    if (!heading) return
    heading.scrollIntoView({
      block: 'start',
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    })
    heading.focus({ preventScroll: true })
  }

  return (
    <div className="md:flex md:flex-wrap md:items-center md:gap-x-6" style={barClearance}>
      <div className="sticky top-0 z-10 -mt-6 flex items-center justify-between gap-2 bg-niebla pt-2 pb-2 md:static md:mt-0 md:contents">
        <div className="md:order-1 md:basis-full">
          <BackLink />
        </div>
        {todayDay && (
          <button
            type="button"
            onClick={goToToday}
            {...{ [CLOCK_OWNED]: '' }}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-abismo bg-senal-clara px-4 font-bold md:order-4"
          >
            <span
              aria-hidden="true"
              className="size-3 rounded-full border-2 border-abismo bg-senal"
            />
            {strings.trip.today}
          </button>
        )}
      </div>

      <PageTitle className="mt-4 font-display text-destination wrap-anywhere md:order-2 md:basis-full">
        {name}
      </PageTitle>
      <p className="mt-4 text-meta text-pizarra tabular-nums md:order-3 md:flex-1">
        {trip.dates ? (
          <>
            {`${formatTripDates(trip.dates)} · `}
            {todayDay ? (
              <strong className="text-abismo">
                {strings.trip.dayOfTrip(todayDay.number, total)}
              </strong>
            ) : (
              strings.trip.dayCount(total)
            )}
          </>
        ) : (
          strings.trip.undated
        )}
      </p>
      <div className="md:order-5 md:basis-full">
        <TripBudgetSummary budget={tripBudget(trip)} currency={trip.currency} />
        {uncoveredCount > 0 && (
          <PendingNights
            count={uncoveredCount}
            nights={days.filter((d) => isNightToCover(trip, d.date))}
            pending={pending}
            onPick={(checkIn, opener) => {
              openStay({ kind: 'new', checkIn }, opener)
            }}
          />
        )}
        {/* Phones: two equal columns with the stay action on its own full row, never a ragged wrap. */}
        <div className="mt-4 grid grid-cols-2 gap-2 md:flex md:flex-wrap">
          <Link
            to={`/trips/${trip.id}/edit`}
            className={`${ui.secondaryAction} justify-center border-2 border-grava`}
          >
            {strings.trip.edit} <span className="sr-only">{name}</span>
          </Link>
          <ExportButton scope={{ tripId: trip.id }} inRow />
          {trip.dates && (
            <button
              type="button"
              data-opener="add-stay"
              aria-disabled={pending || undefined}
              onClick={(event) => {
                openStay({ kind: 'new' }, event.currentTarget)
              }}
              className={`${ui.secondaryAction} col-span-2 justify-center border-2 border-estancia aria-disabled:cursor-not-allowed`}
            >
              {strings.stays.add}
            </button>
          )}
        </div>
      </div>

      <p role="status" className="sr-only">
        {status}
      </p>

      {/* Trip info belongs to the trip, not its dates (D-40): always rendered, Info tab on phones. */}
      <div
        className={`mt-8 flex flex-col gap-8 md:order-6 md:basis-full ${tab === 'info' ? '' : 'max-md:hidden'}`}
      >
        <TripInfo
          trip={trip}
          pending={pending}
          write={writeChange}
          announce={announce}
          onNotice={showNotice}
          onReload={onReload}
        />
        <TripChecklist
          trip={trip}
          pending={pending}
          write={writeChange}
          announce={announce}
          onReload={onReload}
        />
      </div>

      {showBar && (
        <div className={`md:order-6 md:basis-full ${tab === 'info' ? 'max-md:hidden' : ''}`}>
          <ActivityFindBar
            controls={findControls}
            shown={matching}
            total={datedActivities + ideaCount}
            {...(trip.dates
              ? { breakdown: { route: routeMatches, ideas: ideaMatches }, tab, onShowIn: showIn }
              : {})}
            onCleared={() => {
              announce(strings.find.cleared)
            }}
          />
        </div>
      )}

      {/* Ideas come first: above the route below 1200 px, a column beside it from there, where
          the route still has room for its stops and stay band. */}
      <div className="mt-8 md:order-7 md:mt-12 md:min-w-0 md:flex md:basis-full md:flex-col md:gap-12 ideas:flex-row-reverse ideas:items-start">
        <div className={`ideas:w-80 ideas:shrink-0 ${tab === 'ideas' ? '' : 'max-md:hidden'}`}>
          <TripIdeas
            trip={trip}
            find={find}
            openPanel={panel}
            pending={pending}
            onOpen={handleOpen}
            onClose={handleClose}
            onPlace={(idea, opener, details) => {
              if (pending) return
              const edited = updateActivity(trip, idea.id, details).activities.find(
                (a) => a.id === idea.id,
              )
              setPlacing({ idea: edited ?? idea, details, opener })
            }}
            write={writeChange}
            announce={announce}
            onReload={onReload}
          />
        </div>
        <div
          data-route={routeDrawn ? 'drawn' : 'drawing'}
          className={`min-w-0 ideas:flex-1 ${tab === 'route' ? '' : 'max-md:hidden'}`}
        >
          {trip.dates ? (
            <>
              {days.length > 1 && (
                <RouteDayPicker
                  days={days}
                  today={today}
                  todayNumber={todayDay?.number}
                  onPick={goToDay}
                />
              )}
              <ol role="list" aria-label={strings.trip.routeLabel}>
                {days.map((day) => (
                  <TripDaySection
                    key={day.date}
                    trip={trip}
                    day={day}
                    find={find}
                    today={today}
                    isToday={day.number === todayDay?.number}
                    headingRef={day.number === todayDay?.number ? todayRef : undefined}
                    openPanel={panel}
                    pending={pending}
                    onOpen={handleOpen}
                    onClose={handleClose}
                    write={writeChange}
                    announce={announce}
                    onReload={onReload}
                    onReturn={returnActivity}
                    highlightedId={highlightedId}
                    toCover={isNightToCover(trip, day.date)}
                    onOpenStay={openStay}
                    onOpenMap={openMap}
                    lanes={lanes}
                    onDismissNight={(date) => void dismissNightSlot(date)}
                  />
                ))}
              </ol>
              {total > ROUTE_DAY_LIMIT && (
                <div className="mt-6 flex flex-col items-start gap-2">
                  <p className="text-pizarra">
                    {strings.trip.routeLimited(total, ROUTE_DAY_LIMIT)}
                  </p>
                  {staysBeyond.length > 0 && (
                    <>
                      <p className="text-pizarra">{strings.stays.beyondRoute}</p>
                      <ul role="list" className="flex flex-col gap-2">
                        {staysBeyond.map((stay) => (
                          <li key={stay.id}>
                            <button
                              type="button"
                              data-opener={`stay-beyond-${stay.id}`}
                              onClick={(event) => {
                                openStay({ kind: 'view', id: stay.id }, event.currentTarget)
                              }}
                              className="inline-flex min-h-11 items-center rounded-xl border-l-4 border-estancia bg-estancia-clara px-3 text-left font-bold text-estancia-oscura"
                            >
                              {strings.stays.sleepingAt(stay.name)}
                              <span className="sr-only">{` · ${strings.stays.description(stay.name, ...stayRangeEnds(stay))}`}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  <Link
                    to={`/trips/${trip.id}/edit`}
                    className={`${ui.secondaryAction} border-2 border-grava`}
                  >
                    {strings.trip.edit}
                  </Link>
                </div>
              )}
            </>
          ) : (
            <section className="flex flex-col items-start gap-2 rounded-2xl border-2 border-dashed border-grava p-6">
              <h2 className="font-display text-section">{strings.trip.noRouteTitle}</h2>
              <p className="text-pizarra">{strings.trip.noRouteBody}</p>
              <p className="text-pizarra">{strings.stays.needDates}</p>
              <Link
                to={`/trips/${trip.id}/edit`}
                className={`${ui.secondaryAction} mt-2 border-2 border-grava`}
              >
                {strings.trip.addDates}
              </Link>
            </section>
          )}
        </div>
      </div>

      {placing && (
        <PlaceIdeaDialog
          trip={trip}
          idea={placing.idea}
          days={days}
          pending={pending}
          onPlace={(date, time) => placeIdea(placing, date, time)}
          onReload={onReload}
          onClosed={() => {
            const { opener } = placing
            setPlacing(null)
            if (opener.isConnected) opener.focus()
          }}
        />
      )}

      {stayDialog && (
        <StayDialog
          trip={trip}
          mode={stayDialog.mode}
          pending={pending}
          write={writeChange}
          onModeChange={(mode) => {
            setStayDialog((current) => current && { ...current, mode })
          }}
          onDelete={deleteStay}
          onReload={onReload}
          onClosed={() => {
            const { opener, mode } = stayDialog
            const shown = mode.kind === 'new' ? undefined : trip.stays.find((s) => s.id === mode.id)
            setStayDialog(null)
            focusAfterStay(opener, shown)
          }}
        />
      )}

      {mapDialog && (
        <DayMapDialog
          trip={trip}
          day={mapDialog.day}
          filtered={isFindActive(find) || find.sort !== 'time'}
          onShowStop={showMapStop}
          onClosed={() => {
            const { opener } = mapDialog
            setMapDialog(null)
            if (opener.isConnected) opener.focus()
          }}
        />
      )}

      <div ref={attachBar} className="fixed inset-x-0 bottom-0 z-20 flex flex-col">
        <TripNotice
          notice={notice}
          pending={pending}
          onUndo={(action) => void undo(action)}
          onShowOnRoute={(id) => {
            setNotice(null)
            showOnRoute(id)
          }}
          onClose={closeNotice}
        />
        <nav
          aria-label={strings.tripTabs.label}
          className="border-t border-grava bg-papel md:hidden"
        >
          <ul role="list" className="grid grid-flow-col auto-cols-fr">
            {TABS.map((key) => (
              <li key={key}>
                <button
                  type="button"
                  aria-current={tab === key ? 'page' : undefined}
                  onClick={() => {
                    selectTab(key)
                    window.scrollTo(0, 0)
                  }}
                  className="min-h-14 w-full border-t-4 border-transparent font-bold aria-[current=page]:border-abismo aria-[current=page]:bg-senal-clara"
                >
                  {strings.tripTabs[key]}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  )
}
