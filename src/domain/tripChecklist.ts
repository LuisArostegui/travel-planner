import { stampNow } from './activityEdit'
import { createId as defaultCreateId, type Id } from './ids'
import { checklistItemSchema, tripSchema, type ChecklistItem, type Trip } from './schema'
import type { CreateDeps } from './trip'

/**
 * Appends a task to the trip checklist. The text is trimmed and must not be blank; the
 * trip's `updatedAt` moves on, so the change is a new version even on an unmoved clock.
 */
export function addChecklistItem(trip: Trip, text: string, deps: CreateDeps = {}): Trip {
  const item: ChecklistItem = checklistItemSchema.parse({
    id: (deps.createId ?? defaultCreateId)(),
    text,
    completed: false,
  })
  return tripSchema.parse({
    ...trip,
    checklist: [...trip.checklist, item],
    updatedAt: stampNow(deps, trip.updatedAt),
  })
}

/** Sets a task checked or unchecked, keeping its id, text and position. */
export function setChecklistItemCompleted(
  trip: Trip,
  id: Id,
  completed: boolean,
  deps: CreateDeps = {},
): Trip {
  if (!trip.checklist.some((item) => item.id === id)) {
    throw new Error(`Checklist item not found: ${id}`)
  }
  return tripSchema.parse({
    ...trip,
    checklist: trip.checklist.map((item) => (item.id === id ? { ...item, completed } : item)),
    updatedAt: stampNow(deps, trip.updatedAt),
  })
}
