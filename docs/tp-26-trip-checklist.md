# TP-26 — Trip checklist

Status: proposed on 2026-11-29. Based on TP-26 in the project backlog, the [trip journeys](user-journeys.md), the [design foundations](design-foundations.md) and the [domain model](domain-model.md). The details below are proposed for owner review.

## Scope

Each trip has a list of tasks, such as booking museum tickets or confirming a stay. From the trip detail, add a task by entering its text and submitting the form. Tasks appear in submission order with unchecked boxes. Checking a task strikes through its text and keeps it in place and visible. Unchecking it removes the strike-through. The same flow is available on undated trips. Editing, removing and reordering tasks are outside this slice.

The proposal places **Tareas** immediately after **Información útil**, in the existing **Info** section on phones and alongside trip information on desktop. The list stays available when the information disclosure is collapsed. A fourth mobile tab would give tasks a direct entry point and change the approved bottom navigation. An itinerary section would make the checklist prominent during route planning and require dedicated placement for undated trips. The Info placement reuses the existing path to trip-wide content.

## Behavior and compatibility

- Use a labeled text field and a real form. Trim the text and reject a blank submission, with an inline error linked to the field. After a successful add, clear the field, keep focus on it and announce the result. Label each native checkbox with its task text and make its full row a 44 px touch target. Keep the checkbox focused when its state changes. Use the existing focus style, design tokens and shared controls. Put Spanish copy in `src/shared/strings.ts`.
- Save through the trip screen's guarded write path. Show the saved checkbox state, keep the draft on a failed add and show the existing error or conflict controls. Disallow overlapping writes while the current write is pending. No connection is required after the app is available offline.
- Store `checklist` on the trip as an ordered array. Each entry has a UUID `id`, nonblank `text` and boolean `completed`. Require unique task IDs within the trip. Checklist changes advance the trip's `updatedAt`. Editing the trip or changing its dates preserves the list.
- Include tasks in the existing trip deletion summary so it describes what will be removed, including a trip whose only content is its checklist.
- Move stored trips and backups to envelope version 2. Read version 1 with an empty list for each trip and preserve the other fields. Reading leaves the original browser data intact until a successful write. Version 2 exports retain all tasks and states. The version boundary prevents older running tabs from accepting an envelope whose checklist they cannot preserve. Import still validates the whole file before any write and identifies the failing trip in older files.

## Acceptance

- Add tasks to dated and undated trips and reload. Each trip retains its own list in entry order. The trip deletion confirmation counts both pending and completed tasks.
- Check and uncheck a task with the keyboard. The screen reader receives the name and native checked state, and completed text is visibly struck through.
- The last saved state and draft are recoverable after a refused write. A stale edit follows the existing reload flow.
- Restore an MVP backup and see an empty checklist with the existing trip content intact. Export and reimport a version 2 backup and see the same tasks and completion states.
- Verify the checklist in Chromium and mobile WebKit, including focus and a narrow layout, and run the offline write scenario in Chromium. The first MVP's physical iPhone checks are tracked in [the release guide](release.md#install-on-iphone).
