# Jump to a day and pending nights

Status: design approved by the owner on 2026-12-03. Post-MVP, no ticket number. Builds on the itinerary (TP-12), stays (TP-23) and the day map (TP-30).

## Intent

Reach any day of a long trip without scrolling the whole route, and cover the nights without a stay from the counter that announces them.

## Non-goals

The other proposals of the planning note (tonight and tomorrow, placing several ideas, payments, printing), changes to the stored trip, and a selector that stays on screen while scrolling.

## Approaches considered

| Decision | Chosen | Not chosen |
| --- | --- | --- |
| Selector position | Above the route, scrolls with the page | Sticky: always at hand, but takes about 80 px more of a phone screen |
| Selector controls | Buttons that scroll and focus, like "Hoy" | `#day` links: they change the location, and the page would land on today again |
| Pending nights | A disclosure under the counter | A dialog: the stay form is already one, so it would open a dialog from a dialog |

## Design

**Jump to a day.** `RouteDayPicker` sits at the start of the route, so phones show it in the "Ruta" tab only. Each day is a mini-station with its number and its date, filled like the stations of the route (past navy, today larger and yellow with the "Hoy" tag, future white). The row scrolls horizontally when it does not fit, and starts with today in view. Choosing a day scrolls to its heading and focuses it; the scroll is instant under reduced motion. A one-day trip has no selector. Long trips list the days the route draws (366 at most).

**Pending nights.** `PendingNights` replaces the counter text with a mauve button that keeps its copy ("Faltan 2 noches por cubrir") and adds the dates when there are three or fewer. It expands the list in place. The list holds the drawn days for which `isNightToCover` is true, so nights marked "No hace falta" and the last day never appear; a note counts pending nights after the last drawn day. Choosing a night opens the existing "Nueva estancia" form with check-in on that date and check-out the next day.

**After saving.** The counter and the list come from the saved trip. A refused save changes neither. When the dialog closes, focus returns to the night chosen; if it is covered now, to the counter, and if no night is left, to "Añadir estancia".

**Changes from another device.** If a refresh removes the focused night, focus moves the same way, and to the trip title when the dates are gone too. If it removes the focused day of the selector, focus moves to the last day left, else to the first day of the route, else to the trip title. The page scrolls so the new focus is on screen.

## Acceptance criteria

- [x] Choosing a day with mouse or keyboard scrolls the route and focuses that day's heading.
- [x] Reduced motion: the scroll is instant.
- [x] Today is marked with the existing colors and the "Hoy" text, only during the trip.
- [x] At 390 px the row scrolls horizontally and the page does not.
- [x] The counter opens the list of pending nights; dismissed nights are not in it.
- [x] Choosing a night opens the stay form with check-in filled in.
- [x] Saving updates the counter and the list; a refused save does not.
- [x] `npm run check` passes.
