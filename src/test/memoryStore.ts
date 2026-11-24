import type { KeyValueStore } from '../persistence'

/** In-memory `KeyValueStore` for tests. */
export function memoryStore(
  initial: Record<string, string> = {},
): KeyValueStore & { entries: Map<string, string> } {
  const entries = new Map(Object.entries(initial))
  return {
    entries,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => {
      entries.set(key, value)
    },
    removeItem: (key) => {
      entries.delete(key)
    },
  }
}
