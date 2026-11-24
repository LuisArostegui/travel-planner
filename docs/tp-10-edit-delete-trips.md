# TP-10 Edit and delete trips

Status: design agreed with the owner on 2026-11-24; awaiting the owner's review of this document before planning. Builds on [user journeys](user-journeys.md) (maintenance journeys "Edit a trip" and "Delete a trip"), the [design foundations](design-foundations.md), the [domain model](domain-model.md), the [architecture](architecture.md) and [TP-09](tp-09-create-trip-form.md).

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
