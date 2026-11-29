# Trip checklist (TP-26) Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development and follow the project agent routing. Steps use checkboxes for tracking. This plan is a draft for owner review.

**Goal:** Add an accessible checklist to each trip, including undated and offline trips.

**Architecture:** Extend the validated `Trip` and shared stored envelope. Render the checklist in the existing Info area and use the itinerary's guarded write callback. Existing storage and import/export entry points handle the checklist.

**Tech stack:** React 19, strict TypeScript, Zod, Tailwind CSS 4, Vitest, Testing Library and Playwright.

**Spec:** [Trip checklist](../../tp-26-trip-checklist.md).

## Global constraints

- Work on `feat/tp-26-trip-checklist` from the current `main` when execution starts. No new dependencies, routes or repository methods.
- Code and repository docs are in English. Spanish interface copy goes in `src/shared/strings.ts`. Use `src/index.css` tokens and `src/shared/ui.ts` controls.
- Use native form and checkbox controls, visible focus, error and status announcements, and 44 px touch targets. Use role and accessible name queries in tests.
- For each behavior change, run its narrow tests red first. Capture verification locally and report CI and physical iPhone evidence separately.

## Review focus

- An MVP backup with an invalid second trip identifies that trip after version-aware validation.
- Renaming or dating a trip keeps tasks and their completed state.
- A blocked or stale write shows the saved checkbox state. A failed add retains its draft.
- Rapid submits and toggles produce one write at a time and retain keyboard focus.
- Long text wraps on a narrow phone and a task can be changed after an offline reload.

### Task 1 — Domain and versioned storage (tp-builder)

**Owns:** `src/domain/schema.ts`, `src/domain/index.ts`, `src/domain/trip.ts`, `src/domain/tripEdit.ts`, `src/domain/tripEdit.test.ts`, new `src/domain/tripChecklist.ts` and `src/domain/tripChecklist.test.ts`, `src/test/fixtures.ts`, `src/persistence/storedData.ts`, `src/persistence/storedData.test.ts`, `src/persistence/backupFile.ts`, `src/persistence/backupFile.test.ts`, `src/persistence/keyValueTripRepository.test.ts`, `src/app/persistence.test.tsx`, `src/features/trips/EditTripPage.test.tsx`, and `docs/domain-model.md`.

**Produces:** `ChecklistItem` inferred from the checklist item schema, `Trip.checklist: ChecklistItem[]`, `addChecklistItem(trip: Trip, text: string, deps?: CreateDeps): Trip` and `setChecklistItemCompleted(trip: Trip, id: Id, completed: boolean, deps?: CreateDeps): Trip`. The public `TripRepository`, `parseBackup` and `serializeBackup` interfaces stay compatible.

- [ ] Write domain tests. A fresh trip has `[]`. Adding `"  Reservar entradas  "` appends `"Reservar entradas"` with `completed: false`, an ID, and a later trip version even if the supplied clock has not moved. Set the second task to `true` and back to `false`; assert the same IDs, order and other trip fields. Reject empty text, duplicate task IDs and non-boolean states. Exercise `planTripEdit` with existing checked and unchecked tasks when adding and removing dates. Assert that `tripContentCounts(trip).checklist` counts both states.
- [ ] Write persistence tests. Read a genuine v1 payload without `checklist`, assert the original bytes remain before any write, then save and assert a v2 envelope. Parse a valid v1 backup and a v1 backup with valid `Lisboa` before invalid `Oporto`; report `Oporto`. Round-trip a checked and an unchecked task in v2. Reject a v2 payload with an absent checklist and keep the newer-version guard.
- [ ] Run `npx vitest run src/domain/tripChecklist.test.ts src/domain/tripEdit.test.ts src/persistence/storedData.test.ts src/persistence/backupFile.test.ts src/persistence/keyValueTripRepository.test.ts`. Record the failing expectations or missing interfaces before editing the implementation.
- [ ] Add the required schema and domain helpers. Reuse shared UUID, trimmed text and `stampNow` rules. Preserve `checklist` in `planTripEdit`, which explicitly rebuilds the trip, and count the tasks in `tripContentCounts`. Add the empty collection to `createTrip` and explicit current-model fixtures. Use a v1 migration that initializes `checklist` for trip objects and leaves malformed members for validation. Make backup error diagnostics validate each candidate using its source version before looking for duplicate trip IDs.
- [ ] Update current-format fixture envelopes to the version constant and future-format cases to a version above it. Keep deliberate v1 fixtures in parser and backup tests. Document v2 and the v1 migration in `docs/domain-model.md`, including the wording about a future activity ordering migration. Rerun the narrow command plus `npx vitest run src/app/persistence.test.tsx src/features/trips/EditTripPage.test.tsx`. Commit as `feat: store trip checklist items (TP-26)` when green.

