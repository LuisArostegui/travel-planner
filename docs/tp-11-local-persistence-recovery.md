# TP-11 Local persistence and data recovery

Status: design agreed with the owner and approved, then implemented on `feat/tp-11-local-persistence-recovery` on 2026-11-24; plan below. Builds on the [domain model](domain-model.md) (persistence contract and stored format), the [architecture](architecture.md), the [user journeys](user-journeys.md), the [design foundations](design-foundations.md) and [TP-10](tp-10-edit-delete-trips.md).

**Goal:** make local persistence trustworthy. Every change survives a reload, every storage problem gets its own understandable message, unreadable data is never overwritten and can be set aside, a failed write never loses the pending change, and writes refuse to overwrite a newer version from another tab atomically.

## Intent

The app keeps its only copy of a person's trips in one browser (vision: "Reliable persistence"). The person must never lose data silently: not by a reload, not by corrupt or newer stored data, not by a full or blocked storage, and not by two tabs writing over each other. When something goes wrong, the screen says what happened in plain words and what the person can do. It is also a learning ticket: untrusted data at the edge, error taxonomies, and atomic compare-and-set over a simple store.

## Starting point (main at `9c326cb`)

- `createKeyValueTripRepository` already tells apart empty (`null` → no trips), `corrupt-data`, `unsupported-version`, `unavailable` (read throws) and `write-failed` (write throws), and never writes over corrupt or newer data. `storedData.test.ts` and `keyValueTripRepository.test.ts` cover each case at adapter level.
- New trip, Edit trip, the delete dialog and undo already show a `role="alert"`, keep the form or the offer and let the person retry. The copy is the same generic text for every cause.
- My trips, Trip and Edit trip show one generic read error (`strings.loadError`) for every code. There is no recovery action.
- Stale tabs (TP-10): Edit and Delete re-read the trip and compare `updatedAt` in the screen before writing. The read and the write are separate operations, so another tab can write in between. Restore checks nothing.
- Async races noted in TP-10: "Borrar viaje…" stays enabled while a save is pending, and a stale restore can clear a newer restore's promise (`restoring.current = null` without checking it is still the same attempt).

## Scope (agreed with the owner)

- Create, edit, delete and undo persist and a reload shows the expected state (integration tests that remount the app over the same store).
- Distinct, accessible states for empty, corrupt, newer version and unavailable storage.
- Corrupt data: explanation plus "Empezar de nuevo…", which sets the damaged text aside in the same browser and starts empty. Nothing is deleted.
- Write failures name the cause (storage full vs. storage blocked vs. unreadable data), keep the pending change and allow retry.
- Atomic version check inside the adapter for save, delete and restore (contract change, owner decision).
- Fix the two async races from TP-10.

**Non-goals:** live sync between tabs (`storage` event), downloading the damaged text or any export (TP-15), the itinerary (TP-12), storage usage meters, IndexedDB.

**Anti-goals:** a blank screen or a crash on bad data; any write over corrupt or newer data; a success message after a failed write; a form emptied by a failed save; deleting the damaged data; Spanish copy outside `strings.ts`; components touching `localStorage`.

## Approaches

| Area | Considered | Outcome |
| --- | --- | --- |
| Corrupt data | **A.** Explain and offer "Empezar de nuevo…", which copies the damaged text to a side key and starts empty. **B.** Explain only; the app stays blocked until a repair or TP-15. **C.** A plus downloading the text now. | **A**, chosen by the owner |
| Stale writes | **A.** Compare-and-set in the adapter: `expectedUpdatedAt` option and a `conflict` error. **B.** Keep the screen-level check from TP-10, lock delete while saving and document the remaining window. | **A**, chosen by the owner |
| Contract shape | **A.** An options argument on `saveTrip` and `deleteTrip`. **B.** Separate `createTrip`/`updateTrip` methods (larger API, duplicated rules). **C.** A generic `transact(fn)` (does not map to HTTP). | **A**, Claude's call: maps to `If-Match`/`If-None-Match` over HTTP and to one transaction in IndexedDB |
| Error display | **A.** One shared `StorageProblem` panel chosen by error code, used by every screen that loads. **B.** Per-screen copies. | **A**, Claude's call |

## Design

### Contract: `src/persistence/TripRepository.ts`

```ts
export interface WriteOptions {
  /**
   * Version guard. A string: the stored trip must have this `updatedAt`.
   * `null`: no trip with this id may exist (create, restore). Absent: no check.
   */
  expectedUpdatedAt?: string | null
}

interface TripRepository {
  listTrips(): Promise<Trip[]>
  getTrip(id: Id): Promise<Trip | undefined>
  saveTrip(trip: Trip, options?: WriteOptions): Promise<void>
  deleteTrip(id: Id, options?: WriteOptions): Promise<void>
  /** Moves unreadable stored data aside and starts empty. See below. */
  setAsideDamagedData(): Promise<{ key: string } | null>
}
```

- New error code `conflict`. `RepositoryError` gains an optional `reason`:
  - `conflict`: `'stale'` (exists with another `updatedAt`), `'gone'` (expected a version, the trip is missing), `'exists'` (expected none, a trip with that id exists).
  - `write-failed`: `'quota'` (the store threw `QuotaExceededError`, legacy code 22 or `NS_ERROR_DOM_QUOTA_REACHED`) or `'blocked'` (any other write error).
- The check, read and write run in one synchronous block over the store, so no other code (another tab's event loop included, as far as `localStorage` allows) can interleave between them. Over IndexedDB this would be one transaction; over HTTP, a conditional request.
- Deleting an unknown id without `expectedUpdatedAt` stays a no-op. With a string it rejects `conflict`/`gone`.
- Read-side errors are unchanged. A write on corrupt or newer data still rejects with `corrupt-data` or `unsupported-version` before any check, and writes nothing.

### Setting damaged data aside

`setAsideDamagedData()`:

1. Reads the raw text. If it is `null`, valid, or from a newer version, does nothing and resolves `null` (newer data is never set aside: the fix is updating the app, and splitting data between versions would be worse).
2. Copies the raw text unchanged to `travel-planner:data:damaged-<ISO timestamp>-<8 hex chars>` (the main key plus the suffix, so tests with another key stay isolated; the random part keeps copies made at the same instant apart, and an existing key is never reused).
3. Writes the marker `<key>:set-aside` with the side key's name. The main key is never deleted or overwritten (no compare-and-delete exists, so any removal could erase another tab's save). Reading treats a main value byte-identical to the marked copy as empty; any other value is parsed normally, and the next save replaces the damaged text. Resolves `{ key }`.
4. If the copy or the marker fails (quota is likely: the copy doubles the space), it rejects `write-failed` with its reason; the main key is untouched and still reads as damaged.

