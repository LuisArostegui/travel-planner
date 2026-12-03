import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTrip } from '../../domain'
import { lisbonTrip, testDeps } from '../../test/fixtures'
import { renderAt, repositoryWith } from '../../test/tripScreen'

const scrollIntoView = vi.fn()

function stubReducedMotion(reduced: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: reduced && query === '(prefers-reduced-motion: reduce)',
    })),
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 10, 0))
  scrollIntoView.mockClear()
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    value: scrollIntoView,
    configurable: true,
    writable: true,
  })
  stubReducedMotion(false)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
})

const trip = lisbonTrip()
const picker = () => screen.findByRole('navigation', { name: 'Saltar a un día' })
const buttonsOf = async () => within(await picker()).getAllByRole('button')
const dayHeading = (n: number) =>
  screen.getByRole('heading', { name: new RegExp(`^Día ${String(n)}`) })

describe('Jump to a day', () => {
  it('lists one button per day, named with the day and its date', async () => {
    renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const buttons = await buttonsOf()
    expect(buttons).toHaveLength(5)
    expect(buttons[2]).toHaveAccessibleName(/^Día 3 sáb 14 mar/)
  })

  it('scrolls to the day and focuses its heading on click and on Enter', async () => {
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const third = (await buttonsOf())[2]
    if (!third) throw new Error('missing third day')
    scrollIntoView.mockClear()

    await user.click(third)
    expect(dayHeading(3)).toHaveFocus()
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'start', behavior: 'smooth' })
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(dayHeading(3))

    const first = (await buttonsOf())[0]
    if (!first) throw new Error('missing first day')
    await user.click(first)
    expect(dayHeading(1)).toHaveFocus()
    scrollIntoView.mockClear()
    third.focus()
    await user.keyboard('{Enter}')
    expect(dayHeading(3)).toHaveFocus()
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'start', behavior: 'smooth' })
  })

  it('does not animate with reduced motion', async () => {
    stubReducedMotion(true)
    const { user } = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    const third = (await buttonsOf())[2]
    if (!third) throw new Error('missing third day')
    await user.click(third)
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'start', behavior: 'auto' })
  })

  it('marks today only during the trip', async () => {
    vi.setSystemTime(new Date(2026, 2, 14, 10, 0))
    const first = renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    ;(await buttonsOf()).forEach((button, index) => {
      if (index === 2) {
        expect(button).toHaveTextContent('Hoy')
        expect(button).toHaveAttribute('aria-current', 'date')
      } else {
        expect(button).not.toHaveTextContent('Hoy')
        expect(button).not.toHaveAttribute('aria-current')
      }
    })
    first.unmount()

    vi.setSystemTime(new Date(2026, 5, 1, 10, 0))
    renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
    for (const button of await buttonsOf()) {
      expect(button).not.toHaveTextContent('Hoy')
      expect(button).not.toHaveAttribute('aria-current')
    }
  })

  it('still focuses the day while a search is in the URL', async () => {
    const { user } = renderAt(`/trips/${trip.id}?q=Castillo`, await repositoryWith([trip]))
    const third = (await buttonsOf())[2]
    if (!third) throw new Error('missing third day')
    await user.click(third)
    expect(dayHeading(3)).toHaveFocus()
  })

  it('is absent for a one-day trip and an undated trip', async () => {
    const deps = testDeps()
    const oneDay = createTrip(
      { destination: 'Sintra', dates: { start: '2026-03-12', end: '2026-03-12' } },
      deps,
    )
    const undated = createTrip({ destination: 'Oporto' }, deps)
    const repository = await repositoryWith([oneDay, undated])

    const first = renderAt(`/trips/${oneDay.id}`, repository)
    await screen.findByRole('heading', { name: /Sintra/ })
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Día 1/ })).toBeInTheDocument()
    })
    expect(screen.queryByRole('navigation', { name: 'Saltar a un día' })).toBeNull()
    first.unmount()

    renderAt(`/trips/${undated.id}`, repository)
    await screen.findByRole('heading', { name: /Oporto/ })
    expect(screen.queryByRole('navigation', { name: 'Saltar a un día' })).toBeNull()
  })

  it.each([
    { end: '2026-03-14', target: /^Día 3 sáb 14 mar/, role: 'button' },
    { end: '2026-03-12', target: /^Día 1/, role: 'heading' },
    { end: undefined, target: /Lisboa/, role: 'heading' },
  ])(
    'keeps focus on the page when another device removes the focused day (end $end)',
    async ({ end, target, role }) => {
      const long = createTrip(
        { destination: 'Lisboa', dates: { start: '2026-03-12', end: '2026-03-16' } },
        testDeps(),
      )
      const repository = await repositoryWith([long])
      renderAt(`/trips/${long.id}`, repository)
      ;(await buttonsOf())[4]?.focus()

      await repository.saveTrip({
        ...createTrip(
          { destination: 'Lisboa', ...(end && { dates: { start: '2026-03-12', end } }) },
          testDeps(),
        ),
        id: long.id,
        updatedAt: '2026-12-01T10:00:00.000Z',
      })
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })

      await waitFor(() => {
        expect(screen.queryByRole('button', { name: /^Día 5/ })).toBeNull()
      })
      expect(screen.getByRole(role, { name: target })).toHaveFocus()
    },
  )

  it('moves only the row so today sits in its middle', async () => {
    vi.setSystemTime(new Date(2026, 2, 14, 10, 0))
    // jsdom has no layout: a 390 px row whose today button starts 600 px in, beyond the view.
    const scrolled = new Map<Element, number>()
    const restore = [
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        const isRow =
          this.tagName === 'NAV' && this.getAttribute('aria-label') === 'Saltar a un día'
        const isToday = this.getAttribute('aria-current') === 'date'
        const left = isRow
          ? 0
          : isToday
            ? 600 - (scrolled.get(this.closest('nav') ?? this) ?? 0)
            : 0
        const width = isRow ? 390 : isToday ? 80 : 0
        return {
          left,
          width,
          right: left + width,
          top: 0,
          bottom: 0,
          height: 0,
          x: left,
          y: 0,
        } as DOMRect
      }),
    ]
    const originals = {
      clientWidth: Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth'),
      scrollLeft: Object.getOwnPropertyDescriptor(Element.prototype, 'scrollLeft'),
    }
    Object.defineProperty(Element.prototype, 'clientWidth', { configurable: true, value: 390 })
    Object.defineProperty(Element.prototype, 'scrollLeft', {
      configurable: true,
      get(this: Element) {
        return scrolled.get(this) ?? 0
      },
      set(this: Element, value: number) {
        scrolled.set(this, value)
      },
    })
    try {
      renderAt(`/trips/${trip.id}`, await repositoryWith([trip]))
      const row = await picker()
      expect(row.scrollLeft).toBe(600 - (390 - 80) / 2)
      expect(scrollIntoView.mock.contexts).not.toContain(within(row).getAllByRole('button')[2])
    } finally {
      restore.forEach((spy) => {
        spy.mockRestore()
      })
      for (const [name, descriptor] of Object.entries(originals)) {
        if (descriptor) Object.defineProperty(Element.prototype, name, descriptor)
        else Reflect.deleteProperty(Element.prototype, name)
      }
    }
  })
})
