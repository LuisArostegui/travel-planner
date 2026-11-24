# TP-09 Create-trip form and validation

Status: design agreed with the owner on 2026-11-24; implemented and reviewed the same day. Builds on [user journeys](user-journeys.md) (journey 1), the [design foundations](design-foundations.md), the [domain model](domain-model.md) and the [architecture](architecture.md). Canvas boards: NuevoViaje and NuevoViajeMovil.

**Goal:** replace the `/trips/new` placeholder with a semantic, accessible form that creates a valid trip through `createTrip` and `useTripRepository().saveTrip()`, then opens it.

## Intent

Journey 1 must be fast: only the destination is required, everything else can wait (success criterion 1). Errors must help to fix the input, by keyboard and screen reader as well as by sight. It is also a learning ticket: controlled forms, accessible validation and types derived from business rules.

## Scope (agreed with the owner)

- **Fields:** destination (required), trip name (optional, defaults to the destination), dates (optional, start and end together, end on or after start), currency (euro by default; dollar, yen and pound, as on the canvas; D-28).
- **After saving:** navigate to `/trips/:tripId`, the basic detail that already exists; focus lands on the trip `h1`. TP-12 turns it into the route.
- **Save failure:** a persistent `role="alert"` message next to the submit button, "No se ha podido guardar el viaje" with "Tus datos siguen en el formulario. Comprueba que el navegador permite guardar datos y vuelve a intentarlo." It does not mention backups, because export arrives with TP-15. The form keeps every value. The message clears when the person submits again.
- **"Cancelar"** returns to My trips without saving.

**Non-goals:** editing and deleting (TP-10), storage recovery and save-failure handling beyond this message (TP-11), the route itinerary and the undated-trip hint (TP-12), backups (TP-15).

**Anti-goals:** errors shown while the person is still filling the first date; a lost form after a failed save; a second trip from a double submit; Spanish copy outside `strings.ts`.

## Approaches

| Approach | Trade-off | Outcome |
| --- | --- | --- |
| **A. Controlled form plus a pure validation module** | State in `useState`; a Zod schema in `newTripForm.ts` turns form text into `NewTripInput` or per-field error codes. Testable without React; TP-10 can reuse it | **Chosen by the owner** |
| B. Native constraint validation (`required`, `min`, `setCustomValidity`) | Less code, but native bubbles do not follow the approved error design, and "dates go together" still needs script | Rejected |
| C. React 19 `useActionState` with `<form action>` | Built-in pending state, but blur validation needs controlled state anyway: two models in one small form | Rejected |

A form library (react-hook-form) was not considered: a new dependency for four fields.

## Design

### Validation module: `src/features/trips/newTripForm.ts`

Pure, no React. Form-level rules live here; `createTrip` and the domain schema stay the final guard.

```ts
export const TRIP_CURRENCIES = ['EUR', 'USD', 'JPY', 'GBP'] as const // canvas order
export type TripCurrency = (typeof TRIP_CURRENCIES)[number]

export interface NewTripFormValues {
  destination: string
  name: string
  start: string // '' or YYYY-MM-DD, as <input type="date"> gives it
  end: string
  currency: TripCurrency
}

export type NewTripField = 'destination' | 'start' | 'end'
export type NewTripErrorCode =
  | 'destinationRequired'
  | 'startMissing'
  | 'endMissing'
  | 'endBeforeStart'
  | 'dateInvalid'
export type NewTripErrors = Partial<Record<NewTripField, NewTripErrorCode>>

export function validateNewTrip(
  values: NewTripFormValues,
): { ok: true; input: NewTripInput } | { ok: false; errors: NewTripErrors }
```

Rules:

| Values | Error |
| --- | --- |
| Destination empty after trimming | `destination: 'destinationRequired'` |
| Start set, end empty | `end: 'endMissing'` |
| End set, start empty | `start: 'startMissing'` |
| Both set, end before start | `end: 'endBeforeStart'` |
| A non-empty date that is not a valid `YYYY-MM-DD` (for example a five-digit year), or a half-typed one (`incomplete`) | `dateInvalid` on that field; the pair rules are skipped (added after review) |
| Both empty | no error; `dates: null` |

