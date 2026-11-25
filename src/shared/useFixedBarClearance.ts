import { useLayoutEffect, useState, type CSSProperties } from 'react'

/** Space kept between the last control and the fixed bar. */
const GAP_PX = 16

/**
 * Measures a bar that is fixed to the viewport bottom on phones (static from `md`) and returns
 * the bottom padding that keeps the content above it reachable. The padding follows the bar
 * when its height changes (an alert appears, text wraps). Nothing is reserved while the bar is
 * static. `style` carries only that measured spacing; attach `attachBar` to the bar.
 */
export function useFixedBarClearance() {
  const [bar, setBar] = useState<HTMLElement | null>(null)
  const [clearance, setClearance] = useState(0)

  useLayoutEffect(() => {
    if (!bar) return
    const report = () => {
      const fixed = getComputedStyle(bar).position === 'fixed'
      const { height } = bar.getBoundingClientRect()
      setClearance(fixed && height > 0 ? Math.ceil(height) + GAP_PX : 0)
    }
    report()
    window.addEventListener('resize', report)
    if (typeof ResizeObserver === 'undefined') {
      return () => {
        window.removeEventListener('resize', report)
      }
    }
    const observer = new ResizeObserver(report)
    observer.observe(bar)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', report)
    }
  }, [bar])

  const style: CSSProperties | undefined = clearance > 0 ? { paddingBottom: clearance } : undefined
  return { attachBar: setBar, style }
}
