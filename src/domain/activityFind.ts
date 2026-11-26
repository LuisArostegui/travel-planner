import type { IsoDate } from './dates'
import { ACTIVITY_CATEGORIES, type Activity, type ActivityCategory, type Trip } from './schema'
import { linkDomain } from './links'
import { compareByDefaultOrder } from './trip'

export const ACTIVITY_SORTS = ['time', 'category', 'cost'] as const
export type ActivitySort = (typeof ACTIVITY_SORTS)[number]

export interface ActivityFind {
  query: string
  categories: readonly ActivityCategory[]
  sort: ActivitySort
}

export const EMPTY_FIND: ActivityFind = { query: '', categories: [], sort: 'time' }

/** Lower-cases, strips accents and collapses whitespace, so search ignores case and accents. */
export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('es')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Whether search or category filters narrow the list; the sort order does not count. */
export function isFindActive(find: ActivityFind): boolean {
  return normalizeSearchText(find.query) !== '' || find.categories.length > 0
}

/**
 * Search (every term in the title, booking code, address, or a link's label or domain) AND
 * categories (any selected).
 */
export function matchesFind(activity: Activity, find: ActivityFind): boolean {
  if (find.categories.length > 0) {
    if (activity.category === undefined || !find.categories.includes(activity.category)) {
      return false
    }
  }
  const query = normalizeSearchText(find.query)
  if (query === '') return true
  const fields = [
    activity.title,
    activity.bookingCode ?? '',
    activity.location?.address ?? '',
    ...activity.links.flatMap((link) => [link.label ?? '', linkDomain(link.url)]),
  ].map(normalizeSearchText)
  return query.split(' ').every((term) => fields.some((field) => field.includes(term)))
}

function categoryRank(activity: Activity): number {
  return activity.category === undefined
    ? ACTIVITY_CATEGORIES.length
    : ACTIVITY_CATEGORIES.indexOf(activity.category)
}

/** Highest cost first; a cost of 0 still comes before an activity without a cost. */
function compareCost(a: Activity, b: Activity): number {
  return (b.cost ?? -1) - (a.cost ?? -1)
}

/**
 * A total order for the sort: `'category'` groups and `'cost'` (highest first, no cost last)
 * decide first, then the default order breaks ties.
 */
export function compareActivities(sort: ActivitySort): (a: Activity, b: Activity) => number {
  if (sort === 'time') return compareByDefaultOrder
  if (sort === 'cost') return (a, b) => compareCost(a, b) || compareByDefaultOrder(a, b)
  return (a, b) => categoryRank(a) - categoryRank(b) || compareByDefaultOrder(a, b)
}

/** The activities of one day that match `find`, sorted; returns a new array. */
export function findActivitiesOnDay(
  trip: Pick<Trip, 'activities'>,
  date: IsoDate,
  find: ActivityFind,
): Activity[] {
  return trip.activities
    .filter((a) => a.date === date && matchesFind(a, find))
    .sort(compareActivities(find.sort))
}

/**
 * The ideas that match `find` (TP-21): newest first with the default sort (as the Ideas list),
 * otherwise in the chosen sort. Returns a new array.
 */
export function findIdeas(trip: Pick<Trip, 'activities'>, find: ActivityFind): Activity[] {
  const ideas = trip.activities.filter((a) => a.date === null && matchesFind(a, find))
  if (find.sort === 'time') {
    return ideas.sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || (a.id < b.id ? 1 : -1),
    )
  }
  return ideas.sort(compareActivities(find.sort))
}
