import { useRef, useState, type ChangeEvent, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import {
  validateActivityForm,
  type ActivityField,
  type ActivityFormErrors,
  type ActivityFormValues,
} from './activityForm'

const ALL_FIELDS: readonly ActivityField[] = ['title', 'time', 'cost', 'location']

export interface ActivityForm {
  values: ActivityFormValues
  /** Visible errors: current validation filtered by the fields already shown. */
  errors: ActivityFormErrors
  refs: Record<ActivityField, RefObject<HTMLInputElement | null>>
  change: (
    field: keyof ActivityFormValues,
  ) => (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void
  blur: (field: ActivityField) => () => void
  /** On errors shows every field (flushSync), focuses the first, returns the result. */
  validateForSubmit: () => ReturnType<typeof validateActivityForm>
  /** Restores the initial values and hides every error. */
  reset: () => void
}

/**
 * State, validation and blur/submit rules shared by the quick-add and edit activity forms.
 * Errors are derived from the current values and shown per field once the person has left it
 * or tried to submit. While `lockedRef.current` is true, edits are ignored. `currency` is the
 * trip's, which sets the decimals a cost may have.
 */
export function useActivityForm(
  initial: ActivityFormValues,
  lockedRef: RefObject<boolean>,
  currency: string,
): ActivityForm {
  const [values, setValues] = useState<ActivityFormValues>(initial)
  const [shown, setShown] = useState<ReadonlySet<ActivityField>>(new Set())
  const title = useRef<HTMLInputElement>(null)
  const time = useRef<HTMLInputElement>(null)
  const cost = useRef<HTMLInputElement>(null)
  const location = useRef<HTMLInputElement>(null)
  const refs = { title, time, cost, location }

  const validation = validateActivityForm(values, currency)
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
  }

  const change =
    (field: keyof ActivityFormValues) =>
    (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      // What is being saved is what stays on screen: no edits until the save settles.
      if (lockedRef.current) return
      const { value } = event.target
      setValues((current) => ({ ...current, [field]: value }))
    }

  const blur = (field: ActivityField) => () => {
    setShown((current) => new Set([...current, field]))
  }

  function validateForSubmit() {
    const result = validateActivityForm(values, currency)
    if (!result.ok) {
      const first = ALL_FIELDS.find((field) => result.errors[field])
      // Commit the errors first, so the field already has aria-invalid when it gets focus.
      flushSync(() => {
        setShown(new Set(ALL_FIELDS))
      })
      if (first) refs[first].current?.focus()
    }
    return result
  }

  function reset() {
    setValues(initial)
    setShown(new Set())
  }

  return { values, errors, refs, change, blur, validateForSubmit, reset }
}
