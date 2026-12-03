# User journeys and information architecture

Status: agreed on 2026-11-23 (ticket TP-02). Builds on the [product vision](vision.md).

The interface is in Spanish, with all strings kept in one place so it can be translated later. The labels in this document are English working names; the final Spanish copy is written with the interface.

## Flow principles

- **Fast before complete.** Ask only for what is essential; everything else can be added later. This is what makes success criterion 1 achievable.
- **Autosave.** Every change is saved immediately. There is no global save button. Exception: Edit trip uses one form with "Guardar cambios", so date and currency warnings can be read before anything is written (TP-10).
- **One place per task.** Global navigation only leads to the trip list and to creating a trip; everything else happens inside a trip.
- **Focus always lands somewhere sensible** after creating, adding, moving or deleting, so every journey works with the keyboard alone.

## Journey 1: create a trip and add activities

**Who and when:** first visit, no trips saved.

| Step | Screen | The person | The app |
| --- | --- | --- | --- |
| 1 | My trips (empty) | Reads the message and selects "New trip" | Empty state explains what to do. Secondary action: "Import a backup". |
| 2 | New trip | Types a destination and, optionally, start and end dates | Only the destination is required. Dates are optional but go together, and the end cannot be before the start. Optional: trip name (defaults to the destination) and currency (defaults to euro). Validates on blur and on submit. |
| 3 | New trip | Selects "Create trip" | Saves the trip, creates one day per date and opens the trip. Without dates, the trip opens with only the Ideas list and a hint to add dates when known. |
| 4 | Trip | Sees the empty route | The route line draws itself day by day. Focus moves to the destination heading. Day 1 shows the quick-add field. |
| 5 | Trip, day 1 | Types "Torre de Belém", optionally a time, and presses Enter | The activity appears in time order (untimed last). The field clears and keeps focus for the next one. Screen readers hear "Activity added to day 1". |
| 6 | Trip, day 1 | Opens "More details" on an activity | It expands in place with category (optional), cost, location, links, booking code and note. Closes with "Done" or Escape. |
| 7 | Trip, days 2 and 3 | Repeats step 5 | Day and trip totals update (budget rules in the vision). |

**Alternative paths:** missing destination, only one date, or end before start show an error next to the field and move focus to the first error. "Cancel" returns to My trips without creating anything. Reloading keeps everything. If saving fails, a persistent message names the cause (storage full, blocked or unreadable), without losing what is on screen. If the saved data is damaged, My trips says so and offers "Start over…", which sets the data aside in the browser instead of deleting it.

## Journey 2: turn an idea into a stop

**Who and when:** before the trip, with or without dates.

| Step | Screen | The person | The app |
| --- | --- | --- | --- |
| 1 | Trip, Ideas | Types "Oceanário" in the Ideas quick-add field | Same as journey 1, without a day. The idea appears at the top of the list; it can carry cost, links, location and note. |
| 2 | Trip, Ideas | Reviews the list and deletes ideas no longer wanted | Deleting is immediate, with "Undo" for a few seconds. Ideas look like loose stops, not attached to the line. Their costs go to the "in ideas" subtotal. |
| 3 | Trip, Ideas | Selects "Place on a day…" | A dialog lists the trip days (date and number of activities) with an optional time field. If the trip has no dates, it asks to add them first. |
| 4 | Dialog | Picks day 2 and, optionally, 16:00 | The idea leaves Ideas and joins day 2 in time order. On desktop it visibly attaches to the line. On mobile the person stays in Ideas, with a message "Placed on day 2" and "Undo" and "Show on route" actions. Its cost moves from "in ideas" to the day and trip totals. |
| 5 | Trip | Changes their mind | "Move back to ideas" on the activity keeps all its data, including the time. |

Search and filters include ideas, marked as such. After placing an idea, focus moves to the next idea so sorting can continue.

## Journey 3: change accommodation mid-trip

**Example:** Lisbon, 12–16 March. Three nights at Hotel Alfama (12 → 15), one in an apartment in Belém (15 → 16). Works the same for a change of city.