The result trims the destination and the name, omits an empty name, and sends `dates: null` when both dates are empty. The Zod schema reports issues whose `message` is the error code; the first issue per field wins. Spanish text comes only from `strings.ts`.

### When errors show

Errors are always derived from the current values. A set of *shown* fields decides which errors are visible:

- Leaving the destination shows its error.
- Leaving the start date shows the start field only. So filling the start and tabbing to the end date shows nothing.
- Leaving the end date shows both date fields. An end without a start then shows "startMissing" on the start field.
- Submitting shows every field. If anything is invalid, nothing is saved and focus moves to the first field in error, in order destination → start → end.
- A visible error disappears as soon as the value is fixed, because errors are recomputed on every change.

### Screen: `src/features/trips/NewTripPage.tsx`

The layout follows the canvas:

- `PageTitle` "Nuevo viaje" (`font-display text-section`, as in My trips) and the intro "Solo el destino es obligatorio. Lo demás puede esperar.".
- A `<form noValidate>` on a `bg-papel` card (rounded, `p-8` on desktop; flat on mobile as the canvas draws it), up to the canvas width.
- **Destino:** label, text input with `required`, `autoComplete="off"`.
- **Nombre del viaje (opcional):** the placeholder mirrors the trimmed destination. The help text "Si lo dejas vacío, se usa el destino." is linked with `aria-describedby`.
- **Fechas (opcional):** a `<fieldset>` with a `<legend>`. The help text "Van juntas: ida y vuelta, o ninguna. Sin fechas, el viaje guarda ideas e información útil." is linked to the fieldset. It contains two `type="date"` inputs, "Ida" and "Vuelta", in two columns at every width. "Vuelta" gets `min` = the start date when one is set, as a picker hint.
- **Moneda:** a `<select>` with "Euro (€)", "Dólar estadounidense ($)", "Yen japonés (¥)" and "Libra esterlina (£)"; values are ISO codes and `EUR` is the default.
- **Field error** (D-45): `aria-invalid="true"`, a 3 px `alerta` border, and a message below the field on `alerta-clara` with an `aria-hidden` icon. The field's `aria-describedby` includes the message id (plus its help text, if any). Copy:
  - `destinationRequired`: "Escribe un destino, por ejemplo «Lisboa»."
  - `startMissing`: "Añade también la fecha de ida, o borra la de vuelta."
  - `endMissing`: "Añade también la fecha de vuelta, o borra la de ida."
  - `endBeforeStart`: "La vuelta (22 nov) es anterior a la ida (24 nov). Elige una vuelta igual o posterior." Dates come from a new `formatShortDate` in `src/shared/format.ts`, formatted in UTC like `formatTripDates`.
- **Actions:**
  - Desktop: "Crear viaje" (`ui.primaryAction`, submit) and "Cancelar" (secondary link to `/`, bordered) in a row at the end of the form.
  - Mobile: the canvas's fixed bottom bar (`bg-niebla`, shadow) holds the full-width "Crear viaje". "Cancelar" is a link with a chevron at the top of the page, in place of the usual back link.
  - Both "Cancelar" links exist in the DOM, each hidden at the other breakpoint, as TP-08 did with "Nuevo viaje".
  - The save-failure alert sits inside the actions area, directly above "Crear viaje", so it stays visible in the mobile bar. The page keeps enough bottom padding that the bar never covers the last field, including when the alert is shown.
- **Saving:**
  - On a valid submit: `createTrip(input)` → `await repository.saveTrip(trip)` → `navigate('/trips/' + trip.id)`.
  - A ref guards against a second submit while saving.
  - Any rejection, including an unexpected `ZodError` from `createTrip`, shows the save-failure alert and keeps the values.
  - Focus stays on "Crear viaje", and the alert announces itself.
- **Arrival:** no change needed. `AppLayout` focuses `main` on the new path, and `PageTitle` takes focus when the trip `h1` appears after loading.
- **Document title:** "Nuevo viaje · Travel Planner" (unchanged).

`ErrorMessage` gains an optional `className` so the save alert can drop its `my-8`. `strings.newTrip.comingSoon` is removed.

