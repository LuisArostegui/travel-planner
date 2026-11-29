# Release and deployment

Status: written in TP-18 (2026-11-28). Hosting: Cloudflare Pages, direct upload with `wrangler` (decision in [the MVP release design](tp-16-17-25-18-mvp-release.md)).

## Reproducible build

- Node from `.nvmrc` (22.23.5) and the committed `package-lock.json`: `npm ci`, then `npm run build`.
- Output is `dist/`: `index.html`, hashed files in `dist/assets/`, the service worker `sw.js`, `manifest.webmanifest`, icons and `_headers`.
- No environment variables or secrets: the app has no backend and calls no external service.

## Hosting

| Item | Value |
| --- | --- |
| Host | Cloudflare Pages, project `travel-planner` |
| URL | `https://travel-planner-<suffix>.pages.dev` (the exact name is assigned when the project is created; recorded below after the first deploy) |
| HTTPS | Always on for `*.pages.dev` |
| Deep links | No top-level `404.html`, so Pages serves `index.html` for any path that is not a file (its single-page-app default). `/trips/<id>` reloads into the app |
| Headers | `public/_headers`: `no-cache` for `/` (Pages serves `index.html` there), `sw.js` and the manifest so updates are found; `immutable` for `/assets/*` |

## Deploy

One-time, by the owner: `npx wrangler login` (opens Cloudflare in the browser).

```bash
npm ci
npm run deploy
```

`npm run deploy` builds and runs `wrangler pages deploy dist --project-name travel-planner --branch main`. The first run asks to create the project (production branch `main`).

## Checks after each deploy

1. `curl -sI <URL>` and `curl -sI <URL>/trips/00000000-0000-4000-8000-000000000000`: both `200`, `content-type: text/html`, served over HTTPS.
2. `curl -sI <URL>/sw.js` and `<URL>/manifest.webmanifest`: `200` with `cache-control: no-cache`. Check once that the service worker installs although Pages redirects `/index.html` to `/` (the offline E2E with `BASE_URL`).
3. End-to-end against the real URL: `BASE_URL=<URL> npx playwright test e2e/journeys.spec.ts --project=chromium` (create → save → reload → export).
4. On the phone: the checks under "Install on iPhone".

## Release checklist

A release is ready only when every line has evidence:

- [ ] `npm run check` passes (typecheck, lint, format, unit and component tests, build).
- [ ] `npm run test:e2e` passes from a clean checkout (`git clone`, `npm ci`, `npx playwright install chromium webkit`).
- [ ] CI is green on the PR (jobs `check` and `e2e`).
- [ ] axe reports no serious or critical issue and no screen scrolls sideways from 360 to 1440 px (`e2e/a11y.spec.ts`).
- [ ] Owner checks on a real iPhone in Safari: add to home screen, open in airplane mode, reload a trip.
- [ ] The vision's success criteria are reviewed with the owner, noting any still open (for example "plan one real trip").

## Install on iPhone

1. Open the URL in **Safari** (the browser this was planned and will be checked with).
2. Tap **Compartir** (square with an arrow), then **Añadir a pantalla de inicio**, keep the name "Viajes" and tap **Añadir**.
3. Open the app from the new icon once **with a connection** and wait a few seconds, so it saves itself for offline use.
4. To check: turn on **modo avión**, close the app from the app switcher, open it again from the icon. Your trips are there with "Sin conexión" at the top.
5. When a new version is published, the app shows "Hay una versión nueva" the next time it opens online; tap **Actualizar** when you are not editing.

Data lives only on that phone. On iOS the home-screen app may keep its storage apart from Safari's (to confirm on the device): if trips made in Safari do not appear in the app, export them with "Exportar todo" in Safari and import the file in the app.

## Deployments

| Date | Commit | URL | Verified |
| --- | --- | --- | --- |
| — | — | — | — |
