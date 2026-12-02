# TP-28 "Hoy" during the trip — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the next timed activity of today ("Siguiente") at the top of today's section in "Ruta", readable offline, and keep "today" in step with the clock.

**Architecture:** A pure domain selector picks the activity; a shared clock hook gives the local date (day granularity, for the itinerary) and the local minute (for the summary); a `NextActivity` component in `features/trips` reuses `LocationActions`, `LinkList` and `useCopyText`.

**Tech Stack:** React 19, strict TypeScript, Tailwind 4 tokens, Vitest + Testing Library, Playwright.

**Spec:** `docs/tp-28-today-next-activity.md`

## Global Constraints

- Interface copy only in `src/shared/strings.ts`; tests query by role and visible text.
- Only tokens from `src/index.css` and classes from `src/shared/ui.ts`; no arbitrary values; `tabular-nums` for times.
- `domain` imports nothing outside `domain`; screens reach data only through the existing trip props.
- Touch targets ≥ 44 px (`min-h-11`); no new animation.
- Fake clocks in tests: `vi.useFakeTimers({ toFake: ['Date'] })` + `vi.setSystemTime(new Date(y, m, d, h, min))` (local time), `vi.useRealTimers()` in `afterEach`.

## Review Focus

1. Activity at exactly the current minute (10:30 at 10:30:59) must still be picked — test in Task 1.
2. A day whose only timed activities are past but has untimed ones shows the "none left" state, not nothing — test in Task 3.
3. After midnight with the app open, station, "Hoy" tag, header button and summary move together — test in Task 3 (visibility return to the next day).
4. Today beyond `ROUTE_DAY_LIMIT` or a trip not in progress shows no summary — test in Task 3 (past Lisboa fixture).
5. Activity with a code but no location or links shows only time, name and code (no empty headings) — test in Task 3.

---

### Task 1: Domain selector `nextTimedActivity` (tp-builder)

**Files:**
- Create: `src/domain/today.ts`, `src/domain/today.test.ts`
- Modify: `src/domain/index.ts` (add `export * from './today'`)

**Interfaces:**
- Produces: `nextTimedActivity(trip: Pick<Trip, 'activities'>, date: IsoDate, time: LocalTime): Activity | undefined` — first of `activitiesOnDay(trip, date)` with `a.time !== undefined && a.time >= time`.

- [ ] **Step 1: Write failing tests** in `today.test.ts`, with activities built inline (`{ id, title, date, time?, links: [], createdAt }`):
  - `picks the first timed activity at or after the minute`: 09:00, 11:00, 13:00 at `'10:15'` → 11:00.
  - `includes an activity at the current minute`: 10:30 at `'10:30'` → 10:30.
  - `keeps itinerary order for ties`: two at 12:00, created `T10:00Z` ("B") and `T09:00Z` ("A") → "A".
  - `ignores untimed activities`: untimed + 08:00 at `'09:00'` → `undefined`.
  - `ignores other days and ideas` (date `null`, another date) → `undefined`.
- [ ] **Step 2:** `npx vitest run src/domain/today.test.ts` → FAIL (module not found).
- [ ] **Step 3:** Implement in `today.ts` with a one-line doc comment.
- [ ] **Step 4:** Same command → PASS.

### Task 2: Clock hook `useNow` (tp-builder)

**Files:**
- Create: `src/shared/useNow.ts`, `src/shared/useNow.test.tsx`

**Interfaces:**
- Consumes: `localIsoDate` from `domain`.
- Produces: `useNow(granularity: 'day' | 'minute'): { date: IsoDate; time: LocalTime }`. State is one string (`YYYY-MM-DD` for day, `YYYY-MM-DDTHH:mm` for minute) so the host re-renders only when it changes; for `'day'`, `time` is the time at the last change and callers must not rely on it. Re-reads the clock on a timeout aimed at the next minute boundary (re-armed after each tick), on `visibilitychange` to visible and on `online`. Cleans up all listeners and the timer.

- [ ] **Step 1: Write failing tests** with `renderHook`, `vi.useFakeTimers()` (all timers) and `act`:
  - `starts from the local clock`: system time 2026-06-01 10:15:30 → `{ date: '2026-06-01', time: '10:15' }`.
  - `advances at the next minute`: advance 30 s → `time: '10:16'`.
  - `changes date at midnight`: 23:59:30, advance 31 s → `date: '2026-06-02'`, `time: '00:00'`.
  - `re-reads on return`: `vi.setSystemTime` forward 3 h without advancing timers, dispatch `visibilitychange` (stub `document.visibilityState` to `'visible'`) → new time.
  - `day granularity ignores minutes`: count renders; advancing 5 min within the day causes no re-render; crossing midnight causes one.
- [ ] **Step 2:** `npx vitest run src/shared/useNow.test.tsx` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same command → PASS.

### Task 3: `NextActivity` summary and wiring (tp-ui)