## Deviations from the canvas (proposed with this design)

- The desktop aside "Al crear el viaje" is left out: it promises the route drawing and day-1 quick-add, which arrive in TP-12.
- Buttons use `ui.primaryAction` (`rounded-xl`) instead of the canvas's pill shape, for consistency with what is already built.
- The title uses `text-section` like "Mis viajes" instead of 44/64 px. The large display size stays reserved for destinations; there is no token in between.
- The desktop header keeps the app's global navigation (TP-07) instead of the canvas's "Mis viajes" link. "Nuevo viaje" shows `aria-current="page"` there.

## Tests (TDD, by role and visible text)

- `newTripForm.test.ts`: destination only → dates `null`, `EUR`, no name; trims and omits an empty name; valid range; same-day range; each error row of the rules table; an empty destination plus a date error reports both.
- `NewTripPage` / route tests (`MemoryRouter` with `AppRoutes`, in-memory repository):
  - creates a trip without dates and lands on its detail with the trip heading focused;
  - creates a trip with dates, name and currency, and the stored trip matches;
  - an empty destination on submit: error text, `aria-invalid`, `aria-describedby` and focus on "Destino"; nothing saved;
  - only the start date: error on "Vuelta", focus there, nothing saved;
  - only the end date: error on "Ida";
  - an inverted range: the error names both dates, nothing saved;
  - blur behaviour: leaving the destination empty shows its error; filling the start date and moving to the end date shows none;
  - an error clears when the value is fixed;
  - "Cancelar" returns to My trips and saves nothing;
  - save failure (`saveTrip` rejects with `RepositoryError('write-failed')`): the alert shows, the values stay, the path stays `/trips/new`, and a retry that succeeds navigates.

Browser checks at 390 and 1280 px and by keyboard: tab order, visible focus, the fixed bar not covering fields, and the date pickers.

## Changes after review (2026-11-24)

Per-task reviews by `tp-reviewer`, applied:

- `strings.ts` no longer imports from `features`; `currencies` is a plain object, and indexing it with `TripCurrency` keeps typecheck as the guard.
- On submit, the update that shows every error is committed with `flushSync` before focus moves, so the first invalid field already carries `aria-invalid` and its message when it is focused (pinned by a focus-listener test).
- Placeholders use `pizarra` (5.88:1); Tailwind's default was navy at 50% (about 3.3:1).
- Any resubmit clears the save alert; leaving the page during a pending save no longer navigates afterwards; "Moneda" is capped at 320 px on desktop.

Final review by `tp-reviewer` (ready to merge) and Codex second opinion, applied:

- Every non-empty date is checked with the domain's `isIsoDate` before the pair rules. A five-digit year from the native picker used to give a wrong "end before start" and crash `formatShortDate`. Invalid or half-typed dates (`validity.badInput`) now show "Esta fecha no es válida. Corrígela o bórrala." on that field. `validateNewTrip` takes an optional second argument, `incomplete`, and both date inputs have `max="9999-12-31"`.
- Below 768 px, `html` reserves 224 px of `scroll-padding-bottom`, so a field focused by keyboard never sits under the fixed bar, even with the save alert.
- A failed save no longer moves focus; the alert announces itself.

Owner review of PR #10, applied:

- The trip detail counts days with `tripDayCount` (arithmetic) instead of listing every date. A trip from 0100-01-01 to 9999-12-31 took over a second to open and now takes about 70 ms; a test pins it under 500 ms.
- While saving, the button reads "Guardando…" and is `aria-disabled` (never `disabled`), and a visually hidden `role="status"` announces it. Both "Cancelar" links are `aria-disabled` and do nothing, because a started write cannot be cancelled. Global navigation can still leave, and the page then skips the navigation to the trip.
- While saving, the fields cannot change, so the saved trip is exactly what is on screen. Text and date inputs are `readOnly`, the currency select is `aria-disabled`, and the change handler ignores input until the save settles. Nothing becomes `disabled`, so focus stays where it was. The fields unlock after a failure.

Kept as is:

- A bare `catch` shows the save message for any failure: logging would add test noise, and TP-11 owns save-failure handling.
- Date errors sit under the pair of date inputs, not under each one; `aria-describedby` ties each error to its field.

