# Product vision and MVP scope

Status: agreed for the MVP on 2026-11-23 (ticket TP-01), including ideas, stays, links and trip info; updated with the user-journey decisions of TP-02. Journeys and screens: [user journeys](user-journeys.md).

## Problem

Planning a trip usually ends up scattered across notes, chats, booking emails and map bookmarks. It is hard to see, day by day, what is planned, what time it starts, where it is and how much it will cost, especially from a phone while travelling.

## Primary user

The project's author, planning their own trips: someone who wants one clear place to organise each trip into days and activities, and to check it quickly on the move. The project is also a learning vehicle for HTML, CSS, JavaScript, TypeScript and React, so the product grows in small, verifiable steps.

## Value proposition

Travel Planner turns a trip into a **route**: each day is a stop on a line, and each activity sits on that day in time order, with its location, cost and notes. One glance shows the shape of the whole trip; one tap opens the next place in your maps app.

## Core journey

1. Open the app and see an empty dashboard that invites you to create your first trip.
2. Create a trip with a destination. Dates are optional: a trip without dates holds only ideas until dates are added. With dates (end on or after start), one day is generated for each date in the range.
3. Open the trip and see the itinerary as a route, one block per day.
4. Jot down ideas for the trip without a day or time yet, and keep or discard them freely.
5. Add activities to a day, or place an idea on a day: title, optional time, optional category, optional cost, optional location, optional links, optional booking code and optional note. By default, activities within a day are ordered by time, and activities without a time go last, in creation order. Choosing a manual position within a day (for example, an untimed activity between two timed ones) depends on a data-model decision still open in TP-06; until then, the default order applies. An activity can be moved back to ideas without losing it.
6. Add stays (hotels, apartments) that span several nights, with address, phone, booking code, links, cost and notes. Stays show which city you sleep in each night.
7. From an activity or stay with a location, open it in Google Maps, Apple Maps or Waze, or copy its coordinates; open its links; call or message a contact.
8. Keep pinned notes and contacts for the trip (insurance, host, key-box code) always at hand.
9. Edit or delete activities and stays. Change the trip dates: whenever dates leave the range (shortening or shifting), activities on those days move back to ideas after a warning, and stays outside the new range must be adjusted first.
10. Search, filter by category and change the sort order to find activities and ideas; see the planned cost per day and for the whole trip (budget rules below).
11. Reload the browser and find everything as it was. Export the trip to a JSON file and import it back, with validation.

## MVP scope

| Area | Included in the MVP |
| --- | --- |
| Trips | Create, edit and delete trips with a destination, optional dates and a currency (euro by default). Trip list with the trip in progress first, then upcoming, undated and past trips; opening the trip in progress lands on today, and a "Today" button returns there. Undated trips keep ideas and trip info. Deleting a trip asks for confirmation and can be undone for 10 seconds. |
| Itinerary | Trip detail with a day-by-day itinerary. |
| Activities | Quick-add with title and optional time; details (category, note, cost, location, links, booking code) added later. |
| Ideas | Unscheduled ideas: activities without a day, kept in a separate list and placed on a day when decided (or moved back). |
| Stays | Accommodation spanning several nights, shown as a band along the route: check-in and check-out, location, phone, booking code, links, cost and notes. Replaces an "accommodation" activity category. |
| Links | Labelled `http(s)` links on activities and stays, opened in a new tab. No link previews. |
| Trip info | Pinned notes and contacts for the trip, with call, message, email and copy actions. |
| Find | Local text search, category filters and a user-selectable sort order (accessible controls, no drag and drop). |
| Budget | Optional cost per activity and stay, in a single currency per trip. **Day total:** activities placed on that day. **Trip total:** all placed activities plus all stays. Stays count only towards the trip total and are not split across days. Ideas without a day count towards neither total; their costs are shown as a separate "in ideas" subtotal. No charts or currency conversion. |
| Location | Optional address, coordinates or pasted Google Maps link on activities and stays; "Open in" links for Google Maps, Apple Maps and Waze; copy coordinates. No external APIs or keys. |
| Storage | Browser storage behind a small persistence module, with clear recovery when stored data is invalid or saving fails. |
| Backup | JSON export of one trip or all trips; import validated before anything changes, with "import as a copy" or "replace" for trips that already exist. |
| Offline | Installable app that opens without a connection and shows saved data after a first visit online. |
| Quality | Empty and error states, semantic forms, full keyboard use, visible focus, responsive layout from 360 px, reduced-motion support. |

## Later, not in the MVP

Ordered roughly by expected priority; each needs its own decision before work starts.

- A full "Today" view for use during the trip, and offline improvements beyond the basic MVP support.
- Attachments: photos and PDFs (such as a hotel booking) on activities, stays and trips, plus a trip cover image. Needs IndexedDB and a ZIP backup format; later linked to a separate photo-memories project.
- Adding ideas from the phone's share menu.
- A map per day showing the activities with a location as numbered points joined in itinerary order. This may require an explicit manual order within a day, so activities without a time can sit between timed ones.
- Calendar export (.ics), print-friendly itinerary, packing list, dark mode.
- Destination time zones, place search and geocoding, trip statistics, travel journal.

## Non-goals for the MVP

- Backend, user accounts, authentication or a server database.
- Sync between devices, sharing trips, real-time collaboration.
- External APIs: maps tiles, geocoding, weather, currency rates, link previews, recommendations.
- File attachments (photos, PDFs).
- Complex drag and drop.
- Guaranteed durability: data lives in one browser; JSON export is the backup.

## Success criteria

The MVP is done when all of these hold:

1. **Fast first trip:** a first-time user creates a 3-day trip with five activities spread across all three days in under 3 minutes, without instructions (timed manually, and covered by an end-to-end test of the journey).
2. **Reliable persistence:** 100% of data (trips, activities, ideas, stays and trip info) is restored after a reload (end-to-end test); corrupted stored data shows a recovery message, never a blank screen.
3. **Exact backup:** export followed by import reproduces an identical trip (deep-equality test); an invalid file is rejected without changing existing data.
4. **Accessible:** zero serious or critical axe issues on the dashboard, trip form and trip detail; the full journey works by keyboard with visible focus.
5. **Polished and fast:** no horizontal scrolling from 360 px to 1440 px; mobile Lighthouse scores of at least 90 for performance and 95 for accessibility; animations disabled under `prefers-reduced-motion`.
6. **Real use:** the author plans at least one real trip with the app.

## Design direction

The itinerary is drawn as a transit-style route line: days are stations, activities are stops with their time. Destination names are set large in an expressive grotesque; the interface uses a highly legible sans-serif. Motion is reserved for one orchestrated moment (the route drawing itself when a trip opens) and for feedback on user actions. The interface is in Spanish, with strings kept in one place for later translation. Details are settled in the [design foundations](design-foundations.md) (TP-03).

## Technical direction

React, TypeScript (strict), Vite and Tailwind CSS, organised by feature, with domain logic kept out of components. Storage sits behind a small asynchronous interface, with client-generated IDs and a versioned schema, so IndexedDB and later an HTTP backend can replace browser storage without rewriting screens. A backend arrives only when the product needs multiple devices, sharing, server-side files or services with private keys. Versions and tooling are fixed when the project is initialised (TP-04).
