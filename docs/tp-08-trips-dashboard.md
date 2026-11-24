# TP-08 Trips dashboard and empty states: implementation plan

Status: design approved by the owner on 2026-11-23; plan drafted with `tp-planner`. Builds on the [design foundations](design-foundations.md), the [user journeys](user-journeys.md) and the [architecture](architecture.md).

**Goal:** My trips (`/`) groups trips into "En curso", "Próximos", "Sin fecha" and "Pasados" (D-29). Trips in progress come first with "Ver hoy" (D-35). When there are no trips, an empty state explains what to do and offers one clear next step.

**Architecture:** a new pure domain module `src/domain/tripGroups.ts` holds `groupTrips` and `tripDayNumber`. `localIsoDate` is added to `src/domain/dates.ts`. `HomePage` works out today once per render, groups the trips it reads through `useTripRepository()` and `useLoad`, and renders presentational sections. Persistence, routes and tokens do not change.

**Spec:** the Design section below, built on the approved canvas boards Dashboard, DashboardMovil, Vacio and VacioMovil (linked in `docs/design-foundations.md`).

## Global constraints

- TDD: write the failing test first and run `npx vitest run <file>`. Tests query by role and visible text.
- Spanish copy lives only in `src/shared/strings.ts`. Only `@theme` tokens and `ui.ts` class lists; no arbitrary values.
- `domain` depends on nothing; the screen reaches data only through `useTripRepository()`.
- Accessibility: headings h1 → h2 (group) → h3 (trip), 44 px minimum targets, `:focus-visible` untouched, decorative shapes `aria-hidden`, colour never alone.
- At most two agents at once and never on the same files. One local commit at the end.

## Review focus

Risks no acceptance test names directly, each pinned to a test:

1. Today must be the device's local calendar date, not UTC: `dates.test.ts` › "localIsoDate uses the local calendar date just before and after midnight".
2. The in-progress range is inclusive at both ends: `tripGroups.test.ts` › "start day is in progress", "end day is in progress", "single-day trip is in progress on its day".
3. Repeated "Ver hoy" accessible names: `HomePage.test.tsx` › "puts the in-progress trip first with its day and a Ver hoy link" asserts "Ver hoy en Lisboa".
4. jsdom ignores CSS, so every "Nuevo viaje" link is in the DOM: the empty-state test scopes to its region; per-breakpoint visibility is checked in the browser.
5. Fake timers can hang `findBy*`: fake only `Date` (`vi.useFakeTimers({ toFake: ['Date'] })`) and restore in `afterEach`.

## Design and approaches

Where the grouping logic lives:

- **Inside the component:** fastest, but mixes date rules with markup and is only testable through rendering.
- **Selector hook (`useTripGroups`):** hides the clock, but adds an abstraction with one caller and still needs React to test.
- **Pure domain function (chosen):** `groupTrips(trips, today)` is deterministic and testable without React; the clock enters at one point (`localIsoDate(new Date())` in `HomePage`). TP-12 can reuse `tripDayNumber`.

Domain API, exported from `src/domain/index.ts`:

```ts
// dates.ts
/** Device-local calendar date of `now`, zero-padded `YYYY-MM-DD`. Not UTC. */
export function localIsoDate(now: Date): IsoDate

// tripGroups.ts
export interface TripGroups { inProgress: Trip[]; upcoming: Trip[]; undated: Trip[]; past: Trip[] }
export function groupTrips(trips: readonly Trip[], today: IsoDate): TripGroups
/** 1-based day of `today` within the trip, or null when undated or outside the range. */
export function tripDayNumber(trip: Pick<Trip, 'dates'>, today: IsoDate): number | null
```

Rules (`IsoDate` strings compare correctly as text):

- `dates === null` → undated; `start <= today <= end` → in progress; `today < start` → upcoming; otherwise past.
- In progress and upcoming: `start` ascending, then `end`, then display name (`localeCompare`).
- Undated: `Date.parse(createdAt)` descending (newest first).
- Past: `end` descending, then `start` descending, then name.
- Sort copies; never mutate the input.

Screen (`HomePage.tsx`, small components in the same file):

