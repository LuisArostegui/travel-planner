# TP-12 Trip details and daily itinerary

Status: design agreed with the owner and approved on 2026-11-25, then implemented on `feat/tp-12-trip-itinerary` the same day (tasks 1–3, final review and fix wave); plan below. Evidence lives in the vault note TP-12. Builds on the [design foundations](design-foundations.md) (trip board of the TP-03 canvas), the [user journeys](user-journeys.md) (journey 4, opening a trip in progress), the [domain model](domain-model.md), the [architecture](architecture.md) and [TP-11](tp-11-local-persistence-recovery.md).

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
- Very long trips (owner decision, found while planning): the route draws at most 366 days. Below them a note says how long the trip is and that the route shows the first 366, with a link to Edit trip. If today falls after day 366 there is no "Hoy". The form and stored data are unchanged.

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
- `tripDays(trip, limit?)` gains an optional `limit`: at most `limit` days, computed with `addDays` from the start without listing the whole range (the 3.6-million-day test trip must stay fast). Activities come from `activitiesOnDay`.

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

## Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** read-only itinerary at `/trips/:tripId` as designed above.

**Architecture:** pure helpers in `src/domain` (`todayInTrip`, `isTripId`, capped `tripDays`), one formatter and strings in `src/shared`, and the screen in `src/features/trips` split into `TripPage` (states), `TripItinerary` (header, "Hoy", opening behaviour) and `TripDaySection` (one day).

**Tech stack:** React 19, React Router 8 declarative, Tailwind 4 tokens, Zod, Vitest + Testing Library.

**Spec:** this document, sections above.

### Global constraints

- Copy only in `src/shared/strings.ts`, Spanish, exactly as listed under Strings (plus `routeLimited`, Task 2).
- Only `@theme` tokens and `ui.*` classes; no arbitrary values; touch targets `min-h-11`.
- `domain` imports nothing from the app; screens reach data only through `useTripRepository()`; this page never writes.
- Route limit: `ROUTE_DAY_LIMIT = 366`, defined in `src/features/trips/TripItinerary.tsx`.
- Today: `localIsoDate(new Date())`, read on every render.
- Tests query by role and visible text; fake clock with `vi.useFakeTimers({ toFake: ['Date'] })` + `vi.setSystemTime(new Date(y, m, d, h, min))` (local time).
- Narrow runs: `npx vitest run <file>`; before review: `npm run check`.

### Review focus

1. **Huge range** (0100-01-01 → 9999-12-31): 366 day sections, the limit note with "3615900 días", render under 500 ms. Test in Task 3 (replaces the existing long-trip test in `AppRoutes.test.tsx`).
2. **Late evening local time** (14 March 2026, 23:30 local, trip 12–16 March): "Hoy" on Día 3, never on the UTC date. Test in Task 3.
3. **Inclusive edges:** a trip starting today has "Hoy" on Día 1; ending today, on the last day. Tests in Task 1 (`todayInTrip`) and Task 3 (one rendering check for the last day).
4. **Coming back from Edit trip** to a trip in progress: focus on today's heading again. Test in Task 3.
5. **Long destination at 390 px:** the sticky bar keeps back link and "Hoy" on one row; the `h1` wraps (`wrap-anywhere`). Manual check in the verification step.

### Task 1: Domain helpers

**Files:** modify `src/domain/trip.ts`, `src/domain/schema.ts`, `src/domain/index.ts`; test `src/domain/trip.test.ts`, `src/domain/types.test.ts` (or the existing schema test file).

**Interfaces — produces:**
- `tripDays(trip: Pick<Trip, 'dates'>, limit?: number): TripDay[]`
- `todayInTrip(trip: Pick<Trip, 'dates'>, today: IsoDate): TripDay | undefined`
- `isTripId(value: string): boolean`

