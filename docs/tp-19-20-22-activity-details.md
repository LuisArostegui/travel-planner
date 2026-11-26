# TP-19, TP-20 and TP-22 Activity cost, location and links

Status: implemented on `feat/tp-19-20-22-activity-details` (2026-11-26), one commit per ticket, from `main` at `1a7362f` (TP-14). Builds on [TP-13](tp-13-activity-management.md) and [TP-14](tp-14-activity-search-filters.md), the [design foundations](design-foundations.md) (canvas boards `Movil` and `Main`), the [domain model](domain-model.md) and the [architecture](architecture.md). Decisions D-11, D-16, D-21, D-25, D-28, D-54 and D-72 apply. Evidence lives in the vault notes TP-19, TP-20 and TP-22.

**Goal:** the activity edit form gains an optional cost, location and links; the trip page shows costs per stop, per day and per trip, opens a location in a maps app, copies coordinates and opens links. The stored format does not change: `cost`, `location` and `links` were already in schema version 1 (TP-06), so trips saved before keep loading and nothing migrates.

## TP-19 Cost and budget

### Scope

- **Cost field** in the edit form, beside "Hora": "Coste en € (opcional)", where the symbol is the trip currency's narrow symbol (`€`, `$`, `£`, `¥`). Help: "Vacío si no tiene coste; 0 si es gratis." Empty means no cost and is stored as an absent field; `0` is stored as `0`. Quick-add keeps only name and time (D-26).
- **Input rules** (`src/features/trips/costInput.ts`): decimal comma or point (`12,50`, `12.50`), dots or spaces between groups of three (`1.234,56`, `12 345`; `12 50` is an error, never 1250), a single dot followed by exactly three digits is thousands (`1.234`). Errors on the field, on blur and on submit with focus on the first error (D-45): negative ("El coste no puede ser negativo."), not a number ("Escribe solo el importe, por ejemplo 12,50."), more decimals than the currency has ("Este importe tiene más decimales de los que admite la moneda del viaje."), more than 10 whole digits ("Este importe es demasiado alto. Revísalo.").
- **Minor units** (D-54): the amount is stored as an integer in the currency's minor unit; the number of decimals comes from `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits` (`currencyFractionDigits`), so EUR has 2 and JPY 0.
- **Display** with `Intl.NumberFormat` (`formatMoney`, locale `es-ES`, narrow symbol, `trailingZeroDisplay: 'stripIfInteger'`, so `45 €` and `12,50 €` as in the canvas): the cost on the right of the stop card (visually hidden prefix "coste"), the day total in the day heading (hidden prefix "coste del día"), and "Coste previsto del viaje" in the trip header with the parts "X en actividades · Y en estancias · Z en ideas (aparte)" when stays or ideas have costs. Nothing is shown where no item has a cost.
- **Budget rules (D-25)** in `src/domain/budget.ts`, pure and tested: day = activities placed on that day; trip = placed activities + stays (a stay counts whole); ideas = activities with `date: null`, apart and never in a total. A sum is `null` when no item has a cost, so "no cost" never reads as `0 €`. Placing and returning an idea are covered by moving `date` in the tests; the actions arrive with TP-21, and the stay and idea interfaces with TP-23 and TP-21.
- **"Por coste"** joins "Ordenar" (D-72): highest cost first, a cost of 0 before no cost, then the default order (time, creation instant, id), so the order is total. `sort=cost` lives in the URL like the other sorts.
- `updateActivity` now owns `cost`: an absent cost removes it, like time, category and booking code.
- **Untouched stored cost:** while the cost field shows the stored amount, saving keeps it even above the input limit (schema v1 has none); the limit applies once the field changes.
- **Changing the trip currency** (Edit trip, TP-10) keeps the amount people see, as its warning promises ("no se convierten: solo cambia la moneda"): `planTripEdit` rescales stored minor units when the decimals differ, so 45 € (4500) becomes 45 ¥ (45) and back. When the new currency has fewer decimals and a cost had cents, it is rounded and Edit trip adds "La nueva moneda no tiene decimales, así que los importes con céntimos se redondean." (found in the Codex review: without it, 45 € displayed as 4500 ¥).

### Decisions to confirm with the owner

- "Por coste" sorts highest first (useful to spot the big items); the canvas only names the option.
- Label "Coste en €" instead of the canvas "Coste (€)", so "(opcional)" reads naturally after it.
- The trip total uses `font-display text-card`, the closest approved token to the canvas's 52 px.

