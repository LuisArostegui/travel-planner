import { useEffect, useEffectEvent, useState } from 'react'

export type LoadState<T> =
  { status: 'loading' } | { status: 'success'; data: T } | { status: 'error'; error: unknown }

/**
 * Runs `load` whenever `key` changes and tracks its state. Results of a previous key are
 * never shown for a new one: until the new load settles, the state is `loading`.
 */
export function useLoad<T>(key: string, load: () => Promise<T>): LoadState<T> {
  const [settled, setSettled] = useState<{ key: string; state: LoadState<T> } | null>(null)
  const run = useEffectEvent(load)

  useEffect(() => {
    let active = true
    run().then(
      (data) => {
        if (active) setSettled({ key, state: { status: 'success', data } })
      },
      (error: unknown) => {
        if (active) setSettled({ key, state: { status: 'error', error } })
      },
    )
    return () => {
      active = false
    }
  }, [key])

  return settled?.key === key ? settled.state : { status: 'loading' }
}
