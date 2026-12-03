import { useRef, useState, type ChangeEvent, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import {
  validateActivityForm,
  type ActivityField,
  type ActivityFormErrors,
  type ActivityFormValues,
  type LinkDraft,
  type SavedDetails,
} from './activityForm'
import { useLinkRows, type LinkRows } from './linkRows'

export type { LinkRows } from './linkRows'

const ALL_FIELDS: readonly ActivityField[] = ['title', 'time', 'cost', 'approxTime', 'location']

/** The first invalid field in screen order: the one an invalid submit focuses. */
export function firstInvalidField(errors: ActivityFormErrors): ActivityField | undefined {
  return ALL_FIELDS.find((field) => errors[field])
}

type TextField = Exclude<keyof ActivityFormValues, 'links'>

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
  // Fields the person has changed since the form opened or was reset. Leaving a field they never
  // touched shows no error (TP-17): after an add, "Nombre" is cleared and keeps focus, and a
  // "required" error on blur would shift the panel under the pointer and swallow the click.
  const changed = useRef(new Set<string>())
  const linkInputs = useRef(new Map<string, HTMLInputElement>())
  const title = useRef<HTMLInputElement>(null)
  const time = useRef<HTMLInputElement>(null)
  const approxTime = useRef<HTMLInputElement>(null)
  const cost = useRef<HTMLInputElement>(null)
  const location = useRef<HTMLInputElement>(null)
  const refs = { title, time, approxTime, cost, location }

  const validation = validateActivityForm(values, currency, saved)
  const errors: ActivityFormErrors = {}
  if (!validation.ok) {
    const {
      title: titleError,
      time: timeError,
      approxTime: approxError,
      cost: costError,
      location: locationError,
    } = validation.errors
    if (titleError && shown.has('title')) errors.title = titleError
    if (timeError && shown.has('time')) errors.time = timeError
    if (approxError && shown.has('approxTime')) errors.approxTime = approxError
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
      changed.current.add(field)
      setValues((current) => ({ ...current, [field]: value }))
    }

  const conflict = !validation.ok && validation.errors.approxTime === 'timeAndApprox'

  const blur = (field: ActivityField) => () => {
    if (!changed.current.has(field)) return
    // The time/"Hacia las" conflict is reported on "Hacia las", so leaving either field reveals it.
    const reveal =
      (field === 'time' || field === 'approxTime') && conflict ? [field, 'approxTime'] : [field]
    setShown((current) => new Set([...current, ...reveal]))
  }

  function validateForSubmit() {
    const result = validateActivityForm(values, currency, saved)
    if (!result.ok) {
      const first = firstInvalidField(result.errors)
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
    changed.current.clear()
    setValues(initial)
    setShown(new Set())
  }

  function updateLinks(update: (rows: readonly LinkDraft[]) => readonly LinkDraft[]) {
    if (lockedRef.current) return
    setValues((current) => ({ ...current, links: update(current.links) }))
  }

  const links = useLinkRows({
    rows: values.links,
    errors: errors.links ?? {},
    update: updateLinks,
    markShown: (id) => {
      setShown((current) => new Set([...current, `link:${id}`]))
    },
    registerInput: (id, element) => {
      if (element) linkInputs.current.set(id, element)
      else linkInputs.current.delete(id)
    },
  })

  return { values, errors, refs, change, blur, validateForSubmit, reset, links }
}
