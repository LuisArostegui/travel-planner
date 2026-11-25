# TP-13 Activity creation, editing and deletion

Status: design agreed with the owner on 2026-11-25 (quick-add on demand, edit form with an explicit save, delete with confirmation and no undo) and implemented on `feat/tp-13-activity-management` the same day (tasks 1–4 with per-task reviews). Builds on [TP-12](tp-12-trip-itinerary.md), the [design foundations](design-foundations.md) (canvas boards `Movil` and `Main`), [user journeys](user-journeys.md) (journey 1, steps 4–6; journey 4, step 3b), the [domain model](domain-model.md) and the [architecture](architecture.md). Decisions D-19, D-26, D-36 and D-49 apply. Evidence lives in the vault note TP-13.

**Goal:** on `/trips/:tripId`, each day of a dated trip lets the person add activities with a quick-add form, open an activity to edit its name, time, category and booking code, copy the booking code and delete the activity after confirming. Every change is written through `useTripRepository()`, guarded with `expectedUpdatedAt`, and survives a reload.

## Intent

The trip page is where the person plans and later checks the trip (vision, journey 1 and 4). TP-12 drew the route; TP-13 makes it editable. The quick-add keeps the friction of adding one activity close to zero (D-26); details come later and only when needed. It is also a learning ticket: nested state, collection forms and immutable updates in React.

## Starting point (main at `28655cf`)

- `TripPage` → `LoadedTrip` (`useLoad`) → `TripItinerary({ trip })` → one `TripDaySection` per day (max 366, D-63), with read-only `Stop` articles and an empty-day box with two lines.
- Domain: `createActivity(input, deps)` (title, date, optional time), `activitiesOnDay` (default order), `tripSchema` with the invariant that an activity date falls within the trip dates. `ACTIVITY_CATEGORIES = ['transport', 'food', 'visit']`.
- Write guard and errors: `saveTrip(trip, { expectedUpdatedAt })` rejects with `RepositoryError` `conflict` (`stale`, `gone`) or `write-failed`; `writeFailureText` and the conflict copy pattern from Edit trip (`EditTripPage`, `DeleteTripDialog`).
- Native `<dialog>` pattern with initial focus on "Cancelar" (`DeleteTripDialog`): opened in a layout effect, Escape blocked while busy.
- Shared UI: `ErrorMessage` (`role="alert"`), `ui.primaryAction`, `ui.secondaryAction`; form field styles in `TripFormFields` (`FieldError`, 3 px `alerta` border, `aria-invalid`, `aria-describedby`).

## Scope (agreed with the owner)

