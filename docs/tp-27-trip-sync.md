# TP-27 — Sync trips across devices

Status: design (2026-11-30), reviewed by a builder check; approved by the owner on 2026-11-30. Ticket notes and decisions in Spanish live in the vault (`Output/Issues/TP-27.md`, `Wiki/Decisiones y pendientes.md`).

## Intent

The owner plans trips on the computer and uses them on the phone (and the other way round). Today each browser keeps its own copy in `localStorage`, and moving trips means exporting and importing JSON files (TP-15). TP-27 makes both devices read and edit the same trips, stored privately behind the existing Cloudflare Access protection, without copying files.

## Scope agreed with the owner

- **One account, two devices.** The owner signs in through Cloudflare Access on the phone and the computer; both see the same trips.
- **Online only for edits.** With a connection, every read comes from the account and every save goes to it. There is no offline edit queue in this cut (owner decision, 2026-11-30).
- **Offline read.** Without a connection the app shows the last copy it loaded for that account, read-only, and says so.
- **Explicit import of local trips.** Trips already saved in this browser are not uploaded silently. The app offers to add them to the account; the import can be retried after a failure without creating duplicates.
- **Concurrent changes are detected.** If a trip changed (or was deleted) on the other device since it was loaded, saving is rejected, nothing remote is overwritten, and the person can reload the trip.

### Non-goals

- Editing offline and syncing later (edit queue, background sync, merge of concurrent edits).
- More than one account in the product: no sign-up, account switcher or sharing. Isolation between accounts is still enforced and tested (see Authorization).
- Real-time push between devices (WebSockets, polling while visible).
- Deleting or migrating the old `localStorage` document automatically.
- Server-side attachments, link previews or any other backend feature.

### Anti-goals (a failure even if it "works")

- A save that looks successful while the account did not store it.
- A save from a stale screen that silently overwrites a newer change from the other device.
- Trips from the browser lost, overwritten or duplicated by the import, including on retry.
- Any request reaching trip data without a verified Cloudflare Access identity, or reaching another account's trips.

## Approaches considered

| Option | Trade-offs | Outcome |
| --- | --- | --- |
| **Cloudflare Access JWT + D1** | Reuses the deployed Access protection; no passwords or sessions to build. D1 (SQLite) gives conditional writes and transactional batches, migrations with `wrangler`, data inspectable with SQL. Needs handling of an expired Access session on `fetch` and a dev-only identity. | **Chosen by the owner, 2026-11-30** |
| Access JWT + one Durable Object per account | Strong consistency and a path to real-time later; more code and harder to inspect for a single-account app. | Not chosen |
| Own auth (passkeys / email link) in the Worker | Full control and multi-account ready; sessions, recovery and attack surface the scope does not need. | Rejected |
| External provider (Supabase, Firebase; D-08 Fastify + PostgreSQL) | Auth and database together, but data leaves Cloudflare and adds a second sign-in on top of Access. | Rejected |
| Workers KV / R2 as the store | KV is eventually consistent with no conditional write (cannot detect conflicts); R2 conditional puts work but one object per trip is clumsy. | Rejected |

## Design

### Overview

```
Phone / computer browser
  App ── TripRepository (HTTP adapter) ──fetch /api/*──► Cloudflare Access ──► Worker
   │          │                                                         │  verify JWT → accountId
   │          └─ offline cache per account (localStorage, read-only)    │  validate with tripSchema
   └─ legacy local document (travel-planner:data) ── import ──►         └─ D1: trips(account_id, id, …)
```

The Worker that serves the static assets gains a small API under `/api/*` (`run_worker_first` for that path only) and a D1 binding. Screens keep talking to `TripRepository` through `useTripRepository()`; only `main.tsx` chooses the HTTP adapter.

### Authentication

- Access already sits in front of every request with an owner-only policy (D-85). For each `/api/*` request the Worker verifies the `Cf-Access-Jwt-Assertion` header: signature against the team's public keys (`https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`), `aud` equal to the Access application's tag, `iss` equal to the team domain, and expiry. Team domain and audience are Worker variables, not secrets.
- The account id is the token's `sub`. It never comes from the URL, query or body.
- Any missing or invalid token gets `401` with no data. The check fails closed: if the JWT configuration is missing, the API answers `500` instead of skipping the check.
- **Local development and tests:** Access does not exist locally. A fixed development identity is accepted only when the JWT configuration is absent and an explicit local-only variable (in `.dev.vars`, git-ignored, never in `wrangler.jsonc`) is set. Worker tests sign tokens with a test key pair instead.
- **Expired Access session:** Access answers an API `fetch` with a redirect to its sign-in page, not a `401`. The adapter sends API requests with `redirect: 'manual'` and maps an opaque redirect (or a `401`) to a `session-expired` error. The UI then offers the existing "Iniciar sesión de nuevo" link to `/sign-in` (TP-18), after asking to keep any unsaved edit.

