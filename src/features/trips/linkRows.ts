import { createId } from '../../domain'
import type { LinkDraft, LinkFormError } from './activityForm'

/** The link editor's part of a form (TP-22). Every change waits for "Guardar cambios". */
export interface LinkRows {
  rows: readonly LinkDraft[]
  /** Visible errors by link id. */
  errors: Readonly<Record<string, LinkFormError>>
  /** Appends an empty row and returns its id. */
  add: () => string
  change: (id: string, field: 'url' | 'label', value: string) => void
  /** Moves a row one place up (-1) or down (1); does nothing at either end. */
  move: (id: string, offset: -1 | 1) => void
  remove: (id: string) => void
  blur: (id: string) => void
  /** Ref callback for a row's address input, used to focus the first error on submit. */
  urlRef: (id: string) => (element: HTMLInputElement | null) => void
}

/**
 * Builds the `LinkRows` of a form whose values hold `links` (activity form, stay form). `update`
 * changes the rows (ignored by the form while it is saving), `markShown` reveals a row's error
 * and `registerInput` keeps each row's address input (or forgets it on `null`) for focus on
 * submit.
 */
export function useLinkRows({
  rows,
  errors,
  update,
  markShown,
  registerInput,
}: {
  rows: readonly LinkDraft[]
  errors: Readonly<Record<string, LinkFormError>>
  update: (change: (rows: readonly LinkDraft[]) => readonly LinkDraft[]) => void
  markShown: (id: string) => void
  registerInput: (id: string, element: HTMLInputElement | null) => void
}): LinkRows {
  return {
    rows,
    errors,
    add: () => {
      const id = createId()
      update((current) => [...current, { id, url: '', label: '' }])
      return id
    },
    change: (id, field, value) => {
      update((current) => current.map((row) => (row.id === id ? { ...row, [field]: value } : row)))
    },
    move: (id, offset) => {
      update((current) => {
        const from = current.findIndex((row) => row.id === id)
        const to = from + offset
        const moving = current[from]
        if (from < 0 || to < 0 || to >= current.length || !moving) return current
        const next = current.filter((row) => row.id !== id)
        next.splice(to, 0, moving)
        return next
      })
    },
    remove: (id) => {
      update((current) => current.filter((row) => row.id !== id))
    },
    blur: markShown,
    urlRef: (id) => (element) => {
      registerInput(id, element)
    },
  }
}
