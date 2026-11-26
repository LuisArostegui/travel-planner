import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTrip } from '../../domain'
import { lisbonTrip, testDeps } from '../../test/fixtures'
import { renderAt, repositoryWith, statusTexts } from '../../test/tripScreen'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 10, 0))
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    value: vi.fn(),
    configurable: true,
    writable: true,
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
})

/** Fixture: note "Llevar adaptador" and contact Ana (+351 600 000 000). */
const trip = lisbonTrip()
const infoRegion = () => screen.findByRole('region', { name: 'Información útil' })

describe('Useful information (TP-24)', () => {
  it('is a collapsible section with the trip notes and contacts, and an Info tab', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const region = await infoRegion()
    const toggle = within(region).getByRole('button', { name: 'Información útil' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(within(region).getByText('Llevar adaptador')).toBeInTheDocument()
    expect(within(region).getByRole('heading', { name: 'Ana' })).toBeInTheDocument()

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(within(region).getByText('Llevar adaptador')).not.toBeVisible()
    await user.keyboard('{Enter}')
    expect(within(region).getByText('Llevar adaptador')).toBeInTheDocument()

    const tabs = screen.getByRole('navigation', { name: 'Secciones del viaje' })
    expect(within(tabs).getByRole('button', { name: 'Info' })).toBeInTheDocument()
  })

  it('adds, edits and deletes a pinned note by keyboard, and keeps it after a reload', async () => {
    const repository = await repositoryWith([trip])
    const { user, unmount } = renderAt(`/trips/${trip.id}`, repository)
    const region = await infoRegion()

    await user.click(within(region).getByRole('button', { name: 'Añadir nota' }))
    const text = within(region).getByRole('textbox', { name: 'Texto de la nota' })
    expect(text).toHaveFocus()
    expect(
      within(region).getByText(
        'No guardes contraseñas ni datos de tarjeta: se guardan sin cifrar en este navegador.',
      ),
    ).toBeInTheDocument()
    // Saving empty shows the error on the field.
    await user.click(within(region).getByRole('button', { name: 'Guardar nota' }))
    expect(text).toHaveAccessibleDescription(/Escribe el texto de la nota\./)
    await user.type(text, 'Caja de llaves: 4321')
    await user.click(within(region).getByRole('button', { name: 'Guardar nota' }))
    expect(await within(region).findByText('Caja de llaves: 4321')).toBeInTheDocument()
    expect(within(region).getByRole('button', { name: 'Añadir nota' })).toHaveFocus()
    await waitFor(() => {
      expect(statusTexts()).toContain('Nota guardada')
    })

    await user.click(within(region).getByRole('button', { name: 'Editar nota 2' }))
    const editing = within(region).getByRole('textbox', { name: 'Texto de la nota' })
    expect(editing).toHaveValue('Caja de llaves: 4321')
    await user.clear(editing)
    await user.type(editing, 'Caja de llaves: 9999')
    await user.click(within(region).getByRole('button', { name: 'Guardar nota' }))
    expect(await within(region).findByText('Caja de llaves: 9999')).toBeInTheDocument()
    expect(within(region).getByRole('button', { name: 'Editar nota 2' })).toHaveFocus()

    unmount()
    const reloaded = renderAt(`/trips/${trip.id}`, repository)
    const again = await infoRegion()
    expect(within(again).getByText('Caja de llaves: 9999')).toBeInTheDocument()

    await reloaded.user.click(within(again).getByRole('button', { name: 'Borrar nota 1' }))
    await waitFor(() => {
      expect(within(again).queryByText('Llevar adaptador')).toBeNull()
    })
    expect(within(again).getByRole('button', { name: 'Añadir nota' })).toHaveFocus()
    expect(screen.getByText('Nota borrada')).toBeInTheDocument()
    await reloaded.user.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(await within(again).findByText('Llevar adaptador')).toBeInTheDocument()
    expect((await repository.getTrip(trip.id))?.notes.map((n) => n.text)).toEqual([
      'Llevar adaptador',
      'Caja de llaves: 9999',
    ])
  })

  it('validates a contact and offers call, WhatsApp, email and copy actions', async () => {
    const repository = await repositoryWith([trip])
    const { user, unmount } = renderAt(`/trips/${trip.id}`, repository)
    const region = await infoRegion()
    await user.click(within(region).getByRole('button', { name: 'Añadir contacto' }))
    const name = within(region).getByRole('textbox', { name: 'Nombre' })
    expect(name).toHaveFocus()
    await user.type(name, 'Seguro de viaje')
    await user.type(within(region).getByRole('textbox', { name: /^Teléfono/ }), '900 abc')
    await user.type(within(region).getByRole('textbox', { name: /^Correo/ }), 'ayuda@')
    await user.click(within(region).getByRole('button', { name: 'Guardar contacto' }))
    const phone = within(region).getByRole('textbox', { name: /^Teléfono/ })
    expect(phone).toHaveFocus()
    expect(phone).toHaveAccessibleDescription(/Este teléfono no es válido/)
    expect(within(region).getByRole('textbox', { name: /^Correo/ })).toHaveAccessibleDescription(
      /Este correo no es válido/,
    )

    await user.clear(phone)
    await user.type(phone, '+34 900 000 000')
    const email = within(region).getByRole('textbox', { name: /^Correo/ })
    await user.clear(email)
    await user.type(email, 'ayuda@seguro.example')
    await user.type(within(region).getByRole('textbox', { name: /^Nota/ }), 'Póliza 123')
    await user.click(within(region).getByRole('button', { name: 'Guardar contacto' }))

    const card = (await within(region).findByRole('heading', { name: 'Seguro de viaje' })).closest(
      'li',
    )
    if (!card) throw new Error('card')
    const links = within(card)
    expect(links.getByRole('link', { name: 'Llamar' })).toHaveAttribute('href', 'tel:+34900000000')
    expect(links.getByRole('link', { name: /WhatsApp/ })).toHaveAttribute(
      'href',
      'https://wa.me/34900000000',
    )
    expect(links.getByRole('link', { name: 'Correo' })).toHaveAttribute(
      'href',
      'mailto:ayuda@seguro.example',
    )
    expect(links.getByText('Póliza 123')).toBeInTheDocument()

    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await user.click(links.getByRole('button', { name: 'Copiar correo' }))
    expect(writeText).toHaveBeenCalledWith('ayuda@seguro.example')

    unmount()
    renderAt(`/trips/${trip.id}`, repository)
    expect(
      await within(await infoRegion()).findByRole('heading', { name: 'Seguro de viaje' }),
    ).toBeInTheDocument()
    const stored = (await repository.getTrip(trip.id))?.contacts[1]
    expect(stored).toMatchObject({
      name: 'Seguro de viaje',
      phone: '+34 900 000 000',
      email: 'ayuda@seguro.example',
      note: 'Póliza 123',
    })
  })

  it('edits and deletes a contact, with undo', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const region = await infoRegion()
    await user.click(within(region).getByRole('button', { name: 'Editar contacto Ana' }))
    const phone = within(region).getByRole('textbox', { name: /^Teléfono/ })
    expect(phone).toHaveValue('+351 600 000 000')
    await user.clear(phone)
    await user.keyboard('{Escape}')
    expect(within(region).getByRole('button', { name: 'Editar contacto Ana' })).toHaveFocus()
    expect(within(region).getByText('+351 600 000 000')).toBeInTheDocument()

    await user.click(within(region).getByRole('button', { name: 'Borrar contacto Ana' }))
    await waitFor(() => {
      expect(within(region).queryByRole('heading', { name: 'Ana' })).toBeNull()
    })
    expect(within(region).getByRole('button', { name: 'Añadir contacto' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(await within(region).findByRole('heading', { name: 'Ana' })).toBeInTheDocument()
  })

  it('is available on an undated trip', async () => {
    const undated = createTrip({ destination: 'Oporto' }, testDeps())
    const { user } = renderAt(`/trips/${undated.id}`, await repositoryWith([undated]))
    const region = await infoRegion()
    expect(
      within(region).getByText(
        'Guarda aquí lo que quieras tener siempre a mano: seguro, anfitrión, códigos de acceso.',
      ),
    ).toBeInTheDocument()
    await user.click(within(region).getByRole('button', { name: 'Añadir nota' }))
    await user.type(within(region).getByRole('textbox', { name: 'Texto de la nota' }), 'Pasaporte')
    await user.click(within(region).getByRole('button', { name: 'Guardar nota' }))
    expect(await within(region).findByText('Pasaporte')).toBeInTheDocument()
  })

  it('returns focus to the restored note after "Deshacer" and to the page after closing (review)', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const region = await infoRegion()
    await user.click(within(region).getByRole('button', { name: 'Borrar nota 1' }))
    await user.click(await screen.findByRole('button', { name: 'Deshacer' }))
    expect(await within(region).findByRole('button', { name: 'Editar nota 1' })).toHaveFocus()

    await user.click(within(region).getByRole('button', { name: 'Borrar contacto Ana' }))
    await user.click(await screen.findByRole('button', { name: 'Cerrar aviso' }))
    expect(within(region).getByRole('button', { name: 'Añadir contacto' })).toHaveFocus()
  })

  it('says so when deleting fails, and keeps the note (review)', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const region = await infoRegion()
    vi.spyOn(repository, 'saveTrip').mockRejectedValueOnce(new Error('disk'))
    await user.click(within(region).getByRole('button', { name: 'Borrar nota 1' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar el cambio')
    expect(within(region).getByText('Llevar adaptador')).toBeInTheDocument()
  })

  it('keeps a form draft when the section is collapsed and opened again (Codex)', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const region = await infoRegion()
    await user.click(within(region).getByRole('button', { name: 'Añadir nota' }))
    await user.type(within(region).getByRole('textbox', { name: 'Texto de la nota' }), 'Borrador')
    const toggle = within(region).getByRole('button', { name: 'Información útil' })
    await user.click(toggle)
    await user.click(toggle)
    expect(within(region).getByRole('textbox', { name: 'Texto de la nota' })).toHaveValue(
      'Borrador',
    )
  })

  it('opens the section to focus a note restored while it was collapsed (PR review 2)', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const region = await infoRegion()
    await user.click(within(region).getByRole('button', { name: 'Borrar nota 1' }))
    const toggle = within(region).getByRole('button', { name: 'Información útil' })
    await user.click(toggle)
    await user.click(await screen.findByRole('button', { name: 'Deshacer' }))
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(await within(region).findByRole('button', { name: 'Editar nota 1' })).toHaveFocus()
  })

  it('keeps focus in the notes when one is deleted while "Añadir nota" is open (PR review 2)', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    const region = await infoRegion()
    await user.click(within(region).getByRole('button', { name: 'Añadir nota' }))
    await user.click(within(region).getByRole('button', { name: 'Borrar nota 1' }))
    await waitFor(() => {
      expect(within(region).queryByText('Llevar adaptador')).toBeNull()
    })
    expect(within(region).getByRole('textbox', { name: 'Texto de la nota' })).toHaveFocus()
  })
})
