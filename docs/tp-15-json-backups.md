# TP-15 JSON backups: export and import

Status: implemented on `feat/tp-15-json-backups` (2026-11-27) from `main` at `76b49b1` (PR #18); design approved by the owner the same day. Builds on [TP-10](tp-10-edit-delete-trips.md), [TP-11](tp-11-local-persistence-recovery.md), the [user journeys](user-journeys.md) (maintenance: export and import), the [domain model](domain-model.md) (stored format) and the [architecture](architecture.md). Decisions D-37, D-38, D-39 and D-59 apply.

## Why

Trips live only in this browser (`localStorage`). Clearing site data, a broken browser profile or a new device loses everything. A backup file is the only way to keep a copy or move trips, so it has to be easy to make and safe to restore: restoring must never leave half-written or invalid data, and never overwrite a trip without the person choosing it.

## Goals

- "Exportar copia" downloads one trip: from the trip page and from the delete-trip dialog (D-37, D-59).
- "Exportar todo" in My trips downloads every trip, in the same format (D-38).
- "Importar copia" in My trips (and "Importar una copia" in its empty state) reads a `.json` file, validates all of it before touching anything, shows what it will import, asks about each trip that already exists (D-39), and writes everything in one step or nothing.
- My trips shows when the last full backup was made: "Última copia: hace N días".

## Non-goals

- No reminder or nudge to export (the owner chose the line only, 2026-11-27).
- No remote storage, accounts or sync (TP-27).
- No merging inside a trip: a trip is imported whole, as a copy or as a replacement.
- No export of data set aside as damaged (TP-11 keeps it under its side key).
- No import while My trips shows a storage problem: the recovery panel replaces the list, and with it the import button.

## Anti-goals

- Any import path that leaves some trips written and others not.
- Replacing an existing trip without the person picking "Reemplazar el actual" for that trip.
- Accepting a file the app could not read back on the next load (it must pass the same validation as stored data).
- A file format different from the stored envelope; one format means one parser and one migration path.

## Constraints

- File format is the stored envelope `{ "schemaVersion": 1, "trips": [ … ] }` (domain model, "Stored format"). Reading reuses `parseStoredData` in `src/persistence/storedData.ts`: JSON parse, version check (newer refused), migrations, full `tripSchema` validation, unique trip ids. Export reuses `serializeStoredData`.
- Nested ids (activities, stays, notes, contacts, links) are unique per trip only (`tripSchema`), so a copy needs only a new trip id.
- Screens reach data through `useTripRepository()`; `domain` depends on nothing; copy lives in `src/shared/strings.ts`; tokens and `ui.ts` only; native `<dialog>` as in `DeleteTripDialog` and `StayDialog`; accessibility rules from `AGENTS.md`.
- No new dependency: download with a `Blob`, `URL.createObjectURL` and a temporary `<a download>`; read with `<input type="file" accept=".json,application/json">` and `File.text()`.

## Approaches

- **A. Dialog in My trips with one atomic write (chosen by the owner, 2026-11-27).** Choose the file, validate it, then one native dialog shows the summary and one row per existing trip ("Importar como copia" preselected, "Reemplazar el actual" with a warning). A new repository operation writes every trip in one synchronous block, so it all goes in or nothing does.
- **B. Same dialog, writing trip by trip with `saveTrip`.** No repository change, but a full storage or a conflict halfway leaves a partial import, which breaks "invalid data is rejected without changing the existing state".
- **C. A `/import` screen with one step per existing trip.** Matches "ask for each one" literally, but five repeated trips mean five screens, plus focus and Back handling between steps; the rows in A ask the same per-trip question at once.

## Design

### Export

- **Content:** `{ schemaVersion: CURRENT_SCHEMA_VERSION, trips }` serialized with `serializeStoredData`, from the repository's current data (`getTrip` for one trip, `listTrips` for all), not from what the screen last rendered.
- **File names:** one trip `travel-planner-<destination>-<YYYY-MM-DD>.json` (journeys); all trips `travel-planner-todos-<YYYY-MM-DD>.json`. `<destination>` is a slug of the destination: lower case, accents removed, anything else not `a-z0-9` collapsed to `-`, trimmed, falling back to `viaje` when empty. The date is the device's local date at export (`localIsoDate`).
- **Where:**
  - Trip page: "Exportar copia" next to "Editar" in the trip actions (journeys: "Trip actions: edit, export backup").
  - My trips: "Exportar todo" beside "Importar copia", shown only when there is at least one trip.
  - Delete-trip dialog: "Exportar copia" as a secondary action; the dialog stays open and focus stays on the button. Its note keeps "Tus viajes solo se guardan en este navegador" (D-59).
- **Feedback:** a polite status "Copia descargada". A failed read uses the existing write-failure copy (`describeWriteFailure`) in a `role="alert"` next to the action.
- **Last backup:** a successful "Exportar todo" records its time. One-trip exports do not, because they are not a full backup.

### Last-backup line

- My trips, under the intro, only when the list has trips: "Última copia: hoy", "ayer" or "hace N días" (calendar days on the device's local date), or "Aún no has hecho ninguna copia" when none is recorded. Plain text, `text-meta text-pizarra`, no icon or colour signal.
- Stored under its own key `<key>:last-export` (`travel-planner:data:last-export`, beside `<key>:set-aside`) as an ISO timestamp, outside the versioned envelope, so the backup format does not change. Exposed through the repository so screens keep one data door: `lastExportAt(): Promise<string | null>` and `recordExport(at: string): Promise<void>`. An unreadable or invalid value reads as `null`; a failed write of this key is silent (the download already happened).

### Import

1. **Choose.** "Importar copia" (and the empty state's "Importar una copia") opens the file picker through a visually hidden file input. Cancelling does nothing.
2. **Validate the whole file** before any write, with `parseStoredData`. Rejections show a `role="alert"` message in My trips, focus moves to it, and nothing changes:
   - not JSON, not an object, no valid `schemaVersion`, or no migration: "Este archivo no es una copia de Travel Planner."
   - newer version: "Esta copia es de una versión más nueva de Travel Planner. Actualiza la app para importarla."
   - schema errors: "La copia tiene datos que no son válidos." plus, when the failing trip can be named from the raw data (`trips[i].name` or `destination`, if a string), "Revisa el viaje «Lisboa»."
   - no trips: "Esta copia no contiene viajes."
   - larger than 20 MB (checked before reading): "Este archivo es demasiado grande para ser una copia de Travel Planner." (A sanity guard against reading huge files; real lack of space shows as the storage-full error on write.)
3. **Review.** A native modal dialog (bottom sheet on phones, like `StayDialog`), titled "Importar copia":
   - Summary: "2 viajes · 18 actividades · 4 ideas · 3 estancias", totals over the file using `tripContentCounts`.
   - If no trip id exists already: the summary and "Importar" / "Cancelar".
   - For each trip whose id exists: a fieldset named with the trip's display name and dates, two radio options, "Importar como copia" (checked) and "Reemplazar el actual". Choosing replace shows, inside that fieldset, "Se perderán los datos actuales de «Lisboa» en este navegador." (text, not colour alone).
   - Initial focus on the dialog heading; Escape and "Cancelar" close without writing and return focus to the import button.
4. **Plan** (pure, in `domain`): `planImport(existing, incoming, choices, deps, copyName)` returns the writes (`copyName` comes from `strings.ts`, so the domain holds no copy):
   - new trip: written as in the file, guarded with "must not exist";
   - copy: new id from `deps.createId`, `name` set to `copyName(display name)` ("Lisboa (copia)"), `createdAt` and `updatedAt` set to now, guarded with "must not exist";
   - replace: the file's trip with a fresh `updatedAt` (the concurrency version), guarded with the current trip's `updatedAt`.
   Each result is parsed with `tripSchema`.
5. **Write** with a new repository operation, `importTrips(writes: { trip: Trip; expectedUpdatedAt: string | null }[]): Promise<void>`. The key-value adapter reads the document once, validates every trip, checks every guard, applies all writes and stores the document once, in one synchronous block, like `saveTrip`. Any failure rejects with the existing `RepositoryError` codes and writes nothing. It joins `describeTripRepositoryContract`.
6. **Result.**
   - Success: the dialog closes, the list reloads, the status says "2 viajes importados" (singular "1 viaje importado"), and focus goes to the link of the first imported trip, else the heading.
   - Failure: the dialog stays open with the choices, and a `role="alert"` inside it gives the cause (the page's live regions are inert behind the modal): storage full or blocked with the existing copy, or for a conflict "Algún viaje ha cambiado mientras tanto. Cierra y vuelve a importar la copia."

### Copy

Every string above goes into `strings.ts` under a new `backup` group; plural forms through the existing helpers.

## Left to the builder

- Folder placement: a `src/features/backup` folder (export helpers, `ImportDialog`, `useExport`) or files in `src/features/trips`. Record the choice in `docs/architecture.md`.
- How the hidden file input and its trigger are wired, as long as the trigger is a real button with a 44 px target and a visible focus style.
- Exact layout of the My trips action row at 390 and 1280 px, within the approved design (secondary actions, header area).
- The test split: domain unit tests for `planImport`, file naming and the last-backup phrasing; the repository contract for `importTrips`, `lastExportAt` and `recordExport`; component tests for export, each rejection, copy, replace, cancel and write failure. Manual check: export, clear site data, import, reload.

## Decisions to confirm with the owner

These are Claude's calls inside the approved approach:

- Only "Exportar todo" updates "Última copia"; one-trip exports do not.
- Schema errors name the trip, not the exact rule ("Revisa el viaje «Lisboa»" instead of "La fecha de fin de «Lisboa» es anterior a la de inicio"); per-rule messages would mean translating every Zod issue.
- A 20 MB file limit (a sanity guard; UTF-8 file size and browser storage quotas are counted differently).
- A copy gets fresh `createdAt` and `updatedAt`; a replacement gets a fresh `updatedAt` (the concurrency version, so an edit form opened before the restore cannot overwrite it) and keeps the file's other data.
- The all-trips file is named `travel-planner-todos-<date>.json`.

---

# Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Export one or all trips to a JSON file and import a file back with whole-file validation, per-trip copy or replace, and one all-or-nothing write; show the last full backup in My trips.

**Architecture:** Pure rules (import planning, file names, summary, last-backup age) live in `src/domain/backup.ts`. Persistence gains `parseBackup` (file text → validated trips or a rejection) and three repository methods (`importTrips`, `lastExportAt`, `recordExport`). A new `src/features/backup` folder holds the download helper, export button and import dialog, used by My trips, the trip page and the delete-trip dialog.

**Tech stack:** React 19, strict TypeScript, Zod 4, Vitest, React Testing Library, Tailwind CSS 4 tokens.

**Spec:** the design above in this file.

## Global constraints

- Copy only in `src/shared/strings.ts`, new group `backup`, Spanish, exactly as the design quotes it.
- Tokens from `src/index.css` and class lists from `src/shared/ui.ts` only; no arbitrary colours, fonts or text sizes.
- `domain` imports nothing outside itself; features reach data only through `useTripRepository()` (importing helpers such as `parseBackup` and `describeWriteFailure` from `src/persistence` is the existing practice).
- No new dependencies.
- Native `<dialog>` with `showModal()`; 44 px targets; visible `:focus-visible`; `role="status"` and `role="alert"` for messages; never colour alone.
- Tests query by role and visible text. TDD: failing test first, narrow run with `npx vitest run <file>`.
- Each task ends with `npx tsc -b` clean for its files and a commit ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review focus

1. Same file imported twice as a copy: each import creates a new trip with a distinct id (Task 1 test).
2. Destination with no Latin letters ("東京") or only symbols: file name falls back to `travel-planner-viaje-<date>.json` (Task 1 test).
3. A file with two trips sharing one id, or a trip with duplicate activity ids: rejected as invalid data, nothing written (Task 3 test).
4. Picking the same file again after cancelling or after an error: the picker still fires (input value reset), and the dialog opens again (Task 5 test).
5. A trip chosen for "Reemplazar el actual" is edited in another tab before "Importar": conflict alert in the dialog, nothing written, the other tab's edit kept (Task 2 contract test and Task 5 test).

## Execution order

Tasks 1, 2 and 3 touch disjoint files and can run in parallel (at most two at a time, per `AGENTS.md`). Task 4 needs 1 to 3. Task 5 needs 4 (shares `HomePage.tsx` and `strings.ts`). Task 6 runs last.

### Task 1: Import planning, file names, summary and backup age (domain)

**Files:**
- Create: `src/domain/backup.ts`, `src/domain/backup.test.ts`
- Modify: `src/domain/index.ts` (add `export * from './backup'`)

**Interfaces:**
- Consumes: `Trip`, `Id`, `IsoDate`, `tripSchema`, `tripDisplayName`, `tripContentCounts`, `CreateDeps` (`{ createId, now }`) from `src/domain`.
- Produces:
  - `type ImportChoice = 'copy' | 'replace'`
  - `interface ImportWrite { trip: Trip; expectedUpdatedAt: string | null }`
  - `planImport(existing: readonly Trip[], incoming: readonly Trip[], choices: Readonly<Record<Id, ImportChoice>>, deps: Required<CreateDeps>, copyName: (name: string) => string): ImportWrite[]`: one write per incoming trip in file order; an existing id without a choice counts as `'copy'`.
  - `conflictingTrips(existing: readonly Trip[], incoming: readonly Trip[]): Trip[]`: the incoming trips whose id exists, in file order.
  - `backupFileName(destination: string | null, today: IsoDate): string`: `null` means all trips.
  - `importSummary(trips: readonly Trip[]): { trips: number; activities: number; ideas: number; stays: number }`
  - `daysSinceBackup(lastExportAt: string | null, today: IsoDate): number | null`: `null` when none recorded; calendar days between the export's local date and `today`, never below 0.

- [ ] **Step 1: Write the failing tests** in `src/domain/backup.test.ts` (use `testDeps()` and `lisbonTrip()` from `src/test/fixtures.ts`):
  - `planImport` keeps a new trip as is with `expectedUpdatedAt: null`.
  - `'copy'` gives a new id from `deps.createId()`, `name` `"Lisboa (copia)"` (from `tripDisplayName`, so a trip named "Mi escapada" becomes "Mi escapada (copia)"), and `createdAt` and `updatedAt` equal to `deps.now().toISOString()`, with `expectedUpdatedAt: null`; activities, stays, notes and contacts are deep-equal to the original.
  - `'replace'` keeps the file's trip with a fresh `updatedAt` and `expectedUpdatedAt` equal to the existing trip's `updatedAt`.
  - an existing id with no choice is planned as a copy.
  - planning the same incoming trip as a copy twice (two calls) gives two different ids.
  - `conflictingTrips` returns only trips whose id exists, in file order.
  - `backupFileName('Lisboa', '2026-11-27')` → `travel-planner-lisboa-2026-11-27.json`; `'São Miguel, Azores'` → `travel-planner-sao-miguel-azores-2026-11-27.json`; `'東京'` and `'!!!'` → `travel-planner-viaje-2026-11-27.json`; `null` → `travel-planner-todos-2026-11-27.json`.
  - `importSummary` over `lisbonTrip({ stays: true })` plus an empty trip → `{ trips: 2, activities: 4, ideas: 1, stays: 2 }`.
  - `daysSinceBackup(null, …)` → `null`; same local day → `0`; previous day → `1`; 40 days → `40`; a future timestamp → `0`.
- [ ] **Step 2: Run** `npx vitest run src/domain/backup.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** the functions in `src/domain/backup.ts`. Slug: `normalize('NFD')`, strip combining marks (`\p{M}`), lower case, replace runs of anything but `a-z0-9` with `-`, trim `-`, fallback `viaje`. `daysSinceBackup` turns the timestamp into its local date with `localIsoDate(new Date(lastExportAt))` and counts days between ISO dates with the existing helpers in `dates.ts`. Parse each planned trip with `tripSchema.parse`.
- [ ] **Step 4: Run** `npx vitest run src/domain/backup.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: plan imports and name backup files (TP-15)`.

### Task 2: Repository import and last-export operations (persistence)

**Files:**
- Modify: `src/persistence/TripRepository.ts`, `src/persistence/keyValueTripRepository.ts`, `src/persistence/tripRepositoryContract.ts`, `src/persistence/keyValueTripRepository.test.ts`
- Modify (typecheck only, add the three methods to the literal fakes): `src/app/AppRoutes.test.tsx:77` and `:153`, `src/features/trips/recentlyDeleted.test.tsx:26`

**Interfaces:**
- Consumes: `Trip`, `tripSchema`; the existing `check`, `read`, `write`, `writeItem`, `readItem` helpers.
- Produces, on `TripRepository`:
  - `importTrips(writes: readonly { trip: Trip; expectedUpdatedAt: string | null }[]): Promise<void>`: validates every trip (`invalid-trip`), checks every guard (`conflict` with the existing reasons), then writes the document once. Any rejection writes nothing.
  - `lastExportAt(): Promise<string | null>`: value of `<key>:last-export` when it parses as an ISO timestamp (`z.iso.datetime()`), else `null`; read errors resolve `null`.
  - `recordExport(at: string): Promise<void>`: writes `<key>:last-export`; a refused write resolves anyway.
  - `lastExportKey(key: string): string` exported from `keyValueTripRepository.ts`, beside `setAsideMarkerKey`.

- [ ] **Step 1: Write the failing contract tests** in `describeTripRepositoryContract`:
  - `importTrips` adds new trips and replaces a guarded one in one call; `listTrips` shows all.
  - with one stale guard among three writes it rejects `conflict` `stale` and `listTrips` is unchanged (the other two are not added).
  - with an invalid trip among the writes it rejects `invalid-trip` and writes nothing.
  - `importTrips` with an `exists` conflict (`expectedUpdatedAt: null` for a stored id) writes nothing.
  - `lastExportAt()` is `null` before any export, and returns the recorded value after `recordExport('2026-11-27T10:00:00.000Z')`.
- [ ] **Step 2: Write the failing adapter tests** in `keyValueTripRepository.test.ts`:
  - when `setItem` throws a quota error, `importTrips` rejects `write-failed` `quota` and the stored text is byte-identical.
  - a garbage value under `lastExportKey(key)` reads as `null`; `recordExport` resolves when `setItem` throws.
- [ ] **Step 3: Run** `npx vitest run src/persistence`. Expected: FAIL (methods missing).
- [ ] **Step 4: Implement** the methods, with `importTrips` in one synchronous block like `saveTrip`: validate all, `read()`, `check` each, build the new `trips` array, `write` once. Add the doc comments to `TripRepository`. Add the methods to the three test fakes (delegate to the real repository or reject, matching each fake's purpose).
- [ ] **Step 5: Run** `npx vitest run src/persistence src/app src/features/trips/recentlyDeleted.test.tsx` and `npx tsc -b`. Expected: PASS, no type errors.
- [ ] **Step 6: Commit** `feat: import trips in one write and remember the last export (TP-15)`.

### Task 3: Backup file parsing (persistence)

**Files:**
- Create: `src/persistence/backupFile.ts`, `src/persistence/backupFile.test.ts`
- Modify: `src/persistence/index.ts` (add `export * from './backupFile'`)

**Interfaces:**
- Consumes: `parseStoredData`, `serializeStoredData`, `CURRENT_SCHEMA_VERSION`.
- Produces:
  - `MAX_BACKUP_BYTES = 20 * 1024 * 1024`
  - `type BackupRejection = { kind: 'not-a-backup' } | { kind: 'newer-version' } | { kind: 'invalid'; tripName: string | null } | { kind: 'empty' } | { kind: 'too-large' }`
  - `parseBackup(text: string): { ok: true; trips: Trip[] } | { ok: false; rejection: BackupRejection }`
  - `serializeBackup(trips: readonly Trip[]): string`: the stored envelope at the current version.

- [ ] **Step 1: Write the failing tests:**
  - `serializeBackup([lisbon])` round-trips through `parseBackup` to the same trips.
  - `'not json'`, `'[]'`, `'{}'`, `'{"schemaVersion":"1","trips":[]}'` → `not-a-backup`.
  - `{"schemaVersion": 99, "trips": []}` → `newer-version`.
  - a valid envelope whose second trip has `dates.end` before `dates.start` → `invalid` with `tripName` set to that trip's `name` or else `destination`; when the failing trip has neither as a string → `tripName: null`.
  - two trips with the same id → `invalid` (Review focus 3); a trip with two activities sharing an id → `invalid` naming that trip.
  - `{"schemaVersion":1,"trips":[]}` → `empty`.
- [ ] **Step 2: Run** `npx vitest run src/persistence/backupFile.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Map `parseStoredData` reasons: `invalid-json` → `not-a-backup`; `unsupported-version` → `newer-version`; `invalid-data` → `not-a-backup` when the raw value has no integer `schemaVersion >= 1` or no `trips` array, otherwise `invalid`. Find `tripName` by running `tripSchema.safeParse` on each raw trip and taking the first failure's `name` or `destination` if it is a non-empty string; for a duplicate trip id with every trip valid, `tripName` is the first duplicate's name. `too-large` is produced by the caller (Task 5) before reading the file.
- [ ] **Step 4: Run** the test file. Expected: PASS.
- [ ] **Step 5: Commit** `feat: parse and serialize backup files (TP-15)`.

### Task 4: Export actions and the last-backup line (UI)

**Files:**
- Create: `src/features/backup/download.ts`, `src/features/backup/ExportButton.tsx`, `src/features/backup/ExportButton.test.tsx`, `src/features/backup/LastBackup.tsx`
- Modify: `src/shared/strings.ts` (new `backup` group), `src/features/trips/HomePage.tsx`, `src/features/trips/HomePage.test.tsx`, `src/features/trips/TripItinerary.tsx` (trip actions beside "Editar", around line 488), `src/features/trips/TripPage.test.tsx`, `src/features/trips/DeleteTripDialog.tsx`, `src/features/trips/DeleteTripDialog.test.tsx`

**Interfaces:**
- Consumes: `backupFileName`, `daysSinceBackup`, `localIsoDate` (Task 1); `serializeBackup` (Task 3); `lastExportAt`, `recordExport`, `getTrip`, `listTrips` (Task 2); `describeWriteFailure`, `writeFailureText`.
- Produces:
  - `downloadText(fileName: string, text: string): void` (Blob `application/json`, object URL, temporary `<a download>`, revoke after click).
  - `ExportButton({ scope, onExported, className }: { scope: { tripId: Id } | 'all'; onExported?: () => void; className?: string })`: label "Exportar copia" for one trip and "Exportar todo" for all; after success a polite status "Copia descargada"; on a failed read a `role="alert"` with `writeFailureText`; `'all'` calls `recordExport(new Date().toISOString())` and then `onExported?.()`.
  - `LastBackup({ refreshKey }: { refreshKey: unknown })`: renders "Última copia: hoy", "Última copia: ayer", "Última copia: hace N días" or "Aún no has hecho ninguna copia".
  - `strings.backup.exportOne`, `exportAll`, `exported`, `lastBackup(days: number | null)`.

- [ ] **Step 1: Write the failing tests.** Mock `downloadText` with `vi.mock('./download')`.
  - ExportButton (one trip): clicking "Exportar copia" calls `downloadText` with `travel-planner-lisboa-<today>.json` and text that `parseBackup` reads back as `[lisbon]`; status "Copia descargada"; `lastExportAt()` still `null`.
  - ExportButton (all): "Exportar todo" downloads `travel-planner-todos-<today>.json` with every trip, and `lastExportAt()` is now set.
  - ExportButton: when `listTrips` rejects with `RepositoryError('unavailable')`, an alert shows the blocked-storage text and nothing downloads.
  - HomePage with trips: shows "Aún no has hecho ninguna copia" and "Exportar todo"; after clicking it, "Última copia: hoy". The empty state shows neither.
  - TripPage: "Exportar copia" sits in the trip actions and downloads that trip.
  - DeleteTripDialog: "Exportar copia" downloads the trip, the dialog stays open, and focus stays on the button.
- [ ] **Step 2: Run** `npx vitest run src/features/backup src/features/trips/HomePage.test.tsx src/features/trips/TripPage.test.tsx src/features/trips/DeleteTripDialog.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** the components and strings, then place them: My trips gets a secondary action row under the intro with `LastBackup` and "Exportar todo" (only with trips); `onExported` bumps the `refreshKey` passed to `LastBackup`; the trip actions get "Exportar copia" as a secondary action beside "Editar"; the delete dialog gets "Exportar copia" before its footer buttons. Use `ui.secondaryAction`. Load the `travel-planner-design` skill before styling.
- [ ] **Step 4: Run** the same tests. Expected: PASS.
- [ ] **Step 5: Check in the browser** (`preview_start` `dev`) at 390 and 1280 px: the row wraps cleanly, the targets are 44 px, focus is visible, and a real download produces the named file.
- [ ] **Step 6: Commit** `feat: export one trip or every trip and show the last backup (TP-15)`.

### Task 5: Import dialog (UI)

**Files:**
- Create: `src/features/backup/ImportButton.tsx`, `src/features/backup/ImportDialog.tsx`, `src/features/backup/ImportDialog.test.tsx`
- Modify: `src/shared/strings.ts` (`backup` import keys), `src/features/trips/HomePage.tsx` (action row and empty state), `src/features/trips/HomePage.test.tsx`

**Interfaces:**
- Consumes: `parseBackup`, `MAX_BACKUP_BYTES`, `BackupRejection` (Task 3); `planImport`, `conflictingTrips`, `importSummary`, `ImportChoice` (Task 1); `importTrips`, `listTrips` (Task 2); `tripDisplayName`, `formatTripDates`, `describeWriteFailure`, `writeFailureText`.
- Produces:
  - `ImportButton({ label, onImported }: { label: string; onImported: (trips: Trip[]) => void })`: a real button that clicks a visually hidden `<input type="file" accept=".json,application/json">`. It resets the input value after each pick, checks `file.size > MAX_BACKUP_BYTES` before `file.text()`, shows rejections in a `role="alert"` next to the button and focuses it, and opens `ImportDialog` for a valid file.
  - `ImportDialog({ trips, existing, onClose, onImported })`
  - Strings, exact: `importOpen` "Importar copia", `importEmpty` "Importar una copia", `dialogTitle` "Importar copia", `summary(s)` "2 viajes · 18 actividades · 4 ideas · 3 estancias" (singular forms, zero counts omitted except trips), `asCopy` "Importar como copia", `replace` "Reemplazar el actual", `replaceWarning(name)` "Se perderán los datos actuales de «Lisboa» en este navegador.", `confirm` "Importar", `cancel` "Cancelar", `imported(n)` "1 viaje importado" / "N viajes importados", `conflict` "Algún viaje ha cambiado mientras tanto. Cierra y vuelve a importar la copia.", and the rejections: `notABackup` "Este archivo no es una copia de Travel Planner.", `newerVersion` "Esta copia es de una versión más nueva de Travel Planner. Actualiza la app para importarla.", `invalid` "La copia tiene datos que no son válidos.", `invalidTrip(name)` "Revisa el viaje «Lisboa».", `empty` "Esta copia no contiene viajes.", `tooLarge` "Este archivo es demasiado grande para ser una copia de Travel Planner.".

- [ ] **Step 1: Write the failing tests** with `userEvent.upload` on the input (labelled through the button's text) and `new File([text], 'copia.json', { type: 'application/json' })`:
  - each rejection shows its alert, has focus, and `listTrips` is unchanged; a file over 20 MB (a `File` whose `size` is stubbed with `Object.defineProperty`) shows the too-large message without reading.
  - a file with only new trips: the dialog shows the summary, "Importar" adds them, the dialog closes, the status says "2 viajes importados", and focus is on the first imported trip's link.
  - a repeated trip: its fieldset has "Importar como copia" checked; importing adds "Lisboa (copia)" and keeps the original.
  - choosing "Reemplazar el actual" shows the warning text; importing replaces the trip's content.
  - "Cancelar" and Escape write nothing and return focus to "Importar copia".
  - a stale replacement (save the trip again through the repository after the dialog opens): the alert in the dialog shows the conflict text, the dialog stays open, and nothing is written (Review focus 5).
  - `importTrips` rejecting `write-failed` `quota` shows the storage-full text inside the dialog.
  - after a rejection, uploading the same file again fires again (Review focus 4).
  - the empty state's "Importar una copia" opens the same flow.
- [ ] **Step 2: Run** `npx vitest run src/features/backup/ImportDialog.test.tsx src/features/trips/HomePage.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Model `ImportDialog` on `StayDialog`: `showModal()` on mount, bottom sheet on phones, focus on the heading after opening, its own `role="alert"` region, closing returns focus to the opener. Choices state is a `Record<Id, ImportChoice>` defaulting to `'copy'`. On "Importar": `planImport(existing, trips, choices, { createId, now: () => new Date() }, copy.copyName)`, then `repository.importTrips(writes)`. The dialog reads `existing` from `listTrips()` when it opens, so its guards match the stored data. HomePage passes `onImported`, which reloads the list, sets the status, and focuses the first imported link (as the undo restore does).
- [ ] **Step 4: Run** the same tests. Expected: PASS.
- [ ] **Step 5: Check in the browser** at 390 and 1280 px: export all, clear site data, import, reload; the trips are back. Also check the dialog's focus order, Escape, and the reduced-motion sheet.
- [ ] **Step 6: Commit** `feat: import backups with per-trip copy or replace (TP-15)`.

### Task 6: Docs and full verification

**Files:**
- Modify: `docs/architecture.md` (add the `src/features/backup` row and the import and export notes), `docs/domain-model.md` ("Stored format": backups use the envelope; `<key>:last-export`; `importTrips` in the contract list), and this file's status line.

- [ ] **Step 1:** Update the docs.
- [ ] **Step 2: Run** `npm run check`. Expected: typecheck, lint, format, tests and build all pass. Report any step that cannot run.
- [ ] **Step 3: Commit** `docs: record backups in architecture and domain model (TP-15)`.
