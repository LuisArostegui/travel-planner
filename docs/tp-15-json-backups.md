# TP-15 JSON backups: export and import

Status: design approved by the owner (2026-11-27), on `feat/tp-15-json-backups` from `main` at `76b49b1` (PR #18). Builds on [TP-10](tp-10-edit-delete-trips.md), [TP-11](tp-11-local-persistence-recovery.md), the [user journeys](user-journeys.md) (maintenance: export and import), the [domain model](domain-model.md) (stored format) and the [architecture](architecture.md). Decisions D-37, D-38, D-39 and D-59 apply.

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
- Stored under its own key `travel-planner:last-export` as an ISO timestamp, outside the versioned envelope, so the backup format does not change. Exposed through the repository so screens keep one data door: `lastExportAt(): Promise<string | null>` and `recordExport(at: string): Promise<void>`. An unreadable or invalid value reads as `null`; a failed write of this key is silent (the download already happened).

### Import

1. **Choose.** "Importar copia" (and the empty state's "Importar una copia") opens the file picker through a visually hidden file input. Cancelling does nothing.
2. **Validate the whole file** before any write, with `parseStoredData`. Rejections show a `role="alert"` message in My trips, focus moves to it, and nothing changes:
   - not JSON, not an object, no valid `schemaVersion`, or no migration: "Este archivo no es una copia de Travel Planner."
   - newer version: "Esta copia es de una versión más nueva de Travel Planner. Actualiza la app para importarla."
   - schema errors: "La copia tiene datos que no son válidos." plus, when the failing trip can be named from the raw data (`trips[i].name` or `destination`, if a string), "Revisa el viaje «Lisboa»."
   - no trips: "Esta copia no contiene viajes."
   - larger than 5 MB (checked before reading): "Este archivo es demasiado grande para ser una copia de Travel Planner." (`localStorage` holds about 5 MB, so a bigger file could never be stored.)
3. **Review.** A native modal dialog (bottom sheet on phones, like `StayDialog`), titled "Importar copia":
   - Summary: "2 viajes · 18 actividades · 4 ideas · 3 estancias", totals over the file using `tripContentCounts`.
   - If no trip id exists already: the summary and "Importar" / "Cancelar".
   - For each trip whose id exists: a fieldset named with the trip's display name and dates, two radio options, "Importar como copia" (checked) and "Reemplazar el actual". Choosing replace shows, inside that fieldset, "Se perderán los datos actuales de «Lisboa» en este navegador." (text, not colour alone).
   - Initial focus on the dialog heading; Escape and "Cancelar" close without writing and return focus to the import button.
4. **Plan** (pure, in `domain`): `planImport(existing: Trip[], incoming: Trip[], choices: Record<Id, 'copy' | 'replace'>, now: string, newId: () => Id)` returns the writes:
   - new trip: written as in the file, guarded with "must not exist";
   - copy: new id from `newId`, `name` set to `"<display name> (copia)"`, `createdAt` and `updatedAt` set to `now`, guarded with "must not exist";
   - replace: the file's trip as in the file, guarded with the current trip's `updatedAt`.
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
- The 5 MB file limit.
- A copy gets fresh `createdAt` and `updatedAt`; a replacement keeps the file's.
- The all-trips file is named `travel-planner-todos-<date>.json`.
