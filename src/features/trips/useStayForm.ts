import { useRef, useState, type ChangeEvent, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import type { TripDates } from '../../domain'
import type { LinkDraft } from './activityForm'
import { useLinkRows, type LinkRows } from './linkRows'
import {
  STAY_FIELDS,
  validateStayForm,
  type SavedStayDetails,
  type StayField,
  type StayFormErrors,
  type StayFormValues,
} from './stayForm'

type TextField = Exclude<keyof StayFormValues, 'links'>

export interface StayForm {
  values: StayFormValues
  /** Visible errors: fields already left or submitted. */
  errors: StayFormErrors
  refs: Record<StayField, RefObject<HTMLInputElement | null>>
  change: (field: TextField) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void
  blur: (field: StayField) => () => void
  validateForSubmit: () => ReturnType<typeof validateStayForm>
  links: LinkRows
}

/**
 * State and validation of the stay form (TP-23), with the activity form's rules: errors show
 * once a field is left or on submit, which focuses the first one; edits are ignored while
 * `lockedRef.current` is true (saving).
 */
export function useStayForm(
  initial: StayFormValues,
  lockedRef: RefObject<boolean>,
  dates: TripDates,
  currency: string,
  saved: SavedStayDetails = {},
): StayForm {
  const [values, setValues] = useState(initial)
  const [shown, setShown] = useState<ReadonlySet<string>>(new Set())
  const linkInputs = useRef(new Map<string, HTMLInputElement>())
  const name = useRef<HTMLInputElement>(null)
  const checkIn = useRef<HTMLInputElement>(null)
  const checkInTime = useRef<HTMLInputElement>(null)
  const checkOut = useRef<HTMLInputElement>(null)
  const checkOutTime = useRef<HTMLInputElement>(null)
  const location = useRef<HTMLInputElement>(null)
  const phone = useRef<HTMLInputElement>(null)
  const cost = useRef<HTMLInputElement>(null)
  const refs = { name, checkIn, checkInTime, checkOut, checkOutTime, location, phone, cost }

  const validation = validateStayForm(values, dates, currency, saved)
  const errors: StayFormErrors = {}
  if (!validation.ok) {
    for (const field of STAY_FIELDS) {
      const error = validation.errors[field]
      // Each key keeps its own error type; the loop only filters by what is shown.
      if (error && shown.has(field)) Object.assign(errors, { [field]: error })
    }
    const shownLinks = Object.entries(validation.errors.links ?? {}).filter(([id]) =>
      shown.has(`link:${id}`),
    )
    if (shownLinks.length > 0) errors.links = Object.fromEntries(shownLinks)
  }

  const change =
    (field: TextField) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (lockedRef.current) return
      const { value } = event.target
      setValues((current) => ({ ...current, [field]: value }))
    }

  const blur = (field: StayField) => () => {
    setShown((current) => new Set([...current, field]))
  }

  function validateForSubmit() {
    const result = validateStayForm(values, dates, currency, saved)
    if (!result.ok) {
      const first = STAY_FIELDS.find((field) => result.errors[field])
      const firstLink = values.links.find((row) => result.errors.links?.[row.id])
      flushSync(() => {
        setShown(new Set([...STAY_FIELDS, ...values.links.map((row) => `link:${row.id}`)]))
      })
      if (first) refs[first].current?.focus()
      else if (firstLink) linkInputs.current.get(firstLink.id)?.focus()
    }
    return result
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

  return { values, errors, refs, change, blur, validateForSubmit, links }
}