### Authorization

- Every SQL statement filters by `account_id = ?` bound to the verified `sub`. There is no endpoint that accepts an account id.
- The primary key is `(account_id, id)`, so each account has its own id space: a trip id that exists in another account behaves exactly like a missing one (`404` on read, `gone` on guarded writes, a create stores a separate trip under the caller's account and never touches the other). No response reveals that the id exists elsewhere.
- The server validates every incoming trip with the shared `tripSchema` (and the same domain rules as the local adapter) and rejects invalid bodies with `400` without writing. Request bodies have a size limit.
- Production has one account (the Access policy admits only the owner). Isolation is proved by Worker tests with two signed identities: neither can list, read, save, delete or import the other's trips.

### Storage (D1)

- One table, `trips`: `account_id TEXT`, `id TEXT`, `updated_at TEXT`, `data TEXT` (the trip as JSON, validated), `PRIMARY KEY (account_id, id)`. Created by a `wrangler d1` migration in the repository.
- **Concurrency token stays `updatedAt`.** The existing contract (`WriteOptions.expectedUpdatedAt`, conflict reasons `stale` / `gone` / `exists`) is kept unchanged. The guard is an equality check, not an ordering, so device clock skew cannot cause a false accept; `stampNow` already makes every new stamp strictly later than the previous one, so two devices editing from the same version always produce different stamps.
- Guarded save: `UPDATE … WHERE account_id = ? AND id = ? AND updated_at = ?`; zero rows changed → re-read to tell `stale` from `gone`. Create (`expectedUpdatedAt: null`): `INSERT` that fails on an existing key → `exists`. Unguarded writes remain possible for parity with the contract.
- Delete is a hard delete, guarded the same way. The in-app undo (recently deleted) restores with `expectedUpdatedAt: null`, which recreates the trip unless the other device recreated it meanwhile.
- `importTrips` runs as one D1 batch (all or nothing), with every guard checked inside it.

### Client: the HTTP repository

A new adapter in `src/persistence` implements `TripRepository` over `/api/*` and passes the shared `tripRepositoryContract` tests (against a fake fetch backed by the same rules).

- **Reads** (`listTrips`, `getTrip`) go to the API. Each successful list refreshes the offline cache for that account.
- **Offline reads:** when the request fails because there is no connection, reads fall back to the cache and the app shows that it is offline and showing the copy from a given time (extends the TP-25 notice). With no cache, the existing "needs connection" state applies.
- **Writes** never touch the cache first. A write succeeds only after the API confirms it; on success the cache is updated. Without a connection a write rejects with a new `offline` error; a server failure rejects with `write-failed`. The UI keeps the form and its values, shows the error, and nothing is shown as saved.
- **New error codes** in `RepositoryErrorCode`: `offline` and `session-expired`. Existing codes and reasons keep their meaning; `write-failed` gains a `server` reason.
- `lastExportAt` / `recordExport` stay on the device (backups are per device). `setAsideDamagedData` applies to the cache only.
- The cache lives in a new key per account (for example `travel-planner:cache:<accountId>`), separate from the old `travel-planner:data` document so the cache never overwrites trips that have not been imported. The account id for the key comes from a small `GET /api/me`, and the device remembers the last account id it saw. On a cold start without a connection (the home-screen app opened offline), the app shows that account's cache read-only; with no remembered account or no cache, the "needs connection" state applies (builder-check call).
- **Refresh on return:** when the app becomes visible again or the connection comes back, screens that show trips reload them. Open edit forms keep their loaded version, so a save after the other device's change hits the conflict path instead of overwriting.

### Importing local trips

- On start, if the legacy `travel-planner:data` document holds trips that are not in the account, Mis viajes shows a persistent notice: "N viajes guardados solo en este dispositivo", with **Añadir a mi cuenta**. Nothing is uploaded until the person confirms.
- **Which local trips are pending (builder-check call):** the device keeps its own record of imported local trips per account (local id and `updatedAt`, for example under `travel-planner:imported:<accountId>`). A local trip is pending when it is not in that record and the account has no trip with the same id and `updatedAt`. The record is written when an import succeeds, so trips imported as a copy or as a replacement, or edited later on either device, are not offered again. The legacy document is no longer edited once sync is on, so its versions stay stable.
- A pending local trip whose id exists in the account with a different version is a conflict: the person chooses per trip between keeping both (copy) and replacing, reusing the TP-15 import dialog and `planImport`.
- **Retry without duplicates:** the import plan (including copy ids and replacement stamps) is saved on the device before it is sent. A retry resends the same plan. For `importTrips` only (in every adapter, so the shared contract covers it), a write whose exact trip (same content, not only the same id and `updatedAt`, since two devices can stamp the same time) is already stored counts as already applied, so a retry after a lost response succeeds instead of failing with `exists` or creating a second copy. The saved plan also carries an `importId` (uuid). `POST /api/import` accepts it, and the Worker stores `(account_id, import_id)` in `import_receipts` (migration `0002_import_receipts.sql`) in the same batch as the trips; a request whose receipt this account already has answers `204` without writing or checking guards, so a retry still succeeds after another device edited the imported copy. The TP-15 JSON import sends no `importId`. `saveTrip` and `deleteTrip` keep their current guards.
- **When the account moved on (builder-check call):** if a retry is rejected with `stale` or `gone` (the other device changed or deleted a trip the plan replaces), or the legacy document changed since planning, the saved plan is dropped and the import is planned again from the current account, showing the conflict choices again. Nothing is written by the rejected attempt, because the batch is all or nothing.
- On success the notice disappears and the old document stays untouched on the device (never deleted automatically). On failure the notice stays, with the error and a retry.
- The existing JSON import (TP-15) keeps working and now writes to the account.

### Copy

All new and changed copy goes to `src/shared/strings.ts`. The conflict texts that say "otra pestaña" become device-neutral (for example "en otro dispositivo o pestaña"). New texts: offline read-only notice with the copy time, offline save error, session expired on save, import notice, import progress, success and failure.

### Service worker

`/api/*` must always reach the network: it is not precached, there is no runtime caching for it, and it is added to the navigation fallback denylist next to `/sign-in` and `/cdn-cgi/`.

### Folders

A new top-level `worker/` folder holds the Worker (API routes, JWT verification, D1 access). It may import from `src/domain` (schemas and rules) and nothing from `src/features`, `src/app` or `src/persistence`. `docs/architecture.md` records the boundary.

## Acceptance criteria

Automated (Vitest for domain, adapter and Worker; Playwright for journeys):

1. **Phone → computer:** a trip created in one browser context (iPhone 13 profile) appears in a second context (desktop) of the same account after it opens the app.
2. **Computer → phone:** a trip edited in the desktop context shows the change in the phone context when it becomes visible again with a connection.
3. **Failed save:** when the API refuses or cannot be reached, the edit form shows the error, keeps the values, and the change appears neither on reload nor as saved.
4. **Concurrent change:** with one trip open in both contexts, a save on one and then a save on the other shows the "changed elsewhere" message with **Recargar el viaje**; the first change is still stored. A trip deleted on one context shows "ya no existe" when saved on the other.
5. **Import retries:** importing local trips adds them to the account; repeating it after a failure or after a lost response leaves each trip exactly once; conflicting ids follow the person's copy / replace choice.
6. **Account isolation:** Worker tests with two signed identities show neither account can list, read, save, delete or import the other's trips; requests without a valid token get `401` and no data.
7. **Offline read:** after a load, going offline still shows the trips read-only with the offline notice; trying to save shows the offline error.
8. **Session expired:** an API request answered by an Access redirect shows the sign-in option and saves nothing.
9. `npm run check` passes, plus the relevant E2E specs (journeys, offline, session, accessibility audit).

## Rollout (owner decision, 2026-11-30)

Fixed order, no fallback to `localStorage`: a misconfigured API shows its error instead of silently keeping trips on the device.

1. Before merging, the owner creates the production D1 database; its `database_id` goes into `wrangler.jsonc` in the PR.
2. The owner sets the Worker variables (Access team domain and application audience) in the dashboard.
3. Migrations run before the new code serves traffic: the Workers Builds deploy command applies `wrangler d1 migrations apply --remote` before `wrangler deploy`, so a failed migration stops the deploy.
4. Only then is the PR merged (with the owner's authorization). `docs/release.md` records these steps as a checklist.

Deploy-time checks (by the owner, after the authorized deploy): `curl` to `/api/trips` without Access answers a redirect to Access, the app loads the account's trips, the local-trip import works, and the phone → computer → phone round trip works on the real devices.

## Pending manual verification (carried over)

- MVP checks on a physical iPhone (TP-16/TP-18 release checklist in `docs/release.md`), still not done.
- VoiceOver pass for the trip checklist (TP-26), still not done.
- New for TP-27: the round trip between the real phone and computer through Access, and the expired-session flow on the home-screen app.

## Left to the builder

- Exact API routes and status codes beyond those named here, request size limit, and how the adapter detects "no connection" versus a server error.
- Whether to run the Worker locally through `@cloudflare/vite-plugin` (so `npm run dev` and the E2E preview include the API and a local D1) or another setup, as long as E2E covers the API.
- JWT library (`jose` or Web Crypto directly) and Worker test setup (`@cloudflare/vitest-pool-workers` or equivalent).
- How the refresh-on-return signal reaches screens (context counter, event, or repository subscription).
