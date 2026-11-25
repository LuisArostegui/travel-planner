import { useSearchParams } from 'react-router'
import {
  ACTIVITY_CATEGORIES,
  EMPTY_FIND,
  type ActivityCategory,
  type ActivityFind,
  type ActivitySort,
} from '../../domain'

export interface ActivityFindControls {
  find: ActivityFind
  setQuery: (query: string) => void
  toggleCategory: (category: ActivityCategory) => void
  setSort: (sort: ActivitySort) => void
  clear: () => void
}

function readFind(params: URLSearchParams): ActivityFind {
  const chosen = params.getAll('category')
  return {
    query: params.get('q') ?? EMPTY_FIND.query,
    categories: ACTIVITY_CATEGORIES.filter((category) => chosen.includes(category)),
    sort: params.get('sort') === 'category' ? 'category' : 'time',
  }
}

function toParams(find: ActivityFind, base: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(base)
  next.delete('q')
  next.delete('category')
  next.delete('sort')
  if (find.query !== '') next.set('q', find.query)
  for (const category of find.categories) next.append('category', category)
  if (find.sort !== 'time') next.set('sort', find.sort)
  return next
}

/**
 * Search, category filters and sort order of the itinerary, kept in the URL (`q`, repeated
 * `category`, `sort=category`) so they survive reload and Back. Defaults are omitted and
 * unknown values ignored. Writes replace the entry and are tagged `state.find`, so the
 * itinerary does not treat them as a navigation to the trip.
 */
export function useActivityFind(): ActivityFindControls {
  const [params, setParams] = useSearchParams()
  const find = readFind(params)

  function write(next: ActivityFind) {
    setParams(toParams(next, params), {
      replace: true,
      preventScrollReset: true,
      state: { find: true },
    })
  }

  return {
    find,
    setQuery: (query) => {
      write({ ...find, query })
    },
    toggleCategory: (category) => {
      const on = find.categories.includes(category)
      write({
        ...find,
        categories: ACTIVITY_CATEGORIES.filter((c) =>
          c === category ? !on : find.categories.includes(c),
        ),
      })
    },
    setSort: (sort) => {
      write({ ...find, sort })
    },
    clear: () => {
      write({ ...find, query: '', categories: [] })
    },
  }
}
