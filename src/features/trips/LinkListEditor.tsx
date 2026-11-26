import { useId } from 'react'
import { flushSync } from 'react-dom'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { FieldError } from './TripFormFields'
import type { LinkRows } from './useActivityForm'

const copy = strings.links
const rowButton = `${ui.secondaryAction} border-2 border-grava aria-disabled:cursor-not-allowed aria-disabled:text-pizarra`

/**
 * Editable list of links (TP-22): an address and an optional label per row, with "Subir",
 * "Bajar" and "Quitar" buttons and "Añadir enlace". Works with the keyboard alone: focus stays
 * on the moved row's button, goes to the next row (or "Añadir enlace") after removing one and to
 * the new address after adding; moves and removals are announced. Changes are part of the form
 * draft. Reused by stays in TP-23.
 */
export function LinkListEditor({
  links,
  readOnly,
  announce,
}: {
  links: LinkRows
  readOnly: boolean
  announce: (text: string) => void
}) {
  const baseId = useId()
  const helpId = `${baseId}-help`
  const addId = `${baseId}-add`
  const { rows, errors } = links
  const elementId = (rowId: string, part: string) => `${baseId}-${rowId}-${part}`
  const focus = (id: string) => document.getElementById(id)?.focus()

  function add() {
    if (readOnly) return
    let id = ''
    flushSync(() => {
      id = links.add()
    })
    focus(elementId(id, 'url'))
  }

  function move(rowId: string, index: number, offset: -1 | 1) {
    const to = index + offset
    if (readOnly || to < 0 || to >= rows.length) return
    flushSync(() => {
      links.move(rowId, offset)
    })
    focus(elementId(rowId, offset < 0 ? 'up' : 'down'))
    announce(copy.moved(to + 1, rows.length))
  }

  function remove(rowId: string, index: number) {
    if (readOnly) return
    const next = rows[index + 1] ?? rows[index - 1]
    flushSync(() => {
      links.remove(rowId)
    })
    focus(next ? elementId(next.id, 'url') : addId)
    announce(copy.removed)
  }

  return (
    <fieldset className="min-w-0" aria-describedby={helpId}>
      <legend className="text-meta font-bold">
        {copy.legend} <span className="font-normal text-pizarra">{strings.activity.optional}</span>
      </legend>
      <p id={helpId} className="text-meta text-pizarra">
        {copy.help}
      </p>
      {rows.length > 0 && (
        <ol role="list" className="mt-2 flex flex-col gap-2">
          {rows.map((row, index) => {
            const n = index + 1
            const error = errors[row.id]
            const urlId = elementId(row.id, 'url')
            const errorId = elementId(row.id, 'error')
            const which = (
              <>
                {' '}
                <span className="sr-only">{copy.which(n)}</span>
              </>
            )
            return (
              <li key={row.id} className="flex flex-col gap-2 rounded-xl border-2 border-grava p-3">
                <div>
                  <label htmlFor={urlId} className="text-meta font-bold">
                    {copy.urlLabel(n)}
                  </label>
                  <input
                    ref={links.urlRef(row.id)}
                    id={urlId}
                    type="url"
                    inputMode="url"
                    autoComplete="off"
                    placeholder={copy.urlPlaceholder}
                    value={row.url}
                    onChange={(event) => {
                      links.change(row.id, 'url', event.target.value)
                    }}
                    onBlur={() => {
                      links.blur(row.id)
                    }}
                    readOnly={readOnly}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? errorId : undefined}
                    className={ui.field}
                  />
                  {error && <FieldError id={errorId}>{copy.errors[error]}</FieldError>}
                </div>
                <div>
                  <label htmlFor={elementId(row.id, 'label')} className="text-meta font-bold">
                    {copy.labelLabel(n)}{' '}
                    <span className="font-normal text-pizarra">{strings.activity.optional}</span>
                  </label>
                  <input
                    id={elementId(row.id, 'label')}
                    type="text"
                    autoComplete="off"
                    placeholder={copy.labelPlaceholder}
                    value={row.label}
                    onChange={(event) => {
                      links.change(row.id, 'label', event.target.value)
                    }}
                    readOnly={readOnly}
                    className={ui.field}
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    id={elementId(row.id, 'up')}
                    aria-disabled={readOnly || index === 0 || undefined}
                    onClick={() => {
                      move(row.id, index, -1)
                    }}
                    className={rowButton}
                  >
                    {copy.moveUp}
                    {which}
                  </button>
                  <button
                    type="button"
                    id={elementId(row.id, 'down')}
                    aria-disabled={readOnly || index === rows.length - 1 || undefined}
                    onClick={() => {
                      move(row.id, index, 1)
                    }}
                    className={rowButton}
                  >
                    {copy.moveDown}
                    {which}
                  </button>
                  <button
                    type="button"
                    aria-disabled={readOnly || undefined}
                    onClick={() => {
                      remove(row.id, index)
                    }}
                    className={rowButton}
                  >
                    {copy.remove}
                    {which}
                  </button>
                </div>
              </li>
            )
          })}
        </ol>
      )}
      <button
        type="button"
        id={addId}
        aria-disabled={readOnly || undefined}
        onClick={add}
        className={`${rowButton} mt-2`}
      >
        {copy.add}
      </button>
    </fieldset>
  )
}