`KeyValueStore` stays `getItem`/`setItem` only. The ESLint storage rule is unchanged: only `src/persistence` touches storage.

### Screens

- **`StorageProblem`** (`src/features/trips/StorageProblem.tsx`): takes the load error and renders an `ErrorMessage` (`role="alert"`, icon, title, text) whose copy depends on the code:
  - `corrupt-data`: what happened, that nothing was changed, and a button "Empezar de nuevo…". It opens a native `<dialog>` like the delete dialog: it explains that the damaged data stays apart in this browser and is not deleted, that the app starts empty, with "Cancelar" (initial focus) and "Empezar de nuevo". On success the person lands on My trips, which reloads, shows the empty state and announces with `role="status"` that the data was set aside. On failure the dialog shows an alert and nothing changes.
  - `unsupported-version`: data saved by a newer version; reload to get the latest version; nothing was changed. No reset.
  - `unavailable`: the browser does not let the app read its data (private mode, blocked site data); nothing was changed. No actions.
  - anything else: the current generic text.
- Used by My trips, Trip and Edit trip in place of the current read errors.
- **Write failures** keep their current placement and behaviour (form or offer kept, retry by repeating the action). A small helper in `persistence`, `describeWriteFailure(error)` → `'full' | 'blocked' | 'unreadable' | 'conflict' | 'other'`, chooses the body text: full storage, blocked storage, unreadable data ("go to My trips to recover it"), or the current generic text.
- **Conflicts** come from the adapter instead of a screen-level re-read:
  - New trip saves with `expectedUpdatedAt: null`.
  - Edit trip saves with `expectedUpdatedAt: trip.updatedAt`; `stale` and `gone` map to the existing alerts and actions.
  - The delete dialog deletes with `expectedUpdatedAt: trip.updatedAt`; undo restores the loaded trip, which is the deleted version because the guard matched.
  - Undo restores with `expectedUpdatedAt: null`. If the conflict is `exists` and the stored trip deep-equals the one being restored, it counts as restored; otherwise it is a failure with the existing alert.
- **Races:** "Borrar viaje…" is disabled while Edit trip is saving (and Save while the delete dialog is busy is already impossible because the dialog is modal). In `recentlyDeleted.tsx` a settled attempt clears `restoring.current` only if it is still the same attempt.

### Strings

New entries in `src/shared/strings.ts` under a `storage` group (problem titles and bodies per code, reset dialog, reset success and failure, write-failure bodies for full, blocked and unreadable). Copy follows the existing tone: what happened, what was kept, what to do. The builder drafts it; the plan lists the exact texts.

## Tests (TDD, by role and visible text)

- Adapter and contract: conflicts (`stale`, `gone`, `exists`, absent option unchanged) for save and delete, `reason` on quota vs. blocked writes, `setAsideDamagedData` on null, valid, corrupt, newer and when the copy fails (main key untouched). The shared contract suite gains the conflict and set-aside cases.
- Six storage states at screen level: empty, valid, corrupt, newer version, blocked read, full storage on write.
- Reload: an `App` rendered over a memory store, unmounted and rendered again over the same store, after create, edit, delete (trip gone after reload) and restore (trip back, identical).
- Races: delete disabled while saving; a stale restore does not clear a newer one.

## Limits (documented, not fixed)

- `localStorage` gives no cross-tab lock. Browsers run each synchronous block of one tab without interleaving other code of that tab, and in practice serialise storage writes per origin, but the spec does not promise a lock across tabs. The guard closes the read-then-write window inside one task. A truly concurrent write in the same instant is not prevented.
- Other tabs are not refreshed live. A stale tab finds out when it writes.
- Undo is still in memory only (TP-10).
- The set-aside copy needs free space equal to the damaged text.
- The reset result travels in history state, so a browser reload or Back to that entry announces it and focuses the heading again (once per navigation, not once per reset).

## Left to the builder

- Exact Spanish copy within the tone above, reviewed in the plan.
- How My trips reloads after a reset (for example a reload key in `useLoad`).
- Test helpers for reload (sharing the existing `memoryStore`).

## Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** every change survives a reload; each storage problem has its own message; unreadable data is never overwritten and can be set aside; a failed write keeps the pending change and names its cause; save, delete and restore refuse to overwrite another tab's version atomically inside the adapter.

**Architecture:** the contract gains `WriteOptions.expectedUpdatedAt`, a `conflict` code, an optional `reason` and `setAsideDamagedData()`. The key-value adapter does check, read and write in one synchronous block. Screens pass the version they loaded instead of re-reading. One pure module (`storageCopy.ts`) picks the copy for a load error or a write failure. One `StorageProblem` panel with a native reset dialog replaces every read error. My trips reloads on every navigation (`location.key`) and announces a reset from history state.