## Implementation plan

Drafted with `tp-planner` on 2026-11-24. Execution follows `superpowers:subagent-driven-development` with the `tp-*` agents: at most two at once, never on the same files, and one local TP-09 commit at the end (after `tp-reviewer` and Task 3).

### Global constraints

- TDD: write the failing test first and run `npx vitest run <file>`; red, then green.
- Spanish copy lives only in `src/shared/strings.ts`; components and the validation module never hard-code copy.
- Only `@theme` tokens and `src/shared/ui.ts` class lists; no arbitrary values for colors, fonts or text sizes.
- Boundaries: `newTripForm.ts` imports only domain types; `strings.ts` imports nothing from `features`; the screen reaches data only through `useTripRepository()`.
- Tests query by role and visible text (date inputs have no ARIA role: `getByLabelText('Ida')`); no test ids beyond the existing `CurrentPath` probe.
- Accessibility: real `<form noValidate>`, a label on every control, `fieldset`/`legend` for the dates, `aria-invalid` plus `aria-describedby` for errors, an `aria-hidden` icon so color is never the only cue, `:focus-visible` untouched, 44 px targets (52 px for "Crear viaje"), `role="alert"` only for the save failure.

### Review focus

Checked in a throwaway harness (React 19.3, jsdom 31, user-event 14.6, Zod 4.6):

1. **Date inputs in jsdom.** user-event commits a date only once the typed text is a full `YYYY-MM-DD`; typing into a filled date input silently does nothing; `fireEvent.change` skips focus and blur. Tests use `fillDate` = `user.clear` then `user.type`, never `fireEvent`. Pinned by "does not show date errors while moving from Ida to Vuelta" and "an error clears as soon as the value is fixed".
2. **Double submit without `disabled`.** jsdom keeps focus on a disabled button but browsers drop it, so a ref guards saving and the button is never disabled. Pinned by "a second submit while saving creates nothing more" and "a failed save keeps the values…".
3. **Whitespace and exact output shape.** A whitespace-only destination is an error; a whitespace-only name is omitted, never `name: undefined` (`toStrictEqual`). Pinned by "requires a destination, also when it is only spaces" and "omits a name that is only spaces".
4. **`aria-describedby` and timing.** No `"undefined"` token, absent when empty, and the field is already invalid when it receives focus: commit (`flushSync`), then focus. Pinned by "shows the form with its fields, defaults and help" and "an empty destination on submit…" (a `focus` listener records `aria-invalid` at focus time).
5. **Arrival focus after an async load.** `AppLayout` focuses `main`, then `PageTitle` focuses the trip `h1`. Pinned by "creates a trip without dates and lands on its detail with the trip heading focused".
6. **Both "Cancelar" links are in the DOM** (jsdom ignores CSS). Pinned by "Cancelar returns to My trips and saves nothing"; per-breakpoint visibility in Task 3.
7. **`formatShortDate` must use UTC.** Tests run in `Pacific/Auckland`, ahead of UTC, so a local-zone formatter still passes there and in CI. Pinned by "keeps the calendar day in a zone behind UTC" (`TZ=America/Los_Angeles`, `vi.resetModules()`, re-import).
8. **The save alert clears on resubmit.** Pinned by "a failed save keeps the values…": no alert while the retry is pending.

Reading of the spec: "focus stays on Crear viaje" means the app does not move focus after a failed save (after Enter in a field, focus stays in that field).

### Tasks

In order: Task 2 uses Task 1's exports; then `tp-reviewer`; then Task 3.

#### Task 1: validation module and short date (`tp-builder`)

**Owns:** `src/features/trips/newTripForm.ts` (new), `src/features/trips/newTripForm.test.ts` (new), `src/shared/format.ts`, `src/shared/format.test.ts` (new).

**Interfaces:** consumes `NewTripInput` from `src/domain`. Produces the spec's API (`TRIP_CURRENCIES`, `TripCurrency`, `NewTripFormValues`, `NewTripField`, `NewTripErrorCode`, `NewTripErrors`, `validateNewTrip`) and `formatShortDate(date: IsoDate): string` in `format.ts`, reusing `toUtcDate` and a module-level `Intl.DateTimeFormat(strings.locale, { day: 'numeric', month: 'short', timeZone: 'UTC' })`.

