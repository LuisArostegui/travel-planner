---
name: travel-planner-design
description: Travel Planner's own design system - the "route" concept, approved color, type and spacing tokens, focus and error rules, layout per breakpoint. Use whenever building, styling or reviewing any Travel Planner screen or component, before frontend-design or any generic design skill.
---

# Travel Planner design system

The design is approved (TP-03). Implement it; do not restyle. Full rationale and contrast table: `docs/design-foundations.md`. Tokens: `src/index.css` (`@theme`). Shared control classes: `src/shared/ui.ts`. Wireframes: the claude.ai canvas linked in the foundations doc.

Generic design skills (`frontend-design`, tasteskill) may inform details such as micro-interactions, but never override these rules.

## Concept: the route

The itinerary is a transit line. Day = **station** (past: filled navy; today: larger, yellow, navy border, "Hoy" tag; future: white; empty day: grey `grava` segment). Activity = **stop** card (time + title bold, metadata line below; untimed "Sin hora" last). Idea = loose stop with a dashed circle, off the line. Stay = mauve band beside the stops on desktop, one "Duermes en…" row per night below 900 px; check-in/out = dashed mauve stops.

## Tokens (only these exist)

| Use | Utility |
| --- | --- |
| Background / surface | `bg-niebla` / `bg-papel` (past cards `bg-pasado`) |
| Text, route line, primary button | `abismo`; secondary text `pizarra` |
| Borders, empty segments, dashed | `grava` |
| Today, focus and "Ver en la ruta" | `senal` (never text on light, never alone); the one approved fill use is the "Ver en la ruta" button, `bg-senal` with `text-abismo` (8.21:1). `senal-clara` as emphasis background only |
| Stays only | `estancia`, `estancia-clara`, `estancia-oscura` (text) |
| Errors only | `alerta`, `alerta-clara` |
| Categories | `transport`, `food`, `visit`, always with a text label |
| Type | `font-display` (Bricolage, width 88: destinations, sections, days) with `text-destination`, `text-card`, `text-section`, `text-day`; `font-sans` (Atkinson) with `text-stop`, `text-body`, `text-meta`, `text-label` |
| Spacing | 4 px scale; gaps grow with semantic distance (4 title/meta, 8 between stops, 16 mobile gutter, 24 desktop gutter, 48 between days on desktop, 64 between sections) |
| Width | `max-w-page` (1180 px), via `ui.page` |

Never use arbitrary values (`text-[13px]`, `bg-[#...]`) or reintroduce Tailwind defaults. Body text never below 16 px; tabular figures (`tabular-nums`) for times and costs. If a value is missing, propose a token instead of inventing one.

## Hierarchy

1. Destination: largest element, once per screen; focus lands on it when a trip opens.
2. Station: "Día N" in the display face, date in the interface face.
3. Stop: time and title bold; metadata secondary.
4. Around the line: ideas, stays, trip info.

## Layout

- **Mobile first.** Fixed header (back link, trip menu, "Hoy" only for a trip in progress); bottom tabs "Ruta · Ideas · Info" with a 4 px navy bar + `aria-current="page"` on the selected tab; contextual floating primary button above the tab bar; secondary dialogs as bottom sheets; primary actions in the lower half.
- **Desktop:** one centred column up to 1180 px; route grid (day label, line, stops, stay band) beside the ideas column; "Nuevo viaje" in the header.
- Verify at 390 px and 1280 px, plus the 900 px stay breakpoint when stays are involved.

## Interaction and accessibility

- Touch targets ≥ 44 px (`min-h-11`); each screen's primary action 52 px (`ui.primaryAction`).
- Focus: global `:focus-visible` style (navy outline + yellow halo); never remove it.
- Errors: 3 px `alerta` border, `aria-invalid`, icon and message linked with `aria-describedby`; validate on blur and submit; on submit focus the first error.
- Messages: loading `role="status"`, read errors `role="alert"` with icon, title and text.
- Motion: one orchestrated moment (the line draws day by day when a trip opens); everything else responds to actions. No animation under `prefers-reduced-motion`.
- Copy: Spanish, only in `src/shared/strings.ts`.

## Checklist before done

- [ ] Only tokens and `ui.*` classes; no arbitrary values
- [ ] Yellow never alone, mauve only for stays, red only for errors, categories labelled
- [ ] Semantic HTML, real forms, headings in order, focus visible and moved correctly
- [ ] Checked at 390 and 1280 px in the browser preview
- [ ] Matches the canvas; any deviation is proposed, not silent
