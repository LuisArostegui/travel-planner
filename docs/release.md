# Release and deployment

Status: written in TP-18 (2026-11-28), moved from Cloudflare Pages to Cloudflare Workers on 2026-11-29. Hosting: Cloudflare Workers static assets, deployed by Workers Builds on every push to `main` and protected by Cloudflare Access so only the owner can open it. Nothing is published until the owner follows the steps below.

## Reproducible build

- Node from `.nvmrc` (22.23.5) and the committed `package-lock.json`: `npm ci`, then `npm run build`.
- Output is `dist/`: `index.html`, hashed files in `dist/assets/`, the service worker `sw.js`, `manifest.webmanifest`, icons and `_headers`.
- The Worker reads two variables, `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`. They are not secrets: they are set as Workers Builds variables and the deploy command passes them to the Worker with `--var` (see the setup table and the TP-27 checklist below). The repository holds no secrets: `.dev.vars` (copied from `.dev.vars.example`) is local only and gitignored.

## Hosting

| Item | Value |
| --- | --- |
| Host | Cloudflare Workers, Worker `travel-planner`. The script `worker/index.ts` serves `/api/*` (`assets.run_worker_first`); everything else is static assets. D1 binding `DB` (database `travel-planner`, migrations in `migrations/`). `keep_vars: true` keeps the dashboard variables on deploy. Config: `wrangler.jsonc` |
| Deploys | Workers Builds, production branch `main` only. Preview builds and preview URLs are off |
| URL | `https://travel-planner.<subdomain>.workers.dev` (`workers_dev: true`), behind Access. The account's workers.dev subdomain is in the dashboard (Workers & Pages → Overview) |
| HTTPS | Always on for `*.workers.dev` |
| Deep links | `assets.not_found_handling: "single-page-application"`: any path that is not a file gets `index.html` with `200`, so `/trips/<id>` reloads into the app |
| Headers | `public/_headers` (Workers reads it from `dist/` and does not serve it): `no-cache` for `/`, `/index.html`, `sw.js` and the manifest so PWA updates are found; `no-store` for `/sign-in`; `immutable` for `/assets/*`. SPA-fallback responses (such as `/trips/<id>`) get Workers' default `public, max-age=0, must-revalidate` |
| Access | Cloudflare Access on the Worker, **All traffic**, one Allow policy for the owner's exact email address (not stored in this repository) |

Workers serves `/index.html` with a `307` to `/` (default `html_handling`). The service worker still precaches it; the offline E2E checks this against Wrangler's runtime (below).

## Protect it before any URL exists

The rule: no public route exists until Access applies to the Worker with the owner-only policy. For a new setup, start `wrangler.jsonc` with `"workers_dev": false` and `"preview_urls": false`, so a deploy from the repository creates the Worker without any address.

> **What happened on 2026-11-29.** The dashboard's "Import a repository" flow first created the Worker from a template with the workers.dev route **on**, before Access existed and regardless of `wrangler.jsonc`. Access was applied 7 seconds later and the app itself was deployed after that, so the app was never reachable without Access; only the template's sample page was, for those seconds. The deploy from `main` (with `"workers_dev": false`) did not turn the route off ("No targets deployed"), so `wrangler.jsonc` now says `true` to match it. For a new setup, enable "Protect all Workers" (step 3) **before** importing, or expect that window.

1. **Owner-only policy.** In Cloudflare One (Zero Trust) → Access controls → Policies, add a reusable policy: action **Allow**, include selector **Emails**, value: the owner's exact email address. No other include rules. Make sure a login method that can prove that address is enabled (for example the One-time PIN under Settings → Authentication).
2. **"Cloudflare account" is not enough on its own.** That selector lets in every member of the Cloudflare account. Use it as the only rule only after checking in Manage account → Members that the owner is the sole member, and check again whenever a member is added: a new member gets in without any change to the Worker. The exact-email policy has no such gap and is the default.
3. **Apply Access to the Worker** (after the first deploy, step 3 of the next section): Workers & Pages → `travel-planner` → Access → **Protect this Worker behind Access** → scope **All traffic** (not "Previews only") → Authentication policy: select the owner-only policy → apply. Alternative before the first deploy: the "Protect all Workers" card on the Workers & Pages overview, with the same scope and policy, covers every Worker in the account.
   Then check the Worker's Access tab shows **All traffic** with that policy as the only one.
