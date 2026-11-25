# TP-12 Trip details and daily itinerary

Status: design agreed with the owner and approved on 2026-11-25; plan below. Builds on the [design foundations](design-foundations.md) (trip board of the TP-03 canvas), the [user journeys](user-journeys.md) (journey 4, opening a trip in progress), the [domain model](domain-model.md), the [architecture](architecture.md) and [TP-11](tp-11-local-persistence-recovery.md).

**Goal:** turn `/trips/:tripId` into a read-only view of the trip: destination, date range and every day of the trip in order, each as its own section, with a clear empty state. A trip in progress opens on today, marked "Hoy", with a button that brings today back.

## Intent

The trip page is where the person plans and later checks the trip on the move (vision, journey 4). Before activities can be added (TP-13), the page needs its skeleton: the route of days derived from the trip dates. The person must see at a glance how long the trip is, which day is today and which days are still empty. It is also a learning ticket: views derived from date models, parameterised routes and absence states.

## Starting point (main at `7a4051b`)

- `TripPage.tsx` loads with `useLoad(`trip:${tripId}`, …)` and shows loading (`LoadingMessage`), not found (`TripNotFound`), read errors (`TripLoadError` → `StorageProblem`, TP-11) and a summary: back link, `h1` destination, "dates · N días" or "Sin fechas", and "Editar viaje".
- Domain helpers exist: `tripDays(trip)` (inclusive, 1-based, none when undated), `activitiesOnDay(trip, date)` (default order), `localIsoDate(now)` (device-local date, D-57), `daysBetween`.
- `PageTitle` focuses the `h1` when it appears after a navigation (`document.activeElement` is `main`). `AppLayout` resets scroll and focuses the `h1` or `main` on every path change.
- `src/index.css` already turns animations and smooth scrolling off under `prefers-reduced-motion`.
- The ID schema is `z.uuid()` (`src/domain/schema.ts`).

## Scope (agreed with the owner)

- Read-only trip view: destination (`h1`), date range, and one semantic section per day, in order, for every date from start to end inclusive.
- Each day: "Día N" plus its date, the route station (D-48), its activities read-only when it has any, and an empty state when it has none.
- Empty day (owner decision): dashed box with "Aún no hay actividades este día." and a second line that does not age, "Aquí aparecerán las actividades que añadas." No button until TP-13 adds "Añadir la primera actividad".
- Undated trip (owner decision): the canvas panel "Aún no hay ruta" / "La ruta organiza el viaje por días. Necesita fechas de ida y vuelta." plus an "Añadir fechas" link to `/trips/:id/edit`. No tabs and no mention of Ideas until TP-21.
- Invalid ID (owner decision): an ID that is not a UUID shows the same "No encontramos este viaje" state, without reading storage. A well-formed but unknown ID shows it after the read, as now.
- Trip in progress (D-35, D-57): today's day carries a "Hoy" tag and the larger yellow station; the trip opens scrolled to today; a "Hoy" button (header) scrolls back to today and moves focus to its heading.
- Focus on opening a trip in progress (owner decision, option B): focus goes to today's heading instead of the destination, so focus and viewport match. Every other trip opens at the top with focus on the destination, as before. Recorded as a new decision.
- Keep loading, not found and the TP-11 storage states unchanged.

**Non-goals:** creating, editing, deleting or reordering activities (TP-13); search, filters and sort (TP-14); Ideas, stays and trip info sections, the bottom tabs and the floating add button (TP-21, TP-23, TP-24); costs and totals (TP-19); the trip menu "⋯" ("Editar viaje" stays a link); the line-drawing animation when a trip opens (see Deviations).

**Anti-goals:** a day missing or out of order; a day shifted by time zone; "Hoy" on a trip that is not in progress; a disabled or dead-end "add" button; a button that scrolls but leaves focus behind; motion under `prefers-reduced-motion`; a new storage state; any write from this page; copy outside `strings.ts`.

## Approaches

