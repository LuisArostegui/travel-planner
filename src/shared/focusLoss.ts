/**
 * Focus rescue for updates the user did not trigger (a clock tick). Read `focusedElement()` while
 * rendering the update, before React commits it, and pass it to `lostFocus()` in a layout effect:
 * it is true only when that element left the document in this very commit and focus fell to the
 * body. A control removed by an earlier update (a sync, for example) never counts.
 */
export function focusedElement(): Element | null {
  return typeof document === 'undefined' ? null : document.activeElement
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