- [ ] **Step 1: Failing tests.** `todayInTrip` for trip 2026-03-12..16: `'2026-03-11'` → `undefined`; `'2026-03-12'` → `{ date: '2026-03-12', number: 1 }`; `'2026-03-14'` → number 3; `'2026-03-16'` → number 5; `'2026-03-17'` → `undefined`; undated → `undefined`; one-day trip on its date → number 1. `tripDays` with `limit`: trip 0100-01-01..9999-12-31 and `limit: 366` → length 366, last `{ date: '0101-01-01', number: 366 }` (year 100 is not a leap year), runs under 50 ms; `limit` larger than the trip → all days; 2026-02-27..03-02 → 4 days across the month boundary. `isTripId`: `crypto.randomUUID()` and `'00000000-0000-4000-8000-999999999999'` → true; `''` and `'abc'` → false.
- [ ] **Step 2:** `npx vitest run src/domain/trip.test.ts` → FAIL (missing exports).
- [ ] **Step 3: Implement.** `tripDays` loops `min(limit, daysBetween + 1)` times with `addDays(start, i)`. `todayInTrip` uses `daysBetween(start, today)` and checks `0 <= n <= daysBetween(start, end)`; no listing. `isTripId` = `z.uuid().safeParse(value).success`, sharing the schema's `id` definition.
- [ ] **Step 4:** run again → PASS.
- [ ] **Step 5: Commit** `feat: derive today and capped days for the itinerary (TP-12)`.

### Task 2: Formatter and strings

**Files:** modify `src/shared/format.ts`, `src/shared/strings.ts`; test `src/shared/format.test.ts`.

**Interfaces — produces:** `formatDayLabel(date: IsoDate): string`; `strings.trip.{ today, dayOfTrip(x, n), dayTitle(n), routeLabel, emptyDay, emptyDayHint, noRouteTitle, noRouteBody, addDates, untimed, routeLimited(total, shown) }`; `strings.categories.{ transport, food, visit }` (reuse if a category map already exists).

- [ ] **Step 1: Failing test.** `formatDayLabel('2026-11-22')` → `'dom 22 nov'`; `formatDayLabel('2026-03-01')` → `'dom 1 mar'`; passes with `TZ` independent formatting (UTC).
- [ ] **Step 2:** `npx vitest run src/shared/format.test.ts` → FAIL.
- [ ] **Step 3: Implement** with `Intl.DateTimeFormat(strings.locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).formatToParts`, joining weekday, day and month with spaces and dropping any trailing dot or comma the locale adds. Strings: values from the Strings section; `dayOfTrip: (x, n) => \`día ${x} de ${n}\``; `dayTitle: (n) => \`Día ${n}\``; `routeLimited: (total, shown) => \`Este viaje dura ${total} días; la ruta muestra los primeros ${shown}.\``.
- [ ] **Step 4:** run again → PASS; `npx vitest run src/shared/strings.test.ts` still PASS.
- [ ] **Step 5: Commit** `feat: day label and itinerary copy (TP-12)`.

### Task 3: Itinerary screen

**Files:** modify `src/features/trips/TripPage.tsx`; create `src/features/trips/TripItinerary.tsx`, `src/features/trips/TripDaySection.tsx`, `src/features/trips/TripPage.test.tsx`; modify `src/app/AppRoutes.test.tsx` (long-trip test now expects the limit note).

**Interfaces — consumes:** Tasks 1 and 2. **Produces:** `TripItinerary({ trip }: { trip: Trip })`, `TripDaySection({ trip, day, today, isToday, headingRef? })`; `TripNotFound` and `TripLoadError` keep their exports (Edit trip imports them).

