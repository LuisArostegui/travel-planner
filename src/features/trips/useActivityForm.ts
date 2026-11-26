import { useRef, useState, type ChangeEvent, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { createId } from '../../domain'
import {
  validateActivityForm,
  type ActivityField,
  type ActivityFormErrors,
  type ActivityFormValues,
  type LinkDraft,
  type LinkFormError,
  type SavedDetails,
} from './activityForm'

const ALL_FIELDS: readonly ActivityField[] = ['title', 'time', 'cost', 'location']

type TextField = Exclude<keyof ActivityFormValues, 'links'>

/** The link editor's part of the form (TP-22). Every change waits for "Guardar cambios". */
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

export interface ActivityForm {
  values: ActivityFormValues
  /** Visible errors: current validation filtered by the fields already shown. */
  errors: ActivityFormErrors
  refs: Record<ActivityField, RefObject<HTMLInputElement | null>>
  change: (field: TextField) => (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void
  blur: (field: ActivityField) => () => void
  /** On errors shows every field (flushSync), focuses the first, returns the result. */
  validateForSubmit: () => ReturnType<typeof validateActivityForm>
  /** Restores the initial values and hides every error. */
  reset: () => void
  links: LinkRows
}

/**
 * State, validation and blur/submit rules shared by the quick-add and edit activity forms.
 * Errors are derived from the current values and shown per field once the person has left it
 * or tried to submit. While `lockedRef.current` is true, edits are ignored. `currency` is the
 * trip's, which sets the decimals a cost may have; `saved` (the stored activity's location and
 * links) is kept where its fields are untouched (see `validateActivityForm`).
 */
export function useActivityForm(
  initial: ActivityFormValues,
  lockedRef: RefObject<boolean>,
  currency: string,
  saved: SavedDetails = {},
): ActivityForm {
  const [values, setValues] = useState<ActivityFormValues>(initial)
  // Field names, plus `link:<id>` for each link row the person has left.
  const [shown, setShown] = useState<ReadonlySet<string>>(new Set())
  const linkInputs = useRef(new Map<string, HTMLInputElement>())
  const title = useRef<HTMLInputElement>(null)
  const time = useRef<HTMLInputElement>(null)
  const cost = useRef<HTMLInputElement>(null)
  const location = useRef<HTMLInputElement>(null)
  const refs = { title, time, cost, location }

  const validation = validateActivityForm(values, currency, saved)
  const errors: ActivityFormErrors = {}
  if (!validation.ok) {
    const {
      title: titleError,
      time: timeError,
      cost: costError,
      location: locationError,
    } = validation.errors
    if (titleError && shown.has('title')) errors.title = titleError
    if (timeError && shown.has('time')) errors.time = timeError
    if (costError && shown.has('cost')) errors.cost = costError
    if (locationError && shown.has('location')) errors.location = locationError
    const shownLinks = Object.entries(validation.errors.links ?? {}).filter(([id]) =>
      shown.has(`link:${id}`),
    )
    if (shownLinks.length > 0) errors.links = Object.fromEntries(shownLinks)
  }

  const change =
    (field: TextField) => (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      // What is being saved is what stays on screen: no edits until the save settles.
      if (lockedRef.current) return
      const { value } = event.target
      setValues((current) => ({ ...current, [field]: value }))
    }

  const blur = (field: ActivityField) => () => {
    setShown((current) => new Set([...current, field]))
  }

  function validateForSubmit() {
    const result = validateActivityForm(values, currency, saved)
    if (!result.ok) {
      const first = ALL_FIELDS.find((field) => result.errors[field])
      const firstLink = values.links.find((row) => result.errors.links?.[row.id])
      // Commit the errors first, so the field already has aria-invalid when it gets focus.
      flushSync(() => {
        setShown(new Set([...ALL_FIELDS, ...values.links.map((row) => `link:${row.id}`)]))
      })
      if (first) refs[first].current?.focus()
      else if (firstLink) linkInputs.current.get(firstLink.id)?.focus()
    }
    return result
  }

  function reset() {
    setValues(initial)
    setShown(new Set())
  }

  function updateLinks(update: (rows: readonly LinkDraft[]) => readonly LinkDraft[]) {
    if (lockedRef.current) return
    setValues((current) => ({ ...current, links: update(current.links) }))
  }

  const links: LinkRows = {
    rows: values.links,
    errors: errors.links ?? {},
    add: () => {
      const id = createId()
      updateLinks((rows) => [...rows, { id, url: '', label: '' }])
      return id
    },
    change: (id, field, value) => {
      updateLinks((rows) => rows.map((row) => (row.id === id ? { ...row, [field]: value } : row)))
    },
    move: (id, offset) => {
      updateLinks((rows) => {
        const from = rows.findIndex((row) => row.id === id)
        const to = from + offset
        const moving = rows[from]
        if (from < 0 || to < 0 || to >= rows.length || !moving) return rows
        const next = rows.filter((row) => row.id !== id)
        next.splice(to, 0, moving)
        return next
      })
    },
    remove: (id) => {
      updateLinks((rows) => rows.filter((row) => row.id !== id))
    },
    blur: (id) => {
      setShown((current) => new Set([...current, `link:${id}`]))
    },
    urlRef: (id) => (element) => {
      if (element) linkInputs.current.set(id, element)
      else linkInputs.current.delete(id)
    },
  }

  return { values, errors, refs, change, blur, validateForSubmit, reset, links }
}
