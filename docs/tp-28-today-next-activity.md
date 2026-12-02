# TP-28 — "Hoy" during the trip

Status: design approved by the owner on 2026-12-02. Builds on the "today" behaviour from TP-12 (D-35), the activity details from TP-19, TP-20 and TP-22, and the offline read from [TP-27](tp-27-trip-sync.md). See also the [user journeys](user-journeys.md) (journey 3, during the trip) and the [design foundations](design-foundations.md).

## Intent

During the trip the owner opens the app on the phone, often offline, and needs to see at a glance what comes next, where it is and how to reach its booking. The trip in progress already opens on today and the "Hoy" button returns there. This ticket adds a summary of the next timed activity at the top of today's section in "Ruta".

## Scope

- **Where:** at the top of today's day section, inside "Ruta", above the stay rows and the stops. From 900 px it heads the stops column, so the stay band runs beside it without a gap (D-41); below 900 px it comes first, above the stay rows. Owner decision on 2026-12-02 after review, replacing a full-width card that split the band. Navigation and the approved design are unchanged.
- **Which activity:** the first activity of today, in the itinerary's default order (`compareByDefaultOrder`: time, then creation), whose time is equal to or later than the current minute. Ties keep the itinerary order. Untimed activities are never picked and stay on the route.
- **What it shows:** a "Siguiente" tag, the time and the name. When the activity has them: the address or location with "Abrir en…" (`LocationActions`), its links (`LinkList`) and its booking code with "Copiar código".
- **Offline:** the summary reads the same trip the screen shows, so it works from the last local copy (TP-27). Time, address and code stay readable and the code can be copied; maps and links show the existing "needs connection" notes.
- **Nothing left today:** when today has activities but none timed at or after now, a short state says so. When today has no activities, the existing empty-day card is enough and no extra state appears.
- **Only for a trip in progress:** no summary on upcoming, past or undated trips, or when today is beyond the drawn days.
- **While searching or filtering:** the summary is hidden; the route is then a result list.
- **Clock:** a minute clock re-renders the summary every minute, when the app becomes visible again and when the date changes. The date also drives today's station, the "Hoy" tag and the "Hoy" button, so at midnight they move to the new day without reloading.

## Non-goals

Day map, notifications, per-destination time zones, offline editing (later tickets). No edit actions or "Ver en la ruta" in the summary; the full stop is right below it.

## Approaches considered

1. **Summary inside today's section (chosen).** Keeps the route as the single place for the day and reuses the "Hoy" scroll target.
2. A separate panel above the route or a new tab. Changes the approved navigation and duplicates the "Hoy" entry point.
3. Highlighting the next stop in the list only. Cheaper, but the booking code and location stay two taps away inside the edit form.

## Design

- Card: `bg-papel`, 2 px `abismo` border, `rounded-2xl`; the "Siguiente" tag matches the "Hoy" tag (navy pill, light text). Time and name in bold (`text-stop`, `tabular-nums`). Yellow is not repeated: it already marks today.
- Semantics: a `<section>` labelled by an `h3` "Siguiente" inside the day's `h2`; the time is a `<time>` element; touch targets at least 44 px.
- Copy: new strings in `src/shared/strings.ts` only.

## Architecture

- `domain`: a pure `nextTimedActivity(trip, date, time)` returning the activity or `undefined`.
- `shared`: a `useNow()` hook giving the current local date and minute, updating on a minute timer, on `visibilitychange` and on `online`.
- `features/trips`: a `NextActivity` component rendered by `TripDaySection` for today; `TripItinerary` takes today's date from the hook instead of computing it once per render.

## Acceptance

- Selection by time, ties in itinerary order, untimed activities ignored, end of day, and the change of day are covered by unit and component tests with a fixed clock.
- The summary shows name, time, location, links and booking code, and the code copies; with `navigator.onLine` false the data stays visible and the existing connection notes appear.
- The summary appears only on a trip in progress and is hidden while searching or filtering.
- Checked in the browser at 390 px and 1280 px. A physical iPhone check in airplane mode remains for the owner.
