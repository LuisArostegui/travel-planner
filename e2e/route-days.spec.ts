import type { Page } from '@playwright/test'
import { createTrip, expect, fixClock, test } from './helpers.ts'

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

test('the day selector of a long trip never widens the page and jumps to a day', async ({
  page,
}) => {
  await fixClock(page)
  await createTrip(page, { destination: 'Japón', start: '2026-11-20', end: '2026-12-10' })
  const picker = page.getByRole('navigation', { name: 'Saltar a un día' })
  await expect(picker.getByRole('button')).toHaveCount(21)

  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await overflow(page), `page wider than ${String(width)} px`).toBeLessThanOrEqual(0)

    const fifteenth = picker.getByRole('button', { name: /^Día 15 / })
    await fifteenth.focus()
    await page.keyboard.press('Enter')
    const heading = page.getByRole('heading', { level: 2, name: /^Día 15 / })
    await expect(heading).toBeFocused()
    await expect(heading).toBeInViewport()
    expect(await overflow(page)).toBeLessThanOrEqual(0)
  }
})
