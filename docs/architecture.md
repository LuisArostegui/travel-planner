# Frontend architecture

Status: set up in ticket TP-07 (2026-11-23). Builds on the [design foundations](design-foundations.md) and the [domain model](domain-model.md).

## Folders

| Folder | Holds | Depends on |
| --- | --- | --- |
| `src/domain` | Schemas, types and pure rules (trip days, default order) and trip edits (`planTripEdit`) | Nothing in the app |
| `src/persistence` | `TripRepository` contract, stored format, adapters | `domain` |
| `src/app` | App root, routes, common layout, repository context | everything below |
| `src/features/trips` | Trip screens: My trips, New trip, Trip, Edit trip, the shared trip form and the recently-deleted context | `domain`, `shared`, the repository through `useTripRepository` |
| `src/shared` | Spanish strings, formatting, small hooks and components | `domain` types |

Folders are added when a feature needs one, not ahead of time.

## Routes

React Router 8 in declarative mode (`BrowserRouter` and `<Routes>`), all inside one common layout:

| Path | Screen | States now | Built in |
| --- | --- | --- | --- |
| `/` | My trips | Loading, empty, list, read error | TP-08 |
| `/trips/new` | New trip | Form, field errors, save failure | TP-09 |
| `/trips/:tripId` | Trip | Loading, found, not found, read error | TP-12 |
| `/trips/:tripId/edit` | Edit trip | Loading, form, warnings, stay error, save failure, delete dialog, not found, read error | TP-10 |
| `*` | Not found | Message and link back | — |

The production host must serve `index.html` for every path so deep links work (TP-18).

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

Native CSS in the same file covers what utilities express poorly: the focus style (3 px navy outline, 2 px offset, 6 px yellow halo, on `:focus-visible` only), `prefers-reduced-motion`, and the display face's width.

Shared class lists for controls are in `src/shared/ui.ts`. They leave `display` to the caller, so responsive visibility (`hidden md:inline-flex`) never fights a display utility from the shared list.

## Strings and data access

- Every user-facing string is in `src/shared/strings.ts`, in Spanish (D-27). Components never hard-code copy.
- Screens get the repository from `useTripRepository()`. `main.tsx` creates the browser repository once; tests pass an in-memory one. An inline save-failure message exists from TP-09; recovery screens arrive with TP-11. `App` also mounts `RecentlyDeletedProvider` (TP-10): undo after deleting a trip keeps the deleted trip in memory only, so it is lost on reload.