| Area | Considered | Outcome |
| --- | --- | --- |
| Focus when a trip in progress opens | **A.** Focus stays on the destination (`preventScroll`), the view jumps to today. **B.** Focus moves to today's heading, as the "Hoy" button does. | **B**, chosen by the owner: focus follows what the person sees; the destination is still in the document title |
| Invalid ID | Same not-found state without reading storage / its own state / no check | Same not-found state, chosen by the owner |
| Undated trip | Panel plus "Añadir fechas" / panel only / panel naming Ideas | Panel plus "Añadir fechas", chosen by the owner |
| Empty day | Text without button / disabled button / button to Edit trip | Text without button, chosen by the owner |
| Mobile "Hoy" placement | Sticky trip bar on mobile (back link + "Hoy"), "Hoy" beside the destination on desktop / "Hoy" only at the top | Sticky bar, Claude's call: matches the canvas fixed header; a top-only button is out of reach exactly when it is needed |
| Activities already in a trip | Render read-only stops / ignore activities | Read-only stops, Claude's call: tells empty days from busy ones (grey segment) and gives TP-13 its starting markup |

## Design

### Domain: `src/domain`

- `todayInTrip(trip: Pick<Trip, 'dates'>, today: IsoDate): TripDay | undefined` in `trip.ts`: the day whose date equals `today`, or `undefined` for undated, upcoming and past trips. Inclusive on both ends. Pure; the caller passes `localIsoDate(new Date())`.
- `isTripId(value: string): boolean` next to the schema (uses the same `z.uuid()` rule as `id`), exported from `src/domain/index.ts`.
- No other domain change: days come from `tripDays`, activities from `activitiesOnDay`.

### Formatting: `src/shared/format.ts`

- `formatDayLabel(date)`: weekday, day and short month, "dom 22 nov", formatted in UTC like the other helpers.

### Screen: `src/features/trips`

`TripPage` keeps its states. Order of checks: `!isTripId(tripId)` → `TripNotFound` (no repository call, no loading state), then loading, error, not found, itinerary.

`TripItinerary` (replaces `TripSummary`; may live in its own file with `TripDaySection`):

- **Trip bar.** Mobile: `sticky top-0` bar on `bg-niebla` with `BackLink` and, for a trip in progress, the "Hoy" button. Desktop (`md:`): not sticky; the back link above, and "Hoy" beside the date line under the destination, as in the canvas. One button element is enough if layout allows; otherwise two with only one visible per breakpoint (never two in the accessibility tree at once).
- **"Hoy" button** (canvas): 44 px, rounded-full, 2 px `abismo` border, `bg-senal-clara`, small yellow station dot with navy border (decorative), label "Hoy". Activating it scrolls today's section into view (smooth, `auto` under reduced motion) and focuses today's `h2` (`tabIndex={-1}`, `preventScroll` on focus so the scroll is the one we chose).
- **Header.** `PageTitle` with the destination (unchanged classes). Date line: `formatTripDates(dates) · N días`; for a trip in progress, `formatTripDates(dates) · día X de N` with "día X de N" bold. Undated: "Sin fechas". "Editar viaje" link unchanged.
- **Route.** `<ol aria-label="Ruta por días">` as in the mobile canvas (no visible "Ruta" heading until the tabs and Ideas column exist), one `<li>` per day. Inside each `<li>`, a `<section aria-labelledby={dayHeadingId}>` with:
  - `h2` "Día N" (display face, `text-day`) and the date label in the interface face (`formatDayLabel`), plus the "Hoy" tag (`bg-abismo text-papel`, `text-meta` bold) on today.
  - Station and line segment, decorative (`aria-hidden`): past day filled `abismo`; today larger (32 px on desktop, per canvas) filled `senal` with 4 px `abismo` border; future `papel` with `abismo` border. The segment below a station is `abismo`, or `grava` when the day has no activities and is not past (canvas logic). Past is relative to today's local date, also for past trips.
  - Activities read-only, default order, as stop cards: time (or "Sin hora", smaller, `pizarra`) and title bold (`text-stop`), category label in `text-meta`/`pizarra` when present. Each stop is an `<article>` with an `h3` title. No buttons.
  - Empty state (no activities): dashed 2 px `grava` box with the two lines above.
  - `scroll-mt-*` on day headings so the sticky bar never covers them.
- **Undated trip.** Instead of the route, the dashed panel with `h2` "Aún no hay ruta", the explanation, and an "Añadir fechas" link (secondary style, 44 px) to `/trips/:id/edit`.
- **Opening.** After the itinerary renders for a trip in progress: scroll today's section into view instantly (never smooth). If focus is on the `h1` or `main` (that is, the app just navigated here), move it to today's `h2`; on a fresh page load with focus on `body`, only scroll. Runs once per trip load, not on every render.
- **Document title** unchanged: the trip name.

