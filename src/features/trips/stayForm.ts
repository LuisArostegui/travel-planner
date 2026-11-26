import { formatRangeEnds } from '../../shared/format'
import {
  currencyFractionDigits,
  isIsoDate,
  locationInputValue,
  parseLocationInput,
  parsePhone,
  type Link,
  type Location,
  type LocationInputError,
  type LocationInputResult,
  type Stay,
  type StayDetails,
  type TripDates,
} from '../../domain'
import {
  linkDraftRows,
  readTimeInput,
  validateLinks,
  type LinkDraft,
  type LinkFormError,
} from './activityForm'
import { costInputValue, parseCostInput, type CostInputError } from './costInput'

/** The stay form (TP-23), as typed. Dates come from `<input type="date">` (`''` or YYYY-MM-DD). */
export interface StayFormValues {
  name: string
  checkIn: string
  checkInTime: string
  checkOut: string
  checkOutTime: string
  location: string
  phone: string
  bookingCode: string
  cost: string
  note: string
  links: readonly LinkDraft[]
}

export type StayDateError = 'dateRequired' | 'dateInvalid' | 'outsideTrip'

export interface StayFormErrors {
  name?: 'nameRequired'
  checkIn?: StayDateError
  checkInTime?: 'timeInvalid'
  checkOut?: StayDateError | 'checkOutNotAfter'
  checkOutTime?: 'timeInvalid'
  location?: LocationInputError
  phone?: 'phoneInvalid'
  cost?: CostInputError
  links?: Readonly<Record<string, LinkFormError>>
}

/** Fields in form order; the first with an error gets focus on submit. */
export const STAY_FIELDS = [
  'name',
  'checkIn',
  'checkInTime',
  'checkOut',
  'checkOutTime',
  'location',
  'phone',
  'cost',
] as const
export type StayField = (typeof STAY_FIELDS)[number]

/** Stored values kept whole while their fields are untouched (as in the activity form). */
export interface SavedStayDetails {
  cost?: number
  location?: Location
  links?: readonly Link[]
}

export function emptyStayValues(checkIn = '', checkOut = ''): StayFormValues {
  return {
    name: '',
    checkIn,
    checkInTime: '',
    checkOut,
    checkOutTime: '',
    location: '',
    phone: '',
    bookingCode: '',
    cost: '',
    note: '',
    links: [],
  }
}

export function stayValues(stay: Stay, currency: string): StayFormValues {
  return {
    name: stay.name,
    checkIn: stay.checkIn,
    checkInTime: stay.checkInTime ?? '',
    checkOut: stay.checkOut,
    checkOutTime: stay.checkOutTime ?? '',
    location: locationInputValue(stay.location),
    phone: stay.phone ?? '',
    bookingCode: stay.bookingCode ?? '',
    cost: costInputValue(stay.cost, currencyFractionDigits(currency)),
    note: stay.note ?? '',
    links: linkDraftRows(stay.links),
  }
}

function dateError(value: string, dates: TripDates): StayDateError | undefined {
  if (value === '') return 'dateRequired'
  if (!isIsoDate(value)) return 'dateInvalid'
  if (value < dates.start || value > dates.end) return 'outsideTrip'
  return undefined
}

/**
 * Validates the stay form against the trip dates: name and both dates are required, both dates
 * fall within the trip and check-out is after check-in (errors on the field, D-45). Overlaps
 * with other stays are only a warning and never block (D-41).
 */
export function validateStayForm(
  values: StayFormValues,
  dates: TripDates,
  currency: string,
  saved: SavedStayDetails = {},
): { ok: true; details: StayDetails } | { ok: false; errors: StayFormErrors } {
  const errors: StayFormErrors = {}
  const name = values.name.trim()
  if (name === '') errors.name = 'nameRequired'

  const checkInError = dateError(values.checkIn, dates)
  const checkOutError = dateError(values.checkOut, dates)
  if (checkInError) errors.checkIn = checkInError
  if (checkOutError) errors.checkOut = checkOutError
  else if (!checkInError && values.checkOut <= values.checkIn) errors.checkOut = 'checkOutNotAfter'

  const checkInTime = readTimeInput(values.checkInTime)
  const checkOutTime = readTimeInput(values.checkOutTime)
  if (checkInTime === null) errors.checkInTime = 'timeInvalid'
  if (checkOutTime === null) errors.checkOutTime = 'timeInvalid'

  const location: LocationInputResult =
    saved.location && values.location === locationInputValue(saved.location)
      ? { ok: true, location: saved.location }
      : parseLocationInput(values.location)
  if (!location.ok) errors.location = location.error

  const phone = parsePhone(values.phone)
  if (!phone.ok) errors.phone = phone.error

  const digits = currencyFractionDigits(currency)
  const cost =
    saved.cost !== undefined && values.cost === costInputValue(saved.cost, digits)
      ? ({ ok: true, cost: saved.cost } as const)
      : parseCostInput(values.cost, digits)
  if (!cost.ok) errors.cost = cost.error

  const links = validateLinks(values.links, saved.links)
  if (Object.keys(links.errors).length > 0) errors.links = links.errors

  if (Object.keys(errors).length > 0 || !location.ok || !phone.ok || !cost.ok) {
    return { ok: false, errors }
  }
  const bookingCode = values.bookingCode.trim()
  const note = values.note.trim()
  return {
    ok: true,
    details: {
      name,
      checkIn: values.checkIn,
      checkOut: values.checkOut,
      ...(checkInTime ? { checkInTime } : {}),
      ...(checkOutTime ? { checkOutTime } : {}),
      ...(location.location ? { location: location.location } : {}),
      ...(phone.phone ? { phone: phone.phone } : {}),
      ...(bookingCode ? { bookingCode } : {}),
      ...(cost.cost !== undefined ? { cost: cost.cost } : {}),
      ...(note ? { note } : {}),
      links: links.links,
    },
  }
}

/** "del 12 al 15 de marzo" ends for a stay. */
export function stayRangeEnds(stay: Pick<Stay, 'checkIn' | 'checkOut'>) {
  return formatRangeEnds({ start: stay.checkIn, end: stay.checkOut })
}