| Step | Screen | The person | The app |
| --- | --- | --- | --- |
| 1 | Trip | Selects "Add stay" (trip actions, the empty slot on a night without a stay, or a night in the "N nights to cover" list) | Opens the stay form; from a night slot, check-in is prefilled. Undated trips must get dates first. |
| 2 | Stay form | Enters name, check-in and check-out; optionally times, address, phone, booking code, links, cost and notes | Name and both dates are required. Dates must be within the trip and check-out after check-in. |
| 3 | Trip | Saves | A band appears next to the route from the 12th to the 15th, named at its start. Its cost adds to the trip total only. |
| 4 | Trip | Adds the second stay, 15 → 16 | The 15th is a changeover day: one band ends and the next starts. |
| 5 | Trip, day 15 | Reads the changeover day | "Check-out · Hotel Alfama" and "Check-in · Apartment Belém" appear as automatic stops among the activities, in time order. Untimed check-out goes first in the day and untimed check-in last. They are not editable as activities, have no cost and open the stay. |
| 6 | Trip | Selects a band | The stay sheet opens: address with "Open in…", call, WhatsApp, copy booking code, links and notes; edit or delete from there. |

**Alternative paths:** overlapping nights show a warning but do not block saving. Deleting a stay offers "Undo" and does not affect activities. Nights without a stay (except the last) show a "Where are you sleeping tonight?" slot, and the trip shows "N nights to cover", a button that opens the list of those nights (with the dates in the button when there are three or fewer); choosing a night opens the stay form with that night as check-in. Each slot can be dismissed with "Not needed". With search or filters active, check-in and check-out stops are hidden. On mobile, the band becomes a thin "Sleeping at Hotel Alfama" line at the top of each day; tapping it opens that stay's sheet.

**Overlapping stays:** when two stays share a night, that night shows both. On desktop the bands stack, one above the other. On mobile the "Sleeping at" line becomes one row per stay, each with its own name and an overlap warning, and each row opens its own sheet with its own booking code. The check-in and check-out stops of both stays also appear in the day list.

## Journey 4: check a booking on the phone

**Who and when:** during the trip, standing in the street, phone in one hand.

| Step | Screen | The person | The app |
| --- | --- | --- | --- |
| 1 | My trips | Opens the app (installed or in the browser) | My trips, with the trip in progress first and a "Show today" button. The app opens without a connection after a first visit online. |
| 2 | Trip | Opens the trip in progress (card or "Show today") | The trip opens on today, marked "Today". A "Today" button in the header brings it back after scrolling. On a long trip, the day selector above the route jumps to any other day. |
| 3a | Trip, today | Taps "Check-in · Apartment Belém" or the "Sleeping at…" line | The stay sheet opens: address with "Open in…" (Google Maps, Apple Maps, Waze), copy coordinates, call and WhatsApp the host, copy booking code, notes (e.g. key-box code). |
| 3b | Trip, today | Taps "Alfama free tour" | The activity expands: "Open booking (civitatis.com)", location, note and booking code to copy. |
| 3c | Trip, Info | Opens "Trip info" | Pinned contacts (insurance, host) with call, WhatsApp, email and copy. |
| 4 | Any | Copies something or opens another app | Short confirmation ("Code copied"); external links open in a tab or the right app, and the trip is still there when coming back. |

**Street-use requirements:** touch targets of at least 44 px with primary actions in the lower half of the screen; high contrast and 16 px minimum body text; every key detail within two taps of opening the trip. **Offline:** a discreet indicator shows there is no connection; links and maps say they need one; copying and calling still work.

## Maintenance journeys

### Edit a trip