Tokens and spacing from `travel-planner-design`: 24 px between days on mobile, 48 px on desktop; 8 px between stops; mobile layout first, desktop route grid (day label column, line, stops) from `md:` as in the canvas `Main` board, collapsing to the mobile line below it. Only `@theme` tokens and `ui.*` classes.

### Strings (`strings.trip`)

New: `today: 'Hoy'` (tag and button; the visible text is the accessible name), `dayOfTrip(x, n) → 'día X de N'`, `dayTitle(n) → 'Día N'`, `routeLabel: 'Ruta por días'`, `emptyDay: 'Aún no hay actividades este día.'`, `emptyDayHint: 'Aquí aparecerán las actividades que añadas.'`, `noRouteTitle: 'Aún no hay ruta'`, `noRouteBody: 'La ruta organiza el viaje por días. Necesita fechas de ida y vuelta.'`, `addDates: 'Añadir fechas'`, `untimed: 'Sin hora'`, category labels `transport: 'Transporte'`, `food: 'Comida'`, `visit: 'Visita'` (reuse if they already exist).

## Tests (TDD, by role and visible text)

- Domain: `todayInTrip` before, on start, middle, end, after, undated, one-day trip; `isTripId` for a UUID, an empty string and `abc`. `tripDays` inclusive range already tested; add a month boundary and a one-day trip if missing.
- Format: `formatDayLabel` gives "dom 22 nov" for `2026-11-22` in any time zone.
- `TripPage` (fake clock with `vi.setSystemTime`):
  - Dated trip: `h1` destination, date line, one region per day named "Día N …", in order, count equal to the inclusive range (e.g. 12–16 → 5).
  - Empty days show both empty lines; a day with activities shows them in default order with "Sin hora" last; no add buttons exist.
  - Undated trip: "Aún no hay ruta", "Añadir fechas" link to the edit page, no day regions, no "Hoy".
  - Invalid ID `/trips/abc`: "No encontramos este viaje" and the repository's `getTrip` is not called; unknown UUID: same state after the read.
  - Storage error and loading states still render (existing tests stay green).
  - Trip in progress: today's region has the "Hoy" tag; "Hoy" button exists; after navigating to the trip, today's heading has focus; clicking "Hoy" after moving focus elsewhere returns focus to today's heading and calls `scrollIntoView` (stubbed in jsdom) with `behavior: 'auto'` when `prefers-reduced-motion` matches and `'smooth'` otherwise.
  - Upcoming and past trips: no "Hoy" tag or button; focus on the destination.
- Manual: 390 px and 1280 px in the preview; keyboard only (skip link, back link, "Hoy", focus on today's heading, visible focus); reduced motion emulated.

## Deviations from the approved design (proposed, owner-visible)

- The line-drawing animation when a trip opens is deferred to TP-17: it competes with jumping to today, and the page has no activities to draw yet.
- Focus on today's heading when a trip in progress opens (decision above) refines the hierarchy rule "focus lands on the destination when a trip opens".
- The "⋯" trip menu and bottom tabs are not built yet; "Editar viaje" stays a link.

## Calls made after the builder check (Claude's, owner can override)

- **Today is a plain value, read on every render** (`localIsoDate(new Date())`), as My trips does (D-57). No timer: a tab left open past midnight updates "Hoy", stations and the date line on its next render. The opening scroll and focus are separate and run once per load (below).
- **Invalid ID without a loading flash.** `TripPage` checks `isTripId` first and renders `TripNotFound` directly; the loading component that calls `useLoad` lives below that check, so `/trips/abc` never shows "Cargando el viaje…" and never calls `getTrip`.
- **Opening scroll and focus run once per load**, keyed by the load key plus `location.key`, in an effect of the itinerary component. Child effects run before parent ones, so this effect runs after `PageTitle` has focused the `h1`; it then moves focus to today's `h2` if focus is on the `h1` or `main`. Returning from Edit trip or moving between two trips in progress is a navigation (new `location.key`, `AppLayout` focuses the page) and counts as "just navigated here".
- **One-day trip on today:** "Hoy" tag, "día 1 de 1", and the button; intended.
- **Every day has its segment**, including the last: the segment runs beside that day's content (canvas `Movil`, line from the station to the bottom of the day), so an empty last day still shows its grey segment.

## Left to the builder

- Component split and file names inside `src/features/trips`.
- How the sticky bar and the desktop "Hoy" share one element.
- Exact `scroll-mt` value, derived from the sticky bar height.
