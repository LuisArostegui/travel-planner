import { useEffect, useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { addChecklistItem, setChecklistItemCompleted, type Trip } from '../../domain'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { focusStayedOn } from './focusStayedOn'
import { FieldError } from './TripFormFields'
import type { ShownFailure, WriteResult } from './useTripWrites'
import { WriteFailureMessage } from './WriteFailureMessage'

const copy = strings.checklist

interface TripChecklistProps {
  trip: Trip
  pending: boolean
  write: (next: Trip) => Promise<WriteResult>
  announce: (text: string) => void
  onReload: () => void
}

/**
 * "Tareas" (TP-26): a plain to-do list for the trip, below the useful information and outside
 * its disclosure so it stays at hand when that is collapsed. Tasks keep their submission order
 * and completed ones stay in place, struck through. Native checkboxes are controlled from
 * `trip`, so a refused save leaves the last saved state on screen; one write at a time, with
 * focus never moved by a save.
 */
export function TripChecklist({ trip, pending, write, announce, onReload }: TripChecklistProps) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const saving = useRef(false)
  const mounted = useRef(true)
  const [text, setText] = useState('')
  const [shown, setShown] = useState(false)
  const [announced, setAnnounced] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<ShownFailure>()
  const error = shown && text.trim() === ''

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  /** One write at a time; a refusal is shown, and `onDone` runs only after a saved change. */
  async function save(next: Trip, onDone?: () => void) {
    if (saving.current || pending) return
    saving.current = true
    setBusy(true)
    setFailure(undefined)
    try {
      const result = await write(next)
      if (!mounted.current) return
      if (result.ok) onDone?.()
      else if (result.failure.kind !== 'busy') setFailure(result.failure)
    } finally {
      saving.current = false
      if (mounted.current) setBusy(false)
    }
  }

  function submit() {
    if (saving.current || pending) return
    const focusedBefore = document.activeElement
    if (text.trim() === '') {
      flushSync(() => {
        setShown(true)
      })
      input.current?.focus()
      if (focusStayedOn(focusedBefore, input.current)) {
        // Enter kept focus on the field, so focusing it fired nothing: read the error here.
        // Cleared first, so the same text is read again on a repeated Enter.
        flushSync(() => {
          setAnnounced(false)
        })
        setAnnounced(true)
      }
      return
    }
    void save(addChecklistItem(trip, text), () => {
      setText('')
      setShown(false)
      setAnnounced(false)
      announce(copy.added)
      input.current?.focus()
    })
  }

  const locked = busy || pending

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
      <h2 id={`${id}-title`} className="font-display text-section">
        {copy.title}
      </h2>
      {trip.checklist.length === 0 && <p className="text-pizarra">{copy.empty}</p>}
      {trip.checklist.length > 0 && (
        <ul role="list" className="flex flex-col gap-2">
          {trip.checklist.map((item) => (
            <li key={item.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl bg-papel px-4 py-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-abismo">
                <input
                  type="checkbox"
                  checked={item.completed}
                  aria-disabled={locked || undefined}
                  onChange={(event) => {
                    if (locked) return
                    void save(setChecklistItemCompleted(trip, item.id, event.target.checked))
                  }}
                  className="size-6 shrink-0 accent-abismo"
                />
                <span
                  className={`wrap-anywhere ${item.completed ? 'text-pizarra line-through' : ''}`}
                >
                  {item.text}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
        className="flex flex-col gap-2"
      >
        <label htmlFor={`${id}-text`} className="text-meta font-bold">
          {copy.label}
        </label>
        <div className="flex flex-col gap-2 md:flex-row">
          <input
            ref={input}
            id={`${id}-text`}
            type="text"
            autoComplete="off"
            value={text}
            readOnly={locked}
            placeholder={copy.placeholder}
            onChange={(event) => {
              setText(event.target.value)
              setAnnounced(false)
            }}
            aria-invalid={error || undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            className={`${ui.field} md:flex-1`}
          />
          <button
            type="submit"
            aria-disabled={locked || undefined}
            className={`${ui.secondaryAction} justify-center border-2 border-grava bg-papel aria-disabled:cursor-progress`}
          >
            {busy ? copy.adding : copy.add}
          </button>
        </div>
        {error && <FieldError id={`${id}-error`}>{copy.required}</FieldError>}
        <p role="status" className="sr-only">
          {announced ? copy.required : ''}
        </p>
      </form>
      {failure && (
        <WriteFailureMessage
          failure={failure}
          onReload={onReload}
          titles={{
            title: copy.saveErrorTitle,
            kept: copy.saveErrorKept,
            fallback: copy.saveErrorBody,
          }}
        />
      )}
    </section>
  )
}
