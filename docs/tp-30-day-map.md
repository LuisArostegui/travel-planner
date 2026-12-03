# TP-30 — Day map

Status: design approved by the owner on 2026-12-03, with Leaflet and OpenStreetMap. Builds on the day order from [TP-29](tp-29-day-order.md), locations from [TP-20](tp-19-20-22-activity-details.md), stay stops (D-32) and decision D-18.

## Intent

See where the stops of one day are and in what order, without leaving the trip.

## Non-goals

Geocoding, street routes, a map of the whole trip, downloading maps, numbers on the route itself.

## Approaches considered

| | **Leaflet 1.9 + OpenStreetMap tiles (chosen)** | MapLibre GL 6 + OpenFreeMap |
| --- | --- | --- |
| Size (gzip) | About 46 KB | About 471 KB; the whole app was 163 KB |
| Cost | Free, no key, no service guarantee | Free, no key, no service guarantee |
| Attribution | © OpenStreetMap contributors, always visible | OpenMapTiles and OpenStreetMap |
| Offline areas later | Forbidden | Allowed within limits |
| Look | Less sharp on phones, names in the local script | Sharp, names also in Latin script |

The map only needs markers and a line, so the lighter option wins. Changing provider later touches one module. Sources, checked on 2026-12-03: [OSM tile policy](https://operations.osmfoundation.org/policies/tiles/), [OSMF privacy](https://osmfoundation.org/wiki/Privacy_Policy), [OpenFreeMap](https://openfreemap.org/), its [terms](https://openfreemap.org/tos/) and [privacy](https://openfreemap.org/privacy/).

**Data the provider receives:** IP address, browser, time, the app's origin (never the trip path) and the tiles requested, which reveal the approximate area. It never receives titles, addresses, notes or trip ids. Tiles are requested only while a day map with at least one pin is open.

## Design

- **Where:** a "Mapa" button in the heading of each day that has stops. It opens a modal: a bottom sheet on phones (map, then list) and a wide dialog on desktop (map and list side by side). No new tab.
- **Stops:** activities plus stay check-in and check-out, in the route's time order, including "Hacia las…". Every stop is numbered 1…N, with or without a location, so placing one never renumbers the rest. Stay markers are mauve.
- **Filters and "Ordenar"** do not affect the map. When one is active, the dialog says so.
- **Coordinates:** the stored ones, else those the existing Google Maps parser reads from the stored link. Nothing is geocoded.
- **Line:** straight, joining the stops with coordinates in order. Stops on the same point share one marker with all their numbers.
- **List:** every stop with number, time, name and address, and "Solo dirección" or "Sin ubicación" when it has no marker. Each row is a button that closes the dialog and focuses that stop on the route.
- **Missing locations:** a notice counts every stop without a marker.
- **Offline:** the list stays and the existing "maps need a connection" note appears. The map loads when the connection returns. A map already on screen stays visible. If tiles fail while online, an error appears and the list keeps working.

## Acceptance criteria

- [ ] No coordinates: numbered list and notice; no tile request.
- [ ] One coordinate: one centred marker, no line.
- [ ] 10:00, "hacia las 14:00" and 16:00 with coordinates: markers 1, 2 and 3 joined in that order.
- [ ] If 2 only has an address, it keeps its number in the list and the line joins 1 and 3.
- [ ] A stored Google Maps link with coordinates gives a marker.
- [ ] Two stops on one point share a marker with both numbers.
- [ ] Airplane mode: whole list and connection note; the map appears when the connection returns.
- [ ] Online with failing tiles: error message, working list.
- [ ] Every stop can be read and reached from the list by keyboard and screen reader; closing returns focus to "Mapa".
- [ ] `npm run check` and the E2E pass.
- [ ] Checked by the owner on a physical iPhone: pan, zoom, scroll of the sheet and airplane mode.
