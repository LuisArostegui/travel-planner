import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tripSchema } from '../../domain'
import { lisbonTrip } from '../../test/fixtures'
import { expandStop, renderAt, repositoryWith, statusTexts } from '../../test/tripScreen'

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

/** Fixture: Cena de despedida has the address "Rua da Rosa 1, Lisboa"; nothing else has a location. */
const trip = lisbonTrip()
const field = () => screen.getByRole('textbox', { name: 'Ubicación (opcional)' })
const save = () => screen.getByRole('button', { name: 'Guardar cambios' })

function mapLinks() {
  const list = screen.getByRole('list', { name: 'Abrir en…' })
  return within(list)
    .getAllByRole('link')
    .map((link) => ({
      name: link.textContent,
      href: link.getAttribute('href'),
      target: link.getAttribute('target'),
      rel: link.getAttribute('rel'),
    }))
}

describe('Activity location (TP-20)', () => {
  it('saves coordinates, opens them in three apps and copies them', async () => {
    const repository = await repositoryWith([trip])
    const { user, unmount } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Tranvía 28')
    expect(screen.queryByRole('button', { name: 'Abrir en…' })).toBeNull()
    await user.type(field(), '38.7139, -9.1334')
    await user.click(save())
    await waitFor(() => {
      expect(statusTexts()).toContain('Cambios guardados')
    })
    const stored = await repository.getTrip(trip.id)
    expect(stored?.activities.find((a) => a.title === 'Tranvía 28')?.location).toEqual({
      coordinates: { latitude: 38.7139, longitude: -9.1334 },
    })

    unmount()
    const reloaded = renderAt(`/trips/${trip.id}`, repository)
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await expandStop(reloaded.user, 'Tranvía 28')
    expect(field()).toHaveValue('38.7139, -9.1334')

    const openIn = screen.getByRole('button', { name: 'Abrir en…' })
    expect(openIn).toHaveAttribute('aria-expanded', 'false')
    await reloaded.user.click(openIn)
    expect(openIn).toHaveAttribute('aria-expanded', 'true')
    const newTab = { target: '_blank', rel: 'noopener noreferrer' }
    expect(mapLinks()).toEqual([
      {
        name: 'Google Maps (se abre en otra pestaña)',
        href: 'https://www.google.com/maps/search/?api=1&query=38.7139%2C-9.1334',
        ...newTab,
      },
      {
        name: 'Apple Maps (se abre en otra pestaña)',
        href: 'https://maps.apple.com/place?coordinate=38.7139%2C-9.1334',
        ...newTab,
      },
      {
        name: 'Waze (se abre en otra pestaña)',
        href: 'https://waze.com/ul?ll=38.7139%2C-9.1334&navigate=yes',
        ...newTab,
      },
    ])

    await reloaded.user.click(screen.getByRole('button', { name: 'Copiar coordenadas' }))
    expect(writeText).toHaveBeenCalledWith('38.7139, -9.1334')
    await vi.waitFor(() => {
      expect(statusTexts()).toContain('Coordenadas copiadas')
    })
  })

  it('searches a saved address and offers no coordinates to copy', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    await expandStop(user, 'Cena de despedida')
    expect(field()).toHaveValue('Rua da Rosa 1, Lisboa')
    expect(screen.queryByRole('button', { name: 'Copiar coordenadas' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Abrir en…' }))
    expect(mapLinks().map((l) => l.href)).toEqual([
      'https://www.google.com/maps/search/?api=1&query=Rua%20da%20Rosa%201%2C%20Lisboa',
      'https://maps.apple.com/place?address=Rua%20da%20Rosa%201%2C%20Lisboa',
      'https://waze.com/ul?q=Rua%20da%20Rosa%201%2C%20Lisboa',
    ])
  })

  it('closes "Abrir en…" with Escape, keeping the form open and focus on the button', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    await expandStop(user, 'Cena de despedida')
    const openIn = screen.getByRole('button', { name: 'Abrir en…' })
    openIn.focus()
    await user.keyboard('{Enter}')
    expect(openIn).toHaveAttribute('aria-expanded', 'true')
    await user.tab()
    expect(screen.getByRole('link', { name: /Google Maps/ })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(openIn).toHaveAttribute('aria-expanded', 'false')
    expect(openIn).toHaveFocus()
    expect(field()).toBeVisible()
  })

  it('extracts the coordinates of a pasted Google Maps link and keeps the link', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Oceanário')
    const url =
      'https://www.google.com/maps/place/Ocean%C3%A1rio+de+Lisboa/@38.7635,-9.0937,17z/data=!3d38.7635!4d-9.0937'
    await user.click(field())
    await user.paste(url)
    await user.click(save())
    await waitFor(() => {
      expect(statusTexts()).toContain('Cambios guardados')
    })
    const stored = await repository.getTrip(trip.id)
    expect(stored?.activities.find((a) => a.title === 'Oceanário')?.location).toEqual({
      address: 'Oceanário de Lisboa',
      coordinates: { latitude: 38.7635, longitude: -9.0937 },
      mapsUrl: url,
    })
  })

  it.each([
    ['95, 10', 'Estas coordenadas no existen'],
    ['https://maps.app.goo.gl/abc', 'No podemos leer un enlace corto'],
    ['https://example.com/mapa', 'Solo se admiten enlaces de Google Maps'],
  ])('rejects %j on the field, focuses it and stores nothing', async (typed, message) => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Tranvía 28')
    await user.click(field())
    await user.paste(typed)
    await user.click(save())

    await waitFor(() => {
      expect(field()).toHaveFocus()
    })
    expect(field()).toHaveAttribute('aria-invalid', 'true')
    const error = screen.getByText((text) => text.startsWith(message)).closest('p')
    expect(field().getAttribute('aria-describedby')?.split(' ')).toContain(error?.id)
    const stored = await repository.getTrip(trip.id)
    expect(stored?.activities.find((a) => a.title === 'Tranvía 28')).not.toHaveProperty('location')
  })

  it('keeps a stored address next to coordinates when another field is saved', async () => {
    const location = {
      address: 'Torre de Belém',
      coordinates: { latitude: 38.6916, longitude: -9.216 },
    }
    const imported = tripSchema.parse({
      ...trip,
      activities: trip.activities.map((a) => (a.title === 'Oceanário' ? { ...a, location } : a)),
    })
    const repository = await repositoryWith([imported])
    const { user } = renderAt(`/trips/${imported.id}`, repository)
    await expandStop(user, 'Oceanário')
    expect(field()).toHaveValue('38.6916, -9.216')
    await user.type(screen.getByRole('textbox', { name: 'Coste en € (opcional)' }), '19')
    await user.click(save())
    await waitFor(() => {
      expect(statusTexts()).toContain('Cambios guardados')
    })
    const stored = await repository.getTrip(imported.id)
    expect(stored?.activities.find((a) => a.title === 'Oceanário')?.location).toEqual(location)
  })

  it('offers the actions for a stored bare Google Maps link that holds coordinates', async () => {
    const mapsUrl = 'https://www.google.com/maps/search/?api=1&query=38.7139%2C-9.1334'
    const bare = tripSchema.parse({
      ...trip,
      activities: trip.activities.map((a) =>
        a.title === 'Oceanário' ? { ...a, location: { mapsUrl } } : a,
      ),
    })
    const { user } = renderAt(`/trips/${bare.id}`, await repositoryWith([bare]))
    await expandStop(user, 'Oceanário')
    expect(screen.getByRole('button', { name: 'Copiar coordenadas' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Abrir en…' }))
    expect(mapLinks().map((l) => l.href)).toEqual([
      'https://www.google.com/maps/search/?api=1&query=38.7139%2C-9.1334',
      'https://maps.apple.com/place?coordinate=38.7139%2C-9.1334',
      'https://waze.com/ul?ll=38.7139%2C-9.1334&navigate=yes',
    ])
  })

  it('removes the location when the field is cleared', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Cena de despedida')
    await user.clear(field())
    await user.click(save())
    await waitFor(() => {
      expect(statusTexts()).toContain('Cambios guardados')
    })
    const stored = await repository.getTrip(trip.id)
    expect(stored?.activities.find((a) => a.title === 'Cena de despedida')).not.toHaveProperty(
      'location',
    )
  })
})
