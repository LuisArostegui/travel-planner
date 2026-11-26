# TP-19, TP-20 and TP-22 Activity cost, location and links

Status: implemented on `feat/tp-19-20-22-activity-details` (2026-11-26), one commit per ticket, from `main` at `1a7362f` (TP-14). Builds on [TP-13](tp-13-activity-management.md) and [TP-14](tp-14-activity-search-filters.md), the [design foundations](design-foundations.md) (canvas boards `Movil` and `Main`), the [domain model](domain-model.md) and the [architecture](architecture.md). Decisions D-11, D-16, D-21, D-25, D-28, D-54 and D-72 apply. Evidence lives in the vault notes TP-19, TP-20 and TP-22.

**Goal:** the activity edit form gains an optional cost, location and links; the trip page shows costs per stop, per day and per trip, opens a location in a maps app, copies coordinates and opens links. The stored format does not change: `cost`, `location` and `links` were already in schema version 1 (TP-06), so trips saved before keep loading and nothing migrates.

## TP-19 Cost and budget

### Scope

- **Cost field** in the edit form, beside "Hora": "Coste en € (opcional)", where the symbol is the trip currency's narrow symbol (`€`, `$`, `£`, `¥`). Help: "Vacío si no tiene coste; 0 si es gratis." Empty means no cost and is stored as an absent field; `0` is stored as `0`. Quick-add keeps only name and time (D-26).
- **Input rules** (`src/features/trips/costInput.ts`): decimal comma or point (`12,50`, `12.50`), dots or spaces between thousands (`1.234,56`, `12 345`), a single dot followed by exactly three digits is thousands (`1.234`). Errors on the field, on blur and on submit with focus on the first error (D-45): negative ("El coste no puede ser negativo."), not a number ("Escribe solo el importe, por ejemplo 12,50."), more decimals than the currency has ("Este importe tiene más decimales de los que admite la moneda del viaje."), more than 10 whole digits ("Este importe es demasiado alto. Revísalo.").
- **Minor units** (D-54): the amount is stored as an integer in the currency's minor unit; the number of decimals comes from `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits` (`currencyFractionDigits`), so EUR has 2 and JPY 0.
- **Display** with `Intl.NumberFormat` (`formatMoney`, locale `es-ES`, narrow symbol, `trailingZeroDisplay: 'stripIfInteger'`, so `45 €` and `12,50 €` as in the canvas): the cost on the right of the stop card (visually hidden prefix "coste"), the day total in the day heading (hidden prefix "coste del día"), and "Coste previsto del viaje" in the trip header with the parts "X en actividades · Y en estancias · Z en ideas (aparte)" when stays or ideas have costs. Nothing is shown where no item has a cost.
- **Budget rules (D-25)** in `src/domain/budget.ts`, pure and tested: day = activities placed on that day; trip = placed activities + stays (a stay counts whole); ideas = activities with `date: null`, apart and never in a total. A sum is `null` when no item has a cost, so "no cost" never reads as `0 €`. Placing and returning an idea are covered by moving `date` in the tests; the actions arrive with TP-21, and the stay and idea interfaces with TP-23 and TP-21.
- **"Por coste"** joins "Ordenar" (D-72): highest cost first, a cost of 0 before no cost, then the default order (time, creation instant, id), so the order is total. `sort=cost` lives in the URL like the other sorts.
- `updateActivity` now owns `cost`: an absent cost removes it, like time, category and booking code.

### Decisions to confirm with the owner

- "Por coste" sorts highest first (useful to spot the big items); the canvas only names the option.
- Label "Coste en €" instead of the canvas "Coste (€)", so "(opcional)" reads naturally after it.
- The trip total uses `font-display text-card`, the closest approved token to the canvas's 52 px.

## TP-20 Location

### Scope

- **One field** in the edit form, after "Categoría": "Ubicación (opcional)", placeholder "Dirección, coordenadas o enlace", help "Una dirección, unas coordenadas como 38.7139, -9.1334 o un enlace de Google Maps." (the canvas has a single field too).
- **Parser** (`parseLocationInput` in `src/domain/location.ts`, pure, unit-tested with valid and invalid cases), first match wins:
  1. Empty: no location (the field is removed).
  2. A link (`scheme://`, or `javascript:`, `data:`, `vbscript:`): only `http(s)` Google Maps links on `google.<tld>` (`/maps…` or `maps.google.<tld>`) are read. Coordinates come from the place pin `!3d…!4d…`, then the `query`, `q`, `ll`, `center` or `destination` parameter, then the map centre `@lat,lng`; a `/maps/place/<name>` segment or a text query becomes the address. The link is kept as `mapsUrl`. Short links (`maps.app.goo.gl`, `goo.gl/maps`) are rejected because reading them needs the network; other sites are rejected.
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

### Decisions to confirm with the owner

- "Abrir en…" is a disclosure inside the expanded stop, not a popup menu, and is not on the collapsed card (the card is one large button). The canvas shows the three apps as pills, as here.
- A Google Maps link whose pin and centre differ keeps the pin; the address from `/maps/place/` is stored too.
- Manual check on an iOS and an Android phone that each link opens the right app is still pending (needs real devices).