**Algorithm:** one Zod object schema; destination `z.string().trim().min(1, { error: 'destinationRequired' })`; the date rules are one object-level refinement adding at most one issue (`path: [field]`, `message` = code), which in Zod 4.6 still runs when the destination fails. Map issues with `errors[path[0]] ??= code`. On success include `name` only when non-empty after trimming, and `dates: null` when both dates are empty.

**Failing tests first** (`newTripForm.test.ts`, helper `values(overrides)` with defaults `{ destination: 'Lisboa', name: '', start: '', end: '', currency: 'EUR' }`):

- "destination only gives an undated trip in euros without a name" → `toStrictEqual({ ok: true, input: { destination: 'Lisboa', dates: null, currency: 'EUR' } })`.
- "trims the destination and the name": `'  Lisboa  '`, `'  Escapada  '` → `'Lisboa'`, `'Escapada'`.
- "omits a name that is only spaces".
- "accepts a valid range and the chosen currency": `2026-03-12`..`2026-03-16`, `'GBP'`.
- "accepts a same-day range".
- "requires a destination, also when it is only spaces": `''`, `'   '` → `{ ok: false, errors: { destination: 'destinationRequired' } }`.
- "asks for the end when only the start is set" → `{ end: 'endMissing' }`.
- "asks for the start when only the end is set" → `{ start: 'startMissing' }`.
- "rejects an end before the start": `2026-11-24`, `2026-11-22` → `{ end: 'endBeforeStart' }`.
- "reports an empty destination and a date error together" → `{ destination: 'destinationRequired', end: 'endMissing' }`.
- "lists currencies in canvas order": `['EUR', 'USD', 'JPY', 'GBP']`.
- "its result is accepted by createTrip" (with `testDeps()`): no `name`, chosen currency.

`format.test.ts`: "formatShortDate gives the day and short month" (`'2026-11-22'` → `'22 nov'`, `'2026-01-01'` → `'1 ene'`); "keeps the calendar day in a zone behind UTC" (restore `TZ` and `vi.resetModules()` in `afterEach`).

**Run:** `npx vitest run src/features/trips/newTripForm.test.ts src/shared/format.test.ts`: red, then green.

#### Task 2: New trip screen (`tp-ui`, loads `travel-planner-design` and `accessibility`)

**Owns:** `src/shared/strings.ts`, `src/shared/StatusMessage.tsx`, `src/features/trips/NewTripPage.tsx`, `src/features/trips/NewTripPage.test.tsx` (new), `docs/architecture.md`.

**Interfaces:** consumes Task 1's API, `createTrip`, `useTripRepository`, `useNavigate`, `PageTitle`, `useDocumentTitle`, `ui.primaryAction`, `ui.secondaryAction`. `ErrorMessage({ title, children, className = 'my-8' })` keeps existing callers unchanged; `StatusMessage.tsx` exports its icon as `AlertIcon` for field errors. `NewTripPage` drops `BackLink` (the mobile "Cancelar" replaces it).

**Implementation notes:**

- State: `values`, a set of shown fields, `savingRef`, `saveFailed`. Visible errors = `validateNewTrip(values)` filtered by shown fields on every render; no `useMemo`.
- Ids from `useId()`; `aria-describedby` joins only existing ids, `undefined` when none.
- Error border: `aria-invalid:border-3 aria-invalid:border-alerta` over `border-2 border-grava`.
- `onSubmit={(e) => { e.preventDefault(); void submit() }}` (`no-misused-promises`).
- Invalid submit: show every field, commit, focus the first error (Destino, Ida, Vuelta).
- Valid submit: if the guard is free, set it and clear `saveFailed`; `try` `createTrip` → `await saveTrip` → `navigate('/trips/' + trip.id)`; `catch` sets `saveFailed`; `finally` releases the guard. Never `disabled`.
- "Vuelta" gets `min={values.start || undefined}`.
- Error text from `strings.newTrip.errors[code]`, except `endBeforeStart(formatShortDate(end), formatShortDate(start))`.
- Mobile bar: fixed bottom, `bg-niebla`, `shadow-lg`, alert above the full-width "Crear viaje"; static in the form row from `md`. Extra mobile bottom padding while the alert shows, so the bar never covers "Moneda".

