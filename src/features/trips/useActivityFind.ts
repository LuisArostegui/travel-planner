import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_SORTS,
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
    sort: ACTIVITY_SORTS.find((sort) => sort === params.get('sort')) ?? 'time',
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

const QUERY_DEBOUNCE_MS = 300

/**
 * Search, category filters and sort order of the itinerary. The state is local and updates
 * synchronously (so typing and toggles never use stale values) and is mirrored to the URL
 * (`q`, repeated `category`, `sort=category` or `sort=cost`) so it survives reload and Back: categories, sort
 * and clear at once, the query after a short pause. Defaults are omitted and unknown values
 * ignored. Writes replace the entry and are tagged `state.find`, so the itinerary does not
 * treat them as a navigation to the trip. A change of the URL made elsewhere is read back in.
 */
export function useActivityFind(): ActivityFindControls {
  const [params, setParams] = useSearchParams()
  const [find, setFind] = useState(() => readFind(params))
  const latest = useRef(find)
  const paramsRef = useRef(params)
  const written = useRef<string[]>([])
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const search = params.toString()
  const seenSearch = useRef(search)

  useEffect(() => {
    paramsRef.current = params
  })

  useEffect(
    () => () => {
      clearTimeout(timer.current)
    },
    [],
  )

  // The URL changed: our own writes arrive in order and are ignored, anything else is outside.
  useEffect(() => {
    if (search === seenSearch.current) return
    seenSearch.current = search
    const index = written.current.indexOf(search)
    if (index >= 0) {
      written.current.splice(0, index + 1)
      return
    }
    written.current = []
    clearTimeout(timer.current)
    const next = readFind(new URLSearchParams(search))
    latest.current = next
    setFind(next)
  }, [search])

  function mirror(next: ActivityFind) {
    const nextParams = toParams(next, paramsRef.current)
    written.current.push(nextParams.toString())
    setParams(nextParams, { replace: true, preventScrollReset: true, state: { find: true } })
  }

  function update(change: (current: ActivityFind) => ActivityFind, debounced = false) {
    const next = change(latest.current)
    latest.current = next
    setFind(next)
    clearTimeout(timer.current)
    if (debounced) {
      timer.current = setTimeout(() => {
        mirror(latest.current)
      }, QUERY_DEBOUNCE_MS)
    } else {
      mirror(next)
    }
  }

  return {
    find,
    setQuery: (query) => {
      update((current) => ({ ...current, query }), true)
    },
    toggleCategory: (category) => {
      update((current) => {
        const on = current.categories.includes(category)
        return {
          ...current,
          categories: ACTIVITY_CATEGORIES.filter((c) =>
            c === category ? !on : current.categories.includes(c),
          ),
        }
      })
    },
    setSort: (sort) => {
      update((current) => ({ ...current, sort }))
    },
    clear: () => {
      update((current) => ({ ...current, query: '', categories: [] }))
    },
  }
}
