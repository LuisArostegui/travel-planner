/**
 * Call after an invalid submit has tried to focus `field`, the first invalid field, passing what
 * had focus before. When that field already had focus (Enter in a blank field), `focus()` fired
 * no event and screen readers do not read its newly linked error, so it is read through the page
 * status instead. When focus moved to it, the field is read with its error, so nothing is
 * announced; when focus is anywhere else, the error is not about the focused control either.
 * A field's `FieldError` is not a live region on purpose: multi-field forms would read every error.
 */
export function announceInvalidSubmit(
  focusedBefore: Element | null,
  field: Element | null,
  error: string,
  announce: (text: string) => void,
) {
  if (field !== null && focusedBefore === field && document.activeElement === field) announce(error)
}
