# TP-14 Activity search, category filters and sort order

Status: scope agreed with the owner on 2026-11-25 (search in name and booking code, sort by time or category, compact days without matches, state kept in the URL) and implemented on `feat/tp-14-activity-search-filters` the same day; not pushed. Priority P1 and part of the MVP (D-12), although the old vault ticket still says P2. Builds on [TP-13](tp-13-activity-management.md), the [design foundations](design-foundations.md) (canvas board `Main`, toolbar "Buscar y ordenar"), the [user journeys](user-journeys.md) (journey 2 note, screen states "no search results"), the [vision](vision.md) (step 10, "Find") and the [domain model](domain-model.md). Evidence lives in the vault note TP-14.

**Goal:** on `/trips/:tripId`, a toolbar above the route lets the person search activities by text, filter them by category and choose a sort order, with keyboard-only controls, a deterministic order and no drag and drop.

## Intent

Long trips get hard to scan. Finding "the dinner with the booking code" or "every visit" should take one control, not scrolling (vision, "Find"). It is also a learning ticket: search, immutable array transformations, and accessible controls before any drag and drop.

## Starting point (main at `1bf5050`)

- `TripItinerary` renders one `TripDaySection` per day; each day uses `activitiesOnDay(trip, date)`, sorted by `compareByDefaultOrder` (time, then untimed last, then `createdAt`). Two activities with the same `createdAt` and no time keep array order: not fully deterministic.
- TP-13 flows: quick-add per day, edit in place with "Guardar cambios" (focus returns to the card button), delete with confirmation (focus to the day heading), one open panel per page, page locked while a write is pending.
- `TripItinerary` runs its "land on today" effect on every `location.key` change; changing search params would re-scroll to today on each keystroke unless handled.
- The canvas draws the toolbar on desktop only, statically: "Buscar en actividades e ideas", three category toggles with `aria-pressed`, and "Ordenar" with "Por hora / Por categoría / Por coste". Ideas (TP-21), cost (TP-19) and stays (TP-23) do not exist yet.

## Scope (agreed with the owner)

