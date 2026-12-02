# TP-29 — Placing untimed activities in the day ("Hacia las…")

Status: design approved by the owner on 2026-12-02 (approach B chosen the same day). Prepares the day map (TP-30, D-18) and builds on the default order from TP-12 and TP-14, the ideas from TP-21 (D-19), the "Siguiente" summary from [TP-28](tp-28-today-next-activity.md) and the sync from [TP-27](tp-27-trip-sync.md). See also the [domain model](domain-model.md) ("manual ordering within a day is an open decision") and the [design foundations](design-foundations.md).

## Intent

The day map will number the stops in the itinerary's order, so the itinerary must be able to say where an untimed activity goes. The owner's example: something without a fixed time that they want to do around 14:00, between a 12:00 and a 16:00 activity, should sit between them, on the route and later on the map. Today every untimed activity goes to the end of the day (`compareByDefaultOrder`, `src/domain/trip.ts`).

## Goals

- An untimed activity can carry an optional approximate time, "Hacia las 14:00", that only places it in the day.
- The route, the "Por hora" sort and, later, the map all use one order: fixed or approximate time, then creation.
- Existing trips look exactly as they do now until the owner adds an approximate time.

## Non-goals

- The map itself (TP-30), geocoding, per-destination time zones.
- Free manual order ("Subir / Bajar", drag and drop) and ordering between two untimed activities that have no approximate time.
- An approximate time in quick add (D-26) or in "Colocar en un día…" (TP-21): it is set in the activity form.

## Anti-goals

- An approximate time that looks like a fixed one, or that "Siguiente" treats as a commitment.
- Losing the value silently because an older copy of the app saved the trip.

## Approaches considered

| | A. Manual position with "Subir" / "Bajar" | **B. "Hacia las…": optional approximate time (chosen)** |
| --- | --- | --- |
| Existing trips | Data migration to schema v3 that computes a position for every activity of every day | Additive optional field; no stored order changes. Schema v3 still needed so older clients cannot drop it |
| Keyboard and phone | Two more 44 px controls per stop, position announcements, focus following the moved stop; many taps for long moves | One more time field in the form, with the numeric keypad like "Hora"; no new controls on the route |
| Map order | Any order, including between untimed activities; needs a rule for moving a 16:00 stop above a 12:00 one | Deterministic and always equal to the list; untimed activities without an approximate time stay last |

B matches the owner's example directly, keeps the chronological order the route already has and adds nothing to the route on the phone.

## Design

### Model (`domain`)

- `activitySchema` gains `approxTime: localTime.exactOptional()`.
- An activity never has both: the schema rejects `time` and `approxTime` together.
- Like `time`, `approxTime` is kept when the activity goes back to ideas (D-19) and when it is placed on a day.
- `compareByDefaultOrder`: the sort key is `time ?? approxTime`. At the same minute, a fixed time comes before an approximate one; then creation order and id, as now. Activities with neither stay last.
- `dayStops` (the route with stay check-out and check-in stops, D-32) merges approximate-time activities by `approxTime`, so the route always matches this order. Placing an idea with a fixed time drops its approximate time (D-108, D-109).
- `nextTimedActivity` (TP-28) keeps reading only `time`: "Siguiente" never picks an approximate time.

### Persistence and sync

- `CURRENT_SCHEMA_VERSION` 2 → 3 with an identity migration (`storedData.ts`), so local copies, the offline cache and JSON backups read as v3. A v3 backup in an older app keeps showing the existing "versión más reciente" message.
- **Older installed apps.** The Worker validates with the shared `tripSchema`, and Zod drops unknown keys. An installed app that has not pressed "Actualizar" would read a trip, drop `approxTime` and save it back without it. To avoid that, the client sends its schema version with every write (a request header), and the Worker refuses writes from a lower or missing version with a dedicated error. The app shows that the save needs the new version and keeps the form as it is; "Hay una versión nueva" then offers the update. Reads are not blocked. The rule applies to every future schema change, not only this one.
- D1 rows are not rewritten: a v2 trip is a valid v3 trip.

### Interface (`features/trips`)

- Activity form: below "Hora", an optional field "Hacia las" (same `hh:mm` input and format help as "Hora") with the hint "Solo coloca la actividad en el día; no es una hora fija." Filling both shows a field error: "Elige una hora fija o «hacia las», no las dos."
- Route stop: where a timed stop shows its time, a stop with an approximate time shows "hacia las 14:00" in the secondary text style. The words carry the difference, not color alone. The "Sin hora" label stays for activities with neither.
- "Por hora" in the find bar uses the same order. The other sorts keep using it to break ties.
- Copy only in `src/shared/strings.ts`. The existing `timeHelp` ("Sin hora va al final del día.") becomes "Sin hora ni «hacia las» va al final del día."

### Accessibility

Real `<label>` and hint linked with `aria-describedby`, the error with `role="alert"` following the existing form pattern, 44 px targets, and nothing new on the route that needs focus management.

## Acceptance criteria

- [ ] An untimed activity with "Hacia las 14:00" appears between a 12:00 and a 16:00 activity on the route and in "Por hora".
- [ ] At the same minute, the fixed-time activity comes first; activities with neither time stay at the end in creation order.
- [ ] The form refuses a fixed time and an approximate time together, with a visible field error and focus on the field.
- [ ] The stop reads "hacia las 14:00", distinct from a fixed time by its words.
- [ ] "Siguiente" ignores approximate times.
- [ ] Moving the activity to ideas and back keeps its approximate time.
- [ ] Trips saved before this change open with the same order as before (v2 → v3 migration, local and remote).
- [ ] A write from a client with an older schema version is refused by the Worker, and the app says an update is needed without losing the form.
- [ ] Unit tests (order, schema, migration, Worker version check), component tests (form, stop) and the existing E2E pass; `npm run check` passes.
- [ ] Checked by the owner on the iPhone: set "Hacia las" with the numeric keypad and see the stop move.

## Left to the builder

The header name and error code for the version check, where the approximate time sits inside `ActivityStop`, and test file layout, within the folder boundaries in `docs/architecture.md`.

## Next

TP-30, the day map: numbered stops in this order, activities without a location kept in the itinerary with a note, address-only activities numbered in the list but without a pin (pasting a Google Maps link places them), and no basemap offline (the numbered list with the existing "needs connection" note). Library and tile provider to decide in that ticket.