4. **If the dialog only offers "Cloudflare account" and "Email domain".** Both are wider than one address, but while `workers_dev` and `preview_urls` are off the Worker has no route, so nothing can be reached yet. Create the application there and narrow it in Zero Trust before any route exists:
   1. In the Worker's Access dialog keep scope **All traffic**, choose **Cloudflare account** (never an email domain) and apply. This creates the Worker's Access application with that one policy.
   2. Zero Trust → Access controls → Applications → open the application that now protects the Worker `travel-planner` (its exact name in the list is not documented; it is the one listing this Worker).
   3. Policies: add the reusable owner-only policy from step 1, then remove the "Cloudflare account" policy. Save.
   4. Check the result: exactly one policy, action **Allow**, include **Emails** with the owner's exact address and nothing else; no Bypass or Service Auth policy; no email domain or "Everyone" rule. Back on the Worker's Access tab the scope is still **All traffic**.
   5. Only then go on to step 5. If any of this cannot be done, leave both routes off and stop.
5. **Then enable the URL in a separate change:** a PR that sets `"workers_dev": true` in `wrangler.jsonc` (keep `"preview_urls": false`). Merging it to `main` deploys with the URL. Check it straight away (next sections). For a second layer, a self-hosted Access application in Zero Trust for `travel-planner.<subdomain>.workers.dev` with the same policy can be created before merging.

**Rollback.** If an unauthenticated request ever gets `200`, turn off the workers.dev route in the Worker's Settings → Domains & Routes at once, then merge a PR that sets `"workers_dev": false` again: `wrangler.jsonc` is the source of truth, so the next deploy would otherwise turn the route back on.

## Workers Builds setup (dashboard, one-time, by the owner)

