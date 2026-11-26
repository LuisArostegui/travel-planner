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

/** Fixture: Cena de despedida has one link, "Reserva" (https://example.com/reserva). */
const trip = lisbonTrip()
const urlField = (n: number) =>
  screen.getByRole('textbox', { name: `Dirección del enlace ${String(n)}` })
const labelField = (n: number) =>
  screen.getByRole('textbox', { name: `Etiqueta del enlace ${String(n)} (opcional)` })
const save = () => screen.getByRole('button', { name: 'Guardar cambios' })

function savedLinks() {
  const list = screen.queryByRole('list', { name: 'Enlaces guardados' })
  if (!list) return []
  return within(list)
    .getAllByRole('link')
    .map((link) => ({
      name: link.textContent,
      href: link.getAttribute('href'),
      target: link.getAttribute('target'),
      rel: link.getAttribute('rel'),
    }))
}

async function stored(repository: Awaited<ReturnType<typeof repositoryWith>>, title: string) {
  const t = await repository.getTrip(trip.id)
  return t?.activities.find((a) => a.title === title)
}

describe('Activity links (TP-22)', () => {
  it('adds links with the keyboard, saves them and keeps them after a reload', async () => {
    const repository = await repositoryWith([trip])
    const { user, unmount } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Tranvía 28')
    expect(savedLinks()).toEqual([])

    screen.getByRole('button', { name: 'Añadir enlace' }).focus()
    await user.keyboard('{Enter}')
    expect(urlField(1)).toHaveFocus()
    await user.keyboard('https://www.civitatis.com/es/lisboa/')
    screen.getByRole('button', { name: 'Añadir enlace' }).focus()
    await user.keyboard('{Enter}')
    expect(urlField(2)).toHaveFocus()
    await user.keyboard('carris.pt/tram')
    await user.tab()
    await user.keyboard('Billete')
    await user.click(save())
    await waitFor(() => {
      expect(statusTexts()).toContain('Cambios guardados')
    })

    const links = (await stored(repository, 'Tranvía 28'))?.links ?? []
    expect(links.map(({ url, label }) => ({ url, label }))).toEqual([
      { url: 'https://www.civitatis.com/es/lisboa/', label: undefined },
      { url: 'https://carris.pt/tram', label: 'Billete' },
    ])
    expect(links[0]).not.toHaveProperty('label')
    expect(new Set(links.map((l) => l.id)).size).toBe(2)

    unmount()
    const reloaded = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(reloaded.user, 'Tranvía 28')
    const newTab = { target: '_blank', rel: 'noopener noreferrer' }
    expect(savedLinks()).toEqual([
      {
        name: 'civitatis.com (se abre en otra pestaña)',
        href: 'https://www.civitatis.com/es/lisboa/',
        ...newTab,
      },
      {
        name: 'Billete · carris.pt (se abre en otra pestaña)',
        href: 'https://carris.pt/tram',
        ...newTab,
      },
    ])
    expect(urlField(2)).toHaveValue('https://carris.pt/tram')
  })

  it('reorders with "Subir" and "Bajar", keeping focus on the button and announcing it', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Cena de despedida')
    await user.click(screen.getByRole('button', { name: 'Añadir enlace' }))
    await user.keyboard('https://b.example/menu')

    const up = screen.getByRole('button', { name: 'Subir enlace 2' })
    up.focus()
    await user.keyboard('{Enter}')
    expect(urlField(1)).toHaveValue('https://b.example/menu')
    const moved = screen.getByRole('button', { name: 'Subir enlace 1' })
    expect(moved).toHaveFocus()
    expect(moved).toHaveAttribute('aria-disabled', 'true')
    expect(statusTexts()).toContain('Enlace movido a la posición 1 de 2')
    // At the top, "Subir" does nothing.
    await user.keyboard('{Enter}')
    expect(urlField(1)).toHaveValue('https://b.example/menu')

    await user.click(save())
    await waitFor(() => {
      expect(statusTexts()).toContain('Cambios guardados')
    })
    expect((await stored(repository, 'Cena de despedida'))?.links.map((l) => l.url)).toEqual([
      'https://b.example/menu',
      'https://example.com/reserva',
    ])
  })

  it('edits a label and removes a link, moving focus to a logical place', async () => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Cena de despedida')
    expect(labelField(1)).toHaveValue('Reserva')
    await user.clear(labelField(1))
    await user.type(labelField(1), 'Mesa')

    screen.getByRole('button', { name: 'Quitar enlace 1' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: 'Añadir enlace' })).toHaveFocus()
    expect(statusTexts()).toContain('Enlace quitado. Guarda los cambios para confirmarlo.')
    // Nothing changes until the form is saved.
    expect((await stored(repository, 'Cena de despedida'))?.links).toHaveLength(1)

    await user.click(save())
    await waitFor(() => {
      expect(statusTexts()).toContain('Cambios guardados')
    })
    expect((await stored(repository, 'Cena de despedida'))?.links).toEqual([])
  })

  describe('two stored links sharing one id (allowed by schema v1)', () => {
    const sharedId = '00000000-0000-4000-8000-0000000000ff'
    const cena = trip.activities.find((a) => a.title === 'Cena de despedida')
    const twins = tripSchema.parse({
      ...trip,
      activities: trip.activities.map((a) =>
        a === cena
          ? {
              ...a,
              links: [
                { id: sharedId, url: 'https://a.example/uno', label: 'Uno' },
                { id: sharedId, url: 'https://b.example/dos', label: 'Dos' },
              ],
            }
          : a,
      ),
    })

    async function openTwins() {
      const repository = await repositoryWith([twins])
      const view = renderAt(`/trips/${twins.id}`, repository)
      await expandStop(view.user, 'Cena de despedida')
      return { repository, ...view }
    }

    async function storedTwins(repository: Awaited<ReturnType<typeof repositoryWith>>) {
      const t = await repository.getTrip(twins.id)
      return t?.activities.find((a) => a.title === 'Cena de despedida')?.links ?? []
    }

    async function saveAndWait(user: Awaited<ReturnType<typeof openTwins>>['user']) {
      await user.click(save())
      await waitFor(() => {
        expect(statusTexts()).toContain('Cambios guardados')
      })
    }

    it('moves only the chosen row and keeps both after a reload', async () => {
      const { repository, user, unmount } = await openTwins()
      screen.getByRole('button', { name: 'Bajar enlace 1' }).focus()
      await user.keyboard('{Enter}')
      expect(urlField(1)).toHaveValue('https://b.example/dos')
      expect(urlField(2)).toHaveValue('https://a.example/uno')
      await saveAndWait(user)

      const links = await storedTwins(repository)
      expect(links.map((l) => l.url)).toEqual(['https://b.example/dos', 'https://a.example/uno'])
      expect(new Set(links.map((l) => l.id)).size).toBe(2)

      unmount()
      const reloaded = renderAt(`/trips/${twins.id}`, repository)
      await expandStop(reloaded.user, 'Cena de despedida')
      expect(savedLinks().map((l) => l.href)).toEqual([
        'https://b.example/dos',
        'https://a.example/uno',
      ])
    })

    it('edits only the chosen row', async () => {
      const { repository, user } = await openTwins()
      await user.clear(labelField(2))
      await user.type(labelField(2), 'Menú')
      expect(labelField(1)).toHaveValue('Uno')
      await saveAndWait(user)
      expect((await storedTwins(repository)).map((l) => l.label)).toEqual(['Uno', 'Menú'])
    })

    it('removes only the chosen row', async () => {
      const { repository, user } = await openTwins()
      await user.click(screen.getByRole('button', { name: 'Quitar enlace 1' }))
      expect(urlField(1)).toHaveValue('https://b.example/dos')
      await saveAndWait(user)
      expect((await storedTwins(repository)).map((l) => l.url)).toEqual(['https://b.example/dos'])
    })
  })

  it.each([
    ['javascript:alert(1)', 'Solo se admiten enlaces que empiecen por http o https.'],
    ['reserva', 'Esta dirección no es válida. Escríbela como https://ejemplo.com.'],
  ])('rejects %j on its field, focuses it and stores nothing', async (typed, message) => {
    const repository = await repositoryWith([trip])
    const { user } = renderAt(`/trips/${trip.id}`, repository)
    await expandStop(user, 'Tranvía 28')
    await user.click(screen.getByRole('button', { name: 'Añadir enlace' }))
    await user.paste(typed)
    await user.click(save())

    await waitFor(() => {
      expect(urlField(1)).toHaveFocus()
    })
    expect(urlField(1)).toHaveAttribute('aria-invalid', 'true')
    expect(urlField(1)).toHaveAccessibleDescription(message)
    expect((await stored(repository, 'Tranvía 28'))?.links).toEqual([])
  })

  it('asks for the address of a link that only has a label', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    await expandStop(user, 'Tranvía 28')
    await user.click(screen.getByRole('button', { name: 'Añadir enlace' }))
    await user.type(labelField(1), 'Entradas')
    await user.click(save())
    expect(urlField(1)).toHaveAccessibleDescription('Escribe la dirección del enlace o quítalo.')
  })
})
