import {
  findIdeas,
  isFindActive,
  matchesFind,
  sumCosts,
  tripIdeas,
  type Activity,
  type ActivityDetails,
  type ActivityFind,
  type Trip,
} from '../../domain'
import { formatMoney } from '../../shared/format'
import { strings } from '../../shared/strings'
import { ActivityStop } from './ActivityStop'
import { QuickAddForm } from './QuickAddForm'
import type { OpenPanel } from './TripItinerary'
import type { WriteResult } from './useTripWrites'

const copy = strings.ideas
export const IDEAS_HEADING_ID = 'ideas-heading'

interface TripIdeasProps {
  trip: Trip
  find: ActivityFind
  openPanel: OpenPanel
  pending: boolean
  onOpen: (panel: OpenPanel, opener: HTMLElement) => void
  onClose: () => void
  onPlace: (idea: Activity, opener: HTMLButtonElement, details: ActivityDetails) => void
  write: (next: Trip) => Promise<WriteResult>
  announce: (text: string) => void
  onReload: () => void
}

/**
 * Ideas (TP-21): activities without a day, as loose stops off the line. Newest first, with the
 * search and filters applied; their costs form the "en ideas" subtotal, apart from every total.
 * A column beside the route on desktop, the "Ideas" tab on phones.
 */
export function TripIdeas({
  trip,
  find,
  openPanel,
  pending,
  onOpen,
  onClose,
  onPlace,
  write,
  announce,
  onReload,
}: TripIdeasProps) {
  const all = tripIdeas(trip)
  const editingId = openPanel?.kind === 'edit' ? openPanel.id : undefined
  const matching = new Set(findIdeas(trip, find).map((a) => a.id))
  const shown = findIdeas(trip, { ...find, query: '', categories: [] }).filter(
    (a) => matching.has(a.id) || a.id === editingId,
  )
  const subtotal = sumCosts(all)
  const adding = openPanel?.kind === 'add' && openPanel.date === null
  const matches = (activity: Activity) => matchesFind(activity, find)
  const focusHeading = () => document.getElementById(IDEAS_HEADING_ID)?.focus()

  return (
    <section aria-labelledby={IDEAS_HEADING_ID} className="flex flex-col gap-3">
      <div>
        <h2
          id={IDEAS_HEADING_ID}
          tabIndex={-1}
          className="font-display text-section focus-visible:shadow-none focus-visible:outline-none"
        >
          {copy.title}
        </h2>
        {subtotal !== null && (
          <p className="mt-1 text-meta text-pizarra tabular-nums">
            <strong className="text-abismo">
              {copy.subtotal(formatMoney(subtotal, trip.currency))}
            </strong>{' '}
            · {copy.subtotalNote}
          </p>
        )}
      </div>

      {all.length === 0 && !adding && <p className="text-pizarra">{copy.empty}</p>}

      {adding ? (
        <QuickAddForm
          trip={trip}
          day={null}
          matches={matches}
          write={write}
          announce={announce}
          onClose={onClose}
          onReload={onReload}
        />
      ) : (
        <div>
          <button
            type="button"
            data-opener="add-idea"
            aria-disabled={pending || undefined}
            onClick={(event) => {
              if (!pending) onOpen({ kind: 'add', date: null }, event.currentTarget)
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-dashed border-grava bg-papel px-4 font-bold aria-disabled:cursor-not-allowed aria-disabled:text-pizarra"
          >
            {copy.add}
          </button>
        </div>
      )}

      {all.length > 0 && shown.length === 0 && isFindActive(find) && (
        <p className="text-meta text-pizarra">{copy.noMatches}</p>
      )}

      {shown.length > 0 && (
        <ul role="list" aria-labelledby={IDEAS_HEADING_ID} className="flex flex-col gap-2">
          {shown.map((idea) => (
            <li key={idea.id}>
              <ActivityStop
                trip={trip}
                activity={idea}
                day={null}
                matches={matches}
                expanded={openPanel?.kind === 'edit' && openPanel.id === idea.id}
                pending={pending}
                onToggle={(button) => {
                  if (openPanel?.kind === 'edit' && openPanel.id === idea.id) onClose()
                  else onOpen({ kind: 'edit', id: idea.id }, button)
                }}
                onClose={onClose}
                write={write}
                announce={announce}
                onReload={onReload}
                focusDayHeading={focusHeading}
                onPlace={(opener, details) => {
                  onPlace(idea, opener, details)
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