## TP-20 Location

### Scope

- **One field** in the edit form, after "Categoría": "Ubicación (opcional)", placeholder "Dirección, coordenadas o enlace", help "Una dirección, unas coordenadas como 38.7139, -9.1334 o un enlace de Google Maps." (the canvas has a single field too).
- **Parser** (`parseLocationInput` in `src/domain/location.ts`, pure, unit-tested with valid and invalid cases), first match wins:
  1. Empty: no location (the field is removed).
  2. A link (`scheme://`, or `javascript:`, `data:`, `vbscript:`): only `http(s)` Google Maps links on `google.<tld>` (`/maps…` or `maps.google.<tld>`) are read. Coordinates come from the place pin `!3d…!4d…`, then a place or search named in the path (`/maps/place/<name>`, `/maps/search/<query>`; coordinates written there count as coordinates), then the `query`, `q`, `ll`, `center` or `destination` parameter. The map centre `@lat,lng` is only the viewport, so it is used only when the link names nothing else: `/maps/search/Castelo+de+S.+Jorge/@38.72,-9.14,13z` opens "Castelo de S. Jorge", not the centre. A named place or a text query becomes the address. The link is kept as `mapsUrl`. Short links (`maps.app.goo.gl`, `goo.gl/maps`) are rejected because reading them needs the network; other sites are rejected.
  3. A pair of numbers (`38.7139, -9.1334`, also `;` or spaces between them): coordinates, latitude −90…90 and longitude −180…180.
  4. Text made only of digits, signs and separators that is not a valid pair (for example `38,7139, -9,1334`): rejected as unreadable coordinates.
  5. Anything else, up to 500 characters: a free address. Nothing is geocoded (D-16).
- **Errors** on the field, as for cost (D-45): "Estas coordenadas no existen: …", "No entendemos estas coordenadas. …", "Solo se admiten enlaces de Google Maps. …", "No podemos leer un enlace corto de Google Maps. …", "Este enlace de Google Maps no tiene coordenadas ni dirección. …", "Esta dirección es demasiado larga. …".
- **Saved location actions** (`LocationActions`, reusable for stays in TP-23) inside the expanded stop, under the field: the address and/or coordinates, then "Abrir en…" and, only with coordinates, "Copiar coordenadas". "Abrir en…" is a disclosure button (`aria-expanded`, `aria-controls`) that shows three links, Google Maps, Apple Maps and Waze, each with `target="_blank"`, `rel="noopener noreferrer"` and the hidden text "(se abre en otra pestaña)". Escape closes the list and returns focus to the button without closing the edit form. "Copiar coordenadas" uses the clipboard API and announces "Coordenadas copiadas" in the page status; on failure it shows the coordinates (as "Copiar código", D-69).
- **URL formats**, checked against the official docs on 2026-11-26 and built with `encodeURIComponent` (`mapsLinks`); coordinates win over an address:

| App | Coordinates | Address | Source |
| --- | --- | --- | --- |
| Google Maps | `https://www.google.com/maps/search/?api=1&query=LAT%2CLNG` | `…&query=<address>` | [Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) (search action; `api=1` required) |
| Apple Maps | `https://maps.apple.com/place?coordinate=LAT%2CLNG` | `https://maps.apple.com/place?address=<address>` | [Unified Maps URLs](https://developer.apple.com/documentation/mapkit/unified-map-urls) |
| Waze | `https://waze.com/ul?ll=LAT%2CLNG&navigate=yes` | `https://waze.com/ul?q=<address>` | [Waze deep links](https://developers.google.com/waze/deeplinks) |

- **Search** (D-71) now also looks in the address.
- **Bare maps link (schema v1):** a stored location with only `mapsUrl` is read with the same parser (`readableLocation`) before showing the actions, so a link holding coordinates offers "Abrir en…" and "Copiar coordenadas".
- **Untouched saved location:** the field shows one form of a saved location (its link, else coordinates, else address). While that text is unchanged, saving keeps the stored location whole, so an address stored next to coordinates (for example from an import) or a link saved under older rules survives editing another field.

### Decisions to confirm with the owner

- "Abrir en…" is a disclosure inside the expanded stop, not a popup menu, and is not on the collapsed card (the card is one large button). The canvas shows the three apps as pills, as here.
- A Google Maps link whose pin and centre differ keeps the pin; the address from `/maps/place/` is stored too.
- Manual check on an iOS and an Android phone that each link opens the right app is still pending (needs real devices).

## TP-22 Links

### Scope

- **Editor** (`LinkListEditor`, reusable for stays in TP-23) at the end of the edit form: a fieldset "Enlaces (opcional)" with the help "Reservas, entradas o free tours. Sin etiqueta se muestra el dominio, por ejemplo civitatis.com." Each row has "Dirección del enlace N" (`type="url"`) and "Etiqueta del enlace N (opcional)", and the buttons "Subir", "Bajar" and "Quitar" (each with a hidden "enlace N" so names are unique). "Añadir enlace" appends a row.
- **Keyboard and focus:** adding moves focus to the new address; moving keeps focus on the same button of the moved row (at either end the button stays focusable with `aria-disabled` and does nothing) and announces "Enlace movido a la posición N de M"; removing moves focus to the next row's address, else the previous row's, else "Añadir enlace", and announces "Enlace quitado. Guarda los cambios para confirmarlo."
- **Draft until saved:** like every field, link changes are written by "Guardar cambios", with the same version guard and failure handling as TP-13. Escape or "Cancelar" discards them.
- **Validation** (`parseLinkUrl` in `src/domain/links.ts`, `validateLinks` in the form): only `http` and `https`, checked with the `URL` API; a bare domain gets `https://`; the host needs a dot; at most 2000 characters. A row left empty is dropped; a label without an address is an error. Errors on the row's address field (D-45): "Escribe la dirección del enlace o quítalo.", "Esta dirección no es válida. Escríbela como https://ejemplo.com.", "Solo se admiten enlaces que empiecen por http o https." On submit, focus goes to the first error, links after the other fields. The stored URL is the normalised `URL.href`; existing link ids are kept and new rows get a UUID.
- **Saved links** (`LinkList`, reusable for TP-23) under the editor, titled "Enlaces guardados": the label (with the domain after it in secondary text) or the domain without `www.`, each opening in a new tab with `rel="noopener noreferrer"`, an external-link icon and the hidden text "(se abre en otra pestaña)".
- **Search** (D-71) now also matches a link's label and domain.
- **Storage schema last:** a normalised URL must also pass the stored `linkSchema` (`z.httpUrl()`), so an address such as `http://192.168.1.10` gets the field error instead of failing the save. An untouched saved address is kept as stored, even if a newer rule (the 2000-character limit) would refuse it.

### Decisions to confirm with the owner

- Editable rows always show their inputs, and the saved links appear as a separate list to open (the same pattern as the booking code and "Copiar código"). The canvas left links out of the prototype.
- A bare domain such as `civitatis.com/es` is accepted and stored as `https://civitatis.com/es`.

## Reviews

- `tp-reviewer` (independent): no blocking findings; fixed an address dropped from imported `{ address, coordinates }` locations, "0 €" shown as the total when only ideas have costs, bare domains with a port and a loose `/maps` path check. Kept: a Google link whose pin is out of range is rejected even if its map centre is valid (the pin wins, as specified).
- PR #17 review (five findings, each with a regression test written first): `/maps/search/<query>` links opened the map centre; two stored links sharing one id (allowed by schema v1) moved or vanished together, so each editor row now gets its own id on load (the new id is stored on save); a stored location with only `mapsUrl` showed no actions; an untouched stored cost above the input limit blocked unrelated saves; a currency change whose rescaled costs are not safe integers threw during render, and now shows "Con esta moneda, algún importe sería demasiado grande para guardarlo. …" on "Moneda" and blocks that save without touching the data.
- Codex (`review --base main`): fixed the currency rescale above, `12 50` read as 1250, links the storage schema refuses (bare IPs) and long saved links blocking unrelated edits.

## Verification

- Unit tests: `budget.test.ts`, `costInput.test.ts`, `location.test.ts`, `links.test.ts`, `activityForm.test.ts`, `activityEdit.test.ts`, `activityFind.test.ts`, `format.test.ts`.
- Screen tests with the real key-value adapter, including save and reload of each field: `ActivityCost.test.tsx`, `ActivityLocation.test.tsx`, `ActivityLinks.test.tsx`, plus the TP-13 and TP-14 suites.
- Compatibility: no schema change; trips saved before this branch load unchanged (fixtures already carry `cost`, `location` and `links`). JSON import and export stay in TP-15, which reuses the same envelope and schema.
