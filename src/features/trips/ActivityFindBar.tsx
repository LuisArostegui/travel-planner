import { useRef } from 'react'
import { ACTIVITY_CATEGORIES, ACTIVITY_SORTS, isFindActive, type ActivitySort } from '../../domain'
import { Select } from '../../shared/Select'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import type { ActivityFindControls } from './useActivityFind'

const copy = strings.find

const categoryDot = {
  transport: 'bg-transport',
  food: 'bg-food',
  visit: 'bg-visit',
} as const

function CheckIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-4 fill-none stroke-current stroke-3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 12.5l4.5 4.5L19 7" />
    </svg>
  )
}

interface ActivityFindBarProps {
  controls: ActivityFindControls
  shown: number
  total: number
  onCleared: () => void
  /** Matches on the route and in Ideas; shown on dated trips, where they can be in two tabs. */
  breakdown?: { route: number; ideas: number }
  /** The phone tab on view, and how to switch to the tab holding the matches. */
  tab?: 'route' | 'ideas' | 'info'
  onShowIn?: (where: 'route' | 'ideas') => void
}

/** "Buscar y ordenar": text search, category toggles, sort order and a results line. */
export function ActivityFindBar({
  controls,
  shown,
  total,
  onCleared,
  breakdown,
  tab,
  onShowIn,
}: ActivityFindBarProps) {
  const { find, setQuery, toggleCategory, setSort, clear } = controls
  const searchRef = useRef<HTMLInputElement>(null)
  const active = isFindActive(find)
  return (
    <form
      role="search"
      aria-label={copy.label}
      onSubmit={(event) => {
        event.preventDefault()
      }}
      className="mt-8 flex flex-col gap-4 rounded-2xl border-2 border-grava bg-papel p-4 md:flex-row md:flex-wrap md:items-end"
    >
      <div className="flex flex-col gap-1 md:min-w-64 md:flex-1">
        <label htmlFor="activity-search" className="text-meta font-bold">
          {copy.searchLabel}
        </label>
        <input
          ref={searchRef}
          id="activity-search"
          type="search"
          value={find.query}
          placeholder={copy.searchPlaceholder}
          autoComplete="off"
          onChange={(event) => {
            setQuery(event.target.value)
          }}
          className={ui.field}
        />
      </div>

      <fieldset className="min-w-0">
        <legend className="mb-1 text-meta font-bold">{copy.categoriesLegend}</legend>
        <div className="flex flex-wrap gap-2">
          {ACTIVITY_CATEGORIES.map((category) => {
            const pressed = find.categories.includes(category)
            return (
              <button
                key={category}
                type="button"
                aria-pressed={pressed}
                onClick={() => {
                  toggleCategory(category)
                }}
                className={`inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-abismo px-4 font-bold ${
                  pressed ? 'bg-abismo text-papel' : 'bg-papel text-abismo'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`size-3 rounded-full border-2 border-papel ${categoryDot[category]}`}
                />
                {strings.categories[category]}
                {pressed && <CheckIcon />}
              </button>
            )
          })}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1 md:w-fit md:min-w-48">
        <label htmlFor="activity-sort" className="text-meta font-bold">
          {copy.sortLabel}
        </label>
        <Select
          id="activity-sort"
          value={find.sort}
          onChange={(event) => {
            setSort(event.target.value as ActivitySort)
          }}
          className={ui.field}
        >
          {ACTIVITY_SORTS.map((sort) => (
            <option key={sort} value={sort}>
              {copy.sorts[sort]}
            </option>
          ))}
        </Select>
      </div>

      <div
        className={active ? 'flex flex-wrap items-center gap-x-4 gap-y-1 md:basis-full' : 'sr-only'}
      >
        <p role="status" className="font-bold">
          {active ? (shown === 0 ? copy.noResults : copy.results(shown, total)) : ''}
        </p>
        {active && breakdown && shown > 0 && (
          <p className="text-meta text-pizarra tabular-nums">
            {copy.breakdown(breakdown.route, breakdown.ideas)}
          </p>
        )}
        {active && breakdown && onShowIn && (
          // Phones only: the matches are all in the tab that is not on view.
          <>
            {tab === 'route' && breakdown.route === 0 && breakdown.ideas > 0 && (
              <button
                type="button"
                onClick={() => {
                  onShowIn('ideas')
                }}
                className={`${ui.secondaryAction} -ml-3 underline md:hidden`}
              >
                {copy.showIn.ideas}
              </button>
            )}
            {tab === 'ideas' && breakdown.ideas === 0 && breakdown.route > 0 && (
              <button
                type="button"
                onClick={() => {
                  onShowIn('route')
                }}
                className={`${ui.secondaryAction} -ml-3 underline md:hidden`}
              >
                {copy.showIn.route}
              </button>
            )}
          </>
        )}
        {active && (
          <button
            type="button"
            onClick={() => {
              clear()
              searchRef.current?.focus()
              onCleared()
            }}
            className={`${ui.secondaryAction} -ml-3 underline`}
          >
            {copy.clear}
          </button>
        )}
      </div>
    </form>
  )
}
