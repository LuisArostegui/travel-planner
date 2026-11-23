import type { CreateDeps } from '../domain'

/** Deterministic ids and clock for domain tests. */
export function testDeps(start = '2026-03-01T10:00:00.000Z'): Required<CreateDeps> {
  let counter = 0
  let ms = Date.parse(start)
  return {
    createId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`,
    now: () => new Date((ms += 1000)),
  }
}