1. Workers & Pages → Create → Import a repository → GitHub → `LuisArostegui/travel-planner`. The Worker name must be `travel-planner`, the same as `name` in `wrangler.jsonc`.
2. Build settings:

   | Field | Value |
   | --- | --- |
   | Production branch (Git branch) | `main` |
   | Root directory | repository root (leave empty or `/`) |
   | Build command | `npm run build` |
   | Deploy command | `npx wrangler d1 migrations apply DB --remote && npx wrangler deploy --var "ACCESS_TEAM_DOMAIN:$ACCESS_TEAM_DOMAIN" --var "ACCESS_AUD:$ACCESS_AUD"` (migrations run first; a failed migration stops the deploy) |
   | API token | the default one the dashboard creates |
   | Build variables and secrets | `ACCESS_TEAM_DOMAIN` (`https://<team>.cloudflareaccess.com`, with `https://`) and `ACCESS_AUD` (the Access application's AUD tag), both plain text. Without them signed-in API calls answer `500` |

   Node comes from `.nvmrc`; do not set `NODE_VERSION`. Dependencies install with npm from `package-lock.json`, so that must stay the only lockfile in the repository (no `pnpm-lock.yaml` or `yarn.lock`). `npx wrangler deploy` uses the Wrangler version pinned in `package.json`.
3. Before pressing **Deploy**, check that `wrangler.jsonc` on `main` has `"preview_urls": false`, and that Access already protects all Workers (see the note in the previous section: the import creates the Worker from a template with the workers.dev route on). Then deploy.
4. Settings → Build → Branch control: production branch `main`, **Enable Preview Builds** unchecked. Other branches and PRs then build nothing and get no URL.
5. Apply Access (previous section, step 3) and record the date below.

There is no manual deploy script: production changes only through `main`. CI (`.github/workflows/ci.yml`) still checks every PR and deploys nothing.

## TP-27 rollout checklist

Fixed order, with no fallback to `localStorage`: a misconfigured API shows its error instead of silently keeping trips on the device.

- [x] The owner creates the D1 database `travel-planner` and puts its `database_id` in `wrangler.jsonc` in the PR, replacing `00000000-…`. Done 2026-12-01.
- [x] The owner sets `ACCESS_TEAM_DOMAIN` (`https://<team>.cloudflareaccess.com`) and `ACCESS_AUD` (the Access application's AUD tag) as Worker variables in the dashboard. Done 2026-12-01. The dashboard blocked runtime variables on a static-assets-only Worker, so both live in Settings → Builds → Variables and secrets and the deploy command passes them with `--var` (below). The team domain must include `https://`: without it the Worker answers `500` to every signed-in API call.
- [x] The owner changes the Workers Builds deploy command and checks that the build token can edit D1. Done 2026-12-01, with `npx wrangler d1 migrations apply DB --remote && npx wrangler deploy --var "ACCESS_TEAM_DOMAIN:$ACCESS_TEAM_DOMAIN" --var "ACCESS_AUD:$ACCESS_AUD"`. Without that the migration fails and stops the deploy. Change the command immediately before merging, and merge nothing else to `main` in between: until the D1 binding is on `main`, any other push would fail its deploy at the migration step. If the merge is postponed, revert the command.
- D1 plan limits: no action needed. A `db.batch()` call counts as one query against the per-invocation limit, whatever its statement count (Cloudflare D1 limits, "Batch limits"), so an import is a few queries whatever its number of trips. Per-statement limits still apply (SQL statement length, bound parameters per query, row size); the statements are short, bind at most five parameters, and each trip row stays below `MAX_TRIP_BYTES` (1 MB).
- [x] Merge only after the steps above, with the owner's authorization. PR #26 merged as `170e1b6`; Workers Build applied migrations `0001` and `0002` and deployed it at 100 %.
- [x] After the deploy: `curl -sI <URL>/api/trips` gives a `302` to `*.cloudflareaccess.com`. The app loads the account's trips and phone → computer → phone works on the real devices. Checked 2026-12-01: `302` without a session, `/api/me` returns `accountId` when signed in, and the owner confirmed sync between iPhone and computer and offline reading on the iPhone.
- [ ] The local import works with real data from a device: Mis viajes offers to add the device's trips to the account, and they appear once on the other device.

Manual checks still pending (carried over, not done): the MVP checks on a physical iPhone (TP-16/TP-18), the VoiceOver pass on the trip checklist (TP-26), and for TP-27 the save error in airplane mode, the local import with real device data, and the expired session in the home-screen app. The real-device round trip through Access passed on 2026-12-01.

## Local checks before merging to main

```bash
npm ci
```

```bash
npm run check
```

```bash
npm run test:e2e
```

```bash
npx wrangler deploy --dry-run
```

The dry run packages `dist/` with `wrangler.jsonc` and uploads nothing (`npm run deploy:dry-run` builds first).

`npm run test:e2e` already covers the API locally: its server (`npm run preview:e2e`) applies the migrations to a local D1 and sets the dev account, so it needs no setup.

To try the production routing and headers by hand, `npm run preview:worker` serves `dist/` through Wrangler at `http://localhost:8787`. It does not apply the D1 migrations, and without `DEV_ACCOUNT_ID` the API answers `500` on localhost. Apply the migrations and copy the dev account first:

```bash
npx wrangler d1 migrations apply DB --local
cp .dev.vars.example .dev.vars
npm run preview:worker
```

The E2E specs can then run against it with `BASE_URL=http://localhost:8787 npx playwright test --project=chromium`. `e2e/sync.spec.ts` is skipped when `BASE_URL` is set, because it needs the local dev account that the default server provides.

## Checks after each deploy

Unauthenticated (from a terminal, no Access cookie):

1. `curl -sI <URL>`, `curl -sI <URL>/api/trips` and `curl -sI <URL>/trips/00000000-0000-4000-8000-000000000000`: a redirect (`302`) to `*.cloudflareaccess.com`, never `200`. Same for `<URL>/sw.js`, `<URL>/manifest.webmanifest` and `<URL>/sign-in`. A `200` here means Access is not applied: follow **Rollback** above.
2. A version URL or preview URL must not exist (`preview_urls: false`).

Signed in as the owner, in the browser:

3. The app loads over HTTPS. In a fresh private window (no service worker yet), sign in and open `<URL>/trips/00000000-0000-4000-8000-000000000000`: DevTools → Network shows the document `200` with `text/html` from the network, not from the service worker. Then reloading a real `/trips/<id>` opens that trip.
4. In DevTools → Network: `sw.js` and `manifest.webmanifest` answer `200` with `cache-control: no-cache` (the manifest, not the Access sign-in page: the `<link rel="manifest">` carries `crossorigin="use-credentials"` so the Access cookie is sent); Application → Service workers shows `sw.js` activated.
5. Create → save → reload → export works. (The Playwright journeys need an Access service token to run against the protected URL, so this check is by hand.)
6. Open `<URL>/sign-in` from the installed app's origin: DevTools → Network shows it from the network (not the service worker) with `cache-control: no-store`, and it returns to `/`.
7. On the phone: the checks under "Install on iPhone".

## Release checklist

A release is ready only when every line has evidence:

- [ ] `npm run check` passes (typecheck, lint, format, unit and component tests, build).
- [ ] `npm run test:e2e` passes from a clean checkout (`git clone`, `npm ci`, `npx playwright install chromium webkit`).
- [ ] `npx wrangler deploy --dry-run` passes.
- [ ] CI is green on the PR (jobs `check` and `e2e`).
- [ ] axe reports no serious or critical issue and no screen scrolls sideways from 360 to 1440 px (`e2e/a11y.spec.ts`).
- [ ] Access: unauthenticated requests are redirected to Cloudflare Access; only the owner's address can sign in.
- [ ] Owner checks on a real iPhone in Safari: add to home screen, open in airplane mode, reload a trip.
- [ ] The vision's success criteria are reviewed with the owner, noting any still open (for example "plan one real trip").

## Install on iPhone

1. Open the URL in **Safari** (the browser this was planned and will be checked with) and sign in through Cloudflare Access with the owner's address.
2. Tap **Compartir** (square with an arrow), then **Añadir a pantalla de inicio**, keep the name "Viajes" and tap **Añadir**.
3. Open the app from the new icon once **with a connection**. It may ask to sign in to Access again (the home-screen app can keep its own cookies). Wait a few seconds, so it saves itself for offline use.
4. To check: turn on **modo avión**, close the app from the app switcher, open it again from the icon. Your trips are there with "Sin conexión" at the top.
5. When a new version is published, the app shows "Hay una versión nueva" the next time it opens online; tap **Actualizar** when you are not editing.
6. **When the Access session expires.** The installed app keeps opening from its cache, so nothing asks to sign in; only the update check fails. Online, the app then shows "No se ha podido buscar una versión nueva…" with **Iniciar sesión de nuevo**. The notice asks to save any open edit first, because the link leaves the page. That link opens `/sign-in`, a page the service worker never serves (not precached, excluded from its navigation fallback, `no-store`), so it reaches the network and Access asks to sign in. Access then completes the sign-in on the app's own `/cdn-cgi/access/authorized`, which the service worker also leaves to the network (every `/cdn-cgi/` navigation), so the cookie is set. Then `/sign-in` returns to the app, the check works and "Hay una versión nueva" appears if there is one; nothing updates until **Actualizar**. Trips stay on the device throughout. Offline the notice does not appear, and it hides if the connection drops.

   Checked locally (`e2e/session.spec.ts`, Chromium, with `e2e/fake-access.ts` standing in for Access, including the same-origin `/cdn-cgi/access/authorized` step). **Still to check on a real iPhone**: the home-screen app opens the Access sign-in and comes back to the app (iOS may open it inside the app or hand it to Safari, which has its own cookies), the update is then offered and the trips are still there. A longer Access application session duration (up to one month) makes this rarer.

Trips live in your account (TP-27), so Safari and the home-screen app should show the same trips once signed in (to confirm on the device). The phone keeps a read-only copy for offline viewing. Saves wait for the account to confirm them: a checklist tick or a new activity appears as saved only after the save returns, by design, so nothing is shown as saved before the account stores it. Offline or with an expired session, saves are refused with a message. Trips saved only on this device before sync can be moved into the account from the notice that appears.

## TP-30 day map: checks on a real iPhone

Not covered by automated tests; the owner checks them in Safari and in the home-screen app after the deploy (the map loads tiles from `tile.openstreetmap.org`):

- [ ] Tap **Mapa** on a day with located stops: the sheet opens with the map first, then the numbered list, and "Cerrar" returns focus to **Mapa**.
- [ ] Pan with one finger and zoom with a pinch and with the + and − buttons; the map moves without the page behind it scrolling.
- [ ] Scroll the sheet by touching the list (and the area outside the map): it scrolls, and the map does not move.
- [ ] Markers show their numbers, stays are dashed, and "© Colaboradores de OpenStreetMap" stays visible.
- [ ] A row closes the sheet and focuses that stop on the route.
- [ ] Landscape: rotate the phone with the sheet open; the map does not fill the sheet, and the list can still be reached by touch scrolling.
- [ ] Airplane mode: the sheet shows the whole list and "Sin conexión: los mapas necesitan conexión para abrirse."; back online, the map appears without reopening.

## TP-29 deploy note

- After the deploy, an installed app that has not pressed "Actualizar" cannot save: the Worker answers 426 `outdated-client` (D-110), and the old app shows the generic "Tu cuenta no ha podido guardarlo…" until it updates. Reads keep working. No D1 migration is needed.
- Known limitation: if an old tab or not-yet-updated app and an updated one share the same browser storage, the old one can overwrite the offline copy without approximate times. The server data is intact (old writes are refused) and the updated app shows the right order again on its next online load.
- The owner updates the iPhone app right after the deploy (open it online, tap "Actualizar") and checks the "Hacia las" field with the numeric keypad.

## Deployments

| Date | Commit | URL | Access applied | Verified |
| --- | --- | --- | --- | --- |
| 2026-11-29 | `main` at `157f4f7` (#22, Workers Builds) | `https://travel-planner.<subdomain>.workers.dev` | 13:22:17 UTC, Worker-level application, one Allow policy "Cloudflare account members" (the account has one member, checked through the API) | Through the Cloudflare API: route on, previews off, Builds on `main` only. Unauthenticated `curl` and the iPhone checks still to do (the network used could not reach workers.dev) |
