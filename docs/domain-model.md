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
| Trip | `id`, `destination`, `name?`, `dates` (`{ start, end }` or `null`), `currency`, `activities`, `stays`, `notes`, `contacts`, `dismissedNights`, `createdAt`, `updatedAt` | `name` defaults to the destination for display. `currency` is an ISO 4217 code, `EUR` by default (D-28). An undated trip (`dates: null`) holds only ideas and trip info (D-29). |
| Day | `date`, `number` | **Derived**, not stored: one day per date from `start` to `end`. A day has no data of its own, so changing the trip dates never leaves orphan days. |
| Activity | `id`, `date` (a trip date or `null`), `title`, `time?`, `category?`, `cost?`, `location?`, `links`, `bookingCode?`, `note?`, `createdAt` | Quick-add needs only `title` and an optional `time` (D-26). |
| Idea | An activity with `date: null` | Moving an activity back to ideas only clears `date`; every other field, including `time`, is kept (D-19). |
| Stay | `id`, `name`, `checkIn`, `checkOut`, `checkInTime?`, `checkOutTime?`, `location?`, `phone?`, `bookingCode?`, `links`, `cost?`, `note?`, `createdAt` | Covers the nights from `checkIn` to the night before `checkOut` (D-20). Check-in and check-out stops are derived from it, not stored (D-32). |
| Pinned note | `id`, `text`, `createdAt` | Trip info; independent of the trip dates (D-22, D-40). |
| Contact | `id`, `name`, `phone?`, `email?`, `note?`, `createdAt` | Trip info; call, message, email and copy actions come from these fields. |

Shared value types:

| Type | Shape | Rule |
| --- | --- | --- |
| Category | `'transport' \| 'food' \| 'visit'` | Optional. There is no accommodation category: stays replace it (D-49). |
| Cost | Non-negative integer | Minor units (cents for EUR) of the trip currency, so totals never suffer floating-point rounding. Budget rules (D-25) are computed later, in TP-19. |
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

## Order within a day

**Default (decided):** activities with a time first, in time order; activities without a time last, in creation order (`compareByDefaultOrder`). Ideas are listed newest first. Creation order compares the instants of `createdAt`, not its text, because stored timestamps may carry a UTC offset.

**Manual order (open):** whether a person can place an activity at a chosen position within a day, for example an untimed activity between two timed ones, is still undecided. It matters for the later per-day map (D-18). The model does **not** include a position field yet. Adding one later is a schema migration from version 1 to 2 (an explicit `position` per activity, initialised from the default order), which the versioned format below already supports. Until the decision is made, the default order applies everywhere.

## Persistence contract

Screens depend only on `TripRepository`, never on a storage API. An ESLint rule forbids `localStorage`, `sessionStorage` and `indexedDB` outside `src/persistence`.

```ts
interface TripRepository {
  listTrips(): Promise<Trip[]>                 // [] when nothing is saved
  getTrip(id: Id): Promise<Trip | undefined>   // undefined when not found
  saveTrip(trip: Trip): Promise<void>          // create or replace by id
  deleteTrip(id: Id): Promise<void>            // unknown id is a no-op
}
```

Every operation is asynchronous, even over synchronous storage, so IndexedDB or an HTTP API can implement the same interface without touching screens. Results are copies: changing a returned trip does not change stored data until it is saved.

Failures reject with a `RepositoryError` whose `code` tells the interface what to say:

| Code | Meaning | Expected handling (TP-11) |
| --- | --- | --- |
| `corrupt-data` | Stored data is not JSON or breaks the schema. It is never overwritten. | Recovery message, never a blank screen. |
| `unsupported-version` | Data written by a newer app version. | Ask to update the app; do not overwrite. |
| `invalid-trip` | The trip passed to `saveTrip` breaks an invariant. Nothing is written. | A programming error: fix the use case. |
| `unavailable` | Storage cannot be read (blocked, private mode). | Explain and offer to export what is on screen. |
| `write-failed` | Storage refused the write (quota, blocked). | Persistent message suggesting a backup. |

The contract is a shared test suite (`describeTripRepositoryContract`) that every adapter must pass: empty collection, valid read, replace, copies, delete, invalid trip and corrupt data.

## Stored format

All trips are stored as one versioned document:

```json
{ "schemaVersion": 1, "trips": [ … ] }
```

Reading runs: JSON parse → version check (newer versions are refused) → migrations from the stored version up to the current one → full schema validation. A missing value (nothing saved yet) is an empty collection. JSON backups (TP-15) reuse this envelope.

## Adapter in this ticket

`createKeyValueTripRepository(store, key)` keeps the document under one key of any `getItem`/`setItem` store; `window.localStorage` fits. It exists to test the contract and is deliberately minimal. Since TP-07 the app reads through it (`createBrowserTripRepository`) so routes can show loading, empty, not-found and error states. TP-11 owns the real persistence: recovery screens, save-failure messages and storage limits.
