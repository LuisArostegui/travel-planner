# Responsive wireframes and design foundations

Status: reviewed and approved by the author on 2026-11-23 (ticket TP-03). Builds on the [product vision](vision.md) and the [user journeys](user-journeys.md). Tokens and components are implemented later (TP-07); this document fixes the decisions they start from.

**Wireframes:** private claude.ai canvas [Travel Planner — la ruta](https://claude.ai/artifact/P4WgraiwBWJtmyUqmGkHWm) (version 11, after the PR #3 review). The prototype shows a trip in progress, so its floating button reads "Añadir a hoy"; the rules for other trips are specified under Layout. Spanish interface copy lives there; labels below are the same Spanish strings.

## Concept: the route

The itinerary is a transit-style line. Each day is a **station** and each activity a **stop** with its time on the left. Everything else is defined by how it relates to the line:

| Element | Representation |
| --- | --- |
| Day | Station on the line. Past days: filled navy. Today: larger, yellow, with a "Hoy" tag. Future days: white. A day without activities gets a grey line segment. The day selector above the route repeats each day as a mini-station. |
| Activity | Stop card: time and title in bold; category, cost and note on a secondary line. Untimed: "Sin hora", smaller and grey, at the end of the day. |
| Idea | Loose stop (dashed circle), not attached to the line. A column beside the route on desktop, a tab on mobile. |
| Stay | Desktop: a mauve band beside the stops spanning its nights. Mobile and below 900 px: one "Duermes en…" row per night. The count of nights to cover is a mauve button that expands the list of those nights. |
| Check-in and check-out | Automatic stops with a dashed mauve border, in time order among the activities, in both sizes. They open the stay sheet. |
| Trip info | Collapsible block above the route on desktop, "Info" tab on mobile. |

## Screens and states

| Screen | Mobile | Desktop | States shown |
| --- | --- | --- | --- |
| My trips | Yes | Yes | In progress first (with "Ver hoy"), upcoming, undated, past; empty state with "Nuevo viaje" and "Importar una copia" |
| New trip | Yes | Yes | Optional dates; validation error (end before start, missing destination); keyboard focus, including focus on the field in error |
| Trip detail | Yes (interactive) | Yes | Trip in progress on today, route by day, ideas, stay, trip info, day without activities with "Añadir la primera actividad", inline quick-add, undated trip |

The interactive mobile prototype covers:

- Opening the trip in progress on today; "Hoy" scrolls back to today and moves focus to its heading.
- Quick-add inside any day (name, optional time, Enter adds and keeps the field open); tapping an activity expands its details in place.
- Placing an idea on a day from a bottom sheet; the person stays on "Ideas" with "Deshacer" and "Ver en la ruta"; moving an activity back to ideas.
- Opening the stay sheet from the "Duermes en…" row or the check-in and check-out stops; "Copiar código" confirms.
- An undated trip opening on "Ideas", with "Ruta" explaining that dates are needed and an "Añadir fechas" sheet.

In the canvas, quick-add, saving an idea and saving dates use buttons and the Enter key instead of submitting a form, because Play runs in a sandbox that blocks form submission. The app itself keeps semantic `<form>` elements.

Shown statically only: real form validation, desktop search, filters, sort and idea placing, import and export, call, WhatsApp and "Open in" maps, day generation after adding dates, the time limit on "Deshacer", and save-error, offline and trip-not-found states.

## Layout

- **Mobile:** fixed header with back link and trip menu; the content scrolls above a bottom tab bar ("Ruta · Ideas · Info"). Primary actions sit in the lower half, and secondary dialogs are bottom sheets.
- **"Hoy" button:** shown in the header only for a trip in progress. Upcoming, past and undated trips have no day that matches today, so they don't show it.
- **Selected tab:** a 4 px navy bar above the label carries the selection (15.97:1 on white), together with `aria-current="page"`. The light-yellow background is extra emphasis only, because on its own it is 1.03:1 on Niebla and 1.10:1 on white.
- **Floating primary button** (above the tab bar), depending on the tab and the trip:

  | Tab | Trip in progress | Other trips with dates | Undated trip |
  | --- | --- | --- | --- |
  | Ruta | "Añadir a hoy": opens today's quick-add | "Añadir actividad": opens a day picker, then that day's quick-add | Hidden: Ruta shows "Añadir fechas" |
  | Ideas | "Nueva idea" | "Nueva idea" | "Nueva idea" |
  | Info | Hidden | Hidden | Hidden |
- **Desktop:** one centred column up to 1180 px. Trip detail: header with destination and total cost, trip info, search toolbar, then the route (grid: day label, line, stops, stay band) beside the ideas column. Rows wrap to one column at phone width.
- My trips keeps "Nuevo viaje" in the header on desktop and as a fixed bottom button on mobile.

## Hierarchy

1. **Destination:** the largest element, once per screen; focus lands on it when a trip opens.
2. **Station (day):** day number in the display face, date in the interface face; state is carried by the station fill and the "Hoy" tag.
3. **Stop (activity):** time and title in bold; metadata in secondary text.
4. **Around the line:** ideas, stays, check-in and check-out stops, trip info.

## Typography

Bricolage Grotesque (width 88) only for destinations, section titles and days. Atkinson Hyperlegible Next for everything read on the move. Body text never below 16 px; 14 px only for metadata at 4.5:1 or more. Tabular figures for times and costs.

| Token | Mobile | Desktop | Face | Use |
| --- | --- | --- | --- | --- |
| `display-destination` | 44–64 px | 72–152 px | Bricolage 800, −0.045 em | Destination in header and in-progress card |
| `display-card` | 26–30 px | 32–44 px | Bricolage 800 | Destination in My trips cards |
| `title-section` | 26 px | 32 px | Bricolage 700 | Route, Ideas, Trip info |
| `title-day` | 22 px | 24 px | Bricolage 700 | "Día N" station |
| `stop` | 16 px | 17 px | Atkinson 700 | Activity time and title |
| `body` | 16 px | 16–19 px | Atkinson 400, line height 1.45–1.5 | Text, fields, buttons |
| `meta` | 14–15 px | 14–15 px | Atkinson 400, slate | Category, cost, hints |
| `label` | 14 px | 14 px | Atkinson 700, uppercase, +0.04 em | "Nota fijada", "Estancia" |

## Spacing

4 px scale; gaps grow with semantic distance.

| Step | Use |
| --- | --- |
| 4 | Title and its secondary line |
| 8 | Between stops of a day; between chips |
| 12 | Between My trips cards; inside fields |
| 16 | Side gutter on mobile; stop padding |
| 24 | Side gutter on desktop; between days on mobile |
| 32 | Form and large card padding |
| 48 | Between days on desktop; between trip groups |
| 64 | Between page sections |

Touch targets are at least 44 px; each screen's primary action is 52 px.

## Color

The starting palette is kept. Yellow is the only accent: it marks today and focus, and is never text on a light background. Mauve is reserved for stays and red for errors.

| Name | Hex | Role |
| --- | --- | --- |
| Niebla | `#EEF2F0` | Background |
| Papel | `#FFFFFF` | Surfaces |
| Abismo | `#14213D` | Text, route line, primary buttons |
| Pizarra | `#5B6577` | Secondary text |
| Grava | `#6B7772` | Field borders, empty segments, dashed borders (new) |
| Señal | `#E8B200` | Today station, focus halo |
| Señal clara | `#FFF4CC` | Background of the "Hoy" button, the active tab and the pinned note; never the only sign of a state (new) |
| Estancia | `#6F52A0` | Stay borders (new role) |
| Estancia clara | `#F1ECF8` | Stay band and rows (new) |
| Estancia oscura | `#4A3A75` | Text on mauve (new) |
| Alerta | `#B42318` | Errors (new) |
| Alerta clara | `#FDECEA` | Error message background (new) |

Category colors (transport `#2F6690`, food `#B35F12`, visit `#2E7D5B`) are always paired with a text label. The "Alojamiento" category is removed: stays replace it.

## Contrast

Checked with the WCAG 2.2 relative-luminance formula. Text needs 4.5:1; large text, control borders and focus indicators need 3:1.

| Pair | Use | Ratio | Result |
| --- | --- | --- | --- |
| Abismo / Niebla | Main text | 14.14:1 | Pass |
| Abismo / Papel | Stop text | 15.97:1 | Pass |
| Pizarra / Niebla | Dates, metadata | 5.20:1 | Pass |
| Pizarra / Papel | Stop metadata | 5.88:1 | Pass |
| Pizarra / `#E3E9E6` | Past trip metadata | 4.78:1 | Pass |
| Papel / Abismo | Primary button, toast | 15.97:1 | Pass |
| Abismo / Señal clara | Text on the "Hoy" button and the active tab | 14.50:1 | Pass |
| Abismo bar / Papel | Selected-tab indicator | 15.97:1 | Pass (3:1) |
| Señal clara / Niebla, Papel | Tab background: emphasis only, not the indicator | 1.03:1, 1.10:1 | Not used alone |
| Abismo / Señal | "Ver en la ruta" button | 8.21:1 | Pass |
| Estancia oscura / Estancia clara | Stay text | 8.40:1 | Pass |
| Alerta / Alerta clara | Error message | 5.75:1 | Pass |
| Alerta / Papel | Error field border | 6.57:1 | Pass (3:1) |
| Grava / Papel | Field borders | 4.66:1 | Pass (3:1) |
| Grava / Niebla | Empty segment, dashed borders | 4.13:1 | Pass (3:1) |
| Estancia / Niebla | Stay band and stop borders | 5.48:1 | Pass (3:1) |
| Abismo / Niebla | Focus ring on light surfaces | 14.14:1 | Pass (3:1) |
| Señal / Abismo | Focus halo on dark surfaces | 8.21:1 | Pass (3:1) |
| `#2F6690` / Niebla | Link hover | 5.43:1 | Pass |

**Adjustments made in TP-03:**

- Field borders: `#C9D2CE` (1.54:1) replaced by Grava (4.66:1 on white).
- Empty-day segments and dashed borders: `#B7C2BD` (1.62:1) replaced by Grava (4.13:1).
- Past trip route line: `#9AA6A1` (2.05:1 on the past card) replaced by Grava (3.79:1).
- Señal on Niebla is 1.72:1, so it never appears alone: the today station always has a navy border and the "Hoy" tag.
- Selected tab: the navy bar is now specified as the indicator, because the light-yellow background alone fails 3:1 (added after the PR #3 review).

## Focus and errors

- **Focus:** 3 px navy outline with 2 px offset plus a 6 px yellow halo, on `:focus-visible` only. The outline carries it on light surfaces and the halo on navy ones.
- **Errors:** 3 px red border, `aria-invalid`, an icon and a message below the field linked with `aria-describedby`; never color alone. Validation on blur and on submit; on submit, focus moves to the first error, which then shows both the error border and the focus ring.

## Motion

One orchestrated moment: the line draws itself day by day when a trip opens. Everything else responds to actions (sheet slides up, toast fades in, stop highlighted after "Ver en la ruta"). Under `prefers-reduced-motion` there is no animation and scrolling to today is instant.

## Decisions

Recorded as D-42 to D-50 in the planning notes:

| ID | Decision |
| --- | --- |
| D-42 | Keep the palette and typefaces; add Grava, Señal clara, the three stay tones and the two error tones. |
| D-43 | Replace the low-contrast greys with Grava; yellow never stands alone. |
| D-44 | Focus: navy outline plus yellow halo, `:focus-visible` only. |
| D-45 | Errors: red border, icon and text; focus to the first error on submit. |
| D-46 | Mobile trip: bottom tabs "Ruta · Ideas · Info" and a contextual floating add button. "Hoy" and "Añadir a hoy" only for a trip in progress; other trips with dates get "Añadir actividad" with a day picker. |
| D-47 | Stays: band beside the stops on desktop, one row per night below 900 px; check-in and check-out as dashed mauve stops. |
| D-48 | Station states: past filled navy, today large yellow, future white; empty days get a grey segment. |
| D-49 | Remove the "Alojamiento" category; mauve is reserved for stays. |
| D-50 | Selected tab: a navy bar plus `aria-current`; the light-yellow background is never the only indicator. |
