# MVP release (TP-16, TP-17, TP-25, TP-18) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Browser tests in CI, an accessibility/responsive audit, an installable offline PWA and a Cloudflare Pages deployment, so the owner can use the MVP on an iPhone in airplane mode.

**Architecture:** Playwright runs against `vite preview` of the production build. `vite-plugin-pwa` (generateSW, prompt) precaches the build and serves `index.html` for navigations; two small layout components show "Sin conexión" and "Actualizar". Pages serves `dist` with a `_headers` file; `wrangler pages deploy` publishes it.

**Tech Stack:** Vite 8, React 19, TypeScript strict, Tailwind 4, Vitest + RTL, `@playwright/test`, `@axe-core/playwright`, `vite-plugin-pwa`, `wrangler`.

**Spec:** [docs/tp-16-17-25-18-mvp-release.md](../../tp-16-17-25-18-mvp-release.md)

## Global Constraints

- npm only; exact versions for new dependencies; Node from `.nvmrc` (22.23.5).
- Copy only in `src/shared/strings.ts` (Spanish); tokens from `src/index.css` and `src/shared/ui.ts` only.
- Screens reach data through `useTripRepository()`; E2E reads and writes data only through the UI.
- E2E data is fictional; every test starts with empty storage (new context); the clock is fixed.
- `trace: 'retain-on-failure'`; CI uploads the report on failure.
- Nothing reloads the page without the person pressing "Actualizar".
- `npm run check` must pass; `npm run test:e2e` must pass from a clean checkout.

## Review Focus

- A deep link (`/trips/<uuid>`) reloaded offline must render the trip, not the browser's offline page.
- A new service worker waiting while the person types in quick-add must not reload; "Más tarde" hides the bar.
- The offline bar must appear when the app *starts* offline (initial `navigator.onLine === false`), not only on the event.
- Imported trip must deep-equal the exported one (ids, activities, order), not just show the same name.
- At 360 px with text at 200 %, the header, offline bar and update bar must not cause horizontal scroll.

---

### Task 0: Dependencies and scripts (controller)

**Files:** Modify `package.json`, `package-lock.json`, `.gitignore`, `.prettierignore`

- [ ] Install exact: `@playwright/test`, `@axe-core/playwright`, `vite-plugin-pwa`, `workbox-window`, `wrangler` (dev). Vet each (publisher, install scripts).
- [ ] Scripts: `test:e2e` = `playwright test`, `deploy` = `npm run build && wrangler pages deploy dist --project-name travel-planner --branch main`.
- [ ] Ignore `playwright-report/`, `test-results/`, `.wrangler/`, `dev-dist/` in git and Prettier.
- [ ] `npm run check` passes; commit `chore: add e2e, PWA and deploy tooling`.

### Task 1: Playwright config, journeys and CI (tp-tester)

**Files:** Create `playwright.config.ts`, `e2e/journeys.spec.ts`, `e2e/helpers.ts`; Modify `.github/workflows/ci.yml`, `tsconfig.node.json` (include config and `e2e`), `eslint.config.js` only if `e2e` needs Node globals.

**Interfaces — Produces (`e2e/helpers.ts`):**
- `FIXED_NOW = new Date('2026-06-01T10:00:00')` and `fixClock(page: Page): Promise<void>` (`page.clock.setFixedTime(FIXED_NOW)` before first `goto`).
- `createTrip(page, { destination: string; start?: string; end?: string }): Promise<string>` — fills New trip, returns the trip id from the URL.
- `addActivity(page, dayHeading: string, { title: string; time?: string }): Promise<void>`.
- `exportTrip(page): Promise<string>` — clicks "Exportar copia", returns the saved file path.

- [ ] Config: `testDir: 'e2e'`, `fullyParallel`, `forbidOnly: !!process.env.CI`, `retries: process.env.CI ? 1 : 0`, reporter `[['list'], ['html', { open: 'never' }]]`, `use: { baseURL: process.env.BASE_URL ?? 'http://localhost:4173', trace: 'retain-on-failure', screenshot: 'only-on-failure', video: 'retain-on-failure' }`, `webServer` (skipped when `BASE_URL` is set) `npm run build && npm run preview -- --port 4173 --strictPort`, `reuseExistingServer: !process.env.CI`. Projects `chromium` (Desktop Chrome) and `mobile-webkit` (iPhone 13).
- [ ] Test `first trip: three days with five activities in time order` — trip "Lisboa" 2026-06-10 → 2026-06-12; activities: day 1 "Castillo de San Jorge" 10:00, "Cena en Alfama" 20:30; day 2 "Tranvía 28" 09:15, "Museo del Azulejo" (no time); day 3 "Belém" 11:00. Assert per-day lists: day 1 [Castillo, Cena], day 2 [Tranvía, Museo], day 3 [Belém].
- [ ] Test `persistence: trip and activities survive a reload` — after the same setup, `page.reload()` on the trip page and on `/`; assert the five titles and the trip card.
- [ ] Test `backup: export then import into clean storage reproduces the trip` — export; new context via `browser.newContext()`; import on My trips; choose import; re-export; `expect(JSON.parse(after).trips).toEqual(JSON.parse(before).trips)`.
- [ ] Test `backup: an invalid file is rejected and changes nothing` — import a `.json` with `{"foo":1}`; alert visible; list unchanged.
- [ ] Break-check: temporarily break persistence (e.g. comment the save) locally, confirm the persistence test fails, restore. Record in the report.
- [ ] CI job `e2e`: checkout, setup-node (`.nvmrc`, npm cache), `npm ci`, `npx playwright install --with-deps chromium webkit`, `npm run test:e2e`, upload `playwright-report` and `test-results` with `if: failure()`.
- [ ] `npx playwright test` passes locally on both projects; commit `test: add Playwright journeys and CI job (TP-16)`.