**Strings** (`strings.newTrip`):

| Key | Value |
| --- | --- |
| `title` (unchanged) | `'Nuevo viaje'` |
| `comingSoon` | removed |
| `intro` | `'Solo el destino es obligatorio. Lo demás puede esperar.'` |
| `destinationLabel` | `'Destino'` |
| `nameLabel` | `'Nombre del viaje'` |
| `optional` | `'(opcional)'`, after a space in the name label and the dates legend |
| `nameHelp` | `'Si lo dejas vacío, se usa el destino.'` |
| `datesLegend` | `'Fechas'` |
| `datesHelp` | `'Van juntas: ida y vuelta, o ninguna. Sin fechas, el viaje guarda ideas e información útil.'` |
| `startLabel` / `endLabel` | `'Ida'` / `'Vuelta'` |
| `currencyLabel` | `'Moneda'` |
| `currencies` | `{ EUR: 'Euro (€)', USD: 'Dólar estadounidense ($)', JPY: 'Yen japonés (¥)', GBP: 'Libra esterlina (£)' }`, typed by `TripCurrency` |
| `submit` / `cancel` | `'Crear viaje'` / `'Cancelar'` |
| `errors.destinationRequired` | `'Escribe un destino, por ejemplo «Lisboa».'` |
| `errors.startMissing` | `'Añade también la fecha de ida, o borra la de vuelta.'` |
| `errors.endMissing` | `'Añade también la fecha de vuelta, o borra la de ida.'` |
| `errors.endBeforeStart` | `(end, start) => 'La vuelta (${end}) es anterior a la ida (${start}). Elige una vuelta igual o posterior.'` |
| `saveErrorTitle` | `'No se ha podido guardar el viaje'` |
| `saveErrorBody` | `'Tus datos siguen en el formulario. Comprueba que el navegador permite guardar datos y vuelve a intentarlo.'` |

**`docs/architecture.md`:** the `/trips/new` row becomes "Form, field errors, save failure"; the data-access note says an inline save-failure message exists from TP-09 and recovery arrives with TP-11.

**Test setup** (`NewTripPage.test.tsx`, real clock): `renderNewTrip(repository)` renders `RepositoryContext` → `MemoryRouter initialEntries={['/trips/new']}` → `AppRoutes` + `CurrentPath` and returns `{ user, repository }`; `fillDate(user, label, value)`; gated saves wrap a real repository's `saveTrip` in `vi.fn`.

**Failing tests first:**

