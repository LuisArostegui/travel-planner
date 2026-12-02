/**
 * Focus rescue for updates the user did not trigger (a clock tick). While rendering the update,
 * before React commits it, read `focusedWithin()` for the UI the clock can replace; in a layout
 * effect, `lostFocus()` is true only when that element left the document in this very commit and
 * focus fell to the body. A control removed by another update, or outside that UI (a stop deleted
 * by a sync in the same refresh), never counts.
 */

/** Marks UI the clock can replace or remove (the "Hoy" button, today's summary). */
export const CLOCK_OWNED = 'data-clock-owned'

/** The focused element when it is inside `container`, else null. */
export function focusedWithin(container: Element | null | undefined): Element | null {
  if (typeof document === 'undefined' || !container) return null
  const active = document.activeElement
  return active && container.contains(active) ? active : null
}

/** The focused element when it is inside any UI marked with `CLOCK_OWNED`, else null. */
export function focusedInClockOwned(): Element | null {
  if (typeof document === 'undefined') return null
  return focusedWithin(document.activeElement?.closest(`[${CLOCK_OWNED}]`))
}

export function lostFocus(before: Element | null): boolean {
  const active = document.activeElement
  return (
    !!before &&
    before !== document.body &&
    !before.isConnected &&
    (!active || active === document.body)
  )
}
