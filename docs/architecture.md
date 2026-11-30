# Frontend architecture

Status: set up in ticket TP-07 (2026-11-23). Builds on the [design foundations](design-foundations.md) and the [domain model](domain-model.md).

## Folders

| Folder | Holds | Depends on |
| --- | --- | --- |
| `src/domain` | Schemas, types and pure rules (trip days, default order) and use cases that change a trip (`planTripEdit`, `addActivity`, `updateActivity`, `removeActivity`; for backups `planImport`, `conflictingTrips`, `backupFileName`, `importSummary`, `daysSinceBackup`) | Nothing in the app |
| `src/persistence` | `TripRepository` contract, stored format, backup file parsing (`parseBackup`, `serializeBackup`), adapters: the browser key-value repository, the HTTP adapter over `/api/*` (`httpTripRepository`, `apiClient`), the read-only offline cache (`offlineCache`), sync status (`syncStatus`, `syncSession`) and the local import (`localTripImport`) | `domain` |
| `src/app` | App root, routes, common layout, repository context, sync context (`syncContext`) | everything below |
| `src/features/sync` | Sync screens: `LocalImportNotice`, which offers to move trips saved only on this device into the account (TP-27) | `domain`, `shared`, `persistence`, the sync context, and from `features/backup` and `features/trips` the import dialog, alert and `writeFailureText` |
| `worker/` | Cloudflare Worker for `/api/*` (TP-27): Access token check (`auth`), trips in D1 (`tripStore`), routes (`api`), bindings (`env`) | `src/domain` only, enforced by ESLint (`eslint.config.js`) |
| `src/features/trips` | Trip screens: My trips, New trip, Trip (itinerary: `TripItinerary`, `TripDaySection`; ideas: `TripIdeas`, `PlaceIdeaDialog`, `TripNotice`; stays: `StayDialog`, `StayRoute`, `ContactActions`; trip info: `TripInfo`; checklist: `TripChecklist`; activities: `QuickAddForm`, `ActivityStop`, `DeleteActivityDialog`, the shared activity form and `useTripWrites`), Edit trip, the shared trip form and the recently-deleted context | `domain`, `shared`, the repository through `useTripRepository` |
| `src/features/backup` | Export and import of JSON backups: `ExportButton`, `LastBackup`, `ImportButton`, `ImportDialog`, `ImportAlert` and the `download.ts` helper. Used by My trips (action row and empty state), the trip page (trip actions) and the delete-trip dialog | `domain`, `shared`, the repository through `useTripRepository`, `parseBackup` from `persistence`, and from `features/trips` the `sheetDialog` class list (`PlaceIdeaDialog`) and `writeFailureText` (`storageCopy`) |
| `src/shared` | Spanish strings, formatting, small hooks (`useOnlineStatus`) and components | `domain` types |

Folders are added when a feature needs one, not ahead of time.

## Routes

React Router 8 in declarative mode (`BrowserRouter` and `<Routes>`), all inside one common layout:

| Path | Screen | States now | Built in |
| --- | --- | --- | --- |
| `/` | My trips | Loading, empty, list, corrupt data with reset, newer version, storage unavailable, read error, offline copy (read-only, with its date), needs connection (no copy yet), session expired | TP-08, TP-11, TP-27 |
| `/trips/new` | New trip | Form, field errors, save failure by cause (full, blocked, unreadable; offline, session expired, server on sync) | TP-09, TP-11, TP-27 |
| `/trips/:tripId` | Trip | Loading, not found (also for an id that is not a UUID, without reading storage), the same storage states as My trips, itinerary by day (empty days, undated trip, route capped at 366 days), trip in progress opening on today with a "Hoy" button, quick-add per day, activity edit in place with booking-code copy, delete confirmation, write failures and conflicts (changed or deleted elsewhere) with reload, offline copy and session expired (read-only or refused, as on My trips) | TP-12, TP-13, TP-11, TP-27 |
| `/trips/:tripId/edit` | Edit trip | Loading, form, warnings, stay error, save failure by cause, conflict (changed or deleted elsewhere), delete dialog, not found, the same storage states as My trips, offline and session expired saves | TP-10, TP-11, TP-27 |
| `*` | Not found | Message and link back | — |

The production host must serve `index.html` for every path so deep links work: Cloudflare Workers does this through `assets.not_found_handling: "single-page-application"` in `wrangler.jsonc` ([release](release.md), TP-18). Offline, the service worker answers every navigation with the cached `index.html` (TP-25). The exceptions are Cloudflare's `/cdn-cgi/` paths (where Access completes a sign-in) and `/sign-in`, a static page outside the precache and the navigation fallback; both always reach the network, so Cloudflare Access can ask to sign in again when its session has expired. `/sign-in` then returns to `/` (TP-18). `/api/*` is in the same navigation denylist and has no runtime cache, so API requests always reach the Worker; the app's own offline cache holds the last trips it read (TP-27).

