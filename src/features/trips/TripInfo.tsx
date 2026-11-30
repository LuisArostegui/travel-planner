import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import {
  addContact,
  addNote,
  parseEmail,
  parsePhone,
  removeContact,
  removeNote,
  restoreContact,
  restoreNote,
  updateContact,
  updateNote,
  type Contact,
  type ContactDetails,
  type Id,
  type PinnedNote,
  type Trip,
} from '../../domain'
import { strings } from '../../shared/strings'
import { ui } from '../../shared/ui'
import { EmailActions, PhoneActions } from './ContactActions'
import { writeFailureNotice } from './storageCopy'
import { FieldError } from './TripFormFields'
import type { Notice } from './TripNotice'
import type { ShownFailure, WriteResult } from './useTripWrites'
import { WriteFailureMessage } from './WriteFailureMessage'

const copy = strings.info

type Editing = { kind: 'note' | 'contact'; id: Id | null } | null

interface TripInfoProps {
  trip: Trip
  pending: boolean
  write: (next: Trip) => Promise<WriteResult>
  announce: (text: string) => void
  onNotice: (notice: Notice) => void
  onReload: () => void
}

const focusById = (id: string) => document.getElementById(id)?.focus()
const rowButton = `${ui.secondaryAction} border-2 border-grava aria-disabled:cursor-not-allowed aria-disabled:text-pizarra`

function Chevron({ expanded }: { expanded: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`size-6 shrink-0 fill-none stroke-abismo stroke-2 motion-safe:transition-transform ${expanded ? 'rotate-180' : ''}`}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}

/** Shared frame of the note and contact forms: privacy notice, failure, save and cancel. */
function InfoForm({
  kind,
  label,
  saveLabel,
  saving,
  failure,
  onSubmit,
  onCancel,
  onReload,
  children,
}: {
  kind: 'note' | 'contact'
  label: string
  saveLabel: string
  saving: boolean
  failure: ShownFailure | undefined
  onSubmit: () => void
  onCancel: () => void
  onReload: () => void
  children: ReactNode
}) {
  function onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === 'Escape' && !saving) {
      event.preventDefault()
      event.stopPropagation()
      onCancel()
    }
  }
  return (
    <form
      noValidate
      data-info-form={kind}
      data-holds-refresh
      aria-label={label}
      onKeyDown={onKeyDown}
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
      className="flex flex-col gap-3 rounded-2xl bg-papel p-4 ring-2 ring-abismo"
    >
      {children}
      <p className="text-meta text-pizarra">{copy.privacy}</p>
      <p role="status" className="sr-only">
        {saving ? copy.saving : ''}
      </p>
      {failure && <WriteFailureMessage failure={failure} onReload={onReload} />}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          aria-disabled={saving || undefined}
          className={`${ui.primaryAction} inline-flex aria-disabled:cursor-progress`}
        >
          {saving ? copy.saving : saveLabel}
        </button>
        <button
          type="button"
          aria-disabled={saving || undefined}
          onClick={() => {
            if (!saving) onCancel()
          }}
          className={`${ui.secondaryAction} aria-disabled:cursor-not-allowed aria-disabled:text-pizarra`}
        >
          {copy.cancel}
        </button>
      </div>
    </form>
  )
}

/** Runs a write for a form: one at a time, failure kept on screen, `onDone` after success. */
function useInfoSave(write: TripInfoProps['write']) {
  const savingRef = useRef(false)
  const mounted = useRef(true)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<ShownFailure>()
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  async function save(next: Trip, onDone: () => void) {
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    setFailure(undefined)
    try {
      const result = await write(next)
      if (result.ok) onDone()
      else if (result.failure.kind !== 'busy' && mounted.current) setFailure(result.failure)
    } finally {
      savingRef.current = false
      if (mounted.current) setSaving(false)
    }
  }
  return { saving, failure, save }
}

function NoteForm({
  trip,
  note,
  write,
  onSaved,
  onCancel,
  onReload,
}: {
  trip: Trip
  note: PinnedNote | undefined
  write: TripInfoProps['write']
  onSaved: () => void
  onCancel: () => void
  onReload: () => void
}) {
  const id = useId()
  const textInput = useRef<HTMLTextAreaElement>(null)
  const [text, setText] = useState(note?.text ?? '')
  const [shown, setShown] = useState(false)
  const { saving, failure, save } = useInfoSave(write)
  const error = shown && text.trim() === ''

  useEffect(() => {
    textInput.current?.focus()
  }, [])

  function submit() {
    if (text.trim() === '') {
      flushSync(() => {
        setShown(true)
      })
      textInput.current?.focus()
      return
    }
    void save(note ? updateNote(trip, note.id, text) : addNote(trip, text), onSaved)
  }

  return (
    <InfoForm
      kind="note"
      label={copy.pinnedLabel}
      saveLabel={copy.saveNote}
      saving={saving}
      failure={failure}
      onSubmit={submit}
      onCancel={onCancel}
      onReload={onReload}
    >
      <div>
        <label htmlFor={id} className="text-meta font-bold">
          {copy.noteLabel}
        </label>
        <textarea
          ref={textInput}
          id={id}
          rows={3}
          value={text}
          readOnly={saving}
          onChange={(event) => {
            setText(event.target.value)
          }}
          onBlur={() => {
            setShown(true)
          }}
          aria-invalid={error || undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`${ui.field} py-2`}
        />
        {error && <FieldError id={`${id}-error`}>{copy.errors.noteRequired}</FieldError>}
      </div>
    </InfoForm>
  )
}

