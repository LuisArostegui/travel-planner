# travel-planner
A modern travel planning app to organise trips, create day-by-day itineraries, and manage activities in one place. Built with React, TypeScript, and Tailwind CSS.

## Getting started

Requirements: Node.js 22.23.5 (pinned in `.nvmrc`; any 22.x from 22.22.2 works) and npm, which ships with Node.

```bash
fnm use        # or: nvm use
npm ci         # clean install from package-lock.json
npm run dev    # start the dev server at http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server with hot reload. |
| `npm run dev:api` | Apply the local D1 migrations and run the Worker API with `wrangler dev` at `http://localhost:8787`. Run it alongside `npm run dev`: Vite proxies `/api` to it. |
| `npm run typecheck` | Type-check the app and the Vite config (`tsc -b`, `strict: true`). |
| `npm run lint` | Lint with ESLint (typescript-eslint strict type-checked rules, React hooks). |
| `npm run format` / `npm run format:check` | Format with Prettier, or only check formatting. |
| `npm test` / `npm run test:watch` | Run unit and component tests with Vitest and React Testing Library, once or in watch mode. |
| `npm run build` | Type-check, then build for production into `dist/`. |
| `npm run preview` | Serve the production build locally. |
| `npm run check` | Run every CI step in order: typecheck, lint, formatting, tests, build. |
| `npm run preview:e2e` | Apply the migrations to a local D1 in `.wrangler/e2e` and serve the Worker with `wrangler dev` on port 4173. Used by `npm run test:e2e`, which builds first. |
| `npm run test:e2e` | Build, serve the production build through `wrangler dev` with a local D1 and run the Playwright end-to-end tests (Chromium and mobile WebKit). Run `npx playwright install chromium webkit` once first. |
| `npm run deploy:dry-run` | Build and package the Worker with `wrangler deploy --dry-run` without publishing. |
| `npm run preview:worker` | Build and serve `dist/` through Wrangler's local Workers runtime (`http://localhost:8787`), with the production SPA fallback and `_headers`. |

For the API locally, copy `.dev.vars.example` to `.dev.vars` (gitignored). It sets `DEV_ACCOUNT_ID`, the local account the Worker uses when the Access variables are not set, and only for requests to `localhost` or `127.0.0.1`; the deployed Worker reads `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` from the Cloudflare dashboard instead. See [docs/release.md](docs/release.md).

### Continuous integration

GitHub Actions (`.github/workflows/ci.yml`) runs `npm ci` and then typecheck, lint, formatting, tests and build on every pull request and on pushes to `main`. A second job runs the Playwright end-to-end tests and uploads the report and traces when they fail. CI only checks: it publishes and deploys nothing. Deployment is done by Cloudflare Workers Builds on every push to `main`, behind Cloudflare Access; see [docs/release.md](docs/release.md) (TP-18).

Tests describe what the person sees and does (queries by role and visible text), not component internals.

### Tooling choices

- **npm** as package manager: it ships with Node, so a clean machine and CI need nothing else; `package-lock.json` is committed and installs use `npm ci`.
- **Node 22**: the minimum several dependencies require (`^22.12` for Vite and Vitest, `>=22.22` for React Router and jsdom), and an LTS line.
- **TypeScript 6.0** rather than 7.0: typescript-eslint, used for linting, supports TypeScript up to 6.0. Upgrade once it supports 7.
- **Zod** validates domain data and stored data; domain types are inferred from its schemas.
- **React Router 8** (declarative mode) and **Tailwind CSS 4** with the approved design tokens; fonts are self-hosted with Fontsource.
- Interface copy is Spanish and lives in `src/shared/strings.ts`; code and documentation are in English.

## Documentation

- [Product vision and MVP scope](docs/vision.md)
- [User journeys and information architecture](docs/user-journeys.md)
- [Responsive wireframes and design foundations](docs/design-foundations.md)
- [Domain model and persistence contract](docs/domain-model.md)
- [Frontend architecture: folders, routes, layout and tokens](docs/architecture.md)
