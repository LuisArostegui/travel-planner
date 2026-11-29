/**
 * Call after an invalid submit has moved focus to the first invalid field, passing what had focus
 * before it and that field's error. When focus stayed put (Enter in a blank field), `focus()` fired
 * no event and screen readers do not read the newly linked error, so it is read through the page
 * status instead. When focus moved, the field is read with its error, so nothing is announced.
 * A field's `FieldError` is not a live region on purpose: multi-field forms would read every error.
 */
export function announceInvalidSubmit(
  focusedBefore: Element | null,
  error: string,
  announce: (text: string) => void,
) {
  if (focusedBefore !== null && focusedBefore === document.activeElement) announce(error)
}
