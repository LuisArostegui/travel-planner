import { useRef, useState, type ChangeEvent, type FocusEvent, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import {
  validateActivityForm,
  type ActivityField,
  type ActivityFormErrors,
  type ActivityFormValues,
} from './activityForm'

const ALL_FIELDS: readonly ActivityField[] = ['title', 'time']

export interface ActivityForm {
  values: ActivityFormValues
  /** Visible errors: current validation filtered by the fields already shown. */
  errors: ActivityFormErrors
  refs: Record<ActivityField, RefObject<HTMLInputElement | null>>
  change: (
    field: keyof ActivityFormValues,
  ) => (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void
  blur: (field: ActivityField) => (event: FocusEvent<HTMLInputElement>) => void
  /** Re-reads badInput from the DOM; on errors shows every field (flushSync), focuses the first, returns the result. */
  validateForSubmit: () => ReturnType<typeof validateActivityForm>
  /** Restores the initial values and hides every error. */
  reset: () => void
}

/**
 * State, validation and blur/submit rules shared by the quick-add and edit activity forms.
 * Errors are derived from the current values and shown per field once the person has left it
 * or tried to submit. While `lockedRef.current` is true, edits are ignored.
 */
export function useActivityForm(
  initial: ActivityFormValues,
  lockedRef: RefObject<boolean>,
): ActivityForm {
  const [values, setValues] = useState<ActivityFormValues>(initial)
  const [shown, setShown] = useState<ReadonlySet<ActivityField>>(new Set())
  const [badTime, setBadTime] = useState(false)
  const title = useRef<HTMLInputElement>(null)
  const time = useRef<HTMLInputElement>(null)
  const refs = { title, time }

  const validation = validateActivityForm(values, { time: badTime })
  const errors: ActivityFormErrors = {}
  if (!validation.ok) {
    for (const field of ALL_FIELDS) {
      const code = validation.errors[field]
      if (code && shown.has(field)) errors[field] = code
    }
  }

  const change =
    (field: keyof ActivityFormValues) =>
    (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      // What is being saved is what stays on screen: no edits until the save settles.
      if (lockedRef.current) return
      const { value } = event.target
      setValues((current) => ({ ...current, [field]: value }))
      if (field === 'time') setBadTime(event.target.validity.badInput)
    }

  const blur = (field: ActivityField) => (event: FocusEvent<HTMLInputElement>) => {
    if (field === 'time') setBadTime(event.currentTarget.validity.badInput)
    setShown((current) => new Set([...current, field]))
  }

  function validateForSubmit() {
    const bad = time.current?.validity.badInput === true
    setBadTime(bad)
    const result = validateActivityForm(values, { time: bad })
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
    setBadTime(false)
  }

  return { values, errors, refs, change, blur, validateForSubmit, reset }
}
