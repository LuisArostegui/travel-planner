# TP-10 Edit and delete trips

Status: design agreed with the owner and approved on 2026-11-24; implemented and reviewed the same day. Implementation plan below, drafted with `tp-planner`. Builds on [user journeys](user-journeys.md) (maintenance journeys "Edit a trip" and "Delete a trip"), the [design foundations](design-foundations.md), the [domain model](domain-model.md), the [architecture](architecture.md) and [TP-09](tp-09-create-trip-form.md).

**Goal:** add `/trips/:tripId/edit`, reached from the trip detail, to change a trip's destination, name, dates and currency with the TP-09 validation, and to delete the trip with an accessible confirmation and a 10-second "Deshacer" in My trips.

## Intent

Editing must be predictable: the person sees what a change will do to their data before saving it, and nothing is lost silently. Activities never disappear when dates change; they move to Ideas with all their data (D-30). Deleting a trip is explicit, says exactly what goes, and can be undone for a short time (D-37). A failed write never looks like a success. It is also a learning ticket: reusing a form, pure domain rules for a data-changing use case, confirmed destructive actions and keeping UI state in sync.

## Scope (agreed with the owner)

- **Edit screen** at `/trips/:tripId/edit`, linked from the trip detail ("Editar viaje"). The same four fields as New trip, prefilled from the stored trip, with the same validation, and a "Guardar cambios" button.
- **Date changes** follow D-30: activities on dates that leave the range move to Ideas, with a warning before saving. Stays that would fall outside the new range block saving. Adding dates to an undated trip keeps its ideas in Ideas. Removing dates moves every activity to Ideas and is blocked while the trip has stays.
- **Currency change** warns that amounts are not converted.
- **Dismissed nights** (D-33) still inside the new range are kept; those outside it are removed. Removing the dates clears them all.
- **Delete** from a separate area at the end of the edit screen: a `<dialog>` that names the trip and counts what will be deleted. "Cancelar" has the initial focus. After confirming, My trips shows "Deshacer" for 10 seconds; undo restores the complete trip from memory.
- **Failures:** a failed save, delete or restore shows an error and never reports the operation as done.

**Non-goals:** an "Exportar copia" button (TP-15; see below), editing or deleting stays (TP-23), recovery screens and storage limits (TP-11), a trash, several undos at once, undo after a reload, editing activities (TP-13).

**Anti-goals:** an activity lost or stripped of data by a date change; a saved trip that breaks a domain invariant; a "Viaje borrado" or "Viaje restaurado" message after a failed write; focus lost after closing the dialog; Spanish copy outside `strings.ts`.

## Decisions and discrepancies

- **Undo is in scope.** The original ticket text excluded undo, but D-37 and the approved journey include "Deshacer" for 10 seconds. The owner confirmed it as a requirement; the vault ticket records the discrepancy.
- **Explicit save instead of autosave.** The journey says destination and name are "saved immediately". The edit screen uses one form with "Guardar cambios" instead, because date and currency changes need a clear moment to read their warnings before anything is written. Agreed with the owner on 2026-11-24; `docs/user-journeys.md` is updated to match.
- **Export in the delete dialog.** D-37 suggests exporting before deleting, but export arrives with TP-15. The dialog has no export button and promises nothing; it says "Podrás deshacerlo durante 10 segundos. Tus viajes solo se guardan en este navegador." TP-15 adds "Exportar copia" to this dialog (noted in its ticket).
- **Stays blocking a date change.** Stays cannot be edited until TP-23, so the message cannot ask the person to adjust a stay. It names the stays, says which dates the trip must cover, and offers "Volver a las fechas actuales".
- **No canvas board** exists for these screens. The edit screen follows the New trip board (NuevoViaje, NuevoViajeMovil); the dialog follows the design rules (bottom sheet on mobile).

## Approaches

| Area | Considered | Outcome |
| --- | --- | --- |
| Form reuse | **A.** Extract the fields and errors from `NewTripPage` into a shared component, and share the validation module, renamed for both screens. **B.** Copy the form into `EditTripPage` (about 300 duplicated lines). **C.** One page with a create/edit mode (conditionals everywhere). | **A**, chosen by the owner |
| Edit rules | **A.** A pure domain function `planTripEdit` that returns the resulting trip and its consequences, testable without React. **B.** Rules inside the page component. | **A**, chosen by the owner |
| Warnings | **A.** Shown in the form as soon as dates or currency change, announced politely, next to "Guardar cambios"; saving confirms. **B.** Shown in a confirmation dialog after pressing save (one more step, one more dialog). | **A**, chosen by the owner |
| Dialog | **A.** Native `<dialog>` with `showModal()`: focus containment, Escape and an inert background come from the browser. **B.** A custom dialog with a hand-written focus trap. | **A**, chosen by the owner |
| Undo state | **A.** The deleted trip kept in memory in an app-level context. **B.** Router navigation state, which survives a reload and would offer undo again. | **A**, chosen by the owner; losing undo on reload is accepted |

## Design

### Domain: `src/domain/tripEdit.ts`

Pure, no React. Exported from `src/domain/index.ts`.

```ts
export interface TripEditInput {
  destination: string
  name?: string // absent: the display name falls back to the destination
  dates: TripDates | null
  currency: string
}

export interface TripEditPlan {
  /** The trip to save, or `null` while stays block the change. */
  trip: Trip | null
  /** Activities that will become ideas, with their current (old) dates, in date and default order. */
  movedToIdeas: Activity[]
  /** Stays outside the new range (or every stay when the dates are removed). */
  blockingStays: Stay[]
  currencyChanged: boolean
  /** True when the input changes nothing (destination, name, dates and currency all equal). */
  unchanged: boolean
}

export function planTripEdit(trip: Trip, input: TripEditInput, deps?: { now?: () => Date }): TripEditPlan
```

Rules:

| Change | Result |
| --- | --- |
| Destination, name | Replaced; an absent name removes `name`. |
| New dates keep every dated activity in range | Activities untouched. |
| Some activity dates leave the range (shorten, shift or remove) | Those activities get `date: null`; every other field, including `time`, `createdAt` and `id`, is kept. They appear in `movedToIdeas`. |
| Undated trip gets dates | Ideas stay ideas (`movedToIdeas` is empty). |
| A stay's `checkIn` or `checkOut` falls outside the new range, or the dates are removed while stays exist | `blockingStays` lists them; `trip` is `null`. |
| Dismissed nights | Kept when `start <= night < end` in the new range; removed otherwise; all removed when `dates` is `null`. |
| Currency | Replaced; `currencyChanged` when it differs. Amounts are not touched. |
| Anything else | `id`, `createdAt`, `stays`, `notes` and `contacts` are unchanged. `updatedAt` becomes `now`. |

The resulting trip is parsed with `tripSchema` as the final guard, so a bug in the rules throws instead of saving an invalid trip. `movedToIdeas` and `blockingStays` are computed even when the other is non-empty, so the screen can show both.

Counting helper for the dialog, in the same module:

```ts
export function tripContentCounts(trip: Trip): {
  activities: number // dated activities
  ideas: number // activities with date: null
  stays: number
  notes: number
  contacts: number
}
```

### Shared form: `src/features/trips/tripForm.ts` and `TripFormFields.tsx`

