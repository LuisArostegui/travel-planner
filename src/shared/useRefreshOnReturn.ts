import { useEffect, useState } from 'react'

/**
 * A counter that goes up when the app becomes visible again and when the connection comes back,
 * so a screen can pass it to `useLoad` and pick up changes made on another device.
 */
export function useRefreshOnReturn(): number {
  const [count, setCount] = useState(0)
  useEffect(() => {
    function bump() {
      setCount((n) => n + 1)
    }
    function onVisibility() {
      if (document.visibilityState === 'visible') bump()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('online', bump)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('online', bump)
    }
  }, [])
  return count
}