**Files:**
- Create: `src/features/trips/NextActivity.tsx`, `src/features/trips/NextActivity.test.tsx`
- Modify: `src/shared/strings.ts` (new `next` section), `src/features/trips/TripDaySection.tsx:187-339`, `src/features/trips/TripItinerary.tsx:167`

**Interfaces:**
- Consumes: Task 1 `nextTimedActivity`; Task 2 `useNow`; `activitiesOnDay`, `LocationActions`, `LinkList`, `useCopyText`, `strings.activity.copy | copied | copyFailed`.
- Produces: `NextActivity({ trip, date, announce }: { trip: Trip; date: IsoDate; announce: (text: string) => void })`. Returns `null` when the day has no activities.

Copy (exact):
```ts
next: {
  title: 'Siguiente',
  none: 'No quedan actividades con hora hoy.',
},
```
The code label reuses `strings.activity.bookingCodeLabel` (review finding).

Markup: `<section aria-labelledby>` card `rounded-2xl border-2 border-abismo bg-papel p-4 flex flex-col gap-3`; heading `h3` with the "Siguiente" pill (same classes as the "Hoy" tag in `TripDaySection.tsx:170`); then `<time dateTime>` (`text-stop font-bold tabular-nums`) and the title (`text-stop font-bold wrap-anywhere`) on one row; then `LocationActions` when `activity.location`; the code row (label, code in bold `tabular-nums`, `ui.secondaryAction border-2 border-grava` "Copiar código" button `aria-describedby` the code, the copy note `aria-hidden` as in `LocationActions`); then `LinkList` when links exist. No-activity-left state: same card with heading and `<p>` `strings.next.none`.

Wiring:
- `TripItinerary.tsx:167`: `const today = useNow('day').date`.
- `TripDaySection.tsx`: wrap the content column in `<div className="mt-3 flex min-w-0 flex-col gap-4 md:order-3 md:mt-0 md:flex-1">`, render `{isToday && !filtering && <NextActivity trip={trip} date={day.date} announce={announce} />}` first, and keep the old column below without `mt-3 md:order-3 md:mt-0 md:flex-1` (add `flex-1` only if the desktop band needs it; check at 1280 px).

- [ ] **Step 1: Write failing screen tests** in `NextActivity.test.tsx` using `repositoryWith` / `renderAt` and a trip from `createTrip` + activities spanning today. Fixed clock 2026-06-01 10:15 (`toFake: ['Date']`). Query the summary as `screen.findByRole('region', { name: 'Siguiente' })`:
  - `shows the next timed activity with its details`: activities 09:00 "Desayuno", 11:00 "Librería Lello" with `location: { address: 'Rua das Carmelitas 144' }`, `bookingCode: 'LL42'`, one link → region has "11:00", "Librería Lello", the address, "LL42", buttons "Abrir en…" and "Copiar código", the link.
  - `copies the booking code`: click "Copiar código" → a status reads "Código copiado".
  - `breaks ties by itinerary order`: two at 11:00 → the earlier-created one.
  - `shows only what the activity has`: 11:00 with code only → no "Abrir en…" button, no links title.
  - `says when nothing timed is left`: 08:00 + untimed → region text "No quedan actividades con hora hoy."; untimed still in Día 1.
  - `is absent on an empty day, a past trip and while searching`: empty today → no region; Lisboa fixture (past) → no region; type in the find field → region gone.
  - `stays readable offline`: `vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)` → time, address and code visible; `strings.offline.mapsNeedConnection` and `linksNeedConnection` texts shown; copy still announces "Código copiado".
  - `follows the clock on return`: trip 2026-06-01..02 with 11:00 activities on both days; set time to 2026-06-02 09:00, dispatch `visibilitychange` inside `act` → summary shows day 2's activity and `region "Día 2 …"` contains "Hoy".
- [ ] **Step 2:** `npx vitest run src/features/trips/NextActivity.test.tsx` → FAIL.
- [ ] **Step 3:** Add strings, the component and the wiring.
- [ ] **Step 4:** Same command → PASS; then `npx vitest run src/features/trips` → PASS (no regressions in TripPage/Itinerary tests).
- [ ] **Step 5:** Browser check at 390 and 1280 px (`preview_start { name: 'dev' }`), screenshot.

### Task 4: Offline E2E (tp-tester)

**Files:**
- Modify: `e2e/offline.spec.ts`

- [ ] **Step 1:** In the first test, create the trip from `2026-06-01` to `2026-06-02` (FIXED_NOW is 2026-06-01 10:00) and add "Librería Lello" at `11:00` on "Día 1"; after the offline `goto` of the trip, assert `getByRole('region', { name: 'Siguiente' })` contains "11:00" and "Librería Lello". Keep the existing assertions.
- [ ] **Step 2:** `npx playwright test e2e/offline.spec.ts --project=chromium` → PASS (report if the E2E stack cannot run locally).

### Finish

- [ ] `tp-reviewer` on the branch diff; address findings.
- [ ] `npm run check` → all steps pass.
- [ ] One local commit (docs + code); ask before push/PR.