- [ ] **Step 1: Failing tests** in `TripPage.test.tsx`, rendering `AppRoutes` in a `MemoryRouter` with a key-value repository over `memoryStore()` (same harness as `AppRoutes.test.tsx`), clock at 1 June 2026 unless stated. Use a Lisboa trip 12–16 March 2026 with activities built via `createActivity` (one 09:00, one untimed on 12 March; one on 14 March).
  - `lists every day of the trip in order`: 5 `region`s named `/^Día [1-5]/` in order; the first contains "jue 12 mar".
  - `shows activities in default order and an empty state elsewhere`: Día 1 region shows "09:00" before "Sin hora"; Día 2 shows "Aún no hay actividades este día." and "Aquí aparecerán las actividades que añadas."; no `button` named /añadir/i anywhere.
  - `explains that an undated trip needs dates`: heading "Aún no hay ruta", link "Añadir fechas" → `/trips/<id>/edit`, no `region` named /^Día/, no "Hoy".
  - `treats a malformed id as not found without reading storage`: `/trips/abc` with a repository whose `getTrip` is a `vi.fn()`; heading "No encontramos este viaje" visible immediately (no "Cargando el viaje…"), `getTrip` not called.
  - `marks today and opens on it` (clock 14 March 2026, 10:00): start at `/`, click the trip link; Día 3 region contains "Hoy"; `document.activeElement` is the Día 3 heading; the date line contains "día 3 de 5"; `Element.prototype.scrollIntoView` (stubbed with `vi.fn()` in `beforeEach`) was called with `{ block: 'start', behavior: 'auto' }`.
  - `uses the local date late in the evening` (clock 14 March 2026, 23:30): Día 3 has "Hoy".
  - `marks the last day when the trip ends today` (clock 16 March): Día 5 has "Hoy".
  - `brings today back with the Hoy button`: focus the "Editar viaje" link, click button "Hoy"; focus is on the Día 3 heading; `scrollIntoView` last called with `behavior: 'smooth'`; with `window.matchMedia` stubbed to match `(prefers-reduced-motion: reduce)`, `behavior: 'auto'`.
  - `focuses today again after coming back from Edit trip`: open trip in progress, click "Editar viaje", click "Cancelar"; focus on the Día 3 heading.
  - `keeps focus on the destination for trips not in progress` (clock 1 June): navigate from `/`; focus on the `h1` "Lisboa"; no button "Hoy"; no "Hoy" text.
  - In `AppRoutes.test.tsx`, the long-trip test expects 366 regions named /^Día/, the text "Este viaje dura 3615900 días; la ruta muestra los primeros 366." and a link "Editar viaje", still under 500 ms.
- [ ] **Step 2:** `npx vitest run src/features/trips/TripPage.test.tsx src/app/AppRoutes.test.tsx` → FAIL.
- [ ] **Step 3: Implement** per the Design section (load the `travel-planner-design` skill first; follow canvas boards `Movil` and `Main`):
  - `TripPage`: `isTripId` guard before any hook that loads; a child `LoadedTrip` component owns `useLoad`.
  - `TripItinerary`: `today = localIsoDate(new Date())`; `days = tripDays(trip, ROUTE_DAY_LIMIT)`; `todayDay = todayInTrip(trip, today)` only if `todayDay.number <= ROUTE_DAY_LIMIT`. Today's `h2` ref; opening effect keyed on `location.key` + trip id: `scrollIntoView({ block: 'start', behavior: 'auto' })`, then `focus({ preventScroll: true })` if `document.activeElement` is the `h1` or `main`. "Hoy" handler: `scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' })` with `reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches` (guard for a missing `matchMedia`), then `focus({ preventScroll: true })`.
  - `TripDaySection`: `<section aria-labelledby>` inside the `<li>`, station and segment `aria-hidden`, stops as `<article>` with `h3`, empty box, `scroll-mt` on the heading.
  - Limit note under the `<ol>` when `tripDayCount(trip) > ROUTE_DAY_LIMIT`, with the "Editar viaje" link.
- [ ] **Step 4:** run again → PASS; `npx vitest run src/features/trips` all PASS (Edit trip tests import `TripNotFound` and `TripLoadError`).
- [ ] **Step 5: Commit** `feat: trip itinerary with days and today (TP-12)`.

### Task 4: Verification, docs and evidence (main session)

- [ ] Preview `dev` at 390 and 1280 px: dated, undated, in progress (Hoy, sticky bar, opening on today), long trip, not found, `/trips/abc`; keyboard only; reduced motion emulated. Screenshots as evidence.
- [ ] `docs/architecture.md` route table: Trip states now include the itinerary, today and the route limit.
- [ ] Independent review (`tp-reviewer`), Codex second opinion, fixes under `receiving-code-review`.
- [ ] `npm run check` green; record evidence in the vault note TP-12 and the new decisions (focus on today, route limit, line animation deferred) in `Wiki/Decisiones y pendientes.md`; confirm D-57.
- [ ] Commit `docs: TP-12 evidence and architecture` locally; ask before pushing or opening the PR.