- **Quick-add on demand** (owner, option "on demand", as in the canvas). Each day shows an "Añadir actividad" button below its stops; an empty day shows "Añadir la primera actividad" inside its dashed box (replaces the hint line "Aquí aparecerán…", D-61). The button opens that day's quick-add form in place; only one panel (quick-add or edit) is open on the page at a time. "Cerrar" closes it and returns focus to the button that opened it.
- **Quick-add form:** a real `<form>` labelled "Nueva actividad en el día N" with "Nombre" (required) and "Hora (opcional)" plus "Añadir" and "Cerrar". Enter in either field submits. On success: the activity appears in that day in the default order, both fields clear, focus stays on "Nombre", and a polite status says "Actividad añadida al día N". The form stays open for the next one.
- **Edit in place with an explicit save** (owner, option "Form + Guardar"; deviation from the canvas autosave). The stop card becomes a button with `aria-expanded`; activating it expands the card into a form with "Nombre", "Hora (opcional)", "Categoría (opcional)" (Sin categoría, Transporte, Comida, Visita) and "Código de reserva (opcional)", and the actions "Guardar cambios", "Cancelar" and "Borrar actividad…". Escape or "Cancelar" discards the draft, collapses the card and returns focus to the card button. A successful save collapses the card, moves focus to the card button (even if the new time moved it), and announces "Cambios guardados". Fields not shown (cost, location, links, note, date, id, createdAt) are kept exactly.
- **Same rules for add and edit:** one validation function. Name: trimmed, required ("Escribe un nombre para la actividad."). Time: empty or a valid `HH:mm`; the time is a text field "hh:mm, or 3–4 digits such as 930 (the phone number keypad has no colon)" (the native time control was replaced because Chromium reports a half-typed time as empty); a lenient "9:30" or "930" is stored as "09:30", anything else that is not a valid `HH:mm` is invalid ("Esta hora no es válida. Corrígela o bórrala."). Category: one of the three or none. Booking code: trimmed; empty means absent. Errors are shown on blur and on submit; on submit focus goes to the first error (D-45).
- **Copy booking code** (D-36): in the expanded card, when the saved activity has a booking code, the code is shown as text with a "Copiar código" button. It copies the saved code with `navigator.clipboard.writeText` and announces "Código copiado". If the clipboard API is missing or rejects, the status says "No se ha podido copiar. El código es AB12." (the code stays visible and selectable).
- **Delete with confirmation, no undo** (owner, option "Confirm dialog only"). "Borrar actividad…" opens a native modal dialog "¿Borrar «Título»?" with the body "Se borrará de Día N. No se puede deshacer." and the buttons "Borrar actividad" and "Cancelar", initial focus on "Cancelar", Escape and "Cancelar" close it with focus back on "Borrar actividad…". Bottom sheet on mobile, centred on desktop, same classes as the trip delete dialog. Confirming removes only that activity, closes the dialog and the card, announces "Actividad borrada" and moves focus to that day's heading.
- **Switching panels discards the draft** (owner decision): opening another day's quick-add or another activity while a panel holds typed but unsaved text drops that text silently, exactly as "Cerrar" or "Cancelar" would. Drafts live in the panel component and vanish when it unmounts.
- **While a write is pending the page is locked** (Claude's call after the builder check): the open panel ignores edits, "Cerrar", "Cancelar", Escape and the card toggle; every other add button, card toggle and "Borrar actividad…" is `aria-disabled` and does nothing; the submit button reads "Añadiendo…" or "Guardando…" (also announced in a visually hidden status, as in Edit trip). So a write always settles with its panel still mounted, and the success status and focus move always have a target.
- **Persistence:** every add, save and delete writes the whole trip with `saveTrip(next, { expectedUpdatedAt: current.updatedAt })`; `next.updatedAt` is the time of the change. After a successful write the page keeps `next` as its current trip, so the following write carries the new version. Nothing is shown as saved before the write resolves (no optimistic update).
- **Errors are visible and accessible:** field errors as in the trip forms; write failures and conflicts as an `ErrorMessage` (`role="alert"`) inside the open form or dialog, and the draft stays:
  - `conflict` `stale`: "Este viaje ha cambiado en otra pestaña" / "No hemos guardado el cambio para no pisar los de la otra pestaña. Recarga el viaje para ver la versión actual." with "Recargar el viaje" (reloads the trip; the open panel closes).
  - `conflict` `gone`: "Este viaje ya no existe" / "Se ha borrado en otra pestaña." with "Ir a Mis viajes".
  - anything else: "No se ha podido guardar" plus `writeFailureText(error, kept, fallback)` with kept text "Tus datos siguen en el formulario." (in the delete dialog: "No se ha podido borrar la actividad" and "La actividad sigue guardada.").
- **Compatibility:** activities with `date: null` (ideas) are never shown, edited or removed here, and are kept on every write. An undated trip shows the TP-12 panel with no add controls.

**Non-goals:** search, filters, configurable sort (TP-14); costs (TP-19); location (TP-20); Ideas, moving to/from ideas (TP-21); links (TP-22); stays and the shared booking-code component for stays (TP-23); the floating "Añadir a hoy" button and tabs (TP-24, D-46); note field; drag and drop; changing an activity's day; undo.

**Anti-goals:** an activity added to the wrong day or out of default order; an edit that drops cost, location, links or note; an "Alojamiento" category; a write without `expectedUpdatedAt`; a success message before the write resolves; losing the typed draft on a failed write; focus lost to `body` after add, save, cancel, delete or closing the dialog; deleting more than the chosen activity; a second write fired by double Enter; copy outside `strings.ts`.

## Approaches

| Area | Considered | Outcome |
| --- | --- | --- |
| Quick-add visibility | On demand per day, one open at a time / always visible in every day | On demand, chosen by the owner: matches the canvas and keeps 366-day routes light |
| Edit | Form with "Guardar cambios" / autosave per field (canvas) | Form, chosen by the owner: one validated, version-guarded write; an invalid name never reaches storage |
| Delete | Confirmation dialog / dialog plus "Deshacer" | Dialog only, chosen by the owner |
| State after a write | **A.** Pure use cases in `domain` plus a hook that writes and keeps the current trip / **B.** optimistic update with rollback / **C.** reload from the repository after each write | **A**, Claude's call: same pattern as `planTripEdit`; B confuses on conflicts, C flashes "Cargando…" and loses quick-add focus |

## Design

### Domain: `src/domain/activityEdit.ts` (exported from `index.ts`)

Pure, deterministic with `CreateDeps`; each returns a new trip parsed with `tripSchema` (throws on a broken invariant, which is a programming error).

- `ActivityDetails = { title: string; time?: LocalTime; category?: ActivityCategory; bookingCode?: string }`
- `addActivity(trip, date: IsoDate, details: Pick<ActivityDetails, 'title' | 'time'>, deps?) → Trip`: appends `createActivity({ title, date, time })`, sets `updatedAt = now`.
- `updateActivity(trip, id, details: ActivityDetails, deps?) → Trip`: replaces `title`, and sets or removes `time`, `category`, `bookingCode` (absent keys are removed, never `undefined`); every other field kept; `updatedAt = now`. Unknown id throws.
- `removeActivity(trip, id, deps?) → Trip`: filters the activity out; `updatedAt = now`. Unknown id throws.
- `deps.now` is used for both `createdAt` and `updatedAt` so tests stay deterministic.

### Form rules: `src/features/trips/activityForm.ts`

- `ActivityFormValues = { title: string; time: string; category: '' | ActivityCategory; bookingCode: string }`
- `validateActivityForm(values, { timeIncomplete?: boolean }) → { ok: true; details: ActivityDetails } | { ok: false; errors: { title?: 'titleRequired'; time?: 'timeInvalid' } }` with Zod, mirroring `validateTripForm`.
- `useActivityForm(initial, lockedRef)`: values, visible errors (blur and submit), refs to the name and time inputs, `validateForSubmit()` (reads `badInput`, shows errors with `flushSync`, focuses the first), `reset()`.

### Writes: `src/features/trips/useTripWrites.ts`

`useTripWrites(initial: Trip)` → `{ trip, write(next): Promise<WriteResult> }`, where `WriteResult = { ok: true } | { ok: false; failure: { kind: 'stale' | 'gone' | 'busy' } | { kind: 'other'; error: unknown } }`. `write` calls `saveTrip(next, { expectedUpdatedAt: trip.updatedAt })` with the trip current at call time, then `setTrip(next)` on success. It also exposes `pending: boolean` (page-level lock, see Scope). A ref guards against a second write while one is pending (resolves as `{ ok: false, failure: { kind: 'busy' } }`, which callers ignore). `TripItinerary` is keyed on the reload counter so `useTripWrites` restarts from the reloaded trip after "Recargar el viaje".

### Screen: `src/features/trips`

- `LoadedTrip` gains a reload counter in its load key (as `EditTripPage`), passed down as `onReload`.
- `TripItinerary` owns `useTripWrites(trip)`, the single open panel (`{ kind: 'add'; date } | { kind: 'edit'; id } | null`), one polite status region (`role="status"`, always rendered, visually hidden; focus already shows where the change happened), and passes the current trip and callbacks to each day. The TP-12 opening effect keeps its keys (`location.key`, `trip.id`), so writes never re-scroll or move focus.
- `TripDaySection` renders stops, the add button or the empty box with "Añadir la primera actividad", and `QuickAddForm` when its day is the open add panel.
- `QuickAddForm` (new file): the form above; on submit validates, builds `addActivity`, awaits `write`; on success resets values, focuses "Nombre", announces.
- `ActivityStop` (new file, replaces the read-only `Stop`): collapsed `<article>` with an `h3` holding the toggle button (time or "Sin hora", title, category label) with `aria-expanded` and `aria-controls`; expanded, the edit form, the booking-code row with "Copiar código", and "Borrar actividad…".
- `DeleteActivityDialog` (new file): native dialog following `DeleteTripDialog` (initial focus, busy guard on Escape and close, failure and conflict messages).
- Focus targets after reorder: the stop button is found by activity id (`data-activity-id` or a ref map) after the commit.

Layout and tokens: only `@theme` tokens and `ui.*`. Inputs reuse the trip form classes (44 px, 2 px `grava` border, 3 px `alerta` when invalid). Quick-add panel: `bg-papel`, rounded, 2 px `abismo` ring as in the canvas; name and time on one row from 390 px (time column fixed). "Añadir" uses the primary style at 44 px (secondary in-day action, not the screen's 52 px primary); "Cerrar" the secondary style. Edit actions: "Guardar cambios" primary, "Cancelar" secondary, "Borrar actividad…" secondary with a `grava` border, wrapped on mobile.

### Strings (`strings.activity`, plus reuse of `strings.categories`)

`add: 'Añadir actividad'`, `addFirst: 'Añadir la primera actividad'`, `addTitle(n) → 'Nueva actividad en el día N'`, `nameLabel: 'Nombre'`, `namePlaceholder: 'Ej.: Castillo de San Jorge'`, `timeLabel: 'Hora'`, `optional: '(opcional)'`, `timeHelp: 'Sin hora va al final del día.'`, `submitAdd: 'Añadir'`, `adding: 'Añadiendo…'`, `close: 'Cerrar'`, `added(n) → 'Actividad añadida al día N'`, `categoryLabel: 'Categoría'`, `noCategory: 'Sin categoría'`, `bookingCodeLabel: 'Código de reserva'`, `save: 'Guardar cambios'`, `saving: 'Guardando…'`, `cancel: 'Cancelar'`, `saved: 'Cambios guardados'`, `copy: 'Copiar código'`, `copied: 'Código copiado'`, `copyFailed(code)`, `deleteOpen: 'Borrar actividad…'`, `deleteTitle(title)`, `deleteBody(n)`, `deleteConfirm: 'Borrar actividad'`, `deleting: 'Borrando…'`, `deleted: 'Actividad borrada'`, `errors.titleRequired`, `errors.timeInvalid`, conflict and failure copy as listed in Scope. The TP-12 `emptyDayHint` is removed.

## Tests (TDD, by role and visible text)

- Domain (`activityEdit.test.ts`): add appends on the given day with time and bumps `updatedAt`; add to a date outside the trip throws; update replaces title/time/category/booking code, removes cleared optional keys, keeps cost, location, links, note, date and createdAt; remove drops only that id (activities on other days and ideas kept); unknown id throws.
- Form rules (`activityForm.test.ts`): empty and whitespace name; incomplete time; trimmed booking code; empty fields become absent.
- Screen (`TripPage.test.tsx` or a new `ActivityManagement.test.tsx`, same harness as TP-12):
  - quick-add with Enter: activity appears in Día 2 in default order (timed before untimed), fields cleared, focus on "Nombre", status "Actividad añadida al día 2"; stored trip contains it (read via the repository) and a fresh render (simulated reload) still shows it.
  - empty name: error text, `aria-invalid`, focus on "Nombre", nothing written.
  - only one panel open; "Cerrar" returns focus to the opener.
  - edit: expand (`aria-expanded`), change name, time, category, booking code; "Guardar cambios" shows new data in the new order, focus on the card button, status "Cambios guardados"; cost, note and links of the fixture activity survive; same validation errors as add; Escape and "Cancelar" discard.
  - copy: "Copiar código" calls a stubbed `navigator.clipboard.writeText('AB12')` and announces "Código copiado"; a rejecting stub announces the fallback with the code; no button when there is no code.
  - delete: dialog with focus on "Cancelar"; Escape/"Cancelar" keeps the activity and returns focus to "Borrar actividad…"; confirming removes only that activity (others on the same and other days and the idea kept), focus on the day heading, status "Actividad borrada".
  - conflicts and failures: a repository whose stored trip changed (`stale`), was deleted (`gone`) or whose write fails with `quota` shows the matching alert in the open form or dialog and keeps the draft; "Recargar el viaje" shows the stored version.
  - double submit: two Enter presses write once.
  - undated trip: no add controls; ideas untouched by writes.
- Manual: preview at 390 and 1280 px; keyboard only (open quick-add, add two, close, expand, edit, Escape, delete dialog focus trap and return); reload persists; reduced motion.

## Deviations from the approved design (proposed, owner-visible)

- Edit uses an explicit "Guardar cambios" instead of the canvas autosave and "Hecho" (owner decision).
- Time is a text field (hh:mm) instead of the native time control, so an incomplete time is rejected instead of saved as empty (owner decision after the Codex review).
- The canvas category "Otra" is not offered: the model has three categories and none means "other".
- The canvas quick-add has no visible "Hora" label (`aria-label` only); here the label is visible above the time field ("Hora (opcional)") so the field is named for everyone.

## Left to the builder

- Exact component split inside `src/features/trips` and whether the field styles are extracted from `TripFormFields` into a shared helper.
- How focus targets are tracked (refs by id or a data attribute query).
- Exact copy of help lines not listed above, added to `strings.ts`.

## Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** add, edit, copy the booking code of and delete activities on each day of `/trips/:tripId`, as designed above.

**Architecture:** pure use cases in `src/domain/activityEdit.ts`; shared form rules in `src/features/trips/activityForm.ts` + `useActivityForm.ts`; one write hook `useTripWrites.ts` that keeps the current trip and the page lock; UI split into `QuickAddForm`, `ActivityStop`, `DeleteActivityDialog`, wired through `TripItinerary` and `TripDaySection`.

**Tech stack:** React 19, React Router 8 declarative, Tailwind 4 tokens, Zod, Vitest + Testing Library + user-event.

**Spec:** this document, sections above.

### Global constraints

- Copy only in `src/shared/strings.ts` (`strings.activity`), Spanish, exactly as listed under Strings and Scope.
- Only `@theme` tokens and `ui.*` classes; touch targets `min-h-11`; no arbitrary values.
- `domain` imports nothing from the app; screens reach data only through `useTripRepository()`; every write passes `{ expectedUpdatedAt: <current trip>.updatedAt }`.
- Optional fields are absent, never `undefined` or `''` (`exactOptionalPropertyTypes`).
- Tests query by role and visible text. Narrow runs: `npx vitest run <file>`; before review: `npm run check`.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

### Review focus

1. **Double Enter in quick-add** writes once and adds one activity. Test in Task 3.
2. **Edit that changes the time** moves the card in the default order and focus still lands on its button. Test in Task 4.
3. **Fixture activity with cost, location, links and note** keeps them after an edit. Test in Task 1 (domain) and Task 4 (screen, stored trip).
4. **A second write after a first** carries the new `updatedAt` (no false `stale`). Test in Task 3: add two activities in a row, both stored.
5. **Ideas (`date: null`)** survive add, edit and delete. Tests in Task 1.

### Task 1: Domain use cases (`tp-builder`)

**Files:** create `src/domain/activityEdit.ts`, `src/domain/activityEdit.test.ts`; modify `src/domain/index.ts`.

**Interfaces — produces:**
- `type ActivityDetails = { title: string; time?: LocalTime; category?: ActivityCategory; bookingCode?: string }`
- `addActivity(trip: Trip, date: IsoDate, details: Pick<ActivityDetails, 'title' | 'time'>, deps?: CreateDeps): Trip`
- `updateActivity(trip: Trip, id: Id, details: ActivityDetails, deps?: CreateDeps): Trip`
- `removeActivity(trip: Trip, id: Id, deps?: CreateDeps): Trip`

- [ ] **Step 1: Failing tests** with `lisbonTrip()` and `testDeps('2026-04-01T08:00:00.000Z')`:
  - `addActivity(trip, '2026-03-13', { title: 'Belém', time: '10:00' }, deps)`: one more activity, on `2026-03-13`, `time: '10:00'`, `links: []`, `updatedAt === createdAt` of the new activity and `> trip.updatedAt`; input trip unchanged.
  - `addActivity(trip, '2026-03-20', { title: 'X' })` throws (outside the trip).
  - `updateActivity` on "Cena de despedida" with `{ title: 'Cena', time: '20:30' }`: title and time replaced; `category` and `bookingCode` keys absent (`'category' in result === false`); `cost: 4500`, `location`, `links`, `note`, `date`, `createdAt` equal to before; `updatedAt` bumped.
  - `updateActivity` on "Tranvía 28" with `{ title: 'Tranvía 28', category: 'transport', bookingCode: 'TR-9' }` sets both.
  - `removeActivity` of "Castillo de San Jorge": "Tranvía 28" (same day), "Oceanário", "Cena de despedida" and the idea "Sintra" remain; `updatedAt` bumped.
  - unknown id in `updateActivity` and `removeActivity` throws.
- [ ] **Step 2:** `npx vitest run src/domain/activityEdit.test.ts` → FAIL (missing module).
- [ ] **Step 3: Implement.** Each function builds the next trip with spreads, sets `updatedAt: now().toISOString()` and returns `tripSchema.parse(next)`. `addActivity` uses `createActivity` with the same `deps` (one `now` call shared for `createdAt` and `updatedAt`: read `now()` once and pass `{ ...deps, now: () => stamp }`). `updateActivity` removes `time`, `category`, `bookingCode` from the existing activity before spreading `details`.
- [ ] **Step 4:** run again → PASS; `npx vitest run src/domain` all PASS.
- [ ] **Step 5: Commit** `feat: add, update and remove activities in the domain (TP-13)`.

### Task 2: Strings and activity form rules (`tp-builder`)

**Files:** modify `src/shared/strings.ts`, `src/shared/ui.ts`; create `src/features/trips/activityForm.ts`, `src/features/trips/activityForm.test.ts`, `src/features/trips/useActivityForm.ts`.

**Interfaces — consumes:** `ActivityDetails`, `ACTIVITY_CATEGORIES`, `isLocalTime` (Task 1, domain). **Produces:**
- `strings.activity` with every key listed under Strings, plus `errors: { titleRequired: 'Escribe un nombre para la actividad.', timeInvalid: 'Esta hora no es válida. Corrígela o bórrala.' }`, `staleTitle: 'Este viaje ha cambiado en otra pestaña'`, `staleBody: 'No hemos guardado el cambio para no pisar los de la otra pestaña. Recarga el viaje para ver la versión actual.'`, `reload: 'Recargar el viaje'`, `goneTitle: 'Este viaje ya no existe'`, `goneBody: 'Se ha borrado en otra pestaña.'`, `goToTrips: 'Ir a Mis viajes'`, `saveErrorTitle: 'No se ha podido guardar'`, `saveErrorKept: 'Tus datos siguen en el formulario.'`, `saveErrorBody: 'Tus datos siguen en el formulario. Comprueba que el navegador permite guardar datos y vuelve a intentarlo.'`, `deleteErrorTitle: 'No se ha podido borrar la actividad'`, `deleteErrorKept: 'La actividad sigue guardada.'`, `deleteErrorBody: 'La actividad sigue guardada. Comprueba que el navegador permite guardar datos y vuelve a intentarlo.'`; `copyFailed: (code) => \`No se ha podido copiar. El código es ${code}.\``, `deleteTitle: (title) => \`¿Borrar «${title}»?\``, `deleteBody: (n) => \`Se borrará de Día ${n}. No se puede deshacer.\``, `addTitle: (n) => \`Nueva actividad en el día ${n}\``, `added: (n) => \`Actividad añadida al día ${n}\``. Keep `strings.trip.emptyDayHint` for now (Task 3 removes it).
- `ui.field`: `'block min-h-11 w-full min-w-0 rounded-xl border-2 border-grava bg-papel px-3 text-body placeholder:text-pizarra aria-invalid:border-3 aria-invalid:border-alerta'`.
- `type ActivityFormValues = { title: string; time: string; category: '' | ActivityCategory; bookingCode: string }`, `type ActivityField = 'title' | 'time'`, `type ActivityFormErrors = Partial<Record<ActivityField, 'titleRequired' | 'timeInvalid'>>`
- `validateActivityForm(values: ActivityFormValues, incomplete?: { time?: boolean }): { ok: true; details: ActivityDetails } | { ok: false; errors: ActivityFormErrors }`
- `emptyActivityValues: ActivityFormValues`; `activityValues(activity: Activity): ActivityFormValues`
- `useActivityForm(initial: ActivityFormValues, lockedRef: RefObject<boolean>)` → `{ values, errors, refs: { title, time }, change(field: keyof ActivityFormValues), blur(field: ActivityField), validateForSubmit(): ReturnType<typeof validateActivityForm>, reset(): void }` — same rules as `useTripForm` (errors shown after blur or submit; submit reads `time.validity.badInput`, shows all with `flushSync`, focuses the first error; edits ignored while locked; `reset` restores `initial` and hides errors).

- [ ] **Step 1: Failing tests** (`activityForm.test.ts`): `''` and `'   '` title → `errors.title === 'titleRequired'`; `incomplete.time: true` → `errors.time === 'timeInvalid'`; `{ title: ' Belém ', time: '', category: '', bookingCode: '  ' }` → `details` deep-equals `{ title: 'Belém' }`; full values → `{ title, time: '09:30', category: 'food', bookingCode: 'AB12' }`; `time: '25:00'` → `timeInvalid`; `activityValues` of an activity without optional fields → `{ title, time: '', category: '', bookingCode: '' }`.
- [ ] **Step 2:** `npx vitest run src/features/trips/activityForm.test.ts` → FAIL.
- [ ] **Step 3: Implement** strings, `ui.field`, `activityForm.ts` (Zod, mirroring `validateTripForm`) and `useActivityForm.ts` (mirroring `useTripForm`).
- [ ] **Step 4:** run again → PASS; `npx vitest run src/shared` PASS.
- [ ] **Step 5: Commit** `feat: activity form rules and copy (TP-13)`.

### Task 3: Writes and quick-add (`tp-ui`)

**Files:** create `src/features/trips/useTripWrites.ts`, `src/features/trips/QuickAddForm.tsx`, `src/features/trips/ActivityManagement.test.tsx`; modify `src/features/trips/TripPage.tsx`, `TripItinerary.tsx`, `TripDaySection.tsx`, `TripPage.test.tsx` (empty-day hint now a button), `src/shared/strings.ts` (remove `emptyDayHint` only).

**Interfaces — consumes:** Tasks 1–2. **Produces:**
- `useTripWrites(initial: Trip): { trip: Trip; pending: boolean; write(next: Trip): Promise<WriteResult> }` with `WriteResult` as in Design.
- `type OpenPanel = { kind: 'add'; date: IsoDate } | { kind: 'edit'; id: Id } | null` (exported from `TripItinerary.tsx`).
- `TripItinerary({ trip, onReload }: { trip: Trip; onReload: () => void })`; `LoadedTrip` keys it with the reload counter.
- `TripDaySection` props add `openPanel`, `pending`, `onOpen(panel: OpenPanel, opener: HTMLElement)`, `onClose()`, `write`, `announce(text: string)`, `onReload`.
- A `WriteFailureMessage({ failure, onReload, titles })` component in `useTripWrites.ts` or its own file, rendering the stale / gone / other `ErrorMessage` from Scope (Task 4 reuses it).

- [ ] **Step 1: Failing tests** in `ActivityManagement.test.tsx`, harness copied from `TripPage.test.tsx` (`repositoryWith`, `renderAt`, fake `Date` at 1 June 2026, `scrollIntoView` stub), trip = `lisbonTrip()`:
  - `adds an activity with Enter and keeps the field ready`: in region "Día 2", click "Añadir la primera actividad"; type "Belém" in "Nombre", "10:00" in "Hora (opcional)", press Enter → region "Día 2" shows "Belém" and "10:00"; "Nombre" has value `''` and focus; a `status` has text "Actividad añadida al día 2"; `repository.getTrip(id)` contains an activity titled "Belém" on `2026-03-13`.
  - `keeps the default order`: in "Día 1" add untimed "Fado", then "Desayuno" at "08:00" → the `h3` order in Día 1 is "Desayuno", "Castillo de San Jorge", "Tranvía 28", "Fado".
  - `persists across a reload`: add "Belém", `unmount()`, render again at the same path with the same repository → "Belém" visible.
  - `writes once on a double Enter`: type "Belém", press Enter twice quickly → stored trip has exactly one "Belém".
  - `two adds in a row are both stored` (no false conflict).
  - `requires a name`: Enter with empty "Nombre" → text "Escribe un nombre para la actividad.", "Nombre" `aria-invalid="true"` and focused, stored trip unchanged.
  - `opens one panel at a time and returns focus on close`: open Día 1 add, then Día 2 add → only one textbox named "Nombre"; click "Cerrar" → focus on Día 2's "Añadir la primera actividad" button.
  - `shows a conflict and keeps the draft`: after render, save a changed copy of the trip directly through the repository; add "Belém" → alert "Este viaje ha cambiado en otra pestaña", "Nombre" still "Belém"; click "Recargar el viaje" → the externally changed data is shown.
  - `explains a deleted trip`: delete the trip through the repository, add → alert "Este viaje ya no existe" and link "Ir a Mis viajes".
  - `explains a full storage`: repository wrapper whose `saveTrip` rejects with `new RepositoryError('write-failed', 'full', { reason: 'quota' })` → alert "No se ha podido guardar" containing "El almacenamiento de este navegador está lleno".
  - `offers no add on an undated trip`: no button named /añadir/i at all; existing TP-12 undated test still green.
  - In `TripPage.test.tsx`, replace the `emptyDayHint` assertion and the "no button named /añadir/i" assertion with: empty day shows "Aún no hay actividades este día." and button "Añadir la primera actividad"; busy day shows button "Añadir actividad".
- [ ] **Step 2:** `npx vitest run src/features/trips/ActivityManagement.test.tsx src/features/trips/TripPage.test.tsx` → FAIL.
- [ ] **Step 3: Implement** per Design (load `travel-planner-design` first; canvas `Movil` quick-add panel). `QuickAddForm` is a `<form noValidate>` with `aria-labelledby` its visible title; name and time side by side with `flex` (name `flex-1`, time a fixed width from the spacing scale; no arbitrary values); help line `timeHelp` linked with `aria-describedby`; the submit button shows `adding` while pending; a visually hidden `role="status"` mirrors the pending label. The itinerary's polite status is a single `sr-only` `role="status"` element; `announce` clears then sets the text so repeated messages are re-read. Focus return on close uses the opener element stored by `onOpen`.
- [ ] **Step 4:** run again → PASS; `npx vitest run src/features/trips src/app` all PASS.
- [ ] **Step 5: Commit** `feat: quick-add activities to a day (TP-13)`.

### Task 4: Edit, copy and delete (`tp-ui`)

**Files:** create `src/features/trips/ActivityStop.tsx`, `src/features/trips/DeleteActivityDialog.tsx`; modify `TripDaySection.tsx` (use `ActivityStop`, drop the read-only `Stop`), `ActivityManagement.test.tsx`.

**Interfaces — consumes:** Tasks 1–3 (`updateActivity`, `removeActivity`, `useActivityForm`, `activityValues`, `OpenPanel`, `write`, `announce`, `WriteFailureMessage`). **Produces:** `ActivityStop({ trip, activity, day, expanded, pending, onToggle, onClose, write, announce, onReload, focusDayHeading })`, `DeleteActivityDialog({ activity, day, pending, onConfirm(): Promise<WriteResult>, onClosed })`.

- [ ] **Step 1: Failing tests** (append to `ActivityManagement.test.tsx`):
  - `edits an activity in place`: button "Castillo de San Jorge" (`aria-expanded="false"`) → click → `aria-expanded="true"`, form with "Nombre" = "Castillo de San Jorge", "Hora (opcional)" = "09:00"; change name to "Castelo", time to "18:00", category "Visita", booking code "CS-1"; click "Guardar cambios" → Día 1 `h3` order "Castelo" (18:00), then "Tranvía 28" (untimed); focus on the button named /Castelo/; status "Cambios guardados"; stored activity has those four values.
  - `keeps fields the form does not show`: edit "Cena de despedida" name only → stored activity still has `cost: 4500`, `note`, `location`, one link.
  - `uses the same rules as quick-add`: clear "Nombre", "Guardar cambios" → "Escribe un nombre para la actividad.", focus on "Nombre", stored unchanged.
  - `discards with Escape and Cancelar`: change name, press Escape → collapsed, old name shown, focus on its button; same with "Cancelar".
  - `copies the booking code`: stub `navigator.clipboard.writeText` with `vi.fn().mockResolvedValue(undefined)`; expand "Cena de despedida", click "Copiar código" → called with `'AB12'`; status "Código copiado". With a rejecting stub → status "No se ha podido copiar. El código es AB12.". Expanded "Tranvía 28" has no "Copiar código".
  - `asks before deleting and cancelling keeps it`: expand "Tranvía 28", click "Borrar actividad…" → `dialog` named "¿Borrar «Tranvía 28»?", focus on "Cancelar"; press Escape → dialog gone, "Tranvía 28" still listed and stored, focus on "Borrar actividad…".
  - `deletes only the chosen activity`: confirm "Borrar actividad" → "Tranvía 28" gone; "Castillo de San Jorge", "Oceanário", "Cena de despedida" shown; stored trip still has "Sintra" (idea); focus on heading "Día 1 …"; status "Actividad borrada".
  - `shows a delete failure inside the dialog`: rejecting `saveTrip` (`quota`) → alert "No se ha podido borrar la actividad" inside the dialog; activity still listed.
  - `locks the page while a write is pending`: `saveTrip` returns a promise resolved manually; during it, clicking another stop's button does not expand it and "Guardar cambios" reads "Guardando…".
- [ ] **Step 2:** `npx vitest run src/features/trips/ActivityManagement.test.tsx` → FAIL.
- [ ] **Step 3: Implement.** `ActivityStop`: `<article>` with `<h3>` wrapping a full-width toggle button (time or "Sin hora", title, category label; chevron `aria-hidden`), `aria-controls` to the panel id; panel is a `<form noValidate>` with the four fields, booking-code row with "Copiar código" when the saved activity has a code, actions; Escape handled on the form's `onKeyDown`. After a save, focus the toggle by activity id once the new order commits (`useLayoutEffect` on a pending-focus ref, or a ref map in `TripItinerary`). `DeleteActivityDialog` follows `DeleteTripDialog` (layout-effect `showModal`, focus "Cancelar", busy guards on cancel/close), same dialog classes.
- [ ] **Step 4:** run again → PASS; `npx vitest run src/features/trips src/app` all PASS.
- [ ] **Step 5: Commit** `feat: edit, copy and delete activities (TP-13)`.

### Task 5: Verification, docs and evidence (main session)

- [ ] Preview `dev` at 390 and 1280 px: quick-add, edit, copy, delete dialog, conflict (second tab), reload; keyboard only; reduced motion. Screenshots as evidence.
- [ ] `docs/architecture.md`: Trip route states gain activity add, edit, delete, conflicts; `src/features/trips` row lists the new components; `docs/domain-model.md` mentions `activityEdit.ts` next to `planTripEdit`.
- [ ] Independent review (`tp-reviewer`), Codex second opinion, fixes under `receiving-code-review`.
- [ ] `npm run check` green; evidence in vault note TP-13; decisions in `Wiki/Decisiones y pendientes.md` (quick-add on demand, edit with explicit save, delete without undo, draft discarded on switch, page lock while writing).
- [ ] Commit `docs: TP-13 status and evidence` locally; ask before pushing or opening the PR.