type ContactField = 'name' | 'phone' | 'email' | 'note'
const CONTACT_FIELDS: readonly ContactField[] = ['name', 'phone', 'email', 'note']

function validateContact(
  values: Record<ContactField, string>,
):
  | { ok: true; details: ContactDetails }
  | { ok: false; errors: Partial<Record<ContactField, string>> } {
  const errors: Partial<Record<ContactField, string>> = {}
  const name = values.name.trim()
  if (name === '') errors.name = copy.errors.nameRequired
  const phone = parsePhone(values.phone)
  if (!phone.ok) errors.phone = strings.contactActions.phoneInvalid
  const email = parseEmail(values.email)
  if (!email.ok) errors.email = strings.contactActions.emailInvalid
  if (!phone.ok || !email.ok || name === '') return { ok: false, errors }
  const note = values.note.trim()
  return {
    ok: true,
    details: {
      name,
      ...(phone.phone ? { phone: phone.phone } : {}),
      ...(email.email ? { email: email.email } : {}),
      ...(note ? { note } : {}),
    },
  }
}

function ContactForm({
  trip,
  contact,
  write,
  onSaved,
  onCancel,
  onReload,
}: {
  trip: Trip
  contact: Contact | undefined
  write: TripInfoProps['write']
  onSaved: () => void
  onCancel: () => void
  onReload: () => void
}) {
  const baseId = useId()
  const inputs = useRef(new Map<ContactField, HTMLInputElement | HTMLTextAreaElement>())
  const [values, setValues] = useState<Record<ContactField, string>>({
    name: contact?.name ?? '',
    phone: contact?.phone ?? '',
    email: contact?.email ?? '',
    note: contact?.note ?? '',
  })
  const [shown, setShown] = useState<ReadonlySet<ContactField>>(new Set())
  const { saving, failure, save } = useInfoSave(write)
  const validation = validateContact(values)
  const errorOf = (field: ContactField) =>
    !validation.ok && shown.has(field) ? validation.errors[field] : undefined

  useEffect(() => {
    inputs.current.get('name')?.focus()
  }, [])

  function submit() {
    const result = validateContact(values)
    if (!result.ok) {
      flushSync(() => {
        setShown(new Set(CONTACT_FIELDS))
      })
      const first = CONTACT_FIELDS.find((field) => result.errors[field])
      if (first) inputs.current.get(first)?.focus()
      return
    }
    void save(
      contact ? updateContact(trip, contact.id, result.details) : addContact(trip, result.details),
      onSaved,
    )
  }

  const field = (
    name: ContactField,
    label: string,
    options: { type?: 'text' | 'tel' | 'email'; optional?: boolean; help?: string } = {},
  ) => {
    const id = `${baseId}-${name}`
    const error = errorOf(name)
    const describedBy = [options.help && `${id}-help`, error && `${id}-error`]
      .filter(Boolean)
      .join(' ')
    const common = {
      id,
      value: values[name],
      readOnly: saving,
      onChange: (event: { target: { value: string } }) => {
        const { value } = event.target
        setValues((current) => ({ ...current, [name]: value }))
      },
      onBlur: () => {
        setShown((current) => new Set([...current, name]))
      },
      'aria-invalid': error ? true : undefined,
      'aria-describedby': describedBy || undefined,
    }
    return (
      <div>
        <label htmlFor={id} className="text-meta font-bold">
          {label}{' '}
          {options.optional && (
            <span className="font-normal text-pizarra">{strings.activity.optional}</span>
          )}
        </label>
        {name === 'note' ? (
          <textarea
            {...common}
            ref={(element) => {
              if (element) inputs.current.set(name, element)
              else inputs.current.delete(name)
            }}
            rows={2}
            className={`${ui.field} py-2`}
          />
        ) : (
          <input
            {...common}
            ref={(element) => {
              if (element) inputs.current.set(name, element)
              else inputs.current.delete(name)
            }}
            type={options.type ?? 'text'}
            autoComplete="off"
            placeholder={name === 'name' ? copy.namePlaceholder : undefined}
            className={ui.field}
          />
        )}
        {options.help && (
          <p id={`${id}-help`} className="mt-1 text-meta text-pizarra">
            {options.help}
          </p>
        )}
        {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
      </div>
    )
  }

  return (
    <InfoForm
      kind="contact"
      label={copy.contactsTitle}
      saveLabel={copy.saveContact}
      saving={saving}
      failure={failure}
      onSubmit={submit}
      onCancel={onCancel}
      onReload={onReload}
    >
      {field('name', copy.nameLabel)}
      {field('phone', copy.phoneLabel, {
        type: 'tel',
        optional: true,
        help: strings.stays.phoneHelp,
      })}
      {field('email', copy.emailLabel, { type: 'email', optional: true })}
      {field('note', copy.contactNoteLabel, { optional: true })}
    </InfoForm>
  )
}

/**
 * "Información útil" (TP-24): pinned notes and contacts, collapsible, above the route on desktop
 * and in the "Info" tab on phones. It belongs to the trip, not to its dates (D-40). Notes and
 * contacts are created and edited in place, one form at a time, entirely by keyboard; deleting
 * is immediate with "Deshacer" in the page notice.
 */
export function TripInfo({ trip, pending, write, announce, onNotice, onReload }: TripInfoProps) {
  const headingId = useId()
  const contentId = useId()
  const [expanded, setExpanded] = useState(true)
  const [editing, setEditing] = useState<Editing>(null)
  const empty = trip.notes.length === 0 && trip.contacts.length === 0

  /** Closes the open form, then focuses `target` (the opener: add or edit button). */
  function closeForm(target: string) {
    flushSync(() => {
      setEditing(null)
    })
    focusById(target)
  }

  function open(kind: 'note' | 'contact', id: Id | null) {
    if (!pending) setEditing({ kind, id })
  }

  function showFailure(result: WriteResult) {
    if (!result.ok && result.failure.kind !== 'busy') {
      onNotice({ text: writeFailureNotice(result.failure), tone: 'error' })
    }
  }

  /**
   * After a delete, focus stays in that list: its "Añadir" button, else the open form's first
   * field (the button is replaced by the form), else the section's toggle.
   */
  function focusAfterRemoval(kind: 'note' | 'contact') {
    const target = [
      `#info-add-${kind}`,
      `form[data-info-form="${kind}"] :is(input, textarea)`,
      '#info-toggle',
    ]
      .map((selector) => document.querySelector<HTMLElement>(selector))
      .find((element) => element !== null)
    target?.focus()
  }

  /** "Deshacer" may restore an item while the section is collapsed: open it, then focus. */
  function revealAndFocus(id: string) {
    flushSync(() => {
      setExpanded(true)
    })
    focusById(id)
  }

  async function deleteNote(note: PinnedNote, index: number) {
    if (pending) return
    const result = await write(removeNote(trip, note.id))
    if (!result.ok) {
      showFailure(result)
      return
    }
    focusAfterRemoval('note')
    onNotice({
      text: copy.noteDeleted,
      undo: {
        apply: (current) => restoreNote(current, note, index),
        tab: 'info',
        focus: () => {
          revealAndFocus(`info-edit-note-${note.id}`)
        },
      },
    })
  }

  async function deleteContact(contact: Contact, index: number) {
    if (pending) return
    const result = await write(removeContact(trip, contact.id))
    if (!result.ok) {
      showFailure(result)
      return
    }
    focusAfterRemoval('contact')
    onNotice({
      text: copy.contactDeleted,
      undo: {
        apply: (current) => restoreContact(current, contact, index),
        tab: 'info',
        focus: () => {
          revealAndFocus(`info-edit-contact-${contact.id}`)
        },
      },
    })
  }

  const addButton = (kind: 'note' | 'contact') => (
    <div>
      <button
        type="button"
        id={kind === 'note' ? 'info-add-note' : 'info-add-contact'}
        aria-disabled={pending || undefined}
        onClick={() => {
          open(kind, null)
        }}
        className={`${ui.secondaryAction} border-2 border-dashed border-grava bg-papel aria-disabled:cursor-not-allowed`}
      >
        {kind === 'note' ? copy.addNote : copy.addContact}
      </button>
    </div>
  )

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="font-display text-section">
        <button
          type="button"
          id="info-toggle"
          aria-expanded={expanded}
          aria-controls={contentId}
          onClick={() => {
            setExpanded((current) => !current)
          }}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl text-left"
        >
          {copy.title}
          <Chevron expanded={expanded} />
        </button>
      </h2>
      {!expanded && !empty && (
        <p className="-mt-2 text-meta text-pizarra">
          {copy.summary(trip.notes.length, trip.contacts.length)}
        </p>
      )}
      {/* Hidden, not unmounted, so an open form keeps its draft while collapsed. */}
      <div
        id={contentId}
        hidden={!expanded}
        className="flex flex-col gap-6 md:flex-row md:flex-wrap md:items-start md:gap-x-12"
      >
        {empty && editing === null && <p className="text-pizarra md:basis-full">{copy.empty}</p>}
        <div className="flex min-w-0 flex-col gap-3 md:flex-1">
          <h3 className="text-label text-pizarra uppercase">{copy.notesTitle}</h3>
          {trip.notes.length > 0 && (
            <ul role="list" className="flex flex-col gap-2">
              {trip.notes.map((note, index) => (
                <li key={note.id}>
                  {editing?.kind === 'note' && editing.id === note.id ? (
                    <NoteForm
                      trip={trip}
                      note={note}
                      write={write}
                      onReload={onReload}
                      onCancel={() => {
                        closeForm(`info-edit-note-${note.id}`)
                      }}
                      onSaved={() => {
                        closeForm(`info-edit-note-${note.id}`)
                        announce(copy.noteSaved)
                      }}
                    />
                  ) : (
                    <article className="flex flex-col gap-2 rounded-2xl bg-senal-clara p-4">
                      <p className="text-label text-pizarra uppercase">{copy.pinnedLabel}</p>
                      <p className="whitespace-pre-line wrap-anywhere">{note.text}</p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          id={`info-edit-note-${note.id}`}
                          aria-disabled={pending || undefined}
                          onClick={() => {
                            open('note', note.id)
                          }}
                          className={rowButton}
                        >
                          {copy.edit} <span className="sr-only">{copy.whichNote(index + 1)}</span>
                        </button>
                        <button
                          type="button"
                          aria-disabled={pending || undefined}
                          onClick={() => void deleteNote(note, index)}
                          className={rowButton}
                        >
                          {copy.delete} <span className="sr-only">{copy.whichNote(index + 1)}</span>
                        </button>
                      </div>
                    </article>
                  )}
                </li>
              ))}
            </ul>
          )}
          {editing?.kind === 'note' && editing.id === null ? (
            <NoteForm
              trip={trip}
              note={undefined}
              write={write}
              onReload={onReload}
              onCancel={() => {
                closeForm('info-add-note')
              }}
              onSaved={() => {
                closeForm('info-add-note')
                announce(copy.noteSaved)
              }}
            />
          ) : (
            addButton('note')
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-3 md:flex-1">
          <h3 className="text-label text-pizarra uppercase">{copy.contactsTitle}</h3>
          {trip.contacts.length > 0 && (
            <ul role="list" className="flex flex-col gap-2">
              {trip.contacts.map((contact, index) => (
                <li key={contact.id}>
                  {editing?.kind === 'contact' && editing.id === contact.id ? (
                    <ContactForm
                      trip={trip}
                      contact={contact}
                      write={write}
                      onReload={onReload}
                      onCancel={() => {
                        closeForm(`info-edit-contact-${contact.id}`)
                      }}
                      onSaved={() => {
                        closeForm(`info-edit-contact-${contact.id}`)
                        announce(copy.contactSaved)
                      }}
                    />
                  ) : (
                    <article className="flex flex-col gap-3 rounded-2xl bg-papel p-4">
                      <div>
                        <h4 className="text-stop wrap-anywhere">{contact.name}</h4>
                        {contact.note && (
                          <p className="mt-1 text-meta whitespace-pre-line text-pizarra wrap-anywhere">
                            {contact.note}
                          </p>
                        )}
                      </div>
                      {contact.phone && <PhoneActions phone={contact.phone} announce={announce} />}
                      {contact.email && <EmailActions email={contact.email} announce={announce} />}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          id={`info-edit-contact-${contact.id}`}
                          aria-disabled={pending || undefined}
                          onClick={() => {
                            open('contact', contact.id)
                          }}
                          className={rowButton}
                        >
                          {copy.edit}{' '}
                          <span className="sr-only">{copy.whichContact(contact.name)}</span>
                        </button>
                        <button
                          type="button"
                          aria-disabled={pending || undefined}
                          onClick={() => void deleteContact(contact, index)}
                          className={rowButton}
                        >
                          {copy.delete}{' '}
                          <span className="sr-only">{copy.whichContact(contact.name)}</span>
                        </button>
                      </div>
                    </article>
                  )}
                </li>
              ))}
            </ul>
          )}
          {editing?.kind === 'contact' && editing.id === null ? (
            <ContactForm
              trip={trip}
              contact={undefined}
              write={write}
              onReload={onReload}
              onCancel={() => {
                closeForm('info-add-contact')
              }}
              onSaved={() => {
                closeForm('info-add-contact')
                announce(copy.contactSaved)
              }}
            />
          ) : (
            addButton('contact')
          )}
        </div>
      </div>
    </section>
  )
}