- "shows the form with its fields, defaults and help": `h1` "Nuevo viaje" and intro; Destino required, no `aria-invalid` or `aria-describedby`; "Nombre del viaje (opcional)" described by its help; group "Fechas (opcional)" described by its help, with date inputs "Ida" and "Vuelta" (no `min`); "Moneda" value `EUR` with the four options in order; "Crear viaje" is `type="submit"`; no "Volver a Mis viajes"; no error text; title `'Nuevo viaje · Travel Planner'`.
- "mirrors the destination in the name placeholder": `'  Lisboa '` → `placeholder="Lisboa"`.
- "creates a trip without dates and lands on its detail with the trip heading focused": `'Lisboa{Enter}'`; heading "Lisboa" focused; path `/trips/${saved.id}`; "Sin fechas"; one stored trip `{ destination: 'Lisboa', dates: null, currency: 'EUR' }` without `name`.
- "creates a trip with dates, name and currency, and the stored trip matches": Lisboa, Escapada, `2026-03-12`..`2026-03-16`, "Libra esterlina (£)"; heading "Escapada" focused; `'12–16 de marzo de 2026 · 5 días'`; stored `currency: 'GBP'`.
- "an empty destination on submit shows its error, marks the field and focuses it": focus, `aria-invalid` (also at focus time), description `'Escribe un destino, por ejemplo «Lisboa».'`; nothing stored; path `/trips/new`.
- "only the start date: error on Vuelta, focus there, nothing saved": description `'Añade también la fecha de vuelta, o borra la de ida.'`; Ida valid; Vuelta `min="2026-11-24"`.
- "only the end date: error on Ida": `'Añade también la fecha de ida, o borra la de vuelta.'`.
- "an inverted range names both dates and saves nothing": `'La vuelta (22 nov) es anterior a la ida (24 nov). Elige una vuelta igual o posterior.'`.
- "focuses the first field in error, destination before dates".
- "shows the destination error on blur": tab out of an empty Destino → error, focus on Nombre.
- "does not show date errors while moving from Ida to Vuelta": no error on reaching Vuelta; tabbing out of it shows `endMissing`.
- "leaving Vuelta without Ida shows the error on Ida".
- "an error clears as soon as the value is fixed": typing `L` clears the destination error and its attributes; fixing Vuelta to `2026-11-26` clears the range error.
- "Cancelar returns to My trips and saves nothing": two "Cancelar" links, both `href="/"`; path `/`, `h1` "Mis viajes"; nothing stored.
- "a failed save keeps the values and explains it; a retry clears the alert and navigates": first save rejects with `RepositoryError('write-failed', 'quota')`; alert with title and body before "Crear viaje"; button focused; every value kept; path `/trips/new`; retry gated: no alert while pending; then heading "Escapada" focused and one stored trip.
- "a second submit while saving creates nothing more": click, click, Enter in Destino → `saveTrip` once; button not disabled; one stored trip.

`AppRoutes.test.tsx` and `HomePage.test.tsx` stay green without edits.

**Run:** `npx vitest run src/features/trips/NewTripPage.test.tsx src/app/AppRoutes.test.tsx src/features/trips/HomePage.test.tsx`: red, then green.

#### Task 3: verification (no file edits; coordinator with the dev preview)

- `npm run check`, reporting each step.
- Browser at 390 and 1280 px: one visible "Cancelar" per breakpoint; full-width "Crear viaje" in the mobile bar; the bar never covers "Moneda", also with the save alert (force it with `Storage.prototype.setItem = () => { throw new DOMException('quota', 'QuotaExceededError') }`, then reload); two date columns at both widths; long destinations wrap; date pickers and the Vuelta `min` hint.
- Keyboard: skip link → header → (mobile "Cancelar") → Destino → Nombre → Ida → Vuelta → Moneda → "Crear viaje" → (desktop "Cancelar"); visible focus, including error border plus focus ring after submit; Enter submits; arrival focus on the trip `h1`.
- Then the single local commit; Codex second opinion against `main` before asking to push or open the PR.

### Acceptance checks (TP-09)

| Criterion | Evidence |
| --- | --- |
| An empty destination cannot be submitted | "requires a destination…"; "an empty destination on submit…" (nothing stored) |
| An end before the start cannot be submitted | "rejects an end before the start"; "an inverted range names both dates and saves nothing" |
| Dates go together | "asks for the end…", "asks for the start…"; "only the start date…", "only the end date…" |
| Each error is visible, tied to its field and reachable by keyboard focus | Accessible descriptions and `aria-invalid` in the error tests; "focuses the first field in error…"; blur tests; keyboard check |
| No errors while filling the first date; errors clear when fixed | "does not show date errors while moving from Ida to Vuelta"; "an error clears as soon as the value is fixed" |
| A valid submit creates a trip per the persistence contract and opens it | "creates a trip without dates…", "creates a trip with dates, name and currency…"; "its result is accepted by createTrip" |
| Focus on arrival lands on the trip heading | "creates a trip without dates and lands on its detail with the trip heading focused" |
| "Cancelar" returns without saving | "Cancelar returns to My trips and saves nothing"; browser check |
| A save failure keeps the form and explains it; a retry works | "a failed save keeps the values…"; browser check with a forced quota error |
| No second trip from a double submit | "a second submit while saving creates nothing more" |
| Dates never shift a day | "keeps the calendar day in a zone behind UTC" |
| Copy only in `strings.ts`; tokens only | `tp-reviewer`; `npm run check` |