- `h1` "Mis viajes" and the intro stay. After loading: no trips → empty state; otherwise one `<section aria-labelledby>` per **non-empty** group, in order, each with an `h2` and a `<ul>`.
- **In-progress card:** `rounded-3xl bg-papel p-6 ring-3 ring-abismo`. One link to `/trips/:id` wraps the tag ("Hoy, día N de M" on `bg-senal-clara`, with an `aria-hidden` yellow dot with a navy border), the `h3` (`font-display text-destination`) and the dates. A sibling "Ver hoy" link (`ui.primaryAction`, full width on mobile, inline on desktop, `aria-hidden` arrow) carries a visually hidden suffix so its name is "Ver hoy en Lisboa". It goes to `/trips/:id`; opening on today is TP-12 (D-35). Links are never nested.
- **Other cards:** the whole card is one link with an `h3` and a meta line. Upcoming: `bg-papel`, `text-card`. Undated: `border-2 border-dashed border-grava`, no fill, "Sin fechas". Past: `bg-pasado`, `text-section` (26–32 px, matching the canvas's smaller past names; navy on `pasado` stays AA). Grid: one column on mobile, two from `md`.
- **Empty state:** a `<section aria-labelledby>` with a decorative dashed route (one large yellow station with a navy border, two white stations), `h2` "Tu primera ruta empieza aquí", the body, a storage note in `pizarra`, and the existing `hidden md:inline-flex` "Nuevo viaje". On mobile the fixed bottom button is the only one.

## Deviations from the canvas (owner-approved, deferred)

- "Importar copia", "Exportar todo" and the empty state's "Importar una copia" → TP-15 (D-38, D-39).
- "Añadir fechas" on undated cards → TP-10.
- Card summary lines (today's next activity, counts, "sale en N días") → TP-12/TP-13.
- Per-card mini routes → TP-12/13/23. The canvas paints "day with plans" yellow, which conflicts with yellow meaning only today (D-48); resolve it there.
- The empty state keeps the page `h1` "Mis viajes" and uses the canvas headline as its `h2`, so the page title and focus target stay stable.
- The canvas's empty desktop board has no header "Nuevo viaje"; the app keeps it as global navigation (TP-07), so desktop shows it in the header and in the empty state. Both lead to the same single step.

## Decisions

- Today is the device's local calendar date and trip ranges are inclusive. **Proposed D-57** (TP-12's "Hoy" depends on the same rule).
- `strings.home.tripsLabel` is removed; the list becomes labelled sections.
- No `useMemo`: grouping is cheap and runs once per successful load render.

## Changes after review (2026-11-24)

`tp-reviewer` found no blockers. Applied:

- `tripDayNumber` and the new `tripDayCount` are arithmetic (`daysBetween` in `dates.ts`): stored ranges have no length cap, and listing every date of a very long trip took over a second per call. A time-bound test pins it.
- Trips in progress stack in one column, so their `text-destination` name keeps the full width; other groups use two columns from `md`, and a lone last card spans both, as the canvas draws single cards.
- The list no longer adds bottom padding on top of the layout's mobile `pb-28`.
- A test covers two trips in progress with distinct "Ver hoy" names.

Codex second-opinion review, applied:

- The lone-card span no longer applies to trips in progress (with an odd count it created an implicit second column).
- `AppRoutes.test.tsx` freezes the clock, so its Lisboa fixture never becomes a trip in progress on the day the suite runs.
- Tests run in `Pacific/Auckland` (`vite.config.ts`), and a test uses an instant whose local and UTC dates differ, so CI in UTC catches a UTC-based `localIsoDate`.

Declined: adding dates to "Ver hoy" names for two overlapping trips in progress with the same name. It would lengthen every link for a case that needs a duplicated trip; revisit if it happens.

Kept as is: `localeCompare` without a locale for name tie-breaks (the domain has no locale), and today is worked out per render, so a tab left open across midnight regroups on the next render (noted under D-57).

## Tasks

Sequential: Task 2 consumes Task 1's exports.

### Task 1: domain grouping (`tp-builder`)

**Owns:** `src/domain/dates.ts`, `src/domain/dates.test.ts`, `src/domain/tripGroups.ts` (new), `src/domain/tripGroups.test.ts` (new), `src/domain/index.ts`.

Failing tests first:

- `dates.test.ts`: "localIsoDate returns the local calendar date" (`new Date(2026, 2, 12, 10, 0)` → `'2026-03-12'`); "localIsoDate uses the local calendar date just before and after midnight" (`new Date(2026, 2, 12, 23, 59)` → `'2026-03-12'`, `new Date(2026, 2, 13, 0, 0)` → `'2026-03-13'`); "localIsoDate zero-pads month and day" (`new Date(2026, 0, 5)` → `'2026-01-05'`).
- `tripGroups.test.ts` (trips from `createTrip` + `testDeps()`, today `'2026-03-12'`): "start day is in progress" (03-12..03-15); "end day is in progress" (03-08..03-12); "single-day trip is in progress on its day"; "the day before start is upcoming" (03-13..03-14); "the day after end is past" (03-09..03-11); "a trip without dates is undated"; "orders in-progress and upcoming by start, then end, then name"; "orders undated trips newest first"; "orders past trips by most recent end first"; "does not reorder the input array"; "returns empty groups for no trips"; "tripDayNumber gives the 1-based day, or null outside or without dates" (03-11..03-15 → 2; 03-13..03-14 → null; undated → null).

Run `npx vitest run src/domain/dates.test.ts src/domain/tripGroups.test.ts`: red, then green.

### Task 2: dashboard screen (`tp-ui`)

**Owns:** `src/shared/strings.ts`, `src/features/trips/HomePage.tsx`, `src/features/trips/HomePage.test.tsx` (new), `src/app/AppRoutes.test.tsx`.

Strings (`strings.home`):

| Key | Value |
| --- | --- |
| `emptyTitle` (changed) | `'Tu primera ruta empieza aquí'` |
| `emptyBody` (changed) | `'Crea un viaje con su destino. Las fechas pueden esperar: mientras tanto, guarda ideas.'` |
| `storageNote` | `'Tus viajes se guardan en este navegador.'` |
| `groups` | `{ inProgress: 'En curso', upcoming: 'Próximos', undated: 'Sin fecha', past: 'Pasados' }` |
| `todayTag` | `(day, total) => 'Hoy, día ${day} de ${total}'` |
| `seeToday` | `'Ver hoy'` |
| `seeTodayContext` | `(name) => ' en ${name}'` (visually hidden suffix) |
| `tripsLabel` | removed |

Test setup: render `HomePage` inside `RepositoryContext` + `MemoryRouter` with `createKeyValueTripRepository(memoryStore())`; `beforeEach` fakes only `Date` and sets `new Date(2026, 2, 12, 10, 0)`; `afterEach` restores real timers. Fixtures, in this order with one `testDeps()`: Lisboa 03-11..03-15 (day 2 of 5); Roma 04-02..04-05 and Sevilla 03-20..03-22 (upcoming); Oporto then Berlín (undated); Madrid 01-10..01-12 and París 02-01..02-03 (past).

Failing tests first:

- "empty state explains and offers one next step": region "Tu primera ruta empieza aquí" contains the body and the storage note; it holds exactly one link, "Nuevo viaje" to `/trips/new`.
- "shows only non-empty sections, in order": all fixtures → `h2`s `['En curso', 'Próximos', 'Sin fecha', 'Pasados']`; only Oporto + Madrid → `['Sin fecha', 'Pasados']`.
- "puts the in-progress trip first with its day and a Ver hoy link": first `h2` "En curso"; its region shows "Hoy, día 2 de 5" and `h3` "Lisboa"; link "Ver hoy en Lisboa" → `/trips/${lisboa.id}`; exactly one link named /^Ver hoy/.
- "links every trip to its detail": each card link → `/trips/${id}` and shows its dates (Sevilla "20–22 de marzo de 2026").
- "orders upcoming by start and undated newest first": `['Sevilla', 'Roma']`, `['Berlín', 'Oporto']`.
- "shows undated trips with Sin fechas".
- "orders past trips by most recent end first": `['París', 'Madrid']`.
- "keeps the loading message and the read error".

`AppRoutes.test.tsx` (real clock, independent of grouping): the empty heading becomes "Tu primera ruta empieza aquí"; queries for the list "Tus viajes" become queries for the trip link.

Run `npx vitest run src/features/trips/HomePage.test.tsx src/app/AppRoutes.test.tsx`: red, then green.

### Task 3: verification (no file edits)

- `npm run check` (typecheck, lint, format, tests, build).
- Browser at 390 and 1280 px with seeded trips: one visible "Nuevo viaje" in the content per breakpoint; "Ver hoy" full width on mobile and inline on desktop; long names wrap; the fixed button never covers the last card.
- Keyboard: skip link → header → in-progress card → Ver hoy → cards; focus visible on every link; Enter opens the trip. Heading outline h1 → h2 → h3.

## Acceptance checks (TP-08)

| Criterion | Evidence |
| --- | --- |
| Trips show destination, dates and an accessible action to open each detail | "links every trip to its detail", "puts the in-progress trip first…", "shows undated trips with Sin fechas"; AppRoutes "opens a trip from the list…" |
| An empty collection explains and offers a single clear next step | "empty state explains and offers one next step" + browser check per breakpoint |
| Works by keyboard with an understandable heading hierarchy | Section and `h3` assertions; browser keyboard check |
| D-29 groups and D-35 in progress first with "Ver hoy" | `tripGroups.test.ts`; HomePage section and Ver hoy tests |
| Loading and error states preserved | "keeps the loading message and the read error"; AppRoutes read-failure test |
