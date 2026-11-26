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