### Task 2 — Checklist in trip detail (tp-ui, after Task 1)

**Owns:** new `src/features/trips/TripChecklist.tsx` and `src/features/trips/TripChecklist.test.tsx`, `src/features/trips/TripItinerary.tsx`, `src/features/trips/DeleteTripDialog.test.tsx`, `src/shared/format.ts`, `src/shared/format.test.ts`, `src/shared/strings.ts` and `docs/architecture.md`.

**Consumes:** Task 1's domain exports and `Trip.checklist`. `TripChecklist` takes `trip: Trip`, `pending: boolean`, `write: (next: Trip) => Promise<WriteResult>`, `announce: (text: string) => void` and `onReload: () => void` from the itinerary.

- [ ] Write a real-route Testing Library test using `renderAt` and `repositoryWith`. In an undated trip add `Reservar entradas` by pressing Enter in the `Nueva tarea` field. Assert the checkbox appears unchecked, the input clears and remains focused, and the live region says `Tarea añadida.` Add a second item, then use Space on the first checkbox and assert it is checked with struck-through text and remains focused and first in the list. Remount against the same store, assert it remains checked, then uncheck it and assert the line-through goes away.
- [ ] Add tests for blank input, pending double-submit and a pending toggle. Reject add and toggle saves and assert the draft and persisted state remain, an alert is visible, and a subsequent retry can succeed. Return a stale result, assert `Recargar el viaje` is available, and reload to see the stored version.
- [ ] Add a delete-dialog test for a trip whose only content is one task. Assert that the dialog's accessible description is `Se borrará 1 tarea.` Run `npx vitest run src/features/trips/TripChecklist.test.tsx src/features/trips/DeleteTripDialog.test.tsx` and observe the new assertions fail.
- [ ] Render `TripChecklist` after `TripInfo`, inside the same responsive Info wrapper. Use the existing `writeChange` callback, `FieldError` and `WriteFailureMessage` with task-specific copy. Use controlled checkbox state from `trip`, keep stable keys and preserve focus during writes. Provide the `Tareas` heading, `Nueva tarea` label and `Añadir tarea` button. Extend `formatDeleteSummary` and its fixtures with the task count. Document placement and save behavior in `docs/architecture.md`.
- [ ] Rerun `npx vitest run src/features/trips/TripChecklist.test.tsx src/features/trips/TripInfo.test.tsx src/features/trips/TripPage.test.tsx src/features/trips/DeleteTripDialog.test.tsx src/shared/format.test.ts`. Commit as `feat: manage a checklist from trip info (TP-26)` when green.

### Task 3 — Browser acceptance (tp-tester, after Task 2)

**Owns:** `e2e/journeys.spec.ts`, `e2e/offline.spec.ts` and `e2e/a11y.spec.ts`.

- [ ] Extend `planExtras` and `expectExtras` in `e2e/journeys.spec.ts`. Reuse `openSection(page, 'Info')`, create a checked and an unchecked task, and assert both states after reload and in the clean context after JSON import.
- [ ] Extend the existing offline journey. After the deep link opens offline, add a task, check it, reload and assert the checkbox stays checked. Keep the existing check of exactly one online navigation.
- [ ] Add an Info scenario in `e2e/a11y.spec.ts`. Open `Info` on mobile, add a long task, focus its checkbox by keyboard, press Space and assert the checked state and visible focus. Run the existing axe helper for the checklist. At 360 px and 200% text assert no horizontal scrolling. Keep the import dialog's v1 fixture as a compatibility check.
- [ ] Run `npm run test:e2e -- e2e/journeys.spec.ts e2e/offline.spec.ts e2e/a11y.spec.ts`. Commit as `test: cover checklist journeys and mobile accessibility (TP-26)` when green.

## Review and verification

- [ ] Request an independent `tp-reviewer` pass on the acceptance criteria, version migration, backup diagnostics and focus/error behavior. Resolve findings with their narrow tests.
- [ ] Run `npm run check` and `npm run test:e2e` in the feature checkout. Record the results and obtain authorization before pushing or opening a PR.