**Tech Stack:** Vite, React 19, strict TypeScript (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`), Tailwind CSS 4 tokens, React Router 8 declarative, Zod, Vitest, Testing Library, user-event.

**Spec:** [docs/tp-11-local-persistence-recovery.md](tp-11-local-persistence-recovery.md) (approved 2026-11-24).

Drafted with `tp-planner` on 2026-11-24. Execution follows `superpowers:subagent-driven-development` with the `tp-*` agents: at most two at once, never on the same files. Commit locally after each task once its **Run** is green, on `feat/tp-11-local-persistence-recovery`. Then `tp-reviewer`, then Task 9, then the Codex second opinion against `main`. Ask before pushing or opening the PR.

### Global constraints

- TDD: write the failing test first and run `npx vitest run <file>`. Red, then green. Every task also runs `npm run typecheck` before committing: Vitest strips types, so a stale fake passes tests and still breaks `tsc -b`.
- Spanish copy only in `src/shared/strings.ts` (Task 2 is its only owner). Test-only harness labels inside test files are fine. No storage copy mentions backups, exports or files (TP-15).
- Only `@theme` tokens and `src/shared/ui.ts` class lists. Reuse `ErrorMessage`, `LoadingMessage` and `AlertIcon` from `src/shared/StatusMessage.tsx` and the delete dialog's `<dialog>` classes; no new visual pattern.
- Boundaries: `src/persistence` imports only `src/domain`; `storageCopy.ts` imports `persistence` and `strings` only; screens reach data only through `useTripRepository()`; the ESLint storage rule is unchanged (only `src/persistence` touches `localStorage`).
- Accessibility (as TP-10): native `<dialog>` with `showModal()` and explicit `cancelRef.current?.focus()` after it; `role="alert"` only for problems and failures, `role="status"` for the reset result and busy text; icons `aria-hidden`; 44 px targets (52 px primary); nothing becomes `disabled`, use `aria-disabled` plus a ref guard; motion only via `motion-safe:`.
- `exactOptionalPropertyTypes`: `RepositoryError.reason` is assigned only when given; never pass `{ expectedUpdatedAt: undefined }`.
- Tests query by role and visible text. Fake timers, if any, fake only `Date` (`vi.useFakeTimers({ toFake: ['Date'] })`, TP-10 review focus 1).
- Fakes typed `TripRepository` are updated by the task that owns their file: `recentlyDeleted.test.tsx:26` (Task 6), `HomePage.test.tsx:155` (Task 4), `EditTripPage.test.tsx:466` (Task 5), `AppRoutes.test.tsx:77` and `:149` (spread, Task 7 checks). Add `setAsideDamagedData: () => Promise.resolve(null)`.

### Review focus

Five failure modes the spec does not pin down, each with a test in its owning task.

1. **Quota detection differs by browser.** Chrome and Safari throw `DOMException` named `QuotaExceededError` (code 22); old Firefox uses `NS_ERROR_DOM_QUOTA_REACHED` (code 1014); some wrappers keep only `code: 22`. Anything else, including a thrown string, is `blocked`. Pinned by "classifies quota errors by name or legacy code, and anything else as blocked" (Task 1).
2. **The guard must sit after validation and inside the same synchronous block.** A `.then` or `await` between read and write reopens the window; a check before `read()` would report `conflict` on corrupt data. Pinned by "a second repository over the same store (another tab) cannot be overwritten by a stale save" and "corrupt or newer data rejects before the version check" (Task 1).
3. **Set-aside order.** Copy first, then the marker; nothing is ever removed or overwritten, so a failed copy or marker leaves the main key byte-identical; the side key derives from the configured key; newer data is never moved. Pinned by "a failed copy keeps the damaged data in place and rejects write-failed with quota" and "never sets aside data from a newer version" (Task 1).
4. **Undo after a conflict.** `exists` can mean "my own restore already landed" (another tab restored it, or a retry after a lost response) or "a different trip now has this id". Only a deep-equal stored trip counts as restored. A stale restore attempt must not clear a newer one's promise. Pinned by "a restore that finds the identical trip already stored counts as restored", "a restore that finds a different trip with that id fails and leaves it untouched" and "a settled stale restore does not clear the newer one in flight" (Task 6).
5. **Reset from My trips is a same-path navigation.** `navigate('/')` from `/` does not remount `HomePage`; without `location.key` in the load key the corrupt panel stays. The dialog unmounts with the panel, so focus would fall to `body`. Pinned by "Empezar de nuevo on My trips sets the data aside, shows the empty state, announces it and focuses Mis viajes" (Task 4).

### Tasks

Order and parallelism:

- **Wave 1:** Task 1 (`tp-builder`) and Task 2 (`tp-builder`).
- **Wave 2:** Task 3 (`tp-ui`) after 1 and 2. Task 8 (`tp-builder`, docs) may run alongside.
- **Wave 3:** Task 4 (`tp-ui`) and Task 5 (`tp-ui`) after 3.
- **Wave 4:** Task 6 (`tp-builder`) after 3 (may start when 4 or 5 finishes, keeping two agents max). Task 7 (`tp-tester`) after 4, 5 and 6.
- Then `tp-reviewer`, then Task 9.

#### Task 1: contract, adapter and write-failure taxonomy (`tp-builder`)

**Owns:** `src/persistence/TripRepository.ts`, `src/persistence/keyValueTripRepository.ts`, `src/persistence/keyValueTripRepository.test.ts`, `src/persistence/tripRepositoryContract.ts`, `src/persistence/browserTripRepository.ts`, `src/persistence/describeWriteFailure.ts` (new), `src/persistence/describeWriteFailure.test.ts` (new), `src/persistence/index.ts`, `src/test/memoryStore.ts`.

**Interfaces produced:**

```ts
// TripRepository.ts
export interface WriteOptions { expectedUpdatedAt?: string | null }
// TripRepository gains: saveTrip(trip, options?: WriteOptions); deleteTrip(id, options?: WriteOptions);
//   setAsideDamagedData(): Promise<{ key: string } | null>
export type RepositoryErrorCode = /* existing */ | 'conflict'
export type ConflictReason = 'stale' | 'gone' | 'exists'
export type WriteFailedReason = 'quota' | 'blocked'
export type RepositoryErrorReason = ConflictReason | WriteFailedReason
export class RepositoryError extends Error {
  readonly reason?: RepositoryErrorReason
  constructor(code, message, options?: { cause?: unknown; reason?: RepositoryErrorReason })
}
// keyValueTripRepository.ts
export interface KeyValueStore { getItem; setItem }
export function damagedDataKey(key: string, at: Date): string // `${key}:damaged-${at.toISOString()}-${8 hex chars}`
// describeWriteFailure.ts
export type WriteFailureKind = 'full' | 'blocked' | 'unreadable' | 'conflict' | 'other'
export function describeWriteFailure(error: unknown): WriteFailureKind
```

**Rules:** `check(data, id, expected)` runs after `read()` and before `write()`, inside the existing single `.then` callback: `undefined` → no check; `null` and the id exists → `conflict`/`exists`; string and missing → `conflict`/`gone`; string and different `updatedAt` → `conflict`/`stale`. `deleteTrip` of a missing id with `null` or no option stays a no-op. `write()` maps `isQuotaError(cause)` (name `QuotaExceededError` or `NS_ERROR_DOM_QUOTA_REACHED`, or `code` 22 or 1014) to reason `quota`, else `blocked`. `setAsideDamagedData`: `getItem` throws → `unavailable`; `parseStoredData(raw)` ok or `unsupported-version` → `null`; else `setItem(damagedDataKey(key, new Date()), raw)` on an unused key (failure → `write-failed` with reason), then `setItem(setAsideMarkerKey(key), copyKey)` (failure → `write-failed`; the copy stays). Nothing is removed or overwritten; `read()` returns an empty collection while the main raw equals the marked copy. `describeWriteFailure`: `write-failed`+`quota` → `full`; `write-failed` otherwise and `unavailable` → `blocked`; `corrupt-data`, `unsupported-version` → `unreadable`; `conflict` → `conflict`; anything else → `other`. Update doc comments ("arrive in TP-11" lines go). `index.ts` adds `export * from './describeWriteFailure'`.

- [ ] **Failing tests first.** `tripRepositoryContract.ts` (shared suite, runs for the key-value adapter):
  - "a save with the stored version replaces the trip" — save lisbon; save `{...lisbon, destination: 'Lisboa centro', updatedAt: '2026-03-02T00:00:00.000Z'}` with `{ expectedUpdatedAt: lisbon.updatedAt }`; `getTrip` equals the new one.
  - "a save against another version rejects conflict stale and writes nothing" — expected `'2000-01-01T00:00:00.000Z'` → `toMatchObject({ code: 'conflict', reason: 'stale' })`; `listTrips` equals `[lisbon]`.
  - "a save expecting a version of a missing trip rejects conflict gone" → `{ code: 'conflict', reason: 'gone' }`; `listTrips` `[]`.
  - "a save expecting no trip rejects conflict exists when the id is taken" → `{ code: 'conflict', reason: 'exists' }`; stored trip unchanged; with `null` on a free id it saves.
  - "a delete with the stored version removes it; with another version rejects stale; with a missing trip rejects gone" — three assertions, store checked after each.
  - "sets damaged data aside and starts empty" — `corruptStorage()`; `setAsideDamagedData()` resolves `{ key: expect.any(String) }`; `listTrips` `[]`; `saveTrip(lisbon)` then works.
  - "setting aside does nothing when the data is readable" — resolves `null` when empty and again after saving lisbon; `listTrips` still `[lisbon]`.
- [ ] `describeWriteFailure.test.ts`: "maps each cause to the copy it needs" — `write-failed`+`quota` → `'full'`; `write-failed`+`blocked` → `'blocked'`; `write-failed` with no reason → `'blocked'`; `unavailable` → `'blocked'`; `corrupt-data` and `unsupported-version` → `'unreadable'`; `conflict`+`stale` → `'conflict'`; `invalid-trip`, `new Error('x')`, `'x'` → `'other'`.
- [ ] `keyValueTripRepository.test.ts` (stores implement only `getItem`/`setItem`):
  - "classifies quota errors by name or legacy code, and anything else as blocked" — `setItem` throwing `new DOMException('x', 'QuotaExceededError')`, `{ name: 'NS_ERROR_DOM_QUOTA_REACHED' }`, `Object.assign(new Error('x'), { code: 22 })` → reason `'quota'`; `new DOMException('x', 'SecurityError')` and `'nope'` → reason `'blocked'`; all `code: 'write-failed'`.
  - "a second repository over the same store (another tab) cannot be overwritten by a stale save" — `tabA`, `tabB` over one `memoryStore`; A saves lisbon; B saves `{...lisbon, name: 'Otra pestaña', updatedAt: '2026-12-01T10:00:00.000Z'}` with A's version; A's save with `lisbon.updatedAt` rejects `stale`; stored JSON has `name: 'Otra pestaña'`.
  - "corrupt or newer data rejects before the version check" — corrupt store + `saveTrip(trip, { expectedUpdatedAt: null })` → `code: 'corrupt-data'` (not `conflict`); `schemaVersion: 2` store + `deleteTrip(id, { expectedUpdatedAt: 'x' })` → `unsupported-version`; raw text unchanged both times.
  - "sets damaged data aside under a key derived from its own key" — `vi.useFakeTimers({ toFake: ['Date'] })`, `vi.setSystemTime(new Date('2026-11-24T10:00:00.000Z'))`; store `{ 'custom:key': '{"schemaVersion":1,"trips":[{' }`; `createKeyValueTripRepository(store, 'custom:key').setAsideDamagedData()` resolves a key matching `/^custom:key:damaged-2026-11-24T10:00:00\.000Z-[0-9a-f]{8}$/`; that entry equals the raw text byte for byte; `custom:key:set-aside` holds that key.
  - "never sets aside data from a newer version" — `'{"schemaVersion":2,"trips":[]}'` → `null`; entries unchanged (size 1).
  - "a failed copy keeps the damaged data in place and rejects write-failed with quota" — `setItem` throws `QuotaExceededError`; rejects `{ code: 'write-failed', reason: 'quota' }`; main key unchanged, no other key written.
  - "set-aside never deletes or overwrites the main key" — main still holds the raw text byte for byte; `listTrips()` resolves `[]`.
  - "a save from another tab after the set-aside is kept and read" — A sets aside, B saves a trip; A's `listTrips()` returns it; the side key still holds the raw text.
  - "the first save after a set-aside replaces the damaged text and keeps the copy".
  - "a failed marker write keeps the copy, rejects write-failed and still shows the data as damaged".
  - "ignores a marker whose side key is missing".
  - "two set-asides at the same instant keep both copies" — fixed Date, two corrupt texts in sequence → two distinct side keys, each with its own text.
  - "an unreadable store cannot be set aside" — `getItem` throws → `{ code: 'unavailable' }`.
- [ ] **Run:** `npx vitest run src/persistence` → FAIL (missing exports, options ignored).
- [ ] Implement as above. **Run:** `npx vitest run src/persistence` → PASS; `npm run typecheck` passes for `src/persistence` (screen-test fakes are fixed by their owners; list any other error in the report).
- [ ] Commit: `feat: version-guarded writes, write-failure reasons and set-aside in the trip repository (TP-11)` + `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

#### Task 2: storage copy (`tp-builder`)

**Owns:** `src/shared/strings.ts`, `src/shared/strings.test.ts`.

Add exactly (keys are the contract for Tasks 3 to 7):

```ts
newTrip.saveErrorKept: 'Tus datos siguen en el formulario.',
editTrip.saveErrorKept: 'Tus cambios siguen en el formulario.',
deleteTrip.errorKept: 'El viaje sigue guardado.',
storage: {
  problems: {
    corruptData: {
      title: 'No podemos leer tus viajes guardados',
      body: 'Los datos guardados en este navegador están dañados y la aplicación no los entiende. No hemos cambiado nada. Puedes apartarlos y empezar de nuevo: no se borran.',
    },
    unsupportedVersion: {
      title: 'Tus viajes son de una versión más nueva',
      body: 'Se guardaron con una versión más reciente de Travel Planner. No hemos cambiado nada. Recarga la página para usar la última versión.',
    },
    unavailable: {
      title: 'El navegador no deja leer tus viajes',
      body: 'Puede pasar en una ventana privada o si los datos de sitios están bloqueados. No hemos cambiado nada. Permite que esta web guarde datos y recarga la página.',
    },
  },
  reset: {
    open: 'Empezar de nuevo…',
    title: '¿Empezar de nuevo?',
    body: 'Apartaremos los datos dañados en este navegador, sin borrarlos, y Mis viajes empezará vacío. Los viajes que no se podían leer no aparecerán.',
    cancel: 'Cancelar',
    confirm: 'Empezar de nuevo',
    busy: 'Apartando los datos…',
    done: 'Hemos apartado los datos dañados en este navegador. Mis viajes empieza vacío.',
    errorTitle: 'No se han podido apartar los datos',
    errorKept: 'No hemos cambiado nada.',
    errorBody: 'No hemos cambiado nada. Vuelve a intentarlo y, si sigue fallando, recarga la página.',
  },
  writeFailure: {
    full: 'El almacenamiento de este navegador está lleno. Libera espacio en este navegador y vuelve a intentarlo.',
    blocked: 'El navegador no deja guardar datos de esta web, algo habitual en ventanas privadas o con los datos de sitios bloqueados. Permítelo y vuelve a intentarlo.',
    unreadable: 'Los datos guardados no se pueden leer, así que no hemos escrito nada encima. Ve a Mis viajes para ver qué ha pasado y cómo recuperarlos.',
  },
},
```

Existing `saveErrorBody`, `errorBody`, `restoreErrorBody` and `loadError` stay as the `other` fallback.

- [ ] **Failing test** (`strings.test.ts`): "storage copy never mentions backups or exports" — every string reachable under `strings.storage` (flatten values) fails `/copia|export|descarg|archivo/i`; and "write-failure bodies are full sentences" — each `writeFailure` value ends with `.` and starts with an uppercase letter.
- [ ] **Run:** `npx vitest run src/shared/strings.test.ts` → FAIL (`strings.storage` undefined). Add the entries. → PASS.
- [ ] Commit: `feat: Spanish copy for storage problems, reset and write failures (TP-11)` + co-author line.

#### Task 3: StorageProblem panel, reset dialog and copy selection (`tp-ui`, loads `travel-planner-design` and `accessibility`)

**Owns:** `src/features/trips/storageCopy.ts` (new), `src/features/trips/storageCopy.test.ts` (new), `src/features/trips/StorageProblem.tsx` (new), `src/features/trips/StorageProblem.test.tsx` (new), `src/features/trips/TripPage.tsx`.

**Interfaces:**

```ts
// storageCopy.ts (no JSX)
export function storageProblemCopy(error: unknown):
  { title: string; body: string; canReset: boolean } | null   // null: unknown error, use the screen's fallback
export function writeFailureText(error: unknown, kept: string, fallback: string): string
  // 'full' | 'blocked' | 'unreadable' → `${kept} ${strings.storage.writeFailure[kind]}`.trim(); else fallback
// StorageProblem.tsx
export function StorageProblem(props: { error: unknown; fallbackTitle: string; fallbackBody: string }): JSX.Element
// TripPage.tsx
export function TripLoadError({ error }: { error?: unknown }) // document title = problem title, or trip.loadErrorTitle
```

`StorageProblem` renders `ErrorMessage` with the chosen title and body (default `className`). With `canReset` it adds, inside the alert, a `ui.secondaryAction border-2 border-grava` button "Empezar de nuevo…" that mounts `ResetDialog` (same structure, classes, `useLayoutEffect` + `showModal()` + Cancel focus, `onCancel`/`onClose` busy guards as `DeleteDialog`). Confirm: guard ref, busy text in the button and a `role="status"` sr-only line, `await repository.setAsideDamagedData()`, then `void navigate('/', { state: { storageReset: result !== null } })`. Failure: `ErrorMessage` titled `reset.errorTitle` with `writeFailureText(error, reset.errorKept, reset.errorBody)`, dialog stays open, nothing navigates. Cancel/Escape close and return focus to "Empezar de nuevo…".

- [ ] **Failing tests** (`storageCopy.test.ts`):
  - "chooses problem copy by code" — `corrupt-data` → title 'No podemos leer tus viajes guardados', `canReset: true`; `unsupported-version` → 'Tus viajes son de una versión más nueva', `canReset: false`; `unavailable` → 'El navegador no deja leer tus viajes', `false`; `new Error('x')` and `write-failed` → `null`.
  - "builds the write-failure text from what was kept and the cause" — quota error + 'Tus datos siguen en el formulario.' → 'Tus datos siguen en el formulario. El almacenamiento de este navegador está lleno. Libera espacio en este navegador y vuelve a intentarlo.'; `conflict` and `invalid-trip` → the fallback string unchanged; empty `kept` gives no leading space.
- [ ] `StorageProblem.test.tsx` (MemoryRouter at `/x` with routes `/x` → `<StorageProblem …/>` and `/` → a probe printing `path` and `JSON.stringify(location.state)`; repository over `memoryStore` with raw text per case):
  - "corrupt data: explains, offers Empezar de nuevo… and changes nothing" — alert has both texts; button present; store raw unchanged.
  - "newer version and unavailable show their copy with no reset" — `queryByRole('button', { name: 'Empezar de nuevo…' })` null for each.
  - "an unknown error shows the screen's fallback" — `fallbackTitle` 'No se ha podido cargar el viaje' and `strings.loadError.body`.
  - "the reset dialog explains, focuses Cancelar, and Cancelar or Escape change nothing and return focus" — dialog name '¿Empezar de nuevo?'; `toHaveFocus` on 'Cancelar'; after Escape the trigger has focus; store unchanged.
  - "Empezar de nuevo sets the data aside and goes to My trips with the reset flag" — probe shows `/` and `{"storageReset":true}`; one `travel-planner:data:damaged-` entry holds the raw text; the main key still holds it but reads as empty.
  - "while busy: Apartando los datos…, a second click and Escape do nothing" — gated `setAsideDamagedData`; called once.
  - "a failed reset keeps the dialog open with the cause and changes nothing" — store whose `setItem` throws `QuotaExceededError`; alert 'No se han podido apartar los datos' with 'No hemos cambiado nada. El almacenamiento de este navegador está lleno…'; path still `/x`; raw unchanged.
- [ ] **Run:** `npx vitest run src/features/trips/storageCopy.test.ts src/features/trips/StorageProblem.test.tsx` → FAIL. Implement; `TripPage` passes `error={trip.error}` to `TripLoadError`, which renders `BackLink` + `StorageProblem` with `fallbackTitle={strings.trip.loadErrorTitle}`, `fallbackBody={strings.loadError.body}`. → PASS. `npx vitest run src/app/AppRoutes.test.tsx` stays green (plain `Error` still says 'No se ha podido cargar el viaje'). `error` is optional so `EditTripPage.tsx` keeps typechecking until Task 5 passes it.
- [ ] Commit: `feat: storage problem panel with a set-aside reset dialog (TP-11)` + co-author line.

#### Task 4: My trips recovery (`tp-ui`, loads `travel-planner-design`, `accessibility`, `react-router`)

**Owns:** `src/features/trips/HomePage.tsx`, `src/features/trips/HomePage.test.tsx`.

Load key becomes `` `trips:${location.key}:${String(refresh)}` `` (`useLocation()`), so any navigation to `/`, including from `/`, reloads. Read error renders `<StorageProblem error={trips.error} fallbackTitle={strings.loadError.title} fallbackBody={strings.loadError.body} />`. `storageReset` is read from `location.state` with a type guard (`isObject && state.storageReset === true`); when true, the existing sr-only `role="status"` shows `strings.storage.reset.done` (the restored-trip text keeps priority if both), and an effect keyed on `location.key` focuses `main h1` once the list settles, for a `true` or a `false` flag (nothing to set aside). The announcement region mounts empty and is filled one commit later so screen readers read it. The flag lives in history state, so a reload or Back to that entry announces and focuses again.

- [ ] **Failing tests** (`HomePage.test.tsx`; the fake at :155 gains `setAsideDamagedData`; `renderHome` gains an optional raw store):
  - "corrupt data shows the recovery panel, never a blank list" — alert 'No podemos leer tus viajes guardados'; no 'Tu primera ruta empieza aquí'.
  - "Empezar de nuevo on My trips sets the data aside, shows the empty state, announces it and focuses Mis viajes" — open, confirm; `findByRole('heading', { name: 'Tu primera ruta empieza aquí' })`; `getByText('Hemos apartado los datos dañados en este navegador. Mis viajes empieza vacío.')` has `role="status"`; heading level 1 'Mis viajes' `toHaveFocus()`; no alert.
  - "newer-version data shows its own message without a reset" and "unreadable storage shows its own message" — exact titles; no 'Empezar de nuevo…'.
  - Existing "keeps the loading message and the read error" keeps 'No se han podido cargar tus viajes' for a plain `Error`.
- [ ] **Run:** `npx vitest run src/features/trips/HomePage.test.tsx` → FAIL. Implement → PASS; `npx vitest run src/features/trips/DeleteTripDialog.test.tsx` still green (undo focus after reload unchanged).
- [ ] Commit: `feat: recover My trips from damaged data and reload after a reset (TP-11)` + co-author line.

#### Task 5: Edit trip and delete through the adapter guard (`tp-ui`, loads `travel-planner-design`, `accessibility`)

**Owns:** `src/features/trips/EditTripPage.tsx`, `src/features/trips/EditTripPage.test.tsx`, `src/features/trips/DeleteTripDialog.tsx`, `src/features/trips/DeleteTripDialog.test.tsx`.

- `EditTripPage`: `<TripLoadError error={trip.error} />`. `submit()` drops the `getTrip` re-read and calls `repository.saveTrip(next.trip, { expectedUpdatedAt: trip.updatedAt })`; catch: `RepositoryError` with `code === 'conflict'` and reason `stale`/`gone` → existing alerts; anything else → `saveError` state holding the error, body `writeFailureText(error, copy.saveErrorKept, copy.saveErrorBody)`.
- `DeleteTripSection` gains `locked: boolean`; the trigger gets `aria-disabled={locked || undefined}`, `aria-disabled:cursor-not-allowed aria-disabled:text-pizarra`, and `onClick` returns early when locked. `EditTripForm` passes `locked={saving}`.
- `DeleteDialog.confirm()`: `await repository.deleteTrip(trip.id, { expectedUpdatedAt: trip.updatedAt })`; `stale`/`gone` → existing alerts; other errors → body `writeFailureText(error, strings.deleteTrip.errorKept, strings.deleteTrip.errorBody)`; success → `remember(trip, …)` (the loaded trip is the deleted version because the guard matched).

- [ ] **Failing tests** (`EditTripPage.test.tsx`):
  - "saves with the loaded version as guard and reads the trip only once" — spy `getTrip` called once (the load); `saveTrip` called with `(expect.objectContaining({ destination: 'Oporto' }), { expectedUpdatedAt: trip.updatedAt })`.
  - "Borrar viaje… is locked while saving and opens nothing" — gated `saveTrip`; button `aria-disabled="true"`; click → `queryByRole('dialog')` null; after release it navigates to the trip.
  - "full storage names the cause and keeps the changes" — `saveTrip` rejects `write-failed`/`quota`; alert 'No se han podido guardar los cambios' with 'Tus cambios siguen en el formulario. El almacenamiento de este navegador está lleno…'; destination field still 'Oporto'.
  - "a newer-version store loads its own message" — raw `schemaVersion: 2`; alert 'Tus viajes son de una versión más nueva'; document title 'Tus viajes son de una versión más nueva · Travel Planner'.
  - Replace "a failed version check is treated like a failed save" (no re-read exists any more) with "unreadable data on save points to My trips" — `saveTrip` rejects `corrupt-data`; body contains 'Ve a Mis viajes para ver qué ha pasado y cómo recuperarlos.'. Existing stale and gone tests stay unchanged and must pass through the adapter.
- [ ] `DeleteTripDialog.test.tsx`:
  - "deletes with the loaded version as guard" — spy `deleteTrip` called with `(trip.id, { expectedUpdatedAt: trip.updatedAt })`; spy `getTrip` not called by the dialog.
  - "blocked storage on delete names the cause and keeps the trip" — rejects `write-failed`/`blocked`; alert 'No se ha podido borrar el viaje' with 'El viaje sigue guardado. El navegador no deja guardar datos de esta web…'; dialog open; trip still stored.
  - Existing stale, gone and "with a matching version it deletes and Deshacer restores it" stay unchanged.
- [ ] **Run:** `npx vitest run src/features/trips/EditTripPage.test.tsx src/features/trips/DeleteTripDialog.test.tsx` → FAIL. Implement → PASS. `npm run typecheck`.
- [ ] Commit: `feat: edit and delete rely on the adapter version guard and name write failures (TP-11)` + co-author line.

#### Task 6: New trip guard and undo restore (`tp-builder`)

**Owns:** `src/features/trips/NewTripPage.tsx`, `src/features/trips/NewTripPage.test.tsx`, `src/features/trips/recentlyDeleted.tsx`, `src/features/trips/recentlyDeletedContext.ts`, `src/features/trips/recentlyDeleted.test.tsx`.

- `NewTripPage`: `saveTrip(trip, { expectedUpdatedAt: null })`; keep the error; body `writeFailureText(error, copy.saveErrorKept, copy.saveErrorBody)`.
- `RecentlyDeleted` gains `error: unknown` (`null` unless `status` is `failed` or `retrying`, the last rejection). `restore()` calls `repository.saveTrip(current, { expectedUpdatedAt: null })`. On `conflict`/`exists` it reads `repository.getTrip(current.id)`; if `sameTrip(stored, current)` it settles as success, else as failure. Module-local `sameTrip(a, b) = JSON.stringify(tripSchema.parse(a)) === JSON.stringify(tripSchema.parse(b))` (parse normalises key order). Both handlers clear only their own attempt: `if (restoring.current === attempt) restoring.current = null`.
- `UndoToast` failure body: `writeFailureText(error, '', strings.undoDelete.restoreErrorBody)`.

- [ ] **Failing tests** (`NewTripPage.test.tsx`):
  - "creates with a guard that no trip has the new id" — spy `saveTrip` second arg `{ expectedUpdatedAt: null }`.
  - "full storage names the cause and keeps the form" — alert 'No se ha podido guardar el viaje' with 'Tus datos siguen en el formulario. El almacenamiento de este navegador está lleno…'; 'Destino' keeps 'Lisboa'; path `/trips/new`.
  - "blocked storage and unreadable data have their own text" — `blocked` → '…El navegador no deja guardar datos de esta web…'; corrupt raw store → '…Ve a Mis viajes para ver qué ha pasado y cómo recuperarlos.' and raw unchanged.
- [ ] `recentlyDeleted.test.tsx` (`memoryRepository` gains `setAsideDamagedData`):
  - "Deshacer restores with a guard that the id is free" — `saveTrip` called with `(lisboa, { expectedUpdatedAt: null })`.
  - "a restore that finds the identical trip already stored counts as restored" — `saveTrip` rejects `conflict`/`exists`, stored map holds a structural copy of `lisboa`; no alert; the offer is gone; `onRestored` called with `lisboa`.
  - "a restore that finds a different trip with that id fails and leaves it untouched" — stored `{ ...lisboa, name: 'Otra' }`; alert 'No se ha podido restaurar «Lisboa».' with 'Comprueba que el navegador permite guardar datos y vuelve a intentarlo.'; stored still has `name: 'Otra'`.
  - "a failed restore names a full storage" — rejects `write-failed`/`quota`; alert body 'El almacenamiento de este navegador está lleno. Libera espacio en este navegador y vuelve a intentarlo.'.
  - "a settled stale restore does not clear the newer one in flight" — test harness button "Restaurar ahora" calls `restore()` from context; gates for both trips; remember Lisboa, restore; remember Oporto, restore; release Lisboa; restore again → `saveTrip` called exactly 2 times and the last two `restore()` results are the same promise (`toBe`).
- [ ] **Run:** `npx vitest run src/features/trips/NewTripPage.test.tsx src/features/trips/recentlyDeleted.test.tsx` → FAIL. Implement → PASS; `npx vitest run src/features/trips` green.
- [ ] Commit: `fix: guard new and restored trips by id and keep a newer restore in flight (TP-11)` + co-author line.

#### Task 7: reload and storage-state integration (`tp-tester`)

**Owns:** `src/app/persistence.test.tsx` (new), `src/app/AppRoutes.test.tsx` (only if typecheck needs the fakes at :77 and :149 updated).

Helper in the file: `mountApp(store, path)` sets `window.history.pushState({}, '', path)` and renders `<App repository={createKeyValueTripRepository(store)} />`; "reload" = `unmount()` then `mountApp(store, path)` with a fresh repository over the same `memoryStore`. Real timers; `findBy*` and user-event.

- [ ] **Failing tests** (write all first; those relying on Tasks 3 to 6 must fail on `main`-like behaviour before them, then pass):
  - **Reload:** "a created trip is there after a reload" (create 'Lisboa' with dates via the form; reload at `/`; link 'Lisboa' with '12–16 de marzo de 2026'); "an edit survives a reload" (rename to 'Oporto'; reload at `/trips/:id`; h1 'Oporto'); "a deleted trip stays gone after a reload" (delete; reload at `/`; empty state; reload at `/trips/:id` shows 'No encontramos este viaje'); "an undone deletion is back, identical, after a reload" (delete, Deshacer, reload; `JSON.parse(store.entries.get(DEFAULT_STORAGE_KEY))` equals the pre-delete document); "Deshacer is gone after a reload" (delete, reload; no 'Deshacer').
  - **Six storage states:** empty (no key → 'Tu primera ruta empieza aquí'); valid (two trips listed); corrupt (`'{"schemaVersion":1,"trips":[{'` → 'No podemos leer tus viajes guardados' on `/`, `/trips/:id` and `/trips/:id/edit`, raw unchanged after visiting all three); newer version (`schemaVersion: 2` → 'Tus viajes son de una versión más nueva'); blocked read (`getItem` throws `SecurityError` → 'El navegador no deja leer tus viajes'); full on write (`setItem` throws `QuotaExceededError` → New trip alert with the full text, form kept, nothing stored).
  - **Reset from a trip page:** corrupt store at `/trips/:id`; Empezar de nuevo… → confirm → path `/`, empty state, the 'Hemos apartado…' status; reload keeps empty and a `travel-planner:data:damaged-` entry holds the original text.
  - **Two tabs:** two `App` mounts over one store (two `render` calls, `within` each container); tab B renames; tab A's save shows 'Este viaje ha cambiado en otra pestaña' and the store keeps B's name.
- [ ] **Run:** `npx vitest run src/app/persistence.test.tsx` → PASS after Tasks 1 to 6 (record which tests failed before each task if run earlier). `npx vitest run src/app` green; `npm run typecheck`.
- [ ] Commit: `test: reload, storage states and two-tab integration over a shared store (TP-11)` + co-author line.

#### Task 8: docs and vault (`tp-builder`)

**Owns:** `docs/domain-model.md`, `docs/architecture.md`, `docs/user-journeys.md`, `docs/tp-11-local-persistence-recovery.md`, vault `Output/Issues/TP-11.md`, vault `Wiki/Decisiones y pendientes.md`.

- `domain-model.md`: contract block with `WriteOptions` and `setAsideDamagedData`; error table gains `conflict` (reasons `stale`/`gone`/`exists`) and `write-failed` reasons `quota`/`blocked`, and "Expected handling" becomes what the app does now (no backup wording); contract-suite list gains conflicts and set-aside; "Stored format" notes the side key `<key>:damaged-<ISO timestamp>-<suffix>` and the `<key>:set-aside` marker; "Adapter in this ticket" becomes "Local adapter": one synchronous check-read-write block, the cross-tab limit, set-aside never deletes (side copy plus `:set-aside` marker).
- `architecture.md`: routes table states (My trips: loading, empty, list, corrupt with reset, newer version, unavailable, read error; Trip and Edit trip: the same storage states; New trip and Edit trip: save failure by cause, conflict); "Strings and data access": `StorageProblem`, `storageCopy.ts`, `describeWriteFailure`, `location.key` reload.
- `user-journeys.md`: line 28 replace "suggests exporting a backup" with "names the cause (storage full, blocked or unreadable)"; add the corrupt-data recovery to My trips' alternative paths only if not already covered.
- TP-11 doc: status line "Implemented on `feat/tp-11-local-persistence-recovery`; plan below", then this plan.
- Vault: TP-11 note gets a dated Spanish note (alcance, decisiones, estado). Add **D-60** (pending owner confirmation): "Persistencia: escrituras con versión esperada (`expectedUpdatedAt`) y error `conflict` comprobados en el adaptador en un bloque síncrono; motivos `quota`/`blocked` en fallos de escritura; datos dañados apartados con «Empezar de nuevo…» en una clave lateral sin borrarlos; los datos de una versión más nueva nunca se apartan".
- [ ] Check: `npx prettier --check docs` is not run on Markdown (D-53); proofread links with `grep -n "](" docs/domain-model.md docs/architecture.md`.
- [ ] Commit: `docs: persistence contract, storage states and TP-11 plan (TP-11)` + co-author line.

#### Task 9: verification (orchestrator, browser part may go to `tp-tester`)

- [ ] `npm run check` → typecheck, lint, format, tests, build all green; paste the summary lines as evidence.
- [ ] `npm run dev` (preview config `dev`), at 390 px and 1280 px:
  - Corrupt data: DevTools console `localStorage.setItem('travel-planner:data', '{"schemaVersion":1,"trips":[{')`, reload. Panel on `/`, a trip URL and its edit URL; the dialog opens with focus on "Cancelar" (React `autoFocus` trap, TP-10 focus 3), Escape returns focus; confirm lands on My trips, empty state, status announced (VoiceOver or the accessibility tree), focus on the h1; `localStorage` shows the `:damaged-` key with the original text.
  - Newer version: `schemaVersion: 2`; message, no reset.
  - Quota: in the console wrap `Storage.prototype.setItem` to throw `new DOMException('x', 'QuotaExceededError')`; create and edit show the full-storage text and keep the form; restore the original afterwards.
  - Two tabs: open the same trip's edit page in two tabs; save in one, then in the other → "Este viaje ha cambiado en otra pestaña", nothing overwritten; delete in the stale tab → the delete stale alert.
  - Reduced motion and keyboard-only pass over the dialog; no layout shift of the fixed mobile bar with the longer alerts.
- [ ] Record implementation, local verification, CI state and owner confirmation as separate evidence in the PR draft. Ask before pushing.

### Acceptance checks

- Create, edit, delete and undo survive a remount over the same store (Task 7).
- Empty, valid, corrupt, newer version, blocked read and full write each show distinct copy with `role="alert"` where it is a problem (Tasks 3 to 7).
- Corrupt data can be set aside; the original text is kept byte for byte under the side key; newer data is never moved; a failed copy changes nothing (Tasks 1, 3).
- Write failures say full, blocked or unreadable and keep the form, the dialog or the undo offer (Tasks 5, 6).
- Stale, gone and taken ids are refused by the adapter in one synchronous block; no screen re-reads before writing (Tasks 1, 5, 6; `grep -n "getTrip" src/features/trips/EditTripPage.tsx src/features/trips/DeleteTripDialog.tsx` shows only the load).
- "Borrar viaje…" is locked while saving; a stale restore never clears a newer one (Tasks 5, 6).
- No `localStorage` outside `src/persistence` (`npm run lint`); no new copy outside `strings.ts`; no backup or export wording (Task 2 test).

### Decisions taken in this plan

- **D-60 needed** (Task 8 drafts it, owner confirms): the contract change and set-aside behaviour.
- Copy selection lives in one pure module, `src/features/trips/storageCopy.ts`, so `StorageProblem.tsx` exports only a component (`react-refresh/only-export-components`) and `TripLoadError` can set the document title from the same choice.
- Write-failure bodies are composed as "what was kept" (new per-screen `…Kept` strings) plus a cause sentence; unknown causes and conflicts keep today's full generic body, so no existing alert text changes for them.
- A plain `unavailable` during a write (read blocked) maps to `blocked`.
- `deleteTrip(id, { expectedUpdatedAt: null })` on an existing trip rejects `exists`; on a missing one it is a no-op (same semantics as save).
- A failed marker write after a successful copy rejects `write-failed` and leaves the copy; the next read still shows the corrupt panel, so a retry is safe (it makes a new copy).
- `setAsideDamagedData()` resolving `null` (another tab fixed or reset it) still navigates to My trips, without the "apartado" status.
- My trips reloads through `location.key`; the reset result travels in history state. Limit: the reset flag lives in history state, so a browser reload, or Back to that history entry, announces and focuses again; it is once per navigation, not once per reset.
- "Disabled while saving" is `aria-disabled` plus a guard, per the TP-10 rule that nothing becomes `disabled`.
- The undo failure body also names the cause; `RecentlyDeleted` exposes `error` for it.
- Side-key timestamp comes from `new Date()`; tests fix it with `vi.setSystemTime` (Date only) instead of adding a clock option to the adapter.
