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

## TP-23 Stays

### Scope

- **Domain** (`src/domain/stays.ts`): `addStay`, `updateStay` (every editable field replaced; `id` and `createdAt` kept), `removeStay` and `restoreStay` (undo); `staysOnNight` (stays covering the night of a date, `checkIn <= date < checkOut`); `stayNightCount`; `stayOverlaps` (first and last shared night and how many; a changeover day is not an overlap, and a stay never overlaps itself); `isNightToCover` and `nightsToCoverCount` (nights of the trip, every date but the last, without a stay and not dismissed, D-33); `dismissNight`; and `dayStops`, which merges the automatic check-out and check-in stops with a day's activities (D-32): timed stops in time order (a check-out before activities at the same time, a check-in after them), an untimed check-out first and an untimed check-in last. Night counts come from intervals, never from listing dates, because a trip can span millions of days (TP-12). `tripSchema` still guards every write: dates within the trip and check-out after check-in.
- **Phones** (`src/domain/contact.ts`, shared with TP-24): `parsePhone` accepts digits, spaces, dots, dashes and parentheses with an optional leading `+`, and 6 to 15 digits (a leading `00` counts as the international prefix); it stores the number as typed. `phoneLinks` builds `tel:` (digits, with `+` for international numbers) and `https://wa.me/<digits>`, offered only with the international prefix because WhatsApp needs the country code.
- **Stay form** (`stayForm.ts`, `useStayForm`, in `StayDialog`): "Nombre", "Entrada" and "Salida" (date inputs limited to the trip), "Hora de entrada" and "Hora de salida" (optional, same rules as an activity time), "Ubicación", "Teléfono" (help: international prefix for WhatsApp), "Código de reserva", "Coste en €" (help: "Cuenta entera en el total del viaje, no en los días.") , "Notas" and "Enlaces" (the TP-22 editor, now fed by the shared `useLinkRows`). Errors on the field, on blur and on submit with focus on the first one (D-45): "Escribe un nombre para la estancia.", "Elige una fecha.", "Tiene que estar dentro de las fechas del viaje.", "La salida tiene que ser posterior a la entrada.", plus the activity errors for times, cost and location and a phone error. Overlapping nights show "Se solapa con «Hotel Alfama» la noche del 14 mar. Puedes guardarla igualmente." in a status region and never block (D-41). Untouched stored cost, location and links are kept as in the activity form.
- **Stay dialog** (`StayDialog`, native modal, bottom sheet on phones, mauve top border): the sheet shows "Estancia", the name (focused), "Del 12 al 15 de marzo · 3 noches", check-in and check-out times, overlap warnings, the location with "Abrir en…" (TP-20 `LocationActions`), the phone with "Llamar", "WhatsApp" and "Copiar teléfono" (`PhoneActions`), the booking code with "Copiar código", the cost, the links (TP-22 `LinkList`) and the notes; then "Editar estancia", "Borrar estancia" and "Cerrar". Saving shows the saved stay's sheet and announces "Estancia guardada"; cancelling an edit returns to the sheet. Closing returns focus to the opener.
- **Deleting** is immediate (journey 3): the dialog closes, focus returns to the opener (or the stay's first day), and the notice says "Estancia borrada" with "Deshacer". Activities are not touched.
- **Route** (D-47, D-41): below 900 px (new token `--breakpoint-stay`, variant `stay:`) each night with a stay shows a "Duermes en Hotel Alfama" row at the top of the day, one per stay when they overlap, each with "Se solapa con otra estancia esta noche". From 900 px the same buttons form a mauve band in a column beside the stops; the band reaches into the next day while the stay continues, and overlapping bands stack one above the other. Each row or band is named "Duermes en Hotel Alfama · Estancia: Hotel Alfama, del 12 al 15 de marzo" and opens the sheet. Check-in and check-out stops ("Entrada · …", "Salida · …") have a dashed mauve border, no cost, and open the sheet; they are hidden while a search, a filter or a non-default sort is active.
- **Nights to cover** (D-33): the header says "Faltan N noches por cubrir"; each such night shows "¿Dónde duermes esta noche?" with "Añadir estancia" (check-in that night, check-out the next day) and "No hace falta" (stored in `dismissedNights`, focus to the day heading, announced "Aviso descartado para esta noche"). The last day is never a night. Slots are hidden while a search or filter is active.
- **Budget:** a stay's cost counts whole in the trip total ("N € en estancias") and in no day (D-25, already in `tripBudget`).
- **Trip date changes** keep the approved rule (`planTripEdit`): stays left partly or fully outside the new dates, or any stay when the dates are removed, block the save and are named; the message now says how to fix it ("Ajústala o bórrala en el viaje, o elige unas fechas que incluyan…", "Bórralas en el viaje o mantén unas fechas que las incluyan."). Undated trips offer no stays: the route panel says "Las estancias necesitan las fechas del viaje." (D-29).

### Decisions to confirm with the owner

- "Añadir estancia" sits next to "Editar viaje" in the trip header (the trip menu of the wireframes does not exist yet).
- Deleting a stay has no confirmation, only "Deshacer" in the notice (journey 3). Deleting an activity keeps the TP-13 confirmation dialog.
- The band shows "Duermes en …" on every night it covers instead of the name only at its start, so every band segment has visible text matching its accessible name.
- WhatsApp is offered only for numbers written with the international prefix (`+` or `00`).

## TP-24 Useful information

### Scope

- **Domain** (`src/domain/tripInfo.ts`): `addNote`, `updateNote`, `removeNote`, `restoreNote` and `addContact`, `updateContact` (absent optional fields removed), `removeContact`, `restoreContact`; restoring puts the item back at its old position. `tripSchema` guards every write (trimmed, non-empty text; a valid email). `planTripEdit` already keeps notes and contacts when dates change or are removed; a test now pins it (D-40).
- **Section** (`TripInfo`): "Información útil" with a disclosure button in its heading (`aria-expanded`, `aria-controls`), open by default; collapsed it shows "N notas · N contactos". Above the find bar and the route on desktop, the "Info" tab on phones (the tab bar now has Ruta, Ideas and Info). It is rendered for every trip, including undated ones, with the hint "Guarda aquí lo que quieras tener siempre a mano: seguro, anfitrión, códigos de acceso." when empty.
- **Pinned notes:** cards on Señal clara with the "Nota fijada" label and the text (line breaks kept), and "Editar"/"Borrar" buttons named "Editar nota N" and "Borrar nota N". "Añadir nota" and "Editar" open an inline form ("Texto de la nota", "Guardar nota", "Cancelar"); an empty note shows "Escribe el texto de la nota." on the field.
- **Contacts:** name, note, phone and email, with "Llamar" (`tel:`), "WhatsApp" (`https://wa.me/`, international numbers only), "Copiar teléfono", "Correo" (`mailto:` with the local part encoded) and "Copiar correo" (`PhoneActions`, `EmailActions`, shared with stays). The form has "Nombre", "Teléfono (opcional)" (same rules and help as a stay's phone), "Correo (opcional)" and "Nota (opcional)"; errors on the field on blur and submit, focus on the first one: "Escribe un nombre para el contacto.", "Este teléfono no es válido. …", "Este correo no es válido. Escríbelo como nombre@ejemplo.com."
- **Privacy:** every note and contact form says "No guardes contraseñas ni datos de tarjeta: se guardan sin cifrar en este navegador."
- **Keyboard and focus:** one form at a time; it opens with focus on its first field; Escape or "Cancelar" closes it and returns focus to the button that opened it; saving announces "Nota guardada" or "Contacto guardado" and returns focus to that button. Deleting is immediate, focuses "Añadir nota" or "Añadir contacto" and shows "Nota borrada" or "Contacto borrado" with "Deshacer".

### Decisions to confirm with the owner

- The section starts open on every visit; its open state is not stored.
- Deleting a note or contact has no confirmation, only "Deshacer", like stays.
- Notes and contacts sit side by side from `md` and stacked on phones; the canvas shows Info only as a tab on mobile and a block on desktop.

## Reviews

- `tp-reviewer` (independent): pending at the time of writing; findings and fixes are recorded below once it runs.

## Verification

- Unit tests: `ideas.test.ts`, `stays.test.ts`, `contact.test.ts`, `tripInfo.test.ts`, `stayForm.test.ts`, plus the updated `activityFind`, `EditTripPage` and `strings` suites.
- Screen tests with the real key-value adapter, including save and reload: `TripIdeas.test.tsx`, `TripStays.test.tsx`, `TripInfo.test.tsx`.
- Browser (dev server): keyboard placing of an idea and "Ver en la ruta" at 390 px; ideas column, bands, stacked overlapping bands and check-in/out stops at 1280 px; "Duermes en…" rows and the stay sheet at 390 px; adding a contact by keyboard in the Info tab and finding it after a browser reload; no console errors.
- Compatibility: no schema change; trips saved before this branch load unchanged.