- **Search fields** (owner): activity title and booking code. Note, location and link labels join when their tickets add them. Live, case- and accent-insensitive (`tranvia` finds "Tranvía"); the query is split on whitespace and every term must appear in the title or the booking code ("torre belem" finds "Torre de Belém").
- **Category filters:** toggle buttons "Transporte", "Comida", "Visita" (`aria-pressed`). Selected categories combine with OR; filters and search combine with AND. With any category selected, uncategorised activities are hidden.
- **Sort order** (owner): "Por hora" (default, today's order) and "Por categoría" (Transporte, Comida, Visita, then uncategorised; inside each group the default order). TP-19 adds "Por coste". The sort applies inside each day; days stay in date order. Every comparison ends with `createdAt` and then `id`, so the order is total; the default order gets the same `id` tie-break.
- **Days without matches** (owner, "compact"): with search or filters active, every day keeps its heading and station; a day with no matching activity shows "Sin coincidencias" (plus its "Añadir actividad" button) instead of stops. The route line keeps its TP-12 look (segments use all activities), and "Hoy" keeps working.
- **Duration** (owner, "URL"): `q`, `category` (repeated) and `sort=category` live in the trip's search params; defaults are omitted, so a clean trip has a clean URL. Updates use `replace`, so typing does not fill the history and Back leaves the trip. Reload and Back/Forward to the trip keep the state; opening the trip from My trips starts clean. Unknown values are ignored.
- **Results and clearing:** while search or filters are active, a visible `role="status"` line says "N de M actividades coinciden" or "Ninguna actividad coincide". "Quitar búsqueda y filtros" appears only then; it clears search and categories (not the sort), moves focus to the search field and announces "Búsqueda y filtros quitados".
- **TP-13 flows keep working with filters active** (Claude's call): adding or saving an activity that does not match announces the normal message plus "No coincide con la búsqueda o los filtros, así que no se muestra."; after such a save focus moves to the day heading (the card button is gone); quick-add keeps focus on "Nombre". Delete is unchanged (focus to the day heading, which always exists).
- **Where it shows** (Claude's call): only on dated trips with at least one dated activity. Search label "Buscar actividades" until TP-21 adds ideas (then "Buscar en actividades e ideas", as in the canvas). On phones the toolbar stacks above the route and is not sticky.
- **Keyboard:** search is a real `<form role="search">` (Enter does nothing harmful); toggles are buttons (Space/Enter); sort is a native `<select>`; all targets 44 px, visible `:focus-visible`, pressed state shown by a check mark and fill, never color alone.

**Non-goals:** drag and drop or manual order; sort by cost (TP-19); ideas in results (TP-21); hiding stay stops (TP-23); a mobile tab bar (TP-24); remembering the state beyond the URL.

**Anti-goals:** a search that re-scrolls to today or steals focus while typing; an order that changes between renders for equal items; focus lost to `body` after clear, save or delete with filters active; an activity silently vanishing without a message; copy outside `strings.ts`; colors or sizes outside the tokens.

## Approaches

1. **URL search params, pure domain functions (chosen).** `src/domain/activityFind.ts` holds matching and comparing; a small hook maps the URL to an `ActivityFind` value. Survives reload and Back, no storage change, easy to test.
2. **Component state only.** Simplest, but the state is lost on reload; the ticket asks to persist or document scope, and the owner chose the URL.
3. **Local storage per trip.** Remembers across visits but needs a storage/schema decision (D-24 versioning) for a preference; rejected.

## Design

### Domain: `src/domain/activityFind.ts` (exported from `index.ts`)

- `ACTIVITY_SORTS = ['time', 'category'] as const`, `type ActivitySort`.
- `interface ActivityFind { query: string; categories: readonly ActivityCategory[]; sort: ActivitySort }`, `EMPTY_FIND: ActivityFind` (`''`, `[]`, `'time'`).
- `normalizeSearchText(text): string`: NFD, strip combining marks, lower case (`es`), collapse whitespace, trim.
- `isFindActive(find): boolean`: non-blank query or any category (sort does not count).
- `matchesFind(activity, find): boolean`.
- `compareActivities(sort): (a, b) => number`; `'time'` is `compareByDefaultOrder`.
- `findActivitiesOnDay(trip, date, find): Activity[]`: filtered and sorted copy, never mutates.
- `trip.ts`: `compareByDefaultOrder` ends with `a.id < b.id ? -1 : 1` when `createdAt` ties.

### URL state: `src/features/trips/useActivityFind.ts`

`useActivityFind(): { find, setQuery(q), toggleCategory(c), setSort(s), clear() }` over `useSearchParams`. Params `q`, `category`, `sort`; categories deduplicated and stored in `ACTIVITY_CATEGORIES` order; writes with `{ replace: true, preventScrollReset: true, state: { find: true } }`. `TripItinerary`'s today effect still runs on mount, but skips later location changes whose `state.find` is `true`.

### Screen

- `ActivityFindBar.tsx` (new): the toolbar, laid out as the canvas (white `papel` panel, rounded, wraps; search grows, toggles, then sort; results line and clear button below).
- `TripItinerary`: owns `useActivityFind`, counts matches over the rendered days, renders the bar above the route, passes `find` to each day.
- `TripDaySection`: uses `findActivitiesOnDay`; compact "Sin coincidencias" when active and nothing matches; passes `matches(activity)` to `ActivityStop` and `QuickAddForm`.
- `ActivityStop` / `QuickAddForm`: after a successful write, if the result does not match, append the hidden suffix; `ActivityStop` then focuses the day heading.

### Strings (`strings.find`)

`label: 'Buscar y ordenar'`, `searchLabel: 'Buscar actividades'`, `searchPlaceholder: 'Ej.: tranvía, AB12'`, `categoriesLegend: 'Categorías'`, `sortLabel: 'Ordenar'`, `sorts: { time: 'Por hora', category: 'Por categoría' }`, `results: (shown, total) => '{shown} de {total} actividades coinciden'` (`'1 de N actividades coincide'` for one), `noResults: 'Ninguna actividad coincide'`, `clear: 'Quitar búsqueda y filtros'`, `cleared: 'Búsqueda y filtros quitados'`, `noMatchesDay: 'Sin coincidencias'`, `hidden: 'No coincide con la búsqueda o los filtros, así que no se muestra.'`. Category labels reuse `strings.categories`.

## Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development (project agents per AGENTS.md). Steps use checkboxes.

**Architecture:** pure domain functions for matching and ordering; URL as the single source of the find state; the itinerary renders a filtered, sorted copy per day.
**Tech stack:** React 19, React Router 8 declarative (`useSearchParams`), Vitest + Testing Library.

### Global constraints

- Copy only in `src/shared/strings.ts` (Spanish); code and docs in English.
- Only tokens from `src/index.css` and classes from `src/shared/ui.ts`; no arbitrary colors, fonts or text sizes.
- Tests query by role and visible text; write the failing test first and run `npx vitest run <file>`.
- `domain` depends on nothing; screens reach data through `useTripRepository()`.
- No drag and drop. TP-13 tests stay green unchanged.

### Review focus

1. Typing in search must not scroll to today or move focus (location change). Test: type in search on a trip in progress; focus stays in the field and `scrollIntoView` is not called again.
2. Accents and case: "SINTRA", "tranvia", "ab12" match. Domain tests.
3. Equal time and equal `createdAt`: order by `id`, independent of array order. Domain test with shuffled input.
4. Editing an activity so it no longer matches: message suffix and focus on the day heading, never `body`. Screen test.
5. Malformed URL (`?category=lodging&sort=cost`): ignored, page shows default state. Screen test.

### Task 1: Domain find functions (`tp-builder`)

**Files:** create `src/domain/activityFind.ts`, `src/domain/activityFind.test.ts`; modify `src/domain/trip.ts` (`compareByDefaultOrder`), `src/domain/index.ts`, `src/domain/trip.test.ts` (tie-break test).
**Produces:** the names in "Domain" above.

- [ ] Failing tests: `matchesFind` by title, by booking code, accent/case-insensitive, multi-term AND, blank query matches all; categories OR, uncategorised hidden when any category is selected, search AND categories; `compareActivities('category')` order transport, food, visit, none, then default order; `compareByDefaultOrder` breaks equal `createdAt` by `id`; `findActivitiesOnDay` gives the same result for shuffled input and does not mutate `trip.activities`; `isFindActive` ignores sort and whitespace-only queries.
- [ ] Run `npx vitest run src/domain/activityFind.test.ts src/domain/trip.test.ts` → FAIL.
- [ ] Implement; run again → PASS. Commit `feat: activity find functions (TP-14)`.

### Task 2: Toolbar, URL state and filtered route (`tp-ui`)

**Files:** create `src/features/trips/useActivityFind.ts`, `src/features/trips/ActivityFindBar.tsx`, `src/features/trips/ActivityFind.test.tsx`; modify `src/shared/strings.ts`, `src/features/trips/TripItinerary.tsx`, `src/features/trips/TripDaySection.tsx`.
**Consumes:** Task 1.

- [ ] Failing screen tests (render `AppRoutes` in `MemoryRouter`, `lisbonTrip()` plus extra activities as needed): searching "tranvia" shows only "Tranvía 28" and "1 de 4 actividades coincide"; days without matches show "Sin coincidencias" and keep their headings; search "AB12" finds by booking code; toggling "Comida" (`aria-pressed=true`) filters, toggling again restores; search + category combine; "Quitar búsqueda y filtros" restores all, focuses the search field and announces; no matches shows "Ninguna actividad coincide"; "Por categoría" reorders a day and "Por hora" restores; state survives a remount at the same URL (`?q=…&category=food&sort=category`); malformed params ignored; everything reachable and operable with `user.tab()`/`user.keyboard()`; typing does not refocus or re-scroll to today; the toolbar is absent on an undated trip and on a trip without activities.
- [ ] Run `npx vitest run src/features/trips/ActivityFind.test.tsx` → FAIL.
- [ ] Implement the hook, the bar and the wiring; run → PASS, plus `npx vitest run src/features/trips` (TP-12/13 unchanged). Commit `feat: activity search, category filters and sort (TP-14)`.

### Task 3: TP-13 flows with filters active (`tp-ui`)

**Files:** modify `src/features/trips/ActivityStop.tsx`, `src/features/trips/QuickAddForm.tsx`, `src/features/trips/TripDaySection.tsx`; tests in `src/features/trips/ActivityFind.test.tsx`.

- [ ] Failing tests: with "Comida" active, quick-add "Museo" on a day announces "Actividad añadida al día N. No coincide …" and focus stays on "Nombre"; editing "Cena de despedida" to "Visita" with "Comida" active announces "Cambios guardados. No coincide …" and focuses that day's heading; deleting the only match leaves the day with "Sin coincidencias" and focus on its heading; editing a matching activity that still matches behaves as TP-13 (focus back on its card button).
- [ ] Run → FAIL; implement; run the file and `src/features/trips` → PASS. Commit `feat: keep add and edit understandable with filters active (TP-14)`.

### Task 4: Verification, docs and evidence (main session)

- [ ] `tp-reviewer` on the whole branch; fix findings.
- [ ] `npm run check`; manual keyboard pass in the preview at 1280 and 375 px.
- [ ] Update `docs/domain-model.md` (find functions, `id` tie-break), `docs/architecture.md` (URL state), vault TP-14, Backlog and decisions; commit; ask before push or PR.

## Evidence (2026-11-25)

Branch from `origin/main` at `1bf5050` (TP-13 merged). Commits `3b0a7f0`..`5672645` plus docs.

- **Implementation:** three tasks with TDD (domain `tp-builder`; toolbar and URL state `tp-ui`; TP-13 flows with filters `tp-ui`). Task 2 review (`tp-reviewer`) found two Important issues, both fixed with failing tests first: landing on today after a reload that carries `state.find`, and a find left in the URL with no activities to clear.
- **Final review** (`tp-reviewer`, Opus, whole branch; a first run that cited nonexistent files was discarded and redone): "ready with fixes", one fix wave: search text kept in local state (the caret jumped when typing mid-text, because React Router updates the location in a transition); `hidden` decided after the write; an activity with an open edit panel stays visible under a find; "Hoy" tested with a find active.
- **Not provable in jsdom:** the `ActivityStop` branch for a save whose form unmounts before the write resolves; checked in the browser instead (below). user-event cannot drive a native `<select>` with arrow keys; the test reaches it with Tab and uses `selectOptions`.
- **Checks:** `npm run typecheck`, `npm run lint`, `npx vitest run --dir src` (27 files, 453 tests, two runs) and `npm run build` pass. `npm run check` exits 1 only because Prettier flags `pnpm-lock.yaml` (untracked, unrelated, not touched); its test step would also pick up a stale worktree under `.claude/worktrees/` (`fix/tp-12-flaky-itinerary-test`), whose 152 failures are not this branch's.
- **Manual (preview, 1280 and 375 px, keyboard):** typing "tranvia" keeps focus in the field and updates `?q=`; Tab to "Comida", Space toggles it (`aria-pressed`, check mark) and the results line reads "Ninguna actividad coincide"; Tab to "Quitar búsqueda y filtros", Enter restores all stops, focuses the search field and announces "Búsqueda y filtros quitados"; "Por categoría" persists after reload; days without matches show "Sin coincidencias" and keep their stations; no horizontal overflow at 375 px; editing "Cena de despedida" to "Visita" with "Comida" active announces "Cambios guardados. No coincide con la búsqueda o los filtros, así que no se muestra." and moves focus to "Día 5".
- **Codex** (`review --base origin/main`): four findings, all verified and fixed in `5672645` with failing tests first where jsdom could show them: focus after clearing a find on a trip without activities (now the first day heading); focus after cancelling an edit whose card the find hides (now its day heading); the find state is now local and synchronous, so a toggle right after typing never uses a stale query; the query reaches the URL after 300 ms instead of on every keystroke (Safari limits `history.replaceState`). Leaving the trip within 300 ms of the last keystroke does not save that last change in the URL.
- **Owner review of PR #16** (at `b0ab4f1`, two P2): first keystrokes could be lost because the URL sync also ran when the URL had not changed (now skipped); focus fell to `body` when the last filter was removed on a trip without activities by deleting the text or turning off the only category (now any disappearance of the toolbar moves focus to "Día 1"). Two timing-sensitive assertions (initial scroll, save announcements) now wait. Fixed in `f44f986`; 456 tests.
- **Owner re-review** (at `07fd13d`, one P2): the typing test mistook the first-mount landing on today for a typing scroll and asserted before the URL updated. It now waits for the initial scroll, clears the mock, types and waits for `?q=tra` before asserting. Passes in the file (34 tests) and fails again when the skip guard in `TripItinerary` is removed.