## Layout and navigation

- **Skip link** "Saltar al contenido" is the first Tab stop and moves focus to `main`.
- **Global navigation** (from the information architecture): the logo leads to My trips and "Nuevo viaje" to the form. On desktop "Nuevo viaje" sits in the header and gets `aria-current="page"` on its page; on mobile it is a fixed 52 px button at the bottom of My trips, as in the wireframes.
- **One centred column** up to 1180 px with 16 px gutters on mobile and 24 px from 768 px.
- **After each navigation** the page scrolls to the top and focus moves to the new page's `h1` (or to `main` while it loads; the heading takes focus when it appears). Screen readers announce the new page and keyboard users continue from its top. The heading is not interactive, so it shows no focus ring; every interactive element shows the standard one.
- **Document title** is "<page> · Travel Planner".
- **Loading** messages use `role="status"`; read errors use `role="alert"` with an icon, a title and text, never color alone.

## Design tokens

Tokens live in `src/index.css` under Tailwind's `@theme`. Tailwind's default palette, fonts and type scale are removed (`--color-*: initial`, and so on), so a color, font or text size outside the design foundations does not exist as a utility.

| Group | Utilities | Source |
| --- | --- | --- |
| Color | `bg-niebla`, `text-abismo`, `border-grava`, `bg-senal-clara`, `text-alerta`, `bg-estancia-clara`, `text-transport`… | Color table in the design foundations; names follow the approved Spanish token names |
| Type faces | `font-display` (Bricolage Grotesque, width 88), `font-sans` (Atkinson Hyperlegible Next, the default) | Self-hosted with Fontsource, so they also work offline later (TP-25) |
| Type scale | `text-destination`, `text-card`, `text-section`, `text-day`, `text-stop`, `text-body`, `text-meta`, `text-label` | Each token carries its line height, weight and letter spacing; sizes are fluid from the mobile to the desktop value |
| Spacing | The default 4 px step: `p-1` = 4 px, `p-4` = 16 px, `gap-12` = 48 px | Spacing table in the design foundations |
| Width | `max-w-page` (1180 px) | Desktop layout |
| Breakpoint | `stay:` (900 px) | Stays switch from rows to a band beside the stops (D-47) |
| Breakpoint | `ideas:` (1200 px) | Ideas move from above the route to a column beside it |

Native CSS in the same file covers what utilities express poorly: the focus style (3 px navy outline, 2 px offset, 6 px yellow halo, on `:focus-visible` only), `prefers-reduced-motion`, and the display face's width.

Shared class lists for controls are in `src/shared/ui.ts`. They leave `display` to the caller, so responsive visibility (`hidden md:inline-flex`) never fights a display utility from the shared list.

## Strings and data access

