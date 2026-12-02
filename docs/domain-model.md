# Domain model and persistence contract

Status: proposed in ticket TP-06 (2026-11-23). Builds on the [product vision](vision.md) and the [user journeys](user-journeys.md). Code: `src/domain` and `src/persistence`.

## Principles

- **One aggregate per trip.** A trip owns its activities, ideas, stays and trip info, and is read and saved as a whole. Nothing outside a trip references its parts.
- **Schemas are the types.** Each entity is a [Zod](https://zod.dev) schema; the TypeScript type is inferred from it. The data the app works with is exactly the data that was validated when it was read back.
- **Optional means absent.** Optional fields are left out, never stored as `undefined` or empty strings (`exactOptionalPropertyTypes` plus Zod `exactOptional`). Text fields are trimmed and cannot be empty.
- **Client-generated ids.** Every entity id is a UUID from `crypto.randomUUID()`, so it stays valid when data is synced to a server later.
- **Dates without time zones.** Calendar dates are `YYYY-MM-DD` strings and times are `HH:mm`. A trip day is the same date wherever the app is opened; date arithmetic runs in UTC so daylight-saving changes never shift a day.

## Entities

| Entity | Fields | Notes |
| --- | --- | --- |
| Trip | `id`, `destination`, `name?`, `dates` (`{ start, end }` or `null`), `currency`, `activities`, `stays`, `notes`, `contacts`, `dismissedNights`, `checklist`, `createdAt`, `updatedAt` | `name` defaults to the destination for display. `currency` is an ISO 4217 code, `EUR` by default (D-28). An undated trip (`dates: null`) holds only ideas and trip info (D-29). `checklist` is the trip's task list (TP-26). |
| Day | `date`, `number` | **Derived**, not stored: one day per date from `start` to `end`. A day has no data of its own, so changing the trip dates never leaves orphan days. |
| Activity | `id`, `date` (a trip date or `null`), `title`, `time?`, `approxTime?`, `category?`, `cost?`, `location?`, `links`, `bookingCode?`, `note?`, `createdAt` | Quick-add needs only `title` and an optional `time` (D-26). `approxTime` ("Hacia las", `HH:MM`) is a rough time for ordering and display; an activity never has both `time` and `approxTime` (D-104). Placing an activity with a fixed time drops its `approxTime` (D-108). |
| Idea | An activity with `date: null` | Moving an activity back to ideas only clears `date`; every other field, including `time`, is kept (D-19). |
| Stay | `id`, `name`, `checkIn`, `checkOut`, `checkInTime?`, `checkOutTime?`, `location?`, `phone?`, `bookingCode?`, `links`, `cost?`, `note?`, `createdAt` | Covers the nights from `checkIn` to the night before `checkOut` (D-20). Check-in and check-out stops are derived from it, not stored (D-32). |
| Pinned note | `id`, `text`, `createdAt` | Trip info; independent of the trip dates (D-22, D-40). |
| Contact | `id`, `name`, `phone?`, `email?`, `note?`, `createdAt` | Trip info; call, message, email and copy actions come from these fields. |
| Checklist task | `id`, `text`, `completed` | Trip-wide tasks, kept in the order they were added (TP-26). `text` is trimmed and never blank; `id` is unique within the trip; `completed` is a boolean. Adding or checking a task advances the trip's `updatedAt`; editing the trip or its dates keeps the list. |

Shared value types:

| Type | Shape | Rule |
| --- | --- | --- |
| Category | `'transport' \| 'food' \| 'visit'` | Optional. There is no accommodation category: stays replace it (D-49). |
| Cost | Non-negative integer | Minor units (cents for EUR) of the trip currency, so totals never suffer floating-point rounding. Budget rules (D-25) live in `src/domain/budget.ts` (TP-19). |
| Link | `{ id, url, label? }` | `http` or `https` only, so a stored `javascript:` URL can never become a link (D-21). |
| Location | `{ address?, coordinates?, mapsUrl? }` | At least one field. Coordinates are latitude −90…90 and longitude −180…180. No geocoding (D-16). |
| Dismissed night | Trip date | A night whose "Where are you sleeping tonight?" hint was dismissed (D-33). |

## Invariants

Checked whenever a trip is created, saved or read back:

1. A trip has a destination; its end date is on or after its start date.
2. An activity's `date` is `null` or falls within the trip dates. An undated trip has only ideas.
3. A stay needs a dated trip, falls within the trip dates and checks out after it checks in. Overlapping stays are allowed: the interface warns (D-41).
4. A dismissed night is a night of the trip (any date except the last day).
5. Ids are unique within each collection of a trip, and trip ids are unique in storage.

Rules that change data, such as moving activities to ideas when dates leave the range (D-30), live in the use cases that make the change, which must produce a trip that satisfies these invariants. For TP-10 that use case is `planTripEdit` in `src/domain/tripEdit.ts`:

- Activities whose date leaves the range move to Ideas with all their fields kept.
- Stays outside the new range (or any stay when the dates are removed) block the change.
- Dismissed nights are kept only when `start <= night < end`.

The result is parsed with `tripSchema` as the final guard.

For TP-13 the activity use cases live in `src/domain/activityEdit.ts`: `addActivity` (quick-add on a trip date), `updateActivity` (title, time, category and booking code; every other field kept, cleared optional fields removed) and `removeActivity`. Each sets `updatedAt` to the time of the change and parses the result with `tripSchema`. Screens write the result with `expectedUpdatedAt` set to the version they loaded.

For TP-14, finding activities lives in `src/domain/activityFind.ts`: `matchesFind` (every search term in the title, the booking code or the location address (TP-20), ignoring case and accents, AND any selected category), `compareActivities(sort)` (`'time'` is the default order; `'category'` groups transport, food, visit, then uncategorised, with the default order inside each group; `'cost'` (TP-19) puts the highest cost first and no cost last, with the default order breaking ties) and `findActivitiesOnDay`, which returns a new filtered and sorted array. Nothing is stored: the find state lives in the URL.

For TP-19, `src/domain/budget.ts` holds the budget rules (D-25): `dayCost` (activities placed on the day), `tripBudget` (`activities`, `stays`, `total` = placed activities + stays counted whole, `ideas` apart) and `sumCosts`; each sum is `null` when no item has a cost. `updateActivity` also sets or removes `cost` and `location`. For TP-20, `src/domain/location.ts` reads the location field (`parseLocationInput`: coordinates, a Google Maps link or a free address) and builds the "Abrir en…" web links (`mapsLinks`). For TP-22, `src/domain/links.ts` reads a typed link (`parseLinkUrl`: `http(s)` only, `https://` added to a bare domain, a dotted host) and gives the text a link shows (`linkText`: its label or its domain); `updateActivity` replaces `links` when the details carry them. Search also matches the location address (TP-20) and each link's label and domain (TP-22).

For TP-21, ideas use the same activity use cases: `addActivity` with `date: null`, `placeActivity` (a trip date and the chosen time; every other field kept), `returnToIdeas` (only `date` cleared) and `restoreActivity` (undo). `findIdeas` in `activityFind.ts` applies the find state to ideas (newest first by default).

For TP-23, `src/domain/stays.ts` holds the stay use cases (`addStay`, `updateStay`, `removeStay`, `restoreStay`, `dismissNight`) and the night rules (`staysOnNight`, `stayNightCount`, `stayOverlaps`, `isNightToCover`, `nightsToCoverCount`, `dayStops` for check-in and check-out stops). Night counts use intervals, never lists of dates. `src/domain/contact.ts` reads phones and emails (`parsePhone`, `parseEmail`) and builds `tel:`, `https://wa.me/` and `mailto:` links (`phoneLinks`, `emailHref`).

For TP-24, `src/domain/tripInfo.ts` adds, updates, removes and restores pinned notes and contacts. They never depend on the trip dates (D-40).

## Order within a day

**Default (decided):** activities are ordered by `time ?? approxTime`, earliest first; at the same minute a fixed `time` comes before an `approxTime`. Activities with neither come last, in creation order (`compareByDefaultOrder`). When two creation instants are equal, the activity `id` decides, so the order is total and never depends on array order (TP-14). Ideas are listed newest first. Creation order compares the instants of `createdAt`, not its text, because stored timestamps may carry a UTC offset. `dayStops` merges approximate stops among the stay check-out and check-in stops (D-109). "Siguiente" (TP-28) ignores approximate times. Details: [TP-29](tp-29-day-order.md).

**Manual order (decided, TP-29, D-104):** there is no position field. A person places an untimed activity between timed ones by giving it an approximate time ("Hacia las"), so the order stays derived and the model needs no ordering migration.

## Persistence contract

Screens depend only on `TripRepository`, never on a storage API. An ESLint rule forbids `localStorage`, `sessionStorage` and `indexedDB` outside `src/persistence`.

```ts
interface TripRepository {
  listTrips(): Promise<Trip[]>                          // [] when nothing is saved
  getTrip(id: Id): Promise<Trip | undefined>            // undefined when not found
  saveTrip(trip: Trip, options?: WriteOptions): Promise<void>   // create or replace by id
  deleteTrip(id: Id, options?: WriteOptions): Promise<void>     // unknown id is a no-op unless a version is expected
  setAsideDamagedData(): Promise<{ key: string } | null>        // copy corrupt data aside and mark it; never deletes the main key
  importTrips(writes: ImportWrite[]): Promise<void>             // validate, guard and write every trip in one step, or none
  lastExportAt(): Promise<string | null>                        // time of the last export; null when never or unreadable
  recordExport(at: string): Promise<void>                       // remember an export; best effort
}

interface WriteOptions {
  expectedUpdatedAt?: string | null   // string: the trip must exist with this `updatedAt`; null: it must not exist
}
```

Every operation is asynchronous, even over synchronous storage, so IndexedDB or an HTTP API can implement the same interface without touching screens. Results are copies: changing a returned trip does not change stored data until it is saved.

Without `options` a write is unguarded. With `expectedUpdatedAt` the adapter compares the stored trip first and refuses the write when it differs. `setAsideDamagedData` resolves the new key, or `null` when nothing is stored, the data is readable or it comes from a newer version; nothing is touched then.

`importTrips` takes one `ImportWrite` (`{ trip, expectedUpdatedAt }`, guarded as in `WriteOptions`) per trip. It validates every trip, checks every guard against one read and writes the whole collection once, so any `invalid-trip`, `conflict` or `write-failed` leaves the stored data untouched. A write whose trip is already stored with exactly its `updatedAt` is skipped before the guards are checked, so repeating an import that was applied succeeds and stores each trip once; a different stored version still conflicts. `recordExport` never rejects: a refused write only keeps the previous time.

Failures reject with a `RepositoryError` whose `code` (and, for two codes, `reason`) tells the interface what to say:

| Code | Reason | Meaning | What the app does |
| --- | --- | --- | --- |
| `corrupt-data` | — | Stored data is not JSON or breaks the schema. It is never overwritten. | Names the cause and offers "Empezar de nuevo…", which sets the data aside (never deletes it). |
| `unsupported-version` | — | Data written by a newer app version. | Asks to update the app. Never overwritten and never set aside. |
| `invalid-trip` | — | The trip passed to `saveTrip` breaks an invariant. Nothing is written. | A programming error: fix the use case. Generic message. |
| `unavailable` | — | Storage cannot be read (blocked, private mode). | Names the cause: storage blocked or unreadable. |
| `write-failed` | `quota` | Storage is full. | Persistent message "storage full"; the form or offer stays so the person can retry. |
| `write-failed` | `blocked` | The browser blocked the write. | Persistent message "storage blocked"; same retry. |
| `write-failed` | `server` | The sync server refused or failed a write (HTTP adapter). | Persistent message "could not save on the server"; same retry. |
| `unavailable` | `server` | The sync server failed a read. | Same message as a failed write, worded for reading. |
| `offline` | — | The network or server cannot be reached (HTTP adapter). | Shows the cached trips read-only and says they may be out of date. |
| `session-expired` | — | The sign-in session ended (401 or an Access redirect). | Asks to sign in again; nothing is lost on screen. |
| `conflict` | `stale` | The stored trip has another `updatedAt`: changed elsewhere. | Tells the person it changed elsewhere; the pending change stays on screen. |
| `conflict` | `gone` | The trip was expected but is missing: deleted elsewhere. | Same, worded for a deleted trip. |
| `conflict` | `exists` | A trip with this id must not exist yet but does. | New trip shows the generic save-failure message. Undo treats an identical stored trip as restored; otherwise it shows the restore failure. |

The contract is a shared test suite (`describeTripRepositoryContract`) that every adapter must pass: empty collection, valid read, replace, copies, delete, invalid trip, corrupt data, conflicts (`stale`, `gone`, `exists`) and set-aside, `importTrips` (all-or-nothing, guards) and the last-export time.

## Stored format

All trips are stored as one versioned document:

```json
{ "schemaVersion": 3, "trips": [ … ] }
```

Versions:

- **1 (MVP):** trips without `checklist`.
- **2 (TP-26):** every trip has a `checklist` array (possibly empty). Migration 1 → 2 gives each version 1 trip `checklist: []` and leaves the other fields untouched. Other values are not rewritten, so a malformed trip still fails validation. Reading a version 1 document never writes it: the stored bytes stay as they were until the next successful save, which writes version 2. Backups follow the same rule: a version 1 backup imports with empty checklists, and a version 2 backup keeps every task and its state. The version boundary stops an older tab from saving an envelope whose checklist it cannot preserve, so it refuses version 2 data as newer.
- **3 (TP-29):** activities may carry `approxTime`. Migration 2 → 3 is the identity: no stored value changes, and old trips keep their order. Version 3 data is refused by older tabs as newer. The server enforces the same boundary on writes: every API write sends `x-schema-version`, and the Worker answers 426 `outdated-client` when it is missing or lower (D-110). Reads are not affected.

Reading runs: JSON parse → version check (newer versions are refused) → migrations from the stored version up to the current one → full schema validation. A missing value (nothing saved yet) is an empty collection. JSON backups (TP-15) are this envelope in a downloaded file: exporting serializes it, and importing runs the same parse, version check, migrations and validation, plus a check that trip ids, activity ids and checklist task ids are unique. A file with no trips is refused (`empty`) and a zero-byte file is `not-a-backup`; the import button refuses files over 20 MB (`too-large`) before reading them.

Damaged data that the person sets aside is copied unchanged to a side key, `<key>:damaged-<ISO timestamp>-<suffix>` (for example `travel-planner:data:damaged-2026-11-24T10:00:00.000Z-1a2b3c4d`; the suffix is 8 random hex characters, so copies never overwrite each other), and is never deleted. A marker key, `<key>:set-aside`, holds the name of the last side key.

The time of the last export is kept apart from the trips under `<key>:last-export` (an ISO timestamp; an unreadable value counts as never). Export does not touch the trips document.

## Local adapter

`createKeyValueTripRepository(store, key)` keeps the document under one key of any `getItem`/`setItem` store; `window.localStorage` fits. The app reads and writes through it (`createBrowserTripRepository`).

- **One synchronous block.** A save or delete reads the document, checks `expectedUpdatedAt`, and writes inside one synchronous step. Nothing can run between the check and the write in the same tab.
- **Cross-tab limit.** Another tab can still write between two reads, because `localStorage` has no lock. The guard narrows the window to that one block; it does not close it, and there is no live notice when another tab changes data.
- **Set-aside never deletes.** `setAsideDamagedData` writes the copy under a fresh side key, then the `<key>:set-aside` marker with that key's name. It never removes or overwrites the main key, because `localStorage` has no compare-and-delete and another tab may save at any moment. Reading treats a damaged main value byte-identical to the marked copy as an empty collection (the marker is consulted only when parsing fails with corrupt data, and only if it names a `<key>:damaged-` key; valid and newer-version data never read it); any other main value (another tab's save) is parsed normally. The next successful save overwrites the damaged text, which stays in the side copy. If the copy or the marker cannot be written (for example the storage is full) the call rejects with `write-failed`; the main key is untouched and still reads as damaged. Repeating a set-aside for text that is already marked resolves the existing copy and writes nothing. The copy needs free space.
- **Write failures.** A quota error (`QuotaExceededError` and the Firefox variants) becomes `write-failed` with reason `quota`; any other refusal is `blocked`.
