# Jump to a day and pending nights Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A day selector above the route, and a counter that lists the pending nights and opens the stay form for one.

**Architecture:** Two presentational components in `src/features/trips`, wired in `TripItinerary`, which already owns the scroll and focus of "Hoy" and the stay dialog. No domain or persistence change.

**Tech Stack:** React 19, strict TypeScript, Tailwind 4 tokens, Vitest with Testing Library.

**Spec:** `docs/route-day-jump-pending-nights.md`

## Global Constraints

- Copy in Spanish, only in `src/shared/strings.ts`; code in English.
- Only tokens from `src/index.css` and `src/shared/ui.ts`; no arbitrary values. Yellow never alone, mauve only for stays.
- Touch targets at least 44 px; the global focus style must not be clipped by a scroll container.
- Tests query by role and visible text. The failing test comes first.
- The two tasks share `TripItinerary.tsx` and `strings.ts`: run them in order, never at once.

## Review Focus

- Trip in progress: marking today in the row must not scroll the page vertically. Task 1.
- A search or filter is active: choosing a day still reaches its heading. Task 1.
- The last pending night is covered: its button and the counter are gone, so focus must not fall to the body. Task 2.
- The save is refused: the counter and the list keep the night. Task 2.
- A trip longer than 366 days: the count and the list must not contradict each other. Task 2.

---

### Task 1: Jump to a day

**Files:**
- Create: `src/features/trips/RouteDayPicker.tsx`
- Modify: `src/features/trips/TripItinerary.tsx`, `src/shared/strings.ts`
- Test: `src/features/trips/RouteDayPicker.test.tsx`

**Interfaces:**
- Produces: `RouteDayPicker({ days, today, todayNumber, onPick }: { days: readonly TripDay[]; today: IsoDate; todayNumber: number | undefined; onPick: (day: TripDay) => void })`; `strings.trip.dayPickerLabel = 'Saltar a un día'`.

- [x] **Step 1: Failing tests**, through the trip page (`renderAt`, `repositoryWith`, `lisbonTrip`; stub `scrollIntoView` as `TripStays.test.tsx` does):
  - `navigation` "Saltar a un día" has 5 buttons; the third is named `/^Día 3 sáb 14 mar/`.
  - Clicking it calls `scrollIntoView` with `{ block: 'start', behavior: 'smooth' }` on the "Día 3" heading, which has focus. The same with `user.keyboard('{Enter}')` on the focused button.
  - With `matchMedia` reporting reduced motion, the behavior is `'auto'`.
  - Clock on 2026-03-14: only the third button contains "Hoy" and has `aria-current="date"`. Clock on 2026-06-01: none does.
  - With `?q=Castillo` in the URL, clicking day 3 still focuses its heading.
  - A one-day trip and an undated trip have no such navigation.
- [x] **Step 2:** `npx vitest run src/features/trips/RouteDayPicker.test.tsx` fails because the navigation does not exist.
- [x] **Step 3: Implement.** `<nav>` with an `<ol role="list">` of buttons, before the route's `<ol>` inside the `data-route` container, when `days.length > 1`. In `TripItinerary`, extract the scroll and focus of `goToToday` into one function used by both. Station fills as in `TripDaySection`; date with `formatDayLabel`. To bring today into view set the row's `scrollLeft`, never `scrollIntoView`.
- [x] **Step 4:** The new file and `TripPage.test.tsx` pass.
- [x] **Step 5:** Commit `feat: jump to a day from the route`.

### Task 2: Pending nights

**Files:**
- Create: `src/features/trips/PendingNights.tsx`
- Modify: `src/features/trips/TripItinerary.tsx`, `src/shared/strings.ts`
- Test: `src/features/trips/PendingNights.test.tsx`

**Interfaces:**
- Produces: `PendingNights({ count, nights, pending, onPick }: { count: number; nights: readonly TripDay[]; pending: boolean; onPick: (date: IsoDate, opener: HTMLElement) => void })`; `data-opener="pending-nights"` on the counter and `data-opener="pending-night-<date>"` on each night; `strings.stays.pendingNightsLabel = 'Noches por cubrir'` and `strings.stays.pendingBeyond(n)` = `'1 noche más después del último día mostrado.'` / `'N noches más después del último día mostrado.'`.

- [x] **Step 1: Failing tests**, through the trip page, with Lisbon 12–16 March:
  - `lisbonTrip()` (12, 13 and 15 dismissed): button `/^Falta 1 noche por cubrir/` with `aria-expanded="false"`. Enter expands it; list "Noches por cubrir" has one item, `/^sáb 14 mar/`.
  - `dismissedNights: []`: four nights, 12 to 15; never the 16th.
  - Choosing the 14th opens dialog "Nueva estancia" with Entrada `2026-03-14` and Salida `2026-03-15`. Escape returns focus to that night.
  - Saving a stay for the 14th with four pending: "Faltan 3 noches por cubrir", the 14th is off the list, and closing the sheet focuses the counter.
  - Saving the only pending night: the counter is gone and closing the sheet focuses "Añadir estancia".
  - `saveTrip` rejecting: the dialog shows the failure, and after closing it the counter and the list are unchanged.
  - A trip of 400 days: the list ends with the `pendingBeyond` note and its number plus the listed nights equals the count.
- [x] **Step 2:** `npx vitest run src/features/trips/PendingNights.test.tsx` fails because the button does not exist.
- [x] **Step 3: Implement.** Mauve control (`border-estancia`, `bg-estancia-clara`, `text-estancia-oscura`) with a chevron. Dates after the count with `formatList` and `formatShortDate` when `count <= 3`; keep the count in its own element. Nights are `days.filter((d) => isNightToCover(trip, d.date))`. Open the form with `openStay({ kind: 'new', checkIn }, opener)`. Extend `focusAfterStay` for an opener that left the page and whose `data-opener` starts with `pending-night-`.
- [x] **Step 4:** The new file, `TripStays.test.tsx` and `TripPage.test.tsx` pass.
- [x] **Step 5:** Update `docs/architecture.md`, `docs/user-journeys.md` (journey 3 and 4) and `docs/design-foundations.md` where they describe the route and the counter. Commit `feat: list the pending nights and cover one from the counter`.