- Every user-facing string is in `src/shared/strings.ts`, in Spanish (D-27). Components never hard-code copy.
- Screens get the repository from `useTripRepository()`. `main.tsx` creates the sync session once (`createSyncSession`: the HTTP repository, the offline cache and the local import) and passes its repository and status to `App`; tests pass an in-memory one. `App` also mounts `RecentlyDeletedProvider` (TP-10): undo after deleting a trip keeps the deleted trip in memory only, so it is lost on reload.
- **Storage problems (TP-11).** `StorageProblem` (`src/features/trips`) is the read-failure panel for My trips and Trip (Edit trip reuses Trip's). `storageCopy.ts` maps a `RepositoryError` to its copy (`storageProblemCopy`) and builds the save-failure text (`writeFailureText`) from `describeWriteFailure` in `src/persistence`, which sorts an error into `full`, `blocked`, `unreadable`, `conflict` or `other`. With corrupt data the panel offers "Empezar de nuevo…": a confirmation dialog calls `setAsideDamagedData()` and navigates to `/` with `state.storageReset`, so My trips shows the result and focuses its heading. The flag lives in history state, so a browser reload or Back to that entry announces and focuses again.
- **JSON backups (TP-15).** Export builds the file with `serializeBackup` (the stored envelope) and hands it to the browser through `download.ts`, which revokes the object URL once the browser has taken it; the file is named by `backupFileName` (`travel-planner-<destination>-<date>.json`, or `todos`; `viaje` when nothing in a-z or 0-9 is left after removing accents) and only "Exportar todo" calls `recordExport` (with no trips left, for example deleted in another tab, it exports nothing, records nothing and shows an alert); single-trip exports record no time, so `LastBackup` shows days since the last full backup. Import first rejects a file over `MAX_BACKUP_BYTES` (20 MB, a sanity guard) as `too-large` in `ImportButton`, before reading it, then reads it through `parseBackup`, which rejects with the other four `BackupRejection` kinds (`not-a-backup`, `newer-version`, `invalid`, `empty`) and writes nothing; `rejectionText` in `ImportButton` words each cause and `ImportAlert` renders it. `ImportDialog` summarizes the file (`importSummary`) and, for a trip whose id already exists, asks per trip for a copy or to replace the current one; `planImport` (given the copy-name formatter from `strings`) turns the choices into guarded writes, and a replacement gets a fresh `updatedAt` and `importTrips` applies them all or none. The file input is reset after each pick so the same file can be chosen again. A replaced trip edited in another tab before "Importar" fails with a conflict shown in the dialog, and the other tab's edit is kept.
- **Find state in the URL (TP-14).** The trip page keeps search, category filters and sort in its search params (`q`, repeated `category`, `sort=category`; defaults omitted) through `useActivityFind` (`src/features/trips`). Writes use `replace` and `state.find`, so typing does not fill the history, and `TripItinerary` lands on today only on mount, never on a find change. Reload and Back keep the state; opening the trip from My trips starts clean.
- **Trip tabs (TP-21).** On phones the trip page shows one section at a time from a fixed bottom tab bar (Ruta, Ideas and Info); the tab lives in component state, starts on Ideas for an undated trip and is not part of the URL. Desktop shows every section.
- **Trip checklist (TP-26).** `TripChecklist` renders "Tareas" after `TripInfo` in the same Info wrapper of `TripItinerary` (Info tab on phones, below the information on desktop), outside the information disclosure so it stays available when that is collapsed. Adding goes through `addChecklistItem` and toggling through `setChecklistItemCompleted`, both saved with the page's `writeChange`; checkboxes are controlled from `trip`, so a refused save shows the last saved state, and a failed add keeps the draft. One write at a time: while one is pending, submits and toggles are ignored and controls use `aria-disabled`, so focus never moves. Failures use `WriteFailureMessage` (with the reload button for a conflict) and the delete dialog counts tasks through `formatDeleteSummary`.
- **Offline and updates (TP-25).** `vite-plugin-pwa` generates the manifest and a Workbox service worker that precaches the whole build (JS, CSS, fonts, icons, `index.html`) and answers every navigation with the cached `index.html`, so deep links open offline. Registration is in `UpdatePrompt` (`src/app`) through `useRegisterSW` with `registerType: 'prompt'`: a waiting version shows "Hay una versión nueva" with "Actualizar" and "Más tarde", is checked again when the app returns to the foreground online, and a tab reloads only after "Actualizar" in that tab (`onNeedReload`), never because another tab accepted it. `OfflineNotice` reads `useOnlineStatus` (`src/shared`) and shows "Sin conexión" while offline; `LinkList` and `LocationActions` add a short "needs a connection" note next to links and maps. Both sit under the header in `AppLayout`. The service worker exists only in the production build; Vitest maps `virtual:pwa-register/react` to a stub.
- **End-to-end tests (TP-16, TP-27).** Playwright specs in `e2e/` run against `wrangler dev` (`npm run preview:e2e`): the production build and `/api` on one origin, with a local D1 in `.wrangler/e2e`. They run in Chromium and in WebKit with the iPhone 13 profile; the clock is fixed and every test starts with empty storage. Each test gets its own dev account (the `tp-dev-account` cookie, `e2e/helpers.ts`), so tests that share the local D1 never see each other's trips. `journeys` covers the first trip, persistence and backups; `offline` airplane mode (Chromium); `a11y` axe, widths, enlarged text, motion and keyboard; `session` the expired Access session, with `e2e/fake-access.ts` standing in for Access; `sync` one account on two devices. `BASE_URL` points the same specs at a deployment; `sync` skips there, because it needs the local dev account.
- **Sync across devices (TP-27).** Trips live in D1 per account, behind Access; the browser reads and writes them through `/api/*`. The offline cache is read-only: when the server cannot be reached it shows the last copy with its date, and saves are refused. A save is shown as saved only after the account confirms it, so nothing appears saved before the server stores it. An expired session (`sessionExpired` in the sync status) blocks loads and saves until the person signs in again. Local development uses `npm run dev:api` next to `npm run dev`; see the [README](../README.md).
- **Reload on every navigation.** My trips loads with `location.key` in its load key, so reaching `/` again, even from `/`, reads the list again.