- `newTripForm.ts` becomes `tripForm.ts`: `TripFormValues`, `TripField`, `TripFormErrors`, `validateTripForm` (same rules and error codes as TP-09). Its tests move with it. Behaviour of New trip does not change; its existing tests keep passing unchanged except for imports.
- **Currency outside the list:** `TripFormValues.currency` becomes a `string`. The select lists `TRIP_CURRENCIES` plus, when the trip's stored currency is not among them, that code as an extra option labelled with the code itself, so editing never silently changes an imported trip's currency. Validation accepts any `^[A-Z]{3}$` code.
- `TripFormFields` renders destination, name, the dates fieldset and currency, with the TP-09 error display (`aria-invalid`, `aria-describedby`, `FieldError`), read-only while saving, and the badInput tracking for half-typed dates. It takes values, shown errors, handlers, refs for focus, and an optional `datesNotice` slot rendered at the end of the dates fieldset (used by the edit screen for the stay error). `NewTripPage` uses it with no visible change.
- The blur/submit "shown fields" logic moves with it (a small hook `useTripForm`, builder's call on the exact split), so both pages behave the same way.

### Edit screen: `src/features/trips/EditTripPage.tsx`

Route `trips/:tripId/edit` in `AppRoutes`. Loads the trip with `useLoad` like `TripPage`: loading (`role="status"`), read error (`role="alert"`), and not found (same copy as the detail). Document title: "Editar «Lisboa» · Travel Planner".

Layout follows New trip:

- Mobile: "Cancelar" link with a chevron at the top (to `/trips/:tripId`); fixed bottom bar with the full-width "Guardar cambios" and any save alert above it. Desktop: "Guardar cambios" (`ui.primaryAction`) and a bordered "Cancelar" in a row at the end of the form.
- `PageTitle` "Editar viaje" (`font-display text-section`), intro line with the trip's display name: "Cambia lo que necesites de «Lisboa»."
- The form, prefilled: destination, name (empty when the trip has none; placeholder mirrors the destination), dates (empty when undated), currency.

**Warnings** (computed from `planTripEdit` on every change, once the dates are valid). They sit in one block between the form fields and the actions, inside a polite live region (`role="status"`), on `senal-clara` with a navy left border and an information icon, never color alone:

- Activities to Ideas, one line per old date, in date order: "2 actividades del 12 mar pasarán a Ideas." (singular "1 actividad del 12 mar pasará a Ideas."). When the dates are removed: "Las 9 actividades pasarán a Ideas." followed by "Conservan todos sus datos."
- Currency: "Los importes guardados no se convierten: solo cambia la moneda."
- Nothing is shown when no activity moves and the currency is unchanged.

**Stay error** (blocks saving). Shown with the date errors, under the same blur/submit rules (after leaving "Vuelta", or on submit), as a `FieldError` at the end of the dates fieldset. Both date inputs get `aria-invalid` and link the message through `aria-describedby`. On submit, focus goes to "Ida" (the first field in error, after destination).

- Dates changed: "«Hotel Alfama» (12–15 mar) queda fuera de las nuevas fechas. Elige unas fechas que incluyan del 12 al 16 de marzo." With several stays, one sentence lists them ("«Hotel Alfama» (12–15 mar) y «Apartamento Belém» (15–16 mar) quedan fuera…") and the range to cover goes from the earliest check-in to the latest check-out among all the trip's stays (not only the blocking ones), so following the suggestion never blocks another stay.
- Dates removed: "Este viaje tiene 2 estancias y necesitan fechas. Mantén unas fechas que las incluyan."
- Below the message, a secondary button "Volver a las fechas actuales" restores the stored start and end; focus moves to "Ida".
- A field-level date error (missing, inverted, invalid) takes precedence; the stay error appears only when the dates themselves are valid.

**Saving:**

- Valid and not blocked: if `plan.unchanged`, navigate to the detail without writing. Otherwise `await repository.saveTrip(plan.trip)`, then navigate to `/trips/:tripId`; the existing layout focuses the trip `h1`, which shows the new values.
- While saving: "Guardando…", `aria-disabled`, fields read-only, both "Cancelar" locked, the `role="status"` announcement and the double-submit guard, as in TP-09.
- Failure (any rejection): `role="alert"` above the button, "No se han podido guardar los cambios" / "Tus cambios siguen en el formulario. Comprueba que el navegador permite guardar datos y vuelve a intentarlo." Values stay; the stored trip is unchanged; the path stays on the edit screen. The alert clears on the next submit.
- "Cancelar" returns to the detail without saving.

**Delete area** after the form, separated by a top border and 64 px of space: an `h2` "Borrar viaje", the text "Se borra el viaje con todo lo que contiene.", and a bordered secondary button "Borrar viaje…" that opens the dialog. On mobile the page keeps enough bottom padding that the fixed bar never covers this area.

### Delete dialog: `src/features/trips/DeleteTripDialog.tsx`

- Native `<dialog>` opened with `showModal()`, `aria-labelledby` the title and `aria-describedby` the summary.
- Title (`font-display text-section`): "¿Borrar «Lisboa»?". Below it, the trip dates or "Sin fechas" (`text-meta text-pizarra`), so a trip with a repeated name is still identifiable.
- Summary: "Se borrarán 9 actividades, 2 estancias y 4 ideas." Zero counts are left out; notes and contacts are added when present ("…, 4 ideas, 2 notas y 1 contacto"); with nothing inside: "El viaje no tiene actividades, estancias ni ideas." Singular and plural forms come from `strings.ts`.
- Note: "Podrás deshacerlo durante 10 segundos. Tus viajes solo se guardan en este navegador."
- Actions: "Cancelar" (secondary, bordered, `autoFocus`, the initial focus) and "Borrar viaje" (`ui.primaryAction`). Red is reserved for errors, so the confirm button stays navy.
- **Cancel**, Escape or the dialog's `cancel` event close it without touching data, and focus returns to "Borrar viaje…", explicitly (not relying on the browser).
- **Confirm:** "Borrando…" with `aria-disabled` and a double-click guard; Escape is ignored while deleting. `await repository.deleteTrip(trip.id)`; on success the full trip (as loaded) goes to the undo context and the app navigates to `/`.
- **Failure:** the dialog stays open with a `role="alert"` above its actions, "No se ha podido borrar el viaje" / "El viaje sigue guardado. Comprueba que el navegador permite guardar datos y vuelve a intentarlo." Focus stays on "Borrar viaje" so a retry is one key away.
- Layout: a bottom sheet on mobile (full width, rounded top, anchored to the bottom), centred card up to `max-w-prose` from `md`. `::backdrop` uses `abismo` at reduced opacity (builder's call on the exact class within tokens). The sheet slides up and the card fades in, with no animation under `prefers-reduced-motion`.
- Tests stub `HTMLDialogElement.prototype.showModal` and `close` in `src/test/setup.ts`, since jsdom does not implement them.

### Undo: `src/features/trips/recentlyDeleted.tsx`

- `RecentlyDeletedProvider` (mounted in `App.tsx` around the router) holds at most one `{ trip, expiresAt }` in memory, and exposes `remember(trip)`, `restore()` and `dismiss()` through `useRecentlyDeleted()`. A new deletion replaces the previous one. Nothing is persisted; a reload loses the offer.
- The 10-second window starts at deletion. The timer pauses while focus or the pointer is inside the toast (WCAG 2.2.1), and resumes with the remaining time when they leave.
- **Toast in My trips:** a `role="status"` region, fixed above the mobile "Nuevo viaje" button and at the bottom of the column on desktop, on `abismo` with `papel` text: "Has borrado «Lisboa»." and a button "Deshacer". It does not take focus (focus goes to the "Mis viajes" heading as on any navigation); screen readers hear the message.
- **Expiry:** after 10 seconds the toast disappears and the trip is dropped from memory; the deletion is permanent.
- **Undo:** "Deshaciendo…" with `aria-disabled`; `await repository.saveTrip(trip)` writes the trip back exactly as it was (same id, data and timestamps). On success, the list reloads, the toast closes, a polite status says "Viaje restaurado: «Lisboa»." and focus moves to the restored trip's link in the list.
- **Restore failure:** the toast becomes a `role="alert"` with "No se ha podido restaurar «Lisboa»." / "Comprueba que el navegador permite guardar datos y vuelve a intentarlo.", a "Volver a intentarlo" button and a "Cerrar" button. While the error shows there is no countdown; "Cerrar" drops the trip from memory. Nothing says it was restored.
- My trips needs to reload its list after a restore: `useLoad` gets a key that changes with a refresh counter.

### Trip detail

`TripPage` adds a secondary link "Editar viaje" (bordered, 44 px) to `/trips/:tripId/edit` below the dates line. Its accessible name includes the trip ("Editar viaje Lisboa" via a visually hidden suffix, as "Ver hoy" does in My trips).

### Strings

New groups in `src/shared/strings.ts`: `editTrip` (title, intro, submit, saving, cancel, warnings, stay errors, restore-dates button, save error, delete area), `deleteTrip` (dialog title, summary with plural forms, note, actions, deleting, error) and `undoDelete` (toast, undo, undoing, restored, restore error, retry, close). Shared field labels and validation errors stay in `newTrip` or move to a shared `tripForm` group (builder's call); copy does not change.

## Tests (TDD, by role and visible text)

- `tripEdit.test.ts`: destination and name changes; removing the name; extend keeps activities; shorten moves the activities of removed dates to Ideas with every field kept; shift (12–16 → 13–17) moves the 12th; removing dates moves all and clears dismissed nights; adding dates to an undated trip keeps ideas; stays outside the range and stays with removed dates block (`trip: null`) and are listed; both lists computed together; dismissed nights kept inside, removed outside and on the new last day; currency change flagged and amounts untouched; `unchanged`; `id`, `createdAt`, stays, notes and contacts preserved and `updatedAt` set; `tripContentCounts`.
- `tripForm.test.ts`: the moved TP-09 cases plus a currency outside the list.
- `EditTripPage` route tests (`MemoryRouter` with `AppRoutes`, in-memory repository): prefilled values; the detail's "Editar viaje" opens it; saving a new destination lands on the detail with the new name and focus on the heading; validation errors as in TP-09; shorten warning text and saved result (activities as ideas with data kept); currency warning; stay error on submit with focus on "Ida", nothing saved, and "Volver a las fechas actuales" restoring the dates; removing dates with stays blocked; "Cancelar" saves nothing; unchanged form writes nothing; save failure keeps values and the stored trip; loading, not found and read error states.
- `DeleteTripDialog` / route tests: the dialog names the trip and shows the counts (including zero and singular cases); "Cancelar" has initial focus, closing keeps the trip and returns focus to "Borrar viaje…"; confirming deletes, lands on My trips with the toast; delete failure keeps the dialog, shows the alert and the trip stays stored.
- Undo tests with `vi.useFakeTimers()`: "Deshacer" within 10 s restores the complete trip (deep-equal to the original) and it is back in the list; after 10 s the toast is gone and the trip stays deleted; the timer pauses while the toast has focus; restore failure shows the alert, no success message, and "Volver a intentarlo" can succeed.
- New trip tests keep passing unchanged (regression for the shared form).

Browser checks at 390 and 1280 px and by keyboard, with a trip seeded in `localStorage` that has activities, ideas, a stay and dismissed nights: tab order, warnings, stay error and restore button, dialog focus and Escape, toast and undo, reduced motion.

## Left to the builder

The exact split between `TripFormFields` and a `useTripForm` hook; class details within tokens for the toast, warnings block and backdrop; where the shared strings live; test file layout.

## Changes after review (2026-11-24)

Reviews by `tp-reviewer` per task and for the whole branch, plus a Codex second opinion, changed these points:

- **Delete trigger:** "Borrar viaje…" is a bordered secondary button (`border-grava`); red stays reserved for errors. The dialog's "Cancelar" uses the same border.
- **Locked while deleting:** "Cancelar" in the dialog is `aria-disabled` and ignored while the delete is in flight, and a `close` event during the delete re-opens the dialog instead of unmounting it.
- **Undo state:** the failure state of a restore lives in `RecentlyDeletedProvider`, so leaving and returning to My trips keeps the alert. A new deletion clears any in-flight restore.
- **Expiry:** if the toast unmounts while paused (focus or pointer inside), the countdown resumes, so the offer still ends.
- **Announcement:** the toast's `role="status"` container mounts empty and the message arrives one commit later, so screen readers announce it after navigation.
- **Keyboard order:** the toast comes right after the My trips intro in DOM order, so "Deshacer" is one Tab from the heading, before the trip links (it stays visually fixed at the bottom).
- **Focus after undo:** focus parks on the My trips heading while the list reloads, then moves to the restored trip's link.
- **Warning keys:** moved-activity warnings are keyed by ISO date.

Not changed, proposed for TP-11 (async persistence and recovery): "Borrar viaje…" is not locked while a save is pending, and a stale restore can clear a newer in-flight restore. Both need an asynchronous adapter to matter; the current repository settles synchronously.

Verification (local, `960c447`): typecheck, lint, Prettier on tracked files, 214 tests and build pass; `npm run format:check` fails only on the untracked local `pnpm-lock.yaml`. Browser (Chrome pane at 800 and 390 px, seeded data): stay error with focus on "Ida" and nothing saved; "Volver a las fechas actuales"; modal dialog with initial focus on "Cancelar"; Escape returns focus to "Borrar viaje…"; keyboard delete lands on My trips with the toast; "Deshacer" restores a deep-equal trip and focuses its link; forced save and delete failures keep the data and show alerts; a shifted range moves activities to Ideas with their data and keeps dismissed nights inside the range.

## Changes after the owner's review of PR #11 (2026-11-24)

- **[P1] Stale tabs:** before saving or deleting, the screen re-reads the stored trip. If it is gone, nothing is written and the alert says "Este viaje ya no existe" with "Ir a Mis viajes" (a deleted trip is never recreated). If its `updatedAt` differs from the loaded one, nothing is written and the alert says the trip changed in another tab, with "Recargar el viaje", which reloads the form and focuses the heading. Delete remembers the stored version it actually deleted, so undo restores that version. The check and the write are not atomic; TP-11 owns stronger guarantees.
- **[P2] Adjustable undo time (WCAG 2.2.1):** the delete dialog offers "Sin límite de tiempo para deshacer" (unchecked by default, remembered in memory for the session). With it, no countdown runs and the toast keeps "Deshacer" and a "Cerrar" that ends the offer and focuses the My trips heading. The dialog note switches to "Podrás deshacerlo hasta que cierres el aviso.". A new offer always clears the previous countdown.
- **[P2] Long names:** the toast message is clamped to two lines (full text kept for assistive technology and in a `title`), and its buttons never shrink, so "Deshacer" stays on screen.
- Follow-ups from the review of these fixes: "Cerrar" is `aria-disabled` and ignored while a restore or retry runs; alert actions sit on their own line; the toast's "Cerrar" uses papel text on the navy surface.

Verification (local, `9e7abac`): typecheck, lint, Prettier on tracked files, 232 tests and build pass. Browser (Chrome pane): two real tabs, renaming in one and saving the destination from the other keeps the name and shows the stale alert; "Recargar el viaje" loads the other tab's version; deleting from the stale tab is refused and the trip stays; at 390 px the alert actions sit below the text and the fixed bar does not cover the delete area; a 3000-character name keeps "Deshacer" and "Cerrar" inside a 72 px toast; with no time limit, "Cerrar" ends the offer and focuses "Mis viajes". Not checked: VoiceOver.

## Changes after the owner's second review (2026-11-24, on `627f755`)

- **[P2] One offer at a time:** the help under "Sin límite de tiempo para deshacer" now says, before confirming, that there is only one "Deshacer" at a time, and that deleting another trip or reloading the page makes this one unrecoverable.
- **[P2] Toast over the last card:** the space reserved for the fixed toast now comes after the trip list (the toast itself stays first in DOM order for keyboard reach). It is measured from the toast with a `ResizeObserver` and on window resize, so it grows with the restore-failure alert, and it subtracts the bottom padding `main` already reserves. Until the toast is measured it uses a fallback height.

Verification (local, `7ff163e`): typecheck, lint, Prettier on tracked files, 233 tests and build pass. Chrome, with the restore-failure alert showing and five trips: at the end of scroll the last card ends 16 px above the alert at 360, 390 and 1280 px.

## Implementation plan

Drafted with `tp-planner` on 2026-11-24 from the approved spec. Execution follows `superpowers:subagent-driven-development` with the `tp-*` agents: at most two at once, never on the same files. Commit locally after each task once its **Run** is green, on `feat/tp-10-edit-delete-trips`. Then `tp-reviewer`, then Task 7, then the Codex second opinion against `main`. Ask before pushing or opening the PR.

### Global constraints

- TDD: write the failing test first and run `npx vitest run <file>`. Red, then green.
- Spanish copy lives only in `src/shared/strings.ts`. Components, `tripForm.ts`, `tripEdit.ts` and `format.ts` never hard-code copy. Test-only harness labels inside test files are fine.
- Only `@theme` tokens and `src/shared/ui.ts` class lists. No arbitrary values for colors, fonts or text sizes. Opacity modifiers on tokens (`backdrop:bg-abismo/60`) are allowed.
- Boundaries:
  - `src/domain/tripEdit.ts` imports only from `src/domain`.
  - `tripForm.ts` imports only domain types and Zod.
  - `strings.ts` imports nothing.
  - `format.ts` imports `strings` and domain types only. `strings.ts` must never import `format.ts`, because that would be a cycle.
  - Screens reach data only through `useTripRepository()`.
  - Undo state lives only in `RecentlyDeletedProvider`.
- Tests query by role and visible text. Date inputs have no role, so use `getByLabelText('Ida')`. Keep `fillDate` = click, `user.clear`, then `user.type` (TP-09 review focus 1). No test ids beyond the existing `CurrentPath` probe.
- Accessibility:
  - Real `<form noValidate>` and a native `<dialog>`.
  - `aria-invalid` plus `aria-describedby` for every error.
  - `role="status"` for warnings, saving and the toast. `role="alert"` only for save, delete and restore failures.
  - Icons are `aria-hidden` and copy carries the meaning.
  - 44 px targets (52 px for primary actions).
  - Nothing becomes `disabled`: use `aria-disabled` plus a ref guard.
  - Motion only through `motion-safe:`. The global reduced-motion rule in `index.css` stays.
- `exactOptionalPropertyTypes`: an absent `name` is omitted, never `name: undefined`. Assert with `toStrictEqual` or `not.toHaveProperty('name')`.
- Numbers in template strings go through `String(n)`, as `strings.trip.dayCount` does (`restrict-template-expressions`).

### Review focus

Checked in a throwaway harness (React 19.3, jsdom 31, user-event 14.6, Vitest 5.1), not kept in the repository.

1. **Fake timers hang Testing Library.** With `setTimeout` faked, every `findBy*`, `waitFor` and `await user.*` hangs. This holds even with `userEvent.setup({ advanceTimers: vi.advanceTimersByTime })` or `delay: null`. The cause is that RTL's `asyncWrapper` ends by awaiting a `setTimeout(0)` that nobody advances. Stubbing a `jest` global makes RTL advance the clock 50 ms per poll, which breaks exact boundaries. `shouldAdvanceTime` drifts with real time.
   - What works: `vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })`. Drive the toast with `fireEvent` (synchronous, wrapped in `act`) and `await act(async () => { fireEvent.click(…) })` for async writes. Use no `findBy*`, `waitFor` or user-event in that file.
   - The countdown must use `Date.now()` (faked), never `performance.now()`.
   - Route-level undo flows run on real timers instead.
   - Pinned by "the offer expires exactly 10 seconds after the deletion" and "the countdown pauses while focus is inside the toast and resumes with the remaining time" (Task 4).
2. **jsdom has no modal dialog.** `HTMLDialogElement` has no `showModal` or `close`, and Escape fires no `cancel`. jsdom's default stylesheet does hide `dialog:not([open])`, so role queries ignore a closed dialog. The stub in `setup.ts` (Task 4) works with React's non-delegated `onClose` and `onCancel`, including `preventDefault()` on `cancel`. Pinned by "Escape closes the dialog the same way" and "while deleting, Borrando…, a second click and Escape do nothing".
3. **`autoFocus` does not give initial focus inside `showModal()`.** React 19 never writes the `autofocus` attribute on the client: in `react-dom-client`, `setProp` has `case "autoFocus": break`. It calls `.focus()` during commit instead. That happens before the parent effect that calls `showModal()`, so in a browser it targets a hidden button. Call `cancelRef.current?.focus()` right after `showModal()`. jsdom passes either way, so Task 7 must check this in the browser. Pinned by "Cancelar has the initial focus" (Task 4).
4. **Range boundaries differ by kind.** An activity or a stay `checkOut` on the new end day stays in range, because the trip range includes its end. A dismissed night on the new end day is removed (`start <= night < end`). The range to cover comes from all stays, not only the blocking ones. Pinned by:
   - "a stay checking out on the new last day does not block"
   - "keeps dismissed nights inside the new range and drops those outside or on the new last day" (Task 1)
   - "a stay outside the new dates blocks saving…", which expects "del 12 al 16 de marzo" while only Belém (15–16) blocks (Task 5)
5. **Restore identity.** Undo calls `saveTrip(original)` with the trip as loaded. It never goes through `planTripEdit` or `createTrip`, so `updatedAt` is unchanged. Pinned by "Deshacer writes the trip back exactly as it was" (`toStrictEqual`, Task 4) and "undo in My trips restores the complete trip…" (Task 4).
6. **No success after a failure, and no expiry mid-write.** `restore()` stops the countdown before writing. Otherwise an expiry during a slow write would drop the trip and the failure path would have nothing to retry. A failed delete keeps the dialog open, and a failed restore never shows "Viaje restaurado". Pinned by:
   - "while restoring: Deshaciendo…, a second click writes nothing more and the window does not expire"
   - "a failed restore turns the toast into an alert with no countdown…"
   - "a failed delete keeps the dialog open…"
   - "a failed restore in My trips says so and never says it was restored" (Task 4)
7. **Focus never falls to `body`.**
   - Cancel or Escape returns focus explicitly to "Borrar viaje…".
   - A failed restore moves focus to "Volver a intentarlo", because the focused "Deshacer" disappears.
   - "Cerrar" moves focus to the page `h1`, mirroring `AppLayout`.
   - A successful restore focuses the trip's link.
   - Pinned by "Cancelar closes without deleting and returns focus to Borrar viaje…", "after a failed restore, focus is on Volver a intentarlo", "Cerrar moves focus to the Mis viajes heading" and "undo in My trips…" (Task 4).
8. **Unchanged after trimming, and the currency outside the list.** `"  Lisboa "` with nothing else changed is `unchanged`, so nothing is written. A stored `CHF` stays selectable and is saved unchanged. Pinned by "spaces around the destination still count as unchanged" and "a currency outside the list is offered and kept" (Task 5), and "accepts a currency outside the list" (Task 2).

New trip regression: `NewTripPage.test.tsx` keeps every assertion. Only its render helper gains the provider wrapper in Task 4.

### Tasks

Order and parallelism:

- **Wave 1:** Task 1 (`tp-builder`) and Task 2 (`tp-ui`) together.
- **Wave 2:** Task 3 (`tp-builder`) as soon as Task 1 finishes. Task 2 may still be running.
- **Wave 3:** Task 4 (`tp-ui`) after Tasks 1, 2 and 3. Task 6 (`tp-builder`, docs) can run alongside it.
- **Wave 4:** Task 5 (`tp-ui`) after Tasks 1 to 4.
- Then `tp-reviewer`, then Task 7.

`strings.ts` has one owner (Task 3) and `setup.ts` has one owner (Task 4). Task 4 edits the render helpers of `NewTripPage.test.tsx` and `AppRoutes.test.tsx`, so it must not start while Task 2 is still running those tests.

#### Task 1: edit rules and fixtures (`tp-builder`)

**Owns:**
- `src/domain/tripEdit.ts` (new)
- `src/domain/tripEdit.test.ts` (new)
- `src/domain/index.ts` (adds `export * from './tripEdit'`)
- `src/test/fixtures.ts` (adds the Lisbon fixture)

**Interfaces:** produces the spec's `TripEditInput`, `TripEditPlan`, `planTripEdit(trip, input, deps?: { now?: () => Date })`, plus:

```ts
export interface TripContentCounts {
  activities: number
  ideas: number
  stays: number
  notes: number
  contacts: number
}
export function tripContentCounts(trip: Trip): TripContentCounts
/** Earliest check-in to latest check-out among `stays`; null when there are none. */
export function staysSpan(stays: readonly Stay[]): TripDates | null
```

`fixtures.ts` gains `lisbonTrip(options?: { stays?: boolean }): Trip`. It is built with `testDeps()` ids and clock and parsed with `tripSchema`:
- Dates `2026-03-12`..`2026-03-16`, currency `EUR`, no `name`.
- Activities, in this array order:
  - "Castillo de San Jorge": `2026-03-12`, `09:00`
  - "Tranvía 28": `2026-03-12`, no time
  - "Oceanário": `2026-03-14`
  - "Cena de despedida": `2026-03-16`, `21:00`, `category: 'food'`, `cost: 4500`, `bookingCode: 'AB12'`, `note: 'Mesa junto a la ventana'`, `location: { address: 'Rua da Rosa 1, Lisboa' }`, one link `https://example.com/reserva` labelled "Reserva"
  - Idea "Sintra": `date: null`
- Note "Llevar adaptador" and contact "Ana" (`+351 600 000 000`).
- `dismissedNights: ['2026-03-12', '2026-03-13', '2026-03-15']`.
- With `stays: true`, add "Hotel Alfama" (`2026-03-12` to `2026-03-15`) and "Apartamento Belém" (`2026-03-15` to `2026-03-16`).

**Algorithm notes:**
- `inRange(d) = dates !== null && d >= dates.start && d <= dates.end`.
- Moved activities are dated ones not in range. The result maps them to `{ ...a, date: null }` in the original array order. `movedToIdeas` holds the originals, with their old dates, sorted by `date` then `compareByDefaultOrder`.
- `blockingStays` are stays with `checkIn` or `checkOut` not in range, in check-in order.
- Dismissed nights are kept when `dates && night >= start && night < end`.
- `unchanged` compares destination, `name` (absent equals absent), dates (both null, or the same start and end) and currency.
- When `blockingStays` is non-empty, `trip` is `null`. Otherwise `tripSchema.parse` the rebuilt trip, omitting `name` when the input has none, with `updatedAt: now().toISOString()`.

**Failing tests first** (`tripEdit.test.ts`; `now = () => new Date('2026-11-24T10:00:00.000Z')`; helper `input(overrides)` defaulting to `{ destination: 'Lisboa', dates: { start: '2026-03-12', end: '2026-03-16' }, currency: 'EUR' }`):

- "replaces the destination and the name": `'Oporto'`, `'Escapada'` gives `trip` `toMatchObject({ destination: 'Oporto', name: 'Escapada' })`.
- "an absent name removes the stored one": stored `name: 'Escapada'`, input without name gives `not.toHaveProperty('name')`.
- "extending the dates keeps every activity": `11`..`17` gives `movedToIdeas` `[]` and `trip.activities` `toStrictEqual(lisbon.activities)`.
- "shortening moves the activities of removed dates to Ideas with every field kept": `12`..`15` gives `movedToIdeas` `[dinner]` and `trip.activities[3]` `toStrictEqual({ ...dinner, date: null })`. The other three are unchanged and the array order is kept.
- "shifting 12–16 to 13–17 moves the activities of the 12th": moved titles are `['Castillo de San Jorge', 'Tranvía 28']`. In the result the castle has `date: null` and `time: '09:00'`.
- "lists moved activities by old date, then default order": `14`..`14` gives `['Castillo de San Jorge', 'Tranvía 28', 'Cena de despedida']`.
- "removing the dates moves every dated activity and clears the dismissed nights":
  - `dates: null`
  - 4 moved
  - every `date` null
  - `dismissedNights` `[]`
  - `trip.dates` null
- "adding dates to an undated trip keeps its ideas as ideas": Oporto with 2 ideas, given `2026-05-01`..`05`, has `movedToIdeas` `[]` and its activities unchanged.
- "a stay outside the new range blocks the change and is listed": with stays, `12`..`15` gives `blockingStays` names `['Apartamento Belém']` and `trip` null.
- "a stay checking out on the new last day does not block": only Alfama, `12`..`15`, gives `blockingStays` `[]` and `trip` not null.
- "removing the dates blocks while the trip has stays, listing all of them": `['Hotel Alfama', 'Apartamento Belém']`, `trip` null.
- "computes moved activities and blocking stays together": with stays, `12`..`15` gives blocking `['Apartamento Belém']`, moved `['Cena de despedida']`, `trip` null.
- "keeps dismissed nights inside the new range and drops those outside or on the new last day": `13`..`15` gives `['2026-03-13']`, and `11`..`17` keeps all three.
- "flags a currency change and leaves amounts untouched": `'USD'` gives `currencyChanged: true`, `trip.currency` `'USD'` and the dinner `cost` still `4500`. `'EUR'` gives `false`.
- "unchanged only when destination, name, dates and currency are all equal": the same input gives `true`. Each single change gives `false`: `'Oporto'`, `name: 'Escapada'`, `12`..`15`, `dates: null`, `'USD'`.
- "keeps id, createdAt, stays, notes and contacts and sets updatedAt": with stays and destination `'Oporto'`:
  - `id` and `createdAt` are equal
  - `stays`, `notes` and `contacts` match with `toStrictEqual`
  - `updatedAt` is `'2026-11-24T10:00:00.000Z'`
- "throws instead of returning a trip that breaks an invariant": destination `'   '` throws.
- "tripContentCounts counts dated activities, ideas, stays, notes and contacts": with stays it is `{ activities: 4, ideas: 1, stays: 2, notes: 1, contacts: 1 }`. A new trip is all zeros.
- "staysSpan covers every stay": stays reversed give `{ start: '2026-03-12', end: '2026-03-16' }`, and `[]` gives `null`.

**Run:** `npx vitest run src/domain/tripEdit.test.ts`, red then green, then `npm run typecheck`.

#### Task 2: shared trip form (`tp-ui`, loads `travel-planner-design` and `accessibility`)

**Owns:**
- `src/features/trips/tripForm.ts`: `git mv` from `newTripForm.ts`
- `src/features/trips/tripForm.test.ts`: `git mv` from `newTripForm.test.ts`
- `src/features/trips/useTripForm.ts` (new)
- `src/features/trips/TripFormFields.tsx` (new)
- `src/features/trips/NewTripPage.tsx`

It does not touch `strings.ts`: field labels and validation errors stay in `strings.newTrip`, with the copy unchanged.

**Interfaces** (produced):

```ts
// tripForm.ts
export const TRIP_CURRENCIES = ['EUR', 'USD', 'JPY', 'GBP'] as const
export type TripCurrency = (typeof TRIP_CURRENCIES)[number]
export function isTripCurrency(code: string): code is TripCurrency
/** The list, plus `stored` last when it is not in it. */
export function currencyOptions(stored?: string): readonly string[]
export interface TripFormValues { destination: string; name: string; start: string; end: string; currency: string }
export type TripField = 'destination' | 'start' | 'end'
export type TripFormErrorCode = 'destinationRequired' | 'startMissing' | 'endMissing' | 'endBeforeStart' | 'dateInvalid'
export type TripFormErrors = Partial<Record<TripField, TripFormErrorCode>>
export type BadInput = Partial<Record<'start' | 'end', boolean>>
export interface TripFormInput { destination: string; name?: string; dates: TripDates | null; currency: string }
export function validateTripForm(values: TripFormValues, incomplete?: BadInput):
  { ok: true; input: TripFormInput } | { ok: false; errors: TripFormErrors }

// useTripForm.ts
export interface TripForm {
  values: TripFormValues
  validation: ReturnType<typeof validateTripForm> // current, unfiltered
  errors: TripFormErrors                          // visible: filtered by shown fields
  shown: ReadonlySet<TripField>
  refs: Record<TripField, RefObject<HTMLInputElement | null>>
  change: (field: keyof TripFormValues) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void
  blur: (field: TripField) => (e: FocusEvent<HTMLInputElement>) => void
  setDates: (start: string, end: string) => void
  /** Re-reads badInput from the DOM; on errors shows every field (flushSync), focuses the first, returns the result. */
  validateForSubmit: () => ReturnType<typeof validateTripForm>
  /** Shows `fields` (flushSync), then focuses `focus`; for errors found outside validateTripForm. */
  showAndFocus: (fields: TripField[], focus: TripField) => void
}
export function useTripForm(initial: TripFormValues, lockedRef: RefObject<boolean>): TripForm

// TripFormFields.tsx
export function FieldError(props: { id: string; children: ReactNode }): JSX.Element
export interface DatesNotice { errorId: string; children: ReactNode }
export function TripFormFields(props: {
  form: TripForm; locked: boolean; currencies: readonly string[]; datesNotice?: DatesNotice
}): JSX.Element
```

**Notes:**
- `TripFormInput` is declared in `tripForm.ts`, so this task does not wait for Task 1. It is structurally assignable to both `NewTripInput` and `TripEditInput`.
- The currency schema becomes `z.string().regex(/^[A-Z]{3}$/)`. There is no new error code, because the select cannot produce an invalid value.
- Blur rules move unchanged into `blur`. Destination shows `destination`. Ida tracks badInput and shows `start`. Vuelta tracks badInput and shows `start` and `end`.
- `change` ignores input while `lockedRef.current` is true.
- `TripFormFields` renders the four fields with the TP-09 markup, ids, `errorText` and `controlClass`. When `datesNotice` is set:
  - both date inputs get `aria-invalid`
  - `aria-describedby` adds `datesNotice.errorId` after their own error id
  - `datesNotice.children` renders at the end of the fieldset, after the field errors
- Option label: `isTripCurrency(code) ? copy.currencies[code] : code`.
- `NewTripPage` keeps `<form>`, title, intro, both "Cancelar" links, the actions bar, the save alert, `savingRef`, `mountedRef` and the status. It uses `useTripForm(EMPTY_VALUES, savingRef)` and `<TripFormFields currencies={TRIP_CURRENCIES} … />`. There is no visible change.

**Failing tests first** (`tripForm.test.ts`): the moved TP-09 cases, renamed `validateNewTrip` to `validateTripForm` and `NewTripFormValues` to `TripFormValues`, with assertions unchanged. Plus:

- "accepts a currency outside the list": `values({ currency: 'CHF' })` gives `toStrictEqual({ ok: true, input: { destination: 'Lisboa', dates: null, currency: 'CHF' } })`.
- "currencyOptions adds a stored code that is not in the list, last":
  - `currencyOptions('CHF')` gives `['EUR', 'USD', 'JPY', 'GBP', 'CHF']`
  - `currencyOptions('GBP')` and `currencyOptions()` give the four

**Run:** `npx vitest run src/features/trips/tripForm.test.ts src/features/trips/NewTripPage.test.tsx src/app/AppRoutes.test.tsx`. The new cases go red, then everything is green. `NewTripPage.test.tsx` gets no edits in this task. Then run `npm run typecheck && npm run lint`.

#### Task 3: copy and formatting (`tp-builder`)

**Owns:**
- `src/shared/strings.ts`
- `src/shared/format.ts`
- `src/shared/format.test.ts`
- `src/shared/strings.test.ts` (new)

**Interfaces** (`format.ts`, produced):

```ts
export function formatList(items: readonly string[]): string // Intl.ListFormat(strings.locale, { type: 'conjunction' })
export function formatShortRange(dates: TripDates): string   // shortDate.formatRange, UTC
/** Ends for «del {from} al {to}»: same month ['12', '16 de marzo']; same year ['30 de marzo', '2 de abril']; else both with year. */
export function formatRangeEnds(dates: TripDates): readonly [from: string, to: string]
export function formatDeleteSummary(
  counts: Readonly<Record<'activities' | 'stays' | 'ideas' | 'notes' | 'contacts', number>>,
): string // parts in that order, zeros left out; total 0 → deleteTrip.empty; else deleteTrip.summary(formatList(parts), total)
```

All formatters are module-level and use `timeZone: 'UTC'`. They reuse `toUtcDate`. The counts type is inline so this task does not wait for Task 1.

**Strings:**

| Key | Value |
| --- | --- |
| `trip.edit` | `'Editar viaje'` |
| `editTrip.title` | `'Editar viaje'` |
| `editTrip.documentTitle` | `(name) => \`Editar «${name}»\`` |
| `editTrip.intro` | `(name) => \`Cambia lo que necesites de «${name}».\`` |
| `editTrip.submit` / `saving` / `cancel` | `'Guardar cambios'` / `'Guardando…'` / `'Cancelar'` |
| `editTrip.movedOnDay` | `(count, day) => count === 1 ? \`1 actividad del ${day} pasará a Ideas.\` : \`${count} actividades del ${day} pasarán a Ideas.\`` |
| `editTrip.movedAll` | `(count) => count === 1 ? 'La actividad pasará a Ideas.' : \`Las ${count} actividades pasarán a Ideas.\`` |
| `editTrip.keepData` | `(count) => count === 1 ? 'Conserva todos sus datos.' : 'Conservan todos sus datos.'` |
| `editTrip.currencyNotConverted` | `'Los importes guardados no se convierten: solo cambia la moneda.'` |
| `editTrip.stayLabel` | `(name, range) => \`«${name}» (${range})\`` |
| `editTrip.staysOutside` | `(list, count, from, to) => \`${list} ${count === 1 ? 'queda' : 'quedan'} fuera de las nuevas fechas. Elige unas fechas que incluyan del ${from} al ${to}.\`` |
| `editTrip.staysNeedDates` | `(count) => count === 1 ? 'Este viaje tiene 1 estancia y necesita fechas. Mantén unas fechas que la incluyan.' : \`Este viaje tiene ${count} estancias y necesitan fechas. Mantén unas fechas que las incluyan.\`` |
| `editTrip.restoreDates` | `'Volver a las fechas actuales'` |
| `editTrip.saveErrorTitle` | `'No se han podido guardar los cambios'` |
| `editTrip.saveErrorBody` | `'Tus cambios siguen en el formulario. Comprueba que el navegador permite guardar datos y vuelve a intentarlo.'` |
| `editTrip.deleteTitle` / `deleteBody` / `deleteOpen` | `'Borrar viaje'` / `'Se borra el viaje con todo lo que contiene.'` / `'Borrar viaje…'` |
| `deleteTrip.title` | `(name) => \`¿Borrar «${name}»?\`` |
| `deleteTrip.counts` | `activities`: `'1 actividad'` / `` `${n} actividades` ``; `stays`: `estancia`/`estancias`; `ideas`: `idea`/`ideas`; `notes`: `nota`/`notas`; `contacts`: `contacto`/`contactos` (each `(n) => …`) |
| `deleteTrip.summary` | `(list, total) => \`${total === 1 ? 'Se borrará' : 'Se borrarán'} ${list}.\`` |
| `deleteTrip.empty` | `'El viaje no tiene actividades, estancias ni ideas.'` |
| `deleteTrip.note` | `'Podrás deshacerlo durante 10 segundos. Tus viajes solo se guardan en este navegador.'` |
| `deleteTrip.cancel` / `confirm` / `deleting` | `'Cancelar'` / `'Borrar viaje'` / `'Borrando…'` |
| `deleteTrip.errorTitle` | `'No se ha podido borrar el viaje'` |
| `deleteTrip.errorBody` | `'El viaje sigue guardado. Comprueba que el navegador permite guardar datos y vuelve a intentarlo.'` |
| `undoDelete.deleted` | `(name) => \`Has borrado «${name}».\`` |
| `undoDelete.undo` / `undoing` | `'Deshacer'` / `'Deshaciendo…'` |
| `undoDelete.restored` | `(name) => \`Viaje restaurado: «${name}».\`` |
| `undoDelete.restoreErrorTitle` | `(name) => \`No se ha podido restaurar «${name}».\`` |
| `undoDelete.restoreErrorBody` | `'Comprueba que el navegador permite guardar datos y vuelve a intentarlo.'` |
| `undoDelete.retry` / `close` | `'Volver a intentarlo'` / `'Cerrar'` |

Not in the spec, proposed here and listed in the notes: the singular forms of `movedAll`, `keepData` and `staysNeedDates`, and "Se borrará" for a single item.

**Failing tests first:**

`format.test.ts`:
- "formatList joins in Spanish with commas and y":
  - `['9 actividades', '2 estancias', '4 ideas']` gives `'9 actividades, 2 estancias y 4 ideas'`
  - `['a', 'b']` gives `'a y b'`
  - `['a']` gives `'a'`
- "formatShortRange gives a compact range":
  - `12`..`15` March gives `'12–15 mar'`
  - `2026-03-30`..`2026-04-02` gives `'30 mar – 2 abr'`. ICU puts thin spaces around the dash here.
- "formatRangeEnds words the ends of a range":
  - same month gives `['12', '16 de marzo']`
  - same year gives `['30 de marzo', '2 de abril']`
  - across years gives `['30 de diciembre de 2026', '2 de enero de 2027']`
- "formatDeleteSummary lists non-zero counts in order":
  - `{ activities: 9, stays: 2, ideas: 4, notes: 0, contacts: 0 }` gives `'Se borrarán 9 actividades, 2 estancias y 4 ideas.'`
  - `{ 9, 2, 4, 2, 1 }` gives `'Se borrarán 9 actividades, 2 estancias, 4 ideas, 2 notas y 1 contacto.'`
- "formatDeleteSummary uses singular forms and leaves zeros out":
  - `{ 1, 1, 1, 0, 0 }` gives `'Se borrarán 1 actividad, 1 estancia y 1 idea.'`
  - only `ideas: 1` gives `'Se borrará 1 idea.'`
- "formatDeleteSummary says when the trip has nothing inside": all zero gives `'El viaje no tiene actividades, estancias ni ideas.'`

`strings.test.ts`:
- "edit warnings agree in number":
  - `movedOnDay(1, '16 mar')` gives `'1 actividad del 16 mar pasará a Ideas.'`
  - `movedOnDay(2, '12 mar')` gives `'2 actividades del 12 mar pasarán a Ideas.'`
  - `movedAll(9)` gives `'Las 9 actividades pasarán a Ideas.'`
  - `keepData(1)` gives `'Conserva todos sus datos.'`
- "stay errors agree in number":
  - `staysOutside('«Apartamento Belém» (15–16 mar)', 1, '12', '16 de marzo')` gives `'«Apartamento Belém» (15–16 mar) queda fuera de las nuevas fechas. Elige unas fechas que incluyan del 12 al 16 de marzo.'`
  - With count 2, the text says `quedan`.
  - `staysNeedDates(2)` gives `'Este viaje tiene 2 estancias y necesitan fechas. Mantén unas fechas que las incluyan.'`

**Run:** `npx vitest run src/shared/format.test.ts src/shared/strings.test.ts`, red then green, then `npm run typecheck`.

#### Task 4: delete dialog, undo and My trips (`tp-ui`, loads `travel-planner-design` and `accessibility`)

**Owns:**
- `src/features/trips/DeleteTripDialog.tsx` (new)
- `src/features/trips/DeleteTripDialog.test.tsx` (new)
- `src/features/trips/recentlyDeleted.tsx` (new)
- `src/features/trips/recentlyDeletedContext.ts` (new)
- `src/features/trips/recentlyDeleted.test.tsx` (new)
- `src/features/trips/HomePage.tsx`
- `src/features/trips/HomePage.test.tsx`
- `src/app/App.tsx`
- `src/test/setup.ts`
- `src/app/AppRoutes.test.tsx`: render helper wrapper only
- `src/features/trips/NewTripPage.test.tsx`: render helper wrapper only

**Interfaces:** consumes `tripContentCounts`, `tripDisplayName`, `formatTripDates`, `formatDeleteSummary`, the strings, `ErrorMessage`, `ui`, `useTripRepository` and `useNavigate`. Produces:

```ts
// recentlyDeletedContext.ts (context, type and hook; kept out of the .tsx for react-refresh/only-export-components)
export const UNDO_WINDOW_MS = 10_000
export interface RecentlyDeleted {
  trip: Trip | null
  remember(trip: Trip): void        // replaces any previous offer, restarts the 10 s window
  /** Stops the countdown, then saveTrip(trip). Resolves with the trip and forgets it; rejects and keeps it without countdown. */
  restore(): Promise<Trip>
  dismiss(): void
  pause(): void
  resume(): void                    // restarts with the remaining time; no-op while restoring or after a failure
}
export function useRecentlyDeleted(): RecentlyDeleted // throws outside the provider, like useTripRepository

// recentlyDeleted.tsx
export function RecentlyDeletedProvider(props: { children: ReactNode }): JSX.Element
export function UndoToast(props: { onRestored: (trip: Trip) => void }): JSX.Element

// DeleteTripDialog.tsx
export function DeleteTripSection(props: { trip: Trip }): JSX.Element // h2, text, "Borrar viaje…", dialog
```

**Implementation notes:**
- **Provider timer.** The provider keeps `remainingMs` and `startedAt = Date.now()` in refs and one `setTimeout`. `pause` subtracts the elapsed time. The timeout is cleared on unmount, on `dismiss`, at the start of `restore`, and on replacement.
- **App.tsx.** Nesting is `<RepositoryContext><RecentlyDeletedProvider><BrowserRouter>…`.
- **Toast.** `UndoToast` always renders an empty `role="status"` container, so the message is a content change and screen readers announce it. Inside it go "Has borrado «…»." and "Deshacer". `onFocus`/`onBlur` (checking `relatedTarget`) and `onPointerEnter`/`onPointerLeave` drive `pause` and `resume`. The countdown stays paused while either focus or the pointer is inside.
  - On failure the toast renders `role="alert"` (`ErrorMessage` styling inside the toast) with "Volver a intentarlo" and "Cerrar". If focus was inside the toast, it moves to "Volver a intentarlo".
  - "Cerrar" calls `dismiss()`, then `(main.querySelector('h1') ?? main).focus()` from `closest('main')`, as `AppLayout` does.
- **Toast styles.** The surface is `bg-abismo text-papel`. "Deshacer" must not use `ui.secondaryAction` (`text-abismo` on `abismo`). Use papel text with an underline or a `senal-clara` chip, 44 px. Placement:
  - mobile: fixed above the "Nuevo viaje" button (about `bottom-20`)
  - desktop: fixed at the bottom of the `ui.page` column
  - add bottom padding while it shows, so it never covers the last card
- **HomePage.**
  - `useLoad(\`trips:${String(refresh)}\`, …)`.
  - On `onRestored(trip)`, set `restored` and increment `refresh`.
  - A visually hidden, always-present `role="status"` shows `undoDelete.restored(name)`.
  - Once the list is `success`, focus the restored trip's first link (`/trips/${id}`).
- **Dialog.**
  - The dialog is mounted only while open. In a layout effect, call `showModal()` then `cancelRef.current?.focus()`.
  - "Cancelar" calls `dialog.close()`.
  - `onCancel` calls `preventDefault()` while deleting.
  - `onClose` unmounts the dialog and calls `triggerRef.current?.focus()`.
  - Confirm runs with a ref guard and `aria-disabled`: `await repository.deleteTrip(trip.id)`, then `remember(trip)`, then `navigate('/')`. A `catch` shows the alert above the actions. Focus stays on "Borrar viaje".
  - Dates line: `formatTripDates` or `strings.trip.undated`.
  - `aria-labelledby` points at the title and `aria-describedby` at the summary.
  - Layout: a bottom sheet on mobile (override UA `dialog:modal` max sizes and margins, `mt-auto mb-0 w-full max-w-none rounded-t-3xl`), and a centred card from `md` (`md:m-auto md:max-w-prose md:rounded-3xl`). Use `motion-safe:` slide or fade.
- **Test wrappers.** `renderAt` in `AppRoutes.test.tsx` and `renderNewTrip` in `NewTripPage.test.tsx` wrap their `MemoryRouter` in `<RecentlyDeletedProvider>`. No assertion changes. `renderHome` in `HomePage.test.tsx` does the same.

**Test setup** (`src/test/setup.ts`, appended; verified in the harness):

```ts
// jsdom has no modal dialogs: open/close by attribute; Escape fires a cancelable `cancel` like browsers.
HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', '') }
HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
  if (!this.hasAttribute('open')) return
  this.removeAttribute('open')
  this.dispatchEvent(new Event('close'))
}
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return
  const dialog = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1)
  if (dialog?.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close()
})
```

**Failing tests first:**

`DeleteTripDialog.test.tsx` runs on real timers. Its harness:
- `RepositoryContext`, then `RecentlyDeletedProvider`, then `MemoryRouter initialEntries={['/edit']}`
- `<Routes><Route element={<AppLayout />}><Route index element={<HomePage />} /><Route path="edit" element={<DeleteTripSection trip={trip} />} /></Route></Routes>` plus `CurrentPath`
- the trip is saved in a memory repository first

Tests:
- "shows the delete area": h2 "Borrar viaje", the text "Se borra el viaje con todo lo que contiene.", and the button "Borrar viaje…".
- "opens a dialog that names the trip, its dates and what will be deleted": with `lisbonTrip({ stays: true })`:
  - dialog named `'¿Borrar «Lisboa»?'`
  - accessible description `'Se borrarán 4 actividades, 2 estancias, 1 idea, 1 nota y 1 contacto.'`
  - text `'12–16 de marzo de 2026'`
  - note `'Podrás deshacerlo durante 10 segundos. Tus viajes solo se guardan en este navegador.'`
- "an empty undated trip says it has nothing inside": a new Oporto shows `'El viaje no tiene actividades, estancias ni ideas.'` and `'Sin fechas'`.
- "uses singular forms": a trip with 1 activity, 1 stay and 1 idea shows `'Se borrarán 1 actividad, 1 estancia y 1 idea.'`.
- "Cancelar has the initial focus": inside the dialog, the "Cancelar" button has focus.
- "Cancelar closes without deleting and returns focus to Borrar viaje…": no dialog, the trip is still stored, and the trigger has focus.
- "Escape closes the dialog the same way": `user.keyboard('{Escape}')`.
- "confirming deletes the trip and lands on My trips with the undo toast":
  - path `/`
  - h1 "Mis viajes" focused
  - a status with `'Has borrado «Lisboa».'`
  - a button "Deshacer"
  - `getTrip(id)` is `undefined`
  - focus is not on "Deshacer"
- "while deleting, Borrando…, a second click and Escape do nothing": with a gated `deleteTrip`, the button is `'Borrando…'` with `aria-disabled="true"`. A second click still means one call. Escape leaves the dialog open.
- "a failed delete keeps the dialog open with an alert and the trip stored": `deleteTrip` rejects with `RepositoryError('write-failed', 'quota')`. Then:
  - an alert inside the dialog with `'No se ha podido borrar el viaje'` and its body
  - the dialog's "Borrar viaje" focused
  - the trip still stored
  - path `/edit`
  - no "Has borrado"
  - a retry clears the alert and deletes
- "undo in My trips restores the complete trip, reloads the list and focuses its link": delete, then click "Deshacer". Then:
  - a status with `'Viaje restaurado: «Lisboa».'`
  - the link `/Lisboa/` focused
  - `getTrip(id)` `toStrictEqual(original)`
  - no "Has borrado"
- "a failed restore in My trips says so and never says it was restored": `saveTrip` rejects. The alert shows `'No se ha podido restaurar «Lisboa».'`, there is no `'Viaje restaurado'`, and the trip is not stored.
- "Cerrar moves focus to the Mis viajes heading": after a failed restore, "Cerrar" removes the toast and focuses the h1.

`recentlyDeleted.test.tsx` uses fake timers:
- `beforeEach`: `vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })`. `afterEach`: `vi.useRealTimers()`.
- Only `fireEvent` and `act`. No `findBy*`, `waitFor` or user-event.
- Harness: `RepositoryContext`, then the provider, then a test component with buttons "Recordar Lisboa" and "Recordar Oporto" that call `remember`, and `<UndoToast onRestored={spy} />`.
- To settle a write: `await act(async () => { fireEvent.click(…) })`. Gated saves release inside `await act(async () => { gate.release(); await gate.promise })`.

Tests:
- "offers Deshacer with the trip name without taking focus": a status with `'Has borrado «Lisboa».'`, the button "Deshacer", and focus still on "Recordar Lisboa".
- "the offer expires exactly 10 seconds after the deletion": `advanceTimersByTime(9_999)` leaves it present. One more `1` removes the text and the button.
- "the countdown pauses while focus is inside the toast and resumes with the remaining time": advance `4_000`, then focus "Deshacer". Advance `60_000` and it is still present. Focus "Recordar Lisboa", advance `5_999` and it is still present. One more `1` and it is gone.
- "the countdown pauses while the pointer is over the toast, until both pointer and focus have left":
  - advance `3_000`, then `pointerEnter` and focus inside, then `pointerLeave`, then advance `20_000`: present
  - blur: `6_999` present, `1` gone
- "a new deletion replaces the previous offer and restarts the window": Lisboa, advance `6_000`, then Oporto. The toast shows `'Has borrado «Oporto».'` and no Lisboa. `9_999` present, `1` gone.
- "Deshacer writes the trip back exactly as it was": `saveTrip` called once with an argument `toStrictEqual(original)`, the stored trip `toStrictEqual(original)`, `onRestored` called with it, and the toast gone.
- "while restoring: Deshaciendo…, a second click writes nothing more and the window does not expire": gated. The button is `'Deshaciendo…'` with `aria-disabled="true"`. A second click still means `saveTrip` once. Advancing `20_000` leaves it present. After release, `onRestored` has been called once.
- "a failed restore turns the toast into an alert with no countdown, and Volver a intentarlo can succeed":
  - the alert shows `'No se ha podido restaurar «Lisboa».'` and `'Comprueba que el navegador permite guardar datos y vuelve a intentarlo.'`
  - `onRestored` not called
  - advancing `60_000` leaves the alert
  - the retry succeeds and calls `onRestored`
- "after a failed restore, focus is on Volver a intentarlo".
- "Cerrar after a failed restore drops the trip": no alert, no toast, and a later "Recordar Oporto" works.
- "unmounting clears the countdown": `unmount()`, then `vi.getTimerCount()` is `0`.

`HomePage.test.tsx`: "shows no undo toast when nothing was deleted", meaning no button "Deshacer". All existing tests stay green with the wrapper.

**Run:** `npx vitest run src/features/trips/recentlyDeleted.test.tsx src/features/trips/DeleteTripDialog.test.tsx src/features/trips/HomePage.test.tsx src/app/AppRoutes.test.tsx src/features/trips/NewTripPage.test.tsx`, red then green, then `npm run typecheck && npm run lint`.

#### Task 5: edit screen, route and detail link (`tp-ui`, loads `travel-planner-design` and `accessibility`)

**Owns:**
- `src/features/trips/EditTripPage.tsx` (new)
- `src/features/trips/EditTripPage.test.tsx` (new)
- `src/app/AppRoutes.tsx`
- `src/features/trips/TripPage.tsx`

**Interfaces:** consumes:
- from Task 1: `planTripEdit`, `staysSpan`
- from Task 2: `useTripForm`, `TripFormFields`, `FieldError`, `validateTripForm`, `currencyOptions`
- from Task 3: `formatShortDate`, `formatShortRange`, `formatRangeEnds`, `formatList`, and the strings
- from Task 4: `DeleteTripSection`
- also `useLoad`, `PageTitle`, `useDocumentTitle`, `ErrorMessage`, `LoadingMessage`, `ui`

`TripPage.tsx` exports its existing `TripLoadError` and `TripNotFound` for reuse, and adds the link. The link has `to={\`/trips/${trip.id}/edit\`}`, uses `ui.secondaryAction` plus `border-2 border-grava`, and reads `{strings.trip.edit} <span className="sr-only">{name}</span>`, so its accessible name is "Editar viaje Lisboa". `AppRoutes` adds `<Route path="trips/:tripId/edit" element={<EditTripPage />} />`.

**Algorithm notes:**
- **Loading.** `EditTripPage` loads with `useLoad(\`edit:${tripId}\`, …)` and shows loading, error or not found as `TripPage` does. With data, it renders `<EditTripForm key={trip.id} trip={trip} />`.
- **Initial values.** `{ destination, name: trip.name ?? '', start: trip.dates?.start ?? '', end: trip.dates?.end ?? '', currency }`. The currencies are `currencyOptions(trip.currency)`.
- **Document title.** Uses the stored trip's display name.
- **Plan for warnings** (every render; "once the dates are valid"):
  - When the unfiltered validation is `ok`, plan with `validation.input`.
  - When it fails with no `start`/`end` error, plan with the stored destination and name plus the form's dates (`start && end ? { start, end } : null`) and currency.
  - Otherwise there is no plan.
- **Warning lines.**
  - Dates removed: `movedAll(n)`, then `keepData(n)`.
  - Otherwise: one `movedOnDay(count, formatShortDate(date))` per old date in order, then `keepData(n)`.
  - Then `currencyNotConverted` when `currencyChanged`.
  - All of this goes in one `role="status"` block (`bg-senal-clara`, navy left border, `aria-hidden` info icon) between the fields and the actions. The block is always rendered.
- **Stay error.** Shown when `shown.has('end')`, there are no visible `start`/`end` errors, and `blockingStays.length > 0`.
  - With dates: `staysOutside(formatList(blocking.map(s => stayLabel(s.name, formatShortRange({ start: s.checkIn, end: s.checkOut })))), blocking.length, ...formatRangeEnds(staysSpan(trip.stays)))`. Handle the `null` span without a non-null assertion.
  - Without dates: `staysNeedDates(trip.stays.length)`.
  - It is passed as `datesNotice`: `FieldError` with `errorId`, then a secondary bordered "Volver a las fechas actuales" button. That button calls `setDates(trip.dates.start, trip.dates.end)` and focuses Ida.
- **Submit.**
  - Clear the alert.
  - `validateForSubmit()`; if not ok, stop.
  - `plan = planTripEdit(trip, input)`. If `plan.trip === null`, call `showAndFocus(['start', 'end'], 'start')` and stop.
  - If `plan.unchanged`, `navigate(detail)`.
  - Otherwise do a guarded `saveTrip(plan.trip)`, then `navigate(detail)`. A `catch` shows the alert.
  - `mountedRef`, the read-only lock, the locked "Cancelar" links and the saving status work as in TP-09.
- **Layout.** As New trip: a mobile "Cancelar" with a chevron at the top and a fixed bottom bar; on desktop, "Guardar cambios" and a bordered "Cancelar" in a row. Both links go to `/trips/:tripId`.
  - `<DeleteTripSection trip={trip} />` sits after the form, with `mt-16 border-t border-grava pt-8`.
  - Mobile bottom padding keeps the bar off the delete area.

**Failing tests first** (`EditTripPage.test.tsx`, real clock):
- Harness: `renderEdit(repository, path)` renders `RepositoryContext`, then `RecentlyDeletedProvider`, then `MemoryRouter`, then `AppRoutes` plus `CurrentPath`.
- Helpers: `fillDate`, `spiedRepository` and `gate`, as in TP-09.
- Fixtures: `lisbonTrip()` and `lisbonTrip({ stays: true })`.

Tests:
- "shows the stored trip prefilled":
  - h1 "Editar viaje" and `'Cambia lo que necesites de «Lisboa».'`
  - Destino `'Lisboa'`; "Nombre del viaje (opcional)" `''` with `placeholder="Lisboa"`
  - Ida `'2026-03-12'`, Vuelta `'2026-03-16'`, Moneda `'EUR'`
  - "Guardar cambios" `type="submit"`; two "Cancelar" links with `href` `/trips/${id}`
  - no `/pasarán? a Ideas/`
  - `document.title` `'Editar «Lisboa» · Travel Planner'`
- "an undated trip with a name shows empty dates and the name": Oporto with name "Escapada" gives the name `'Escapada'`, Ida `''` and Vuelta `''`.
- "the detail's Editar viaje opens the edit screen": from `/trips/${id}`, the link "Editar viaje Lisboa" leads to path `/trips/${id}/edit` with h1 "Editar viaje" focused.
- "saving a new destination lands on the detail with the new name and focus on its heading": `'Oporto'`. Then:
  - h1 "Oporto" focused
  - path `/trips/${id}`
  - stored `destination: 'Oporto'`, same `id` and `createdAt`, and an `updatedAt` different from the original
- "validation works as in New trip":
  - an empty Destino on submit gives `'Escribe un destino, por ejemplo «Lisboa».'` with focus on Destino
  - clearing only Vuelta gives `'Añade también la fecha de vuelta, o borra la de ida.'`
  - `saveTrip` is not called
- "shortening warns before saving and the saved activities become ideas with their data": Ida `2026-03-13`, Vuelta `2026-03-15`. The lines matching `/pasarán? a Ideas\.$/` in order are `['2 actividades del 12 mar pasarán a Ideas.', '1 actividad del 16 mar pasará a Ideas.']`, plus `'Conservan todos sus datos.'`, inside a status. `saveTrip` is not called yet. After saving, the stored castle, tram and dinner have `date: null`, and the dinner `toStrictEqual({ ...dinner, date: null })`.
- "removing the dates warns that every activity moves, and saving makes them ideas": clear both. The block shows `'Las 4 actividades pasarán a Ideas.'` and `'Conservan todos sus datos.'`. After saving, `dates` is null, every activity is undated, and `dismissedNights` is `[]`.
- "changing the currency warns that amounts are not converted": "Dólar estadounidense ($)" shows `'Los importes guardados no se convierten: solo cambia la moneda.'`. After saving, `currency` is `'USD'` and the dinner `cost` is `4500`.
- "no warning when nothing moves and the currency is the same": extend to `11`..`17`. There is no `/a Ideas/` and no currency line.
- "a currency outside the list is offered and kept": stored `CHF`. Moneda is `'CHF'` with the last option named `'CHF'`. Change the destination and save: stored `currency: 'CHF'`, and no currency warning was shown.
- "a stay outside the new dates blocks saving: error on submit, focus on Ida, nothing saved": with stays, Vuelta `2026-03-15`, then submit.
  - Ida focused
  - Ida and Vuelta `aria-invalid="true"`, each with an accessible description containing `'«Apartamento Belém» (15–16 mar) queda fuera de las nuevas fechas. Elige unas fechas que incluyan del 12 al 16 de marzo.'`
  - `'1 actividad del 16 mar pasará a Ideas.'` also shown
  - `saveTrip` not called; path still edit
- "several stays outside are listed in one sentence": `13`..`15` gives `'«Hotel Alfama» (12–15 mar) y «Apartamento Belém» (15–16 mar) quedan fuera de las nuevas fechas. Elige unas fechas que incluyan del 12 al 16 de marzo.'`.
- "the stay error appears after leaving Vuelta, not while changing Ida": filling Ida `2026-03-13` shows no stay error. Tabbing out of Vuelta shows it.
- "Volver a las fechas actuales restores the stored dates and focuses Ida": Ida `'2026-03-12'`, Vuelta `'2026-03-16'`, no stay error, and Ida focused.
- "removing the dates of a trip with stays is blocked": clear both and submit. It shows `'Este viaje tiene 2 estancias y necesitan fechas. Mantén unas fechas que las incluyan.'`, Ida is focused and nothing is saved.
- "a date error takes precedence over the stay error": with stays, clearing Vuelta gives `endMissing` text and no `/fuera de las nuevas fechas|necesitan fechas/`.
- "Cancelar returns to the detail without saving": change Destino, then click the first "Cancelar". The path is `/trips/${id}`, h1 "Lisboa", and the stored trip `toStrictEqual` the original.
- "an unchanged form writes nothing and returns to the detail": `saveTrip` not called, path detail, heading focused.
- "spaces around the destination still count as unchanged": `'  Lisboa '` gives no `saveTrip` call.
- "a failed save keeps the values and the stored trip; a retry clears the alert":
  - the first save rejects with `RepositoryError('write-failed', 'quota')`
  - the alert shows `'No se han podido guardar los cambios'` and its body
  - values kept, path edit, stored trip `toStrictEqual` the original
  - a gated retry shows no alert while pending, then lands on the detail
- "while saving: Guardando…, read-only fields, locked Cancelar, one write":
  - with a gated save, the button reads `'Guardando…'` with `aria-disabled`
  - Destino is `readonly`
  - clicking "Cancelar" leaves the path on edit
  - a second click still means `saveTrip` once
- "loading, then not found": `/trips/00000000-0000-4000-8000-999999999999/edit` shows a status with `'Cargando el viaje…'`, then h1 `'No encontramos este viaje'`.
- "a read error is explained": `getTrip` rejects, giving an alert with `'No se ha podido cargar el viaje'`.
- "the delete area at the end deletes the trip and My trips offers Deshacer": "Borrar viaje…", then the dialog `'¿Borrar «Lisboa»?'`, then "Borrar viaje". Path `/` and a status with `'Has borrado «Lisboa».'`.

**Run:** `npx vitest run src/features/trips/EditTripPage.test.tsx src/app/AppRoutes.test.tsx`, red then green, then `npm test`.

#### Task 6: docs (`tp-builder`)

**Owns:** `docs/user-journeys.md`, `docs/architecture.md`, `docs/domain-model.md`.

- **`user-journeys.md`:**
  - The "Autosave" principle gains the exception: "Edit trip uses one form with 'Guardar cambios', so date and currency warnings can be read before anything is written (TP-10)."
  - In "Edit a trip", the destination and name row becomes "Saved with 'Guardar cambios' together with the other fields". The stays rows say stays block the change and are named, until stays become editable (TP-23).
  - "Delete a trip" says "Export backup" arrives in the dialog with TP-15, and that undo lasts 10 seconds, kept only in memory (lost on reload).
- **`architecture.md`:**
  - Add the route row `/trips/:tripId/edit | Edit trip | Loading, form, warnings, stay error, save failure, delete dialog, not found, read error | TP-10`, and remove "arrives with TP-10".
  - Folders: `domain` "… and trip edits (`planTripEdit`)"; `features/trips` "My trips, New trip, Trip, Edit trip, the shared trip form and the recently-deleted context".
  - The `App` root mounts `RecentlyDeletedProvider`.
  - The data-access note says undo keeps the deleted trip in memory only.
- **`domain-model.md`:** the D-30 paragraph names `planTripEdit` in `src/domain/tripEdit.ts` as the TP-10 use case. Add a three-line rule summary: activities to Ideas with all fields; stays block; dismissed nights kept only when `start <= night < end`. The result is parsed with `tripSchema` as the final guard.

**Run:** `npx prettier --check docs` is not applicable, because Prettier skips Markdown (D-53). Instead, re-read the links and route table, then run `npm run lint`.

#### Task 7: verification (no file edits; coordinator with the dev preview)

- **`npm run check`**, reporting each step.
- **Seed data.** In the dev preview console, at `http://localhost:5173`, run this. The key is `DEFAULT_STORAGE_KEY` from `src/persistence/keyValueTripRepository.ts`:

```js
const at = (m) => `2026-11-01T10:${String(m).padStart(2, '0')}:00.000Z`
const id = (p, n) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`
localStorage.setItem('travel-planner:data', JSON.stringify({
  schemaVersion: 1,
  trips: [
    {
      id: id(1, 1), destination: 'Lisboa', dates: { start: '2027-03-12', end: '2027-03-16' }, currency: 'EUR',
      activities: [
        { id: id(2, 1), date: '2027-03-12', title: 'Castillo de San Jorge', time: '09:00', links: [], createdAt: at(1) },
        { id: id(2, 2), date: '2027-03-12', title: 'Tranvía 28', links: [], createdAt: at(2) },
        { id: id(2, 3), date: '2027-03-14', title: 'Oceanário', category: 'visit', links: [], createdAt: at(3) },
        { id: id(2, 4), date: '2027-03-16', title: 'Cena de despedida', time: '21:00', category: 'food', cost: 4500,
          bookingCode: 'AB12', note: 'Mesa junto a la ventana', location: { address: 'Rua da Rosa 1, Lisboa' },
          links: [{ id: id(2, 9), url: 'https://example.com/reserva', label: 'Reserva' }], createdAt: at(4) },
        { id: id(2, 5), date: null, title: 'Sintra', links: [], createdAt: at(5) },
      ],
      stays: [
        { id: id(3, 1), name: 'Hotel Alfama', checkIn: '2027-03-12', checkOut: '2027-03-15', links: [], createdAt: at(6) },
        { id: id(3, 2), name: 'Apartamento Belém', checkIn: '2027-03-15', checkOut: '2027-03-16', links: [], createdAt: at(7) },
      ],
      notes: [{ id: id(4, 1), text: 'Llevar adaptador de enchufe', createdAt: at(8) }],
      contacts: [{ id: id(5, 1), name: 'Ana', phone: '+351 600 000 000', createdAt: at(9) }],
      dismissedNights: ['2027-03-13', '2027-03-15'],
      createdAt: at(0), updatedAt: at(10),
    },
    {
      id: id(1, 2), destination: 'Roma', dates: { start: '2027-05-01', end: '2027-05-05' }, currency: 'EUR',
      activities: [
        { id: id(2, 11), date: '2027-05-01', title: 'Coliseo', time: '10:00', cost: 1800, links: [], createdAt: at(11) },
        { id: id(2, 12), date: '2027-05-01', title: 'Trastevere', links: [], createdAt: at(12) },
        { id: id(2, 13), date: '2027-05-05', title: 'Vaticano', links: [], createdAt: at(13) },
      ],
      stays: [], notes: [], contacts: [], dismissedNights: ['2027-05-02', '2027-05-04'],
      createdAt: at(0), updatedAt: at(14),
    },
    {
      id: id(1, 3), destination: 'Oporto', name: 'Escapada a Oporto', dates: null, currency: 'CHF',
      activities: [{ id: id(2, 21), date: null, title: 'Livraria Lello', links: [], createdAt: at(15) }],
      stays: [], notes: [], contacts: [], dismissedNights: [], createdAt: at(0), updatedAt: at(16),
    },
  ],
}))
location.reload()
```

- **Browser at 390 and 1280 px:**
  - **Edit Lisboa:** shorten and shift for the stay error; check the range "del 12 al 16 de marzo", then "Volver a las fechas actuales".
  - **Edit Roma:** shorten, shift (1–5 to 2–6) and remove dates for the warnings; save; check the detail.
  - **Edit Oporto:** "CHF" is selectable and kept. Adding dates keeps the idea.
  - **Layout:** one visible "Cancelar" per breakpoint. The fixed bar never covers the warnings or the delete area. The dialog is a bottom sheet at 390 px and a centred card at 1280 px. The toast sits above "Nuevo viaje" on mobile.
  - **Contrast:** check the "Deshacer" contrast and its focus halo on `abismo`.
- **Keyboard:**
  - skip link, then header, then the fields in order, then "Guardar cambios", then "Borrar viaje…"
  - in the dialog: "Cancelar" focused on open (Review focus 3); Tab stays inside; Escape and "Cancelar" return focus to "Borrar viaje…"
  - after deleting: "Mis viajes" `h1` focused, Tab reaches "Deshacer", and focusing it pauses the countdown (wait more than 10 s, then Tab away)
  - after undo: the trip link is focused
- **Reduced motion:** DevTools Rendering, then emulate `prefers-reduced-motion: reduce`. The sheet and card appear without sliding or fading.
- **Write failures:**
  - Save and delete failures:

    ```js
    const realSetItem = Storage.prototype.setItem
    Storage.prototype.setItem = () => { throw new DOMException('quota', 'QuotaExceededError') }
    ```

    The save alert on edit keeps values. After reload, the stored trip is unchanged. The delete alert keeps the dialog open with focus on "Borrar viaje".
  - Restore failure: let only the second write fail:

    ```js
    let calls = 0
    Storage.prototype.setItem = function (...args) {
      if (++calls === 2) throw new DOMException('quota', 'QuotaExceededError')
      return realSetItem.apply(this, args)
    }
    ```

    Delete succeeds. "Deshacer" fails with the alert and no "Viaje restaurado". "Volver a intentarlo" succeeds. Restore the original with `Storage.prototype.setItem = realSetItem`.
  - Restore identity: save `const before = JSON.parse(localStorage.getItem('travel-planner:data')).trips.find((t) => t.destination === 'Lisboa')` before deleting. After undo, `JSON.stringify` the found trip again and compare.
- **Screen reader (VoiceOver):** the toast message is announced on arriving at My trips, warnings are announced politely, and the restore status is read.
- Then the Codex second opinion against `main`. Ask before pushing or opening the PR.

### Acceptance checks (TP-10)

| Criterion | Evidence |
| --- | --- |
| Editing keeps existing data | "shortening… saved activities become ideas with their data"; "keeps id, createdAt, stays, notes and contacts…"; "a currency outside the list is offered and kept"; "an unchanged form writes nothing…" |
| Editing validates changes as in TP-09 | "validation works as in New trip"; the moved `tripForm.test.ts` cases; "a date error takes precedence over the stay error" |
| The result shows in the interface | "saving a new destination lands on the detail with the new name and focus on its heading" |
| Delete requires a confirmation that identifies the trip | "opens a dialog that names the trip, its dates and what will be deleted"; "an empty undated trip…"; "uses singular forms"; `formatDeleteSummary` tests |
| Cancel changes nothing | "Cancelar closes without deleting…"; "Escape closes the dialog the same way"; "Cancelar returns to the detail without saving" |
| Confirm deletes and leaves a coherent state | "confirming deletes the trip and lands on My trips with the undo toast"; "the delete area at the end deletes the trip…" |
| Focus after closing the dialog (manual) | "Cancelar has the initial focus"; focus-return tests; Task 7 keyboard pass |
| D-30: activities to Ideas with a warning, also when shifting | Domain shorten, shift and remove tests; "shortening warns before saving…"; "removing the dates warns…" |
| Stays block and are named; range from all stays | "a stay outside the new range blocks…"; "a stay checking out on the new last day does not block"; "a stay outside the new dates blocks saving…"; "several stays…"; "removing the dates of a trip with stays is blocked"; "Volver a las fechas actuales…" |
| Dismissed nights (D-33) | "keeps dismissed nights inside the new range and drops those outside or on the new last day"; "removing the dates moves every dated activity and clears the dismissed nights" |
| Currency warning, amounts untouched | Domain currency test; "changing the currency warns…" |
| D-37: 10 s undo, full restore | "the offer expires exactly 10 seconds…"; "Deshacer writes the trip back exactly as it was"; "undo in My trips restores the complete trip…" |
| Timer pauses on focus or pointer (WCAG 2.2.1) | the two pause tests |
| Failures never look like success | Save, delete and restore failure tests in Tasks 4 and 5 |
| New trip unchanged | `NewTripPage.test.tsx` all green with only the wrapper added |
| Copy only in `strings.ts`; tokens only | `strings.test.ts`; `tp-reviewer`; `npm run check` |

### Decisions taken in this plan

- **Six tasks plus verification, with one owner each for `strings.ts` (Task 3) and `setup.ts` (Task 4).** This allows the waves above without two agents on one file.
- **Field labels and validation errors stay in `strings.newTrip`.** Moving them would put `strings.ts` and `NewTripPage.tsx` in the same wave. A rename later is trivial, and the copy does not change.
- **`DeleteTripSection` lives in `DeleteTripDialog.tsx` (Task 4).** It owns the trigger and the focus return, so `EditTripPage` only renders it. That keeps the edit screen and the dialog in separate files and tasks.
- **`recentlyDeletedContext.ts` is an extra file.** It holds the hook, type and constant, because `react-refresh/only-export-components` warns when a hook is exported from a `.tsx` file with components.
- **`staysSpan` is a small extra domain export.** It keeps the "among all stays" rule pure and tested.
- **The Lisbon fixture goes in `src/test/fixtures.ts`.** Domain, dialog and edit tests share it.
- **Vault decision:** the owner's agreements and these refinements are recorded together as D-59 (explicit save, undo in memory with one offer at a time and the focus/pointer pause, no export button until TP-15, stays named and blocking until TP-23).

### Calls settled by the coordinator (2026-11-24)

The planner's open questions are minor and follow from the approved spec, so the coordinator settled them; the owner can override any of them when reviewing the plan:

1. The singular forms not spelled out in the spec are used ("La actividad pasará a Ideas.", "Conserva todos sus datos.", "Este viaje tiene 1 estancia y necesita fechas. Mantén unas fechas que la incluyan.", "Se borrará 1 idea.").
2. "Viaje restaurado: «Lisboa»." is visually hidden; the restored card with its focus ring is the visible confirmation.
3. "Conservan todos sus datos." follows every moved-activities warning (shorten, shift and remove), as summarised to the owner.
4. `NewTripPage.test.tsx` and `AppRoutes.test.tsx` gain one wrapper line for `RecentlyDeletedProvider`; the provider stays in `App.tsx` as the spec says.
5. After "Cerrar" on a failed restore, focus moves to the "Mis viajes" heading.
6. Warnings stay visible while Destino is empty, planned with the stored destination (planner's reading of "once the dates are valid").
7. Initial focus on "Cancelar" is set explicitly right after `showModal()` instead of relying on `autoFocus`, which React 19 does not apply inside a modal opened in an effect.

### Notes for the coordinator

- **Fake timers (verified, Review focus 1).** The suggested `userEvent.setup({ advanceTimers: vi.advanceTimersByTime })` does not work on its own: all three variants I tried hung, because RTL's `asyncWrapper` awaits a faked `setTimeout(0)`. The plan uses `fireEvent` plus `act` under fake timers and keeps route flows on real timers.
- **`autoFocus` (verified, Review focus 3).** The spec says "`autoFocus`, the initial focus". With `showModal()` in React 19 that mechanism does not work in browsers. The plan keeps the intent with explicit focus after `showModal()`. Task 7 must confirm it in the browser, because jsdom passes either way.
- **Warnings "once the dates are valid" while Destino is empty.** The spec is literal about dates only. The plan keeps warnings visible by planning with the stored destination in that case. If you prefer warnings only when the whole form is valid, it simplifies Task 5 slightly.
- **Escape while deleting.** Chrome's close-watcher rules can close a dialog on repeated Escape without user activation, even when `cancel` is prevented. Check this in the browser. If it happens, the dialog's `onClose` during a pending delete should re-open it or keep the result visible.
- **Restored trip position.** `saveTrip` appends the restored trip to the end of the stored array. Grouped display hides this and the per-trip deep-equality still holds. Compare per trip, not the whole document, in Task 7.
- **Package manager.** `node_modules` has a pnpm layout and there are untracked `pnpm-lock.yaml` and `pnpm-workspace.yaml`. D-51 says npm. Leave those files untouched and uncommitted, and make sure `npm run check` runs with the installed tree.
- **Reading order for executors:**
  1. The spec's Design section
  2. This plan's Review focus
  3. The TP-09 Implementation plan (blur rules, `fillDate`, save guard)
  4. `src/features/trips/NewTripPage.tsx`, the code Task 2 extracts
  5. `src/domain/schema.ts`, the `superRefine` invariants that `planTripEdit` must satisfy