### Task 2: PWA manifest, service worker, offline and update UI (tp-ui)

**Files:** Modify `vite.config.ts`, `index.html`, `src/app/AppLayout.tsx`, `src/shared/strings.ts`, `src/vite-env.d.ts` or `tsconfig.app.json` types (`vite-plugin-pwa/react`); Create `public/icons/*` (`pwa-192.png`, `pwa-512.png`, `pwa-maskable-512.png`, `apple-touch-icon-180.png`), `src/app/OfflineNotice.tsx`, `src/app/UpdatePrompt.tsx`, `src/shared/useOnlineStatus.ts`, tests `src/app/OfflineNotice.test.tsx`, `src/app/UpdatePrompt.test.tsx`, a Vitest alias stub `src/test/pwaRegisterStub.ts` for `virtual:pwa-register/react`.

**Interfaces — Produces:**
- `useOnlineStatus(): boolean` (initial `navigator.onLine`, updates on `online`/`offline`).
- `strings.offline.notice` = "Sin conexión. Tus viajes están disponibles; los enlaces y mapas necesitan conexión."
- `strings.update.message` = "Hay una versión nueva de Travel Planner.", `strings.update.apply` = "Actualizar", `strings.update.later` = "Más tarde".

- [ ] Failing tests: `OfflineNotice` renders nothing online; renders a `role="status"` with the notice when `navigator.onLine` starts false; appears after an `offline` event and disappears after `online`.
- [ ] Failing tests: `UpdatePrompt` (stubbed `useRegisterSW` returning `needRefresh: [true, set]`, `updateServiceWorker`) shows message and both buttons; "Actualizar" calls `updateServiceWorker(true)`; "Más tarde" hides it and does not call it; nothing renders when `needRefresh` is false.
- [ ] Implement; mount both in `AppLayout` below the header (bars inside `ui.page`, icon + text, tokens only, buttons 44 px).
- [ ] `vite.config.ts`: `VitePWA({ registerType: 'prompt', injectRegister: false, manifest: {…per spec}, workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'], navigateFallback: '/index.html', cleanupOutdatedCaches: true } })`; `test.alias` maps `virtual:pwa-register/react` to the stub. `UpdatePrompt` calls `useRegisterSW({ onRegisteredSW(_, r) { … r.update() on visibilitychange visible } })`.
- [ ] Icons rendered from the route mark (Abismo background, maskable with safe-zone padding); `index.html` adds `apple-touch-icon`, `apple-mobile-web-app-title` "Viajes", `mobile-web-app-capable`.
- [ ] `npm run build` emits `sw.js` and `manifest.webmanifest`; `npm run check` passes; commit `feat: installable offline app with update prompt (TP-25)`.

### Task 3: Offline E2E (tp-tester, after 1 and 2)

**Files:** Create `e2e/offline.spec.ts`.

- [ ] Test (chromium only) `offline: saved trips open from the home screen and a deep link`: `goto('/')`, wait for `navigator.serviceWorker.ready` and `controller`; create trip "Oporto" with one activity; `context.setOffline(true)`; reload `/` → trip card and "Sin conexión" visible; `goto('/trips/<id>')` → destination heading and activity visible.
- [ ] Test `offline: starting offline shows the notice` (covered by the reload above; assert notice present right after reload).
- [ ] Passes; commit `test: airplane-mode E2E on the production build (TP-25)`.

### Task 4: Accessibility and responsive audit (controller + tp-ui for fixes)

**Files:** Create `e2e/a11y.spec.ts`; fixes in whichever components the audit flags; findings table in the spec doc.

- [ ] axe tests (`wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa`) fail on `serious`/`critical` for: My trips empty, My trips with a trip, New trip with errors after empty submit, trip page with activities, quick-add open, delete-activity dialog open, import dialog open.
- [ ] Width sweep 360/390/768/1024/1280/1440: `scrollWidth <= innerWidth` on My trips, New trip, trip page.
- [ ] 200 % text at 360 px (`document.documentElement.style.fontSize = '200%'`): no horizontal scroll on the three screens.
- [ ] Reduced motion (`reducedMotion: 'reduce'`): `document.getAnimations()` all have duration ≤ 1 ms after opening a trip.
- [ ] Keyboard journey: create a trip and add an activity using only keyboard; each focused element has a non-`none` outline.
- [ ] Manual pass in the in-app browser: dialogs, focus order, landmarks, live regions; record findings and fixes; TDD for each behavior fix.
- [ ] Commit `test: axe, width and keyboard audit (TP-17)` and `fix: …` per finding.

### Task 5: Deployment preparation (controller)

**Files:** Create `public/_headers`, `docs/release.md`; Modify `docs/architecture.md` (hosting, PWA, E2E rows), `README.md` (commands).

- [ ] `_headers`: `/sw.js`, `/registerSW.js`, `/manifest.webmanifest`, `/index.html`, `/` → `Cache-Control: no-cache`; `/assets/*` → `public, max-age=31536000, immutable`; all paths: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.
- [ ] `docs/release.md`: reproducible build, deploy command, post-deploy checks, release checklist, iPhone install steps.
- [ ] Verify `dist/_headers` exists after build; commit `docs: deployment and release checklist (TP-18)`.

### Task 6: Verify, review, ask (controller)

- [ ] Clean clone of the branch into the scratchpad, `npm ci`, `npm run check`, `npx playwright install chromium webkit`, `npm run test:e2e`.
- [ ] `tp-reviewer` on the branch; Codex review vs `main`; address findings.
- [ ] Vault: tickets "En curso", decisions D-79+; ask owner to push/PR/deploy.
