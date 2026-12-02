import { useCallback, useEffect, useRef } from 'react'

/**
 * Remembers the focused element so that an update the user did not trigger (a clock tick) can
 * tell whether it removed that element. The returned check is true only when the last focused
 * element is no longer in the document and focus fell to the body; a tap outside or a move to
 * another control clears it, so focus is never taken from where the user left it.
 */
export function useRemovedFocus(): () => boolean {
  const last = useRef<Element | null>(null)
  useEffect(() => {
    function onFocusIn(event: FocusEvent) {
      last.current = event.target instanceof Element ? event.target : null
    }
    function onFocusOut(event: FocusEvent) {
      // Focus moving to another element is recorded by its focusin.
      if (event.relatedTarget) return
      const left = event.target
      // Focus went nowhere: a tap outside, or the element was removed. A removal is handled by
      // the caller's layout effect in this same task, so the element is forgotten only afterwards,
      // and only if it is still in the document.
      window.setTimeout(() => {
        if (last.current === left && left instanceof Element && left.isConnected) {
          last.current = null
        }
      }, 0)
    }
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    return () => {
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
    }
  }, [])
  return useCallback(() => {
    const element = last.current
    const active = document.activeElement
    return !!element && !element.isConnected && (!active || active === document.body)
  }, [])
}
