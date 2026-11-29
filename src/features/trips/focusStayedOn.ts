/**
 * Call after an invalid submit has tried to focus `field`, the first invalid field, passing what
 * had focus before. True when that field already had focus (Enter in a blank field): `focus()`
 * then fired no event and screen readers do not read its newly linked error, so the form should
 * announce it in its own status region. False when focus moved to the field (it is read with its
 * error) or is anywhere else (the error is not about the focused control).
 * A field's `FieldError` is not a live region on purpose: multi-field forms would read every error.
 */
export function focusStayedOn(focusedBefore: Element | null, field: Element | null): boolean {
  return field !== null && focusedBefore === field && document.activeElement === field
}
