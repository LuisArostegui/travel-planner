# TP-16, TP-17, TP-25, TP-18: MVP release

Status: implemented on `feat/tp-16-17-25-18-mvp` (2026-11-28) from `main` at `1d5f345` (PR #20). The owner asked for the four tickets in one session and to keep working after the plan; calls marked "(Claude)" are proposals the owner can still change. Builds on the [vision](vision.md) (success criteria 1–5), [user journeys](user-journeys.md) (offline requirements), [architecture](architecture.md) and [design foundations](design-foundations.md). Decisions D-34, D-53 and D-64 apply.

## Why

The owner wants to finish the first MVP and use it on their iPhone: open it from Safari at a stable HTTPS URL, add it to the home screen and read their trips in airplane mode after one visit online. The four tickets are the last steps: browser tests that prove the journeys (TP-16), an accessibility and responsive audit (TP-17), offline install (TP-25) and a static deployment (TP-18).

## Goals

- **TP-16:** Playwright end-to-end tests in CI: a 3-day trip with activities spread across the days, persistence after reload, and export then import into a browser with clean storage. Fictional data, isolated storage per test, traces kept on failure.
- **TP-17:** audit of My trips, the trip form and the trip page: keyboard, visible focus, dialogs, semantics, contrast, enlarged text, reduced motion and widths from 360 to 1440 px; axe with zero serious or critical issues (success criterion 4); fix what is found within the approved design. Automated checks are reported apart from what still needs real Safari.
- **TP-25:** web app manifest, icons and a service worker. After one visit online the app opens offline with all saved trips, also when reloading a deep link such as `/trips/:tripId`. A discreet "Sin conexión" indicator; a new version is applied only when the person presses "Actualizar". An E2E test of airplane mode against the production build.
- **TP-18:** static deployment on Cloudflare Pages, a reproducible build, HTTPS and deep-link reloads checked, a release checklist. Publishing happens only after the owner authorizes it; then create → save → reload → export is checked on the real URL.

## Non-goals

Photos, PDFs, embedded maps, to-do lists and sync (later tickets). No backend, accounts or secrets in the repository. No push notifications or share target. Storage stays `localStorage` plus JSON backups.

## Anti-goals

- A reload forced on the person while they edit (an update must wait for "Actualizar").
- An offline app that opens but shows an empty list or a blank screen for a deep link.
- A deep link that returns 404 on the host.
- Tests that depend on the date, on each other or on leftovers in storage.
- Calling something verified in Safari or on a device when only an emulated browser ran.

## Constraints

- npm only (the stray `pnpm-*` files in the main checkout are not this branch's and stay untouched).
- Node 22 from `.nvmrc`; React Router declarative mode; copy in `src/shared/strings.ts`; tokens and `ui.ts` only.
- Each new dependency pinned to an exact version and vetted (source, install scripts).

## Approaches

### Where E2E runs

- **A. Against the production build served by `vite preview` (chosen, Claude).** The same files that are deployed, and the only way to exercise the service worker. Slower start (build first), but one server for all specs.
- B. Against the dev server: fast, but no service worker and not what ships.
- C. Both: two configs for one benefit.

### Offline support

- **A. `vite-plugin-pwa` 2.0.0 with Workbox `generateSW`, `registerType: 'prompt'` (chosen, Claude; the ticket suggested a Vite PWA plugin).** Precaches the build (JS, CSS, fonts, icons, `index.html`) and answers every navigation with the cached `index.html`, so deep links work offline. The React hook `useRegisterSW` exposes "new version waiting" without reloading.
- B. A hand-written service worker: good for learning, but cache versioning, cleanup and the update handshake are easy to get wrong for the one feature the owner relies on in a plane.
- C. No service worker, relying on the HTTP cache: Safari does not open an uncached app offline.

### Hosting

> Update 2026-11-29: superseded by Cloudflare Workers static assets deployed by Workers Builds and protected by Cloudflare Access. The current setup is in [release](release.md).

- **A. Cloudflare Pages with direct upload from a pinned `wrangler` (`npm run deploy`) (chosen, Claude; Pages is the owner's first option).** Reproducible from the repository, no build settings to keep in a dashboard, HTTPS on `*.pages.dev`. Needs a one-time `wrangler login` by the owner.
- B. Pages connected to the GitHub repository: automatic deploys on `main` and preview URLs per PR, but configured in the dashboard by the owner and it deploys on every merge without a release check. Can be switched on later.
- C. Cloudflare Workers static assets: Cloudflare's newer path, but the owner asked for Pages and the app needs nothing a Worker adds.

## Design

### TP-16 end-to-end tests

- `@playwright/test` pinned, config `playwright.config.ts`, specs in `e2e/`. `webServer` runs `npm run build && npm run preview -- --port 4173 --strictPort`; `baseURL` `http://localhost:4173`.
- Projects (Claude): `chromium` (desktop Chrome) runs everything; `mobile-webkit` (iPhone 13 profile, WebKit engine) runs the journeys and the axe/width checks, as the closest automated stand-in for Safari. It is not Safari on iOS and the report says so.
- Every test gets a new browser context, so storage starts empty. The clock is fixed with `page.clock.setFixedTime` so "today" and the trip grouping do not depend on the run date. Fictional data only ("Lisboa", "Oporto").
- `trace: 'retain-on-failure'`, `screenshot: 'only-on-failure'`, `video: 'retain-on-failure'`; CI uploads `playwright-report/` and `test-results/` as an artifact when the job fails. `retries: 1` on CI only, `forbidOnly` on CI.
- Scenarios:
  1. **First trip:** create "Lisboa" for three dates, add five activities spread over the three days (some with times), check each day lists its activities in time order.
  2. **Persistence:** after scenario 1's steps, reload the trip page and My trips; everything is still there.
  3. **Backup:** export the trip, open a new context (clean storage), import the file, compare the re-exported trip with the original (deep equality on the parsed JSON); an invalid file is rejected and leaves the list unchanged.
- CI: a second job `e2e` (Node from `.nvmrc`, `npx playwright install --with-deps chromium webkit`, `npm run test:e2e`), separate from `check` so a browser problem is easy to tell from a unit failure. D-53 is extended, not replaced.
- `npm run check` stays as it is (no browsers needed); `npm run test:e2e` is the new command, and the release checklist requires both.

### TP-17 audit

- **Automated (Playwright):** `@axe-core/playwright` with WCAG 2.2 A/AA tags on My trips (empty and with trips), New trip (with a validation error shown), and the trip page (with activities, an open quick-add and an open dialog); the test fails on any serious or critical violation. Width sweep at 360, 390, 768, 1024, 1280 and 1440 px: `document.documentElement.scrollWidth <= innerWidth` on the three screens. Reduced motion: with `reducedMotion: 'reduce'` no running CSS animation lasts longer than the reset. A keyboard-only run of the first-trip journey (Tab, Enter, Escape) with a visible focus outline at each stop. Text enlarged to 200 % (root font size) with no horizontal scroll at 360 px.
- **Manual (Claude, in the in-app Chromium):** dialogs (initial focus, Escape, focus return), focus order and visibility, headings and landmarks, live regions; findings are recorded in the audit table below with their fix.
- **Not covered without the owner:** VoiceOver and Safari on a real iPhone, Dynamic Type, Lighthouse on a real phone.
- The two TP-12 notes: the route line drawing itself when a trip opens (D-64) and the ring on the programmatically focused "Hoy" heading. Proposal (Claude): keep the heading without a ring (same rule as every `h1`, documented in the architecture), and add the route drawing as a CSS-only animation of the day segments under `prefers-reduced-motion: no-preference`, if it fits without fighting the jump to today; otherwise leave D-64 open and say so.

### TP-25 offline and install

- **Manifest** (generated by the plugin): `name` "Travel Planner", `short_name` "Viajes" (Claude: fits under an iPhone icon), `lang` `es`, `start_url` `/`, `scope` `/`, `display` `standalone`, `background_color` Niebla `#EEF2F0`, `theme_color` Abismo `#14213D`; icons 192 and 512 px, a maskable 512 px, and a 180 px `apple-touch-icon`, all drawn from the existing route mark. iOS meta tags in `index.html`: `apple-touch-icon`, `apple-mobile-web-app-title`, `mobile-web-app-capable`.
- **Service worker:** precache every build file (`globPatterns` including `woff2`), `navigateFallback: '/index.html'`, `cleanupOutdatedCaches`. No runtime caching of other origins (the app calls none). Registered only in the production build.
- **Update:** `registerType: 'prompt'`. An `UpdatePrompt` in the layout shows, when a new version is waiting, a `role="status"` bar: "Hay una versión nueva" with "Actualizar" (applies and reloads this tab) and "Más tarde" (hides that version and returns focus to where it was; a newer version found later is offered again). A tab reloads only after "Actualizar" in that tab: when another tab activates the new version, this one offers it instead of reloading (the plugin's default would reload every tab). Checked again when the app returns to the foreground and is online.
- **Offline indicator:** `useOnlineStatus` (`navigator.onLine` plus `online`/`offline` events). While offline, a discreet bar under the header: "Sin conexión. Tus viajes están disponibles; los enlaces y mapas necesitan conexión." `role="status"`, an icon and text, never colour alone. Because that bar can be scrolled out of view (a trip in progress opens on today), saved links, "Abrir en…" and WhatsApp also show a short note while offline, tied to each link with `aria-describedby` (Codex review). Copying and calling are unchanged.
- **E2E:** visit online and wait for the service worker to control the page; create a trip; `context.setOffline(true)`; reload My trips and the trip's deep link; both show the trip and the "Sin conexión" bar. Chromium only (Playwright's service-worker support is reliable there).
- **Devices:** Android Chrome install and iPhone Safari "Añadir a pantalla de inicio" need the real devices and the published HTTPS URL; they are the owner's checks unless a device is available to Claude.

### TP-18 deployment

- `public/_headers`: `/`, `index.html`, `sw.js` and `manifest.webmanifest` with `Cache-Control: no-cache` so updates are found; `/assets/*` `immutable`. No `404.html`, so Pages serves `index.html` for unknown paths (its single-page-app default) and deep links load.
- `npm run deploy` = `npm run build && wrangler pages deploy dist --project-name travel-planner --branch main`. The build is reproducible from `npm ci` with the lockfile and Node from `.nvmrc`.
- After the owner's go-ahead: `wrangler login` (the owner signs in), create the project, deploy, then check on the URL: HTTPS, `/trips/<id>` reload, `sw.js` and manifest served, and create → save → reload → export with Playwright pointed at the URL (`BASE_URL`).
- Release checklist in `docs/release.md`: `npm run check`, `npm run test:e2e` from a clean checkout, CI green, axe and width checks, manual Safari and device checks, owner review of the success criteria.

## Audit findings (TP-17)

Run on 2026-11-28 with `e2e/a11y.spec.ts` (Chromium desktop and WebKit with the iPhone 13 profile) plus scripted keyboard and screenshot passes. Automated evidence only; see "Not covered" below.

| # | Finding | Where | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 1 | After quick-add saves, leaving the cleared "Nombre" field showed "Escribe un nombre…", shifting the panel so a mouse click on "Cerrar" or another day's button was lost | `useActivityForm` | A field shows its blur error only after the person has changed it; submit still shows all errors | RTL tests in `ActivityManagement.test.tsx` (found by the TP-16 journeys) |
| 2 | At 360 px with text at 200 %, "Añadir la primera actividad" was wider than its column (page 397 px wide) | `TripDaySection` | The pill may wrap (`max-w-full`, `wrap-anywhere`), icon keeps its size | `text at 200 % at 360 px` on both engines |
| 3 | Tab reaches the calendar button inside a native date field; Chromium then matches only `:focus-within` and showed a thin native ring instead of D-44 | `index.css` | Date fields get the D-44 focus style on `:focus-within` | `keyboard` test checks an outline on every Tab stop |
| 4 | The route line drawing itself (D-64) was pending | `TripDaySection`, `TripItinerary`, `index.css` | CSS-only `scaleY` per day segment, staggered up to 12 days, only under `prefers-reduced-motion: no-preference`, switched off after it plays once so phone tabs do not replay it (review finding) | `motion` tests: `route-draw` runs; with reduced motion no animation lasts over 1 ms |

| 6 | Accepting an update in one tab reloaded every other tab, even one mid-edit; a version found after "Más tarde" could go unoffered | `UpdatePrompt` | Reload only after "Actualizar" in that tab; offer newer waiting versions on return; return focus on "Más tarde" | RTL tests (Codex review) |
| 7 | Links and maps gave no offline warning where they are opened | `LinkList`, `LocationActions` | Short note while offline, described on each link | RTL tests (Codex review) |
| 8 | Owner review: "Actualizar" left the first-visit tab (not controlled by the service worker) on the old version; a version installing in the background was offered only on a second return; WhatsApp gave no offline warning; quick tab switches replayed the route | `UpdatePrompt`, `ContactActions`, `TripItinerary` | Reload that tab when the accepted worker is active; offer a version when it reaches `installed`; offline note under the phone actions; every tab change ends the route animation | RTL tests; the replay E2E now switches tabs right after the segments finish |
| 5 | The offline and update bars were inserted already filled, which VoiceOver often does not announce | `OfflineNotice`, `UpdatePrompt` | The `role="status"` region is always mounted and only its content changes | RTL tests (review finding) |

Passing without changes: axe (WCAG 2.0–2.2 A/AA tags) reports no serious or critical issue on My trips (empty and with a trip), New trip with errors, the trip page, quick-add open, an expanded stop, the delete dialog and the import dialog; no horizontal scroll at 360, 390, 768, 1024, 1280 and 1440 px on the three screens. When a modal dialog is open only the dialog is audited (the page behind is inert), after its entry transition ends.

Kept as is (Claude): the "Hoy" heading focused by the app shows no ring, like every `h1` (architecture, "Layout and navigation").

**Not covered without the owner:** VoiceOver and Safari on a real iPhone, Dynamic Type, Android TalkBack, Lighthouse on a real phone. WebKit in Playwright is the same engine as Safari but not Safari on iOS.

## Left to the builder

Exact selectors and copy for test steps, icon rendering method, the order of fixes within TP-17.
