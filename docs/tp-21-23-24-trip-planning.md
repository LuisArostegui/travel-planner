# TP-21, TP-23 and TP-24 Trip ideas, stays and useful information

Status: implemented on `feat/tp-21-23-24-trip-planning` (2026-11-26), one commit per ticket, from `main` at `566319d` (PR #17: activity cost, location and links). Builds on [TP-13](tp-13-activity-management.md), [TP-14](tp-14-activity-search-filters.md) and [TP-19, TP-20 and TP-22](tp-19-20-22-activity-details.md), the [user journeys](user-journeys.md) (journeys 2, 3 and 4), the [design foundations](design-foundations.md), the [domain model](domain-model.md) and the [architecture](architecture.md). Decisions D-19 to D-22, D-25, D-29 to D-33, D-40, D-41, D-46, D-47 and D-49 apply.

The stored format does not change: ideas (`date: null`), `stays`, `notes`, `contacts` and `dismissedNights` were already in schema version 1 (TP-06), so trips saved before keep loading and nothing migrates. JSON import and export stay in TP-15; end-to-end tests in TP-16.

## TP-21 Ideas without a date

### Scope

- **Domain** (`src/domain/activityEdit.ts`, `activityFind.ts`): `addActivity` accepts `date: null` for an idea; `placeActivity(trip, id, date, time)` puts an activity on a trip date with the chosen time (untimed when absent) and keeps every other field; `returnToIdeas` clears only `date`, so the time is kept (D-19); `restoreActivity` puts back a stored copy (undo). `findIdeas` applies search and categories to ideas: newest first with the default sort, otherwise the chosen sort. Each use case parses the result with `tripSchema`, so placing on a date outside the trip or on an undated trip throws.
- **Ideas section** (`TripIdeas`): heading "Ideas", the subtotal "N € en ideas · No suma al coste de los días ni al total del viaje." (budget rules unchanged, D-25), the empty hint "Apunta aquí lo que te gustaría hacer aunque aún no sepas cuándo.", "Nueva idea" (the activity quick-add with `day: null`, announced "Idea añadida"), and the ideas as loose stops: the activity card with a dashed circle and no "Sin hora" (that label is about order within a day). The edit form, delete dialog ("Se borrará de Ideas. No se puede deshacer.") and every field are the activity's.
- **"Colocar en un día…"** (in an idea's edit form) opens `PlaceIdeaDialog`, a native modal (bottom sheet on phones): the trip days as radio buttons with date and number of activities, and an optional "Hora" prefilled with the idea's time. Without a day it shows "Elige un día." on the group and focuses the first day. On an undated trip it says "Para colocar ideas en días, el viaje necesita fechas." with "Añadir fechas" (Edit trip). After placing, focus moves to the next idea, else the previous one, else "Nueva idea"; the placed stop gets a short yellow halo that slides onto the line (`.stop-attached`, no animation under `prefers-reduced-motion`).
- **"Devolver a ideas"** (in a placed activity's edit form) keeps every field, closes the panel and focuses the day heading it left.
- **Notice** (`TripNotice`): "Colocada en el día N" with "Deshacer" and "Ver en la ruta", or "Devuelta a Ideas con todos sus datos" with "Deshacer". Its text is a live region that is always mounted; focus is not moved to it. "Ver en la ruta" switches to the Ruta tab, scrolls to the stop, focuses it and highlights it. "Deshacer" writes the stored copy back ("Cambio deshecho").
- **Layout:** desktop shows the Ideas column (320 px) beside the route. Phones get a fixed bottom tab bar, "Ruta · Ideas" (Info joins with TP-24), with a 4 px navy bar and `aria-current="page"` on the selected tab (D-46, D-50); sections of the other tabs are hidden with `max-md:hidden`, so each part of the page is rendered once. A trip without dates opens on Ideas (D-29); after placing an idea the page stays on Ideas (D-31). The bar and the notice share one fixed container measured by `useFixedBarClearance`, so the end of the page stays reachable above them.
- **Search and filters** (TP-14) include ideas: the bar appears when the trip has any activity or idea (also undated trips), and "X de Y actividades coinciden" counts both. Ideas that do not match are hidden, with "Ninguna idea coincide" when none does; an idea whose edit panel is open stays visible.
- **Shortening the trip** keeps the TP-10 rule (`planTripEdit`): activities on days that leave the range become ideas with all their data, and now appear in the Ideas list.

### Decisions to confirm with the owner

- "Colocar en un día…" and "Devolver a ideas" live in the edit form (the collapsed card is one large button, as in TP-13), next to "Guardar cambios". They act on the stored activity, so unsaved edits in the form are discarded.
- The time in "Colocar" is prefilled with the idea's time; clearing it places the idea untimed.
- The notice has no time limit for "Deshacer": it stays until the next notice or "Cerrar aviso" (a timeout would be hard to reach by keyboard).
- No floating "Nueva idea" button on phones yet: "Nueva idea" sits at the top of the Ideas list. The contextual floating button of D-46 is left for a later ticket.
- Activities beyond day 366 of a very long trip are still not drawn (TP-12 limit); they are not ideas, so they do not appear in Ideas either.
