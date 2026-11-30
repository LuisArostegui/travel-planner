import { z } from 'zod'
import { stampNow } from './activityEdit'
import { daysBetween, localIsoDate, type IsoDate } from './dates'
import type { Id } from './ids'
import { tripSchema, type Trip } from './schema'
import { tripContentCounts } from './tripEdit'
import { tripDisplayName, type CreateDeps } from './trip'

export type ImportChoice = 'copy' | 'replace'

/** One trip to write, with the `updatedAt` the stored trip must still have (null: it must not exist). */
export interface ImportWrite {
  trip: Trip
  expectedUpdatedAt: string | null
}

export const importWriteSchema: z.ZodType<ImportWrite> = z.object({
  trip: tripSchema,
  expectedUpdatedAt: z.string().nullable(),
})

/** Incoming trips whose id already exists, in file order. */
export function conflictingTrips(existing: readonly Trip[], incoming: readonly Trip[]): Trip[] {
  const ids = new Set(existing.map((trip) => trip.id))
  return incoming.filter((trip) => ids.has(trip.id))
}

/**
 * One write per incoming trip, in file order. A conflict without a choice is imported as a copy,
 * named by `copyName` (interface copy is the caller's). A replacement gets a fresh `updatedAt`:
 * it is the concurrency version, so an edit form opened before the restore cannot overwrite it.
 */
export function planImport(
  existing: readonly Trip[],
  incoming: readonly Trip[],
  choices: Readonly<Record<Id, ImportChoice>>,
  deps: Required<CreateDeps>,
  copyName: (name: string) => string,
): ImportWrite[] {
  const byId = new Map(existing.map((trip) => [trip.id, trip]))
  return incoming.map((trip) => {
    const current = byId.get(trip.id)
    if (current === undefined) return { trip: tripSchema.parse(trip), expectedUpdatedAt: null }
    if (choices[trip.id] === 'replace') {
      // Strictly later than the stored version, even if the clock is equal or behind it.
      const replacement = tripSchema.parse({
        ...trip,
        updatedAt: stampNow(deps, current.updatedAt),
      })
      return { trip: replacement, expectedUpdatedAt: current.updatedAt }
    }
    const stamp = deps.now().toISOString()
    const copy = tripSchema.parse({
      ...trip,
      id: deps.createId(),
      name: copyName(tripDisplayName(trip)),
      createdAt: stamp,
      updatedAt: stamp,
    })
    return { trip: copy, expectedUpdatedAt: null }
  })
}

function slug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** `null` names the backup of every trip. */
export function backupFileName(destination: string | null, today: IsoDate): string {
  const part = destination === null ? 'todos' : slug(destination) || 'viaje'
  return `travel-planner-${part}-${today}.json`
}

export function importSummary(trips: readonly Trip[]): {
  trips: number
  activities: number
  ideas: number
  stays: number
} {
  const counts = trips.map(tripContentCounts)
  return {
    trips: trips.length,
    activities: counts.reduce((sum, c) => sum + c.activities, 0),
    ideas: counts.reduce((sum, c) => sum + c.ideas, 0),
    stays: counts.reduce((sum, c) => sum + c.stays, 0),
  }
}

/** Calendar days from the export's local date to `today`; null when none is recorded or it cannot be read. */
export function daysSinceBackup(lastExportAt: string | null, today: IsoDate): number | null {
  if (lastExportAt === null || Number.isNaN(Date.parse(lastExportAt))) return null
  return Math.max(0, daysBetween(localIsoDate(new Date(lastExportAt)), today))
}