| Change | The app |
| --- | --- |
| Destination, name | Saved with "Guardar cambios" together with the other fields. |
| Any change of start or end date | The rule depends only on which dates leave the range, whether the trip is extended, shortened or shifted (for example 12–16 → 13–17, which removes the 12th even though the length is the same). |
| New dates only (extend) | Adds empty days; activities and stays do not move. |
| Dates leave the range (shorten or shift) | Before saving, the app lists what is affected: "N activities on 12 March will move to Ideas". Activities keep all their data. Stays that would fall partly or fully outside the new range block the change and are named, until stays become editable (TP-23). |
| Add dates to an undated trip | Creates the days; ideas stay in Ideas. |
| Remove dates | Warns that all activities move to Ideas; existing stays block the change and are named, until stays become editable (TP-23). Trip info (notes and contacts) and ideas are kept. |
| Change currency | Amounts are not converted, only the currency changes; warns before saving. |

### Delete a trip

From Edit trip, in a separate area at the end: "Delete trip". A dialog states exactly what will be deleted ("9 activities, 2 stays and 4 ideas") and offers "Export backup", "Cancel" and "Delete trip". "Export backup" arrives in the dialog with TP-15. After confirming, My trips shows "Trip deleted" with "Undo" for 10 seconds; after that, deletion is permanent. Undo is kept only in memory, so it is lost on reload.

### Export a backup

"Export backup" in a trip exports that trip; "Export all" in My trips exports every trip. Same format in both cases, including the schema version. File name: `travel-planner-<destination>-<date>.json`.

### Import a backup

1. "Import a backup" in My trips, then choose a `.json` file.
2. The whole file is validated before anything changes: format, schema version (older versions are migrated) and data.
3. Invalid file: a message says what is wrong and nothing changes.
4. Valid file: a summary ("2 trips, 18 activities, 3 stays") to confirm.
5. For each trip that already exists: "Import as a copy" (default, imported as "Lisbon (copy)") or "Replace current", with a warning that the current trip's data will be lost.
6. Confirmation ("2 trips imported") and an updated trip list.

My trips shows "Last backup: N days ago" and a gentle reminder when there has never been a backup or it is more than 30 days old with changes since.

## Information architecture

**Global navigation:** logo (to My trips) and "New trip".

| Screen | Conceptual route | Main task | States |
| --- | --- | --- | --- |
| My trips | `/` | See in-progress, upcoming, undated and past trips; create, import, export all | Empty, with trips, read error with recovery |
| New trip | `/trips/new` | Create a trip | Validation errors |
| Trip | `/trips/:tripId` | Plan and check the route | Empty route, with activities, no search results, undated (Ideas and Trip info, no route), trip not found |
| Edit trip | `/trips/:tripId/edit` | Change destination, dates, currency; delete the trip | Shorten warning, stays out of range, delete confirmation |

**Inside a trip (same screen):**

- Itinerary: days with activities, automatic check-in and check-out stops, and stay bands.
- Ideas: a column beside the route on desktop, a tab on mobile.
- Trip info: collapsible section above the route. It belongs to the trip, not to its dates, so it is always available, including in undated trips, and is never removed when dates change.
- Search, category filters and sort order.
- Trip actions: edit, export backup, add stay.
- On mobile: "Route", "Ideas" and "Info" tabs and a fixed "Add" button. In an undated trip the Route tab explains that dates are needed to organise days, and Ideas and Info work as usual.

**Opening a trip in progress:** launching the app always shows My trips, with the trip in progress first. Opening that trip, by its card or its "Show today" button, lands on today. Inside the trip, a "Today" button in the header scrolls back to today after moving elsewhere. Opening any other trip starts at its first day.

Routes are conceptual; the router is chosen in TP-07.

## Decisions

These journeys record decisions D-26 to D-39 from the planning notes: quick-add field (D-26), Spanish interface (D-27), one currency per trip (D-28), optional dates (D-29), shortening moves activities to Ideas (D-30), staying in Ideas on mobile (D-31), automatic check-in and check-out stops (D-32), nights-to-cover hint (D-33), basic offline support in the MVP (D-34), trip in progress opens on today (D-35), booking code on activities (D-36), delete with undo (D-37), export one or all (D-38) and import conflict handling (D-39).
