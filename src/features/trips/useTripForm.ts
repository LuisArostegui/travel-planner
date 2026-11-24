import {
  useCallback,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type RefObject,
} from 'react'
import { flushSync } from 'react-dom'
import {
  validateTripForm,
  type BadInput,
  type TripField,
  type TripFormErrors,
  type TripFormValues,
} from './tripForm'

const ALL_FIELDS: readonly TripField[] = ['destination', 'start', 'end']

export interface TripForm {
  values: TripFormValues
  /** Current and unfiltered. */
  validation: ReturnType<typeof validateTripForm>
  /** Visible errors: `validation` filtered by the fields already shown. */
  errors: TripFormErrors
  shown: ReadonlySet<TripField>
  refs: Record<TripField, RefObject<HTMLInputElement | null>>
  change: (
    field: keyof TripFormValues,
  ) => (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void
  blur: (field: TripField) => (event: FocusEvent<HTMLInputElement>) => void
  setDates: (start: string, end: string) => void
  /** Re-reads badInput from the DOM; on errors shows every field (flushSync), focuses the first, returns the result. */
  validateForSubmit: () => ReturnType<typeof validateTripForm>
  /** Shows `fields` (flushSync), then focuses `focus`; for errors found outside validateTripForm. */
  showAndFocus: (fields: TripField[], focus: TripField) => void
}

/**
 * State, validation and blur/submit rules shared by the New and Edit trip forms. Errors are
 * always derived from the current values and shown per field once the person has left it or
 * tried to submit. While `lockedRef.current` is true, edits are ignored.
 */
export function useTripForm(initial: TripFormValues, lockedRef: RefObject<boolean>): TripForm {
  const [values, setValues] = useState<TripFormValues>(initial)
  const [shown, setShown] = useState<ReadonlySet<TripField>>(new Set())
  const [badInput, setBadInput] = useState<BadInput>({})
  const destination = useRef<HTMLInputElement>(null)
  const start = useRef<HTMLInputElement>(null)
  const end = useRef<HTMLInputElement>(null)
  const refs = { destination, start, end }

  const validation = validateTripForm(values, badInput)
  const errors: TripFormErrors = {}
  if (!validation.ok) {
    for (const field of ALL_FIELDS) {
      const code = validation.errors[field]
      if (code && shown.has(field)) errors[field] = code
    }
  }

  const show = useCallback((...fields: TripField[]) => {
    setShown((current) => new Set([...current, ...fields]))
  }, [])

  function trackBadInput(field: 'start' | 'end', input: { validity: ValidityState }) {
    setBadInput((current) => ({ ...current, [field]: input.validity.badInput }))
  }

  const change =
    (field: keyof TripFormValues) => (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      // What is being saved is what stays on screen: no edits until the save settles.
      if (lockedRef.current) return
      setValues((current) => ({ ...current, [field]: event.target.value }))
      if (field === 'start' || field === 'end') trackBadInput(field, event.target)
    }

  const blur = (field: TripField) => (event: FocusEvent<HTMLInputElement>) => {
    if (field === 'destination') {
      show('destination')
      return
    }
    trackBadInput(field, event.currentTarget)
    if (field === 'start') show('start')
    else show('start', 'end')
  }

  function setDates(nextStart: string, nextEnd: string) {
    setValues((current) => ({ ...current, start: nextStart, end: nextEnd }))
  }

  function showAndFocus(fields: TripField[], focus: TripField) {
    // Commit the errors first, so the field already has aria-invalid when it gets focus.
    flushSync(() => {
      show(...fields)
    })
    refs[focus].current?.focus()
  }

  /** A half-typed date control has an empty value but `validity.badInput`; read it from the DOM. */
  function validateForSubmit() {
    const next = {
      start: start.current?.validity.badInput === true,
      end: end.current?.validity.badInput === true,
    }
    setBadInput(next)
    const result = validateTripForm(values, next)
    if (!result.ok) {
      const first = ALL_FIELDS.find((field) => result.errors[field])
      if (first) showAndFocus([...ALL_FIELDS], first)
      else
        flushSync(() => {
          show(...ALL_FIELDS)
        })
    }
    return result
  }

  return {
    values,
    validation,
    errors,
    shown,
    refs,
    change,
    blur,
    setDates,
    validateForSubmit,
    showAndFocus,
  }
}
