import AxeBuilder from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import { addActivity, createTrip, expect, fixClock, test } from './helpers.ts'

// Accessibility and responsive audit (TP-17, vision success criteria 4 and 5). These are the
// automated checks; VoiceOver and Safari on a real iPhone stay manual (docs/release.md).

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

/** Fails on any serious or critical axe violation, listing rule, impact and the first targets. */
async function expectNoSeriousViolations(page: Page, screen: string): Promise<void> {
  // With a modal dialog open the page behind it is inert and dimmed by the backdrop, so only the
  // dialog is audited (axe would otherwise measure contrast through the backdrop).
  // Let entry transitions (the dialog fades in on desktop) finish, so contrast is measured at rest.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)))
  const builder = new AxeBuilder({ page }).withTags(WCAG_TAGS)
  if (await page.locator('dialog[open]').count()) builder.include('dialog[open]')
  const { violations } = await builder.analyze()
  const serious = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map(
      (v) => `${v.id} (${String(v.impact)}): ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
    )
  expect(serious, `axe on ${screen}`).toEqual([])
}

const LONG_TASK =
  'Reservar mesa para la cena de despedida en el restaurante del barrio de la Ribeira con vistas al río'

async function planPorto(page: Page): Promise<string> {
  const id = await createTrip(page, {
    destination: 'Oporto',
    start: '2026-06-10',
    end: '2026-06-12',
  })
  await addActivity(page, 'Día 1', { title: 'Librería Lello', time: '10:00' })
  await addActivity(page, 'Día 2', { title: 'Bodegas de Gaia' })
  return id
}

async function expectNoHorizontalScroll(page: Page, label: string): Promise<void> {
  // clientWidth leaves out a classic vertical scrollbar, so a page that scrolls sideways by up to
  // the scrollbar's width still fails; it can never exceed the configured viewport.
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  const viewport = page.viewportSize()?.width ?? clientWidth
  expect(scrollWidth, `horizontal scroll on ${label}`).toBeLessThanOrEqual(
    Math.min(clientWidth, viewport),
  )
}

/** The three audited screens, each reached in a fresh state, with a trip already saved. */
async function eachScreen(page: Page, tripId: string, check: (label: string) => Promise<void>) {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Mis viajes' })).toBeVisible()
  await check('My trips')
  await page.goto('/trips/new')
  await expect(page.getByRole('heading', { level: 1, name: 'Nuevo viaje' })).toBeVisible()
  await check('New trip')
  await page.goto(`/trips/${tripId}`)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Oporto')
  await check('Trip')
}

test.beforeEach(async ({ page }) => {
  await fixClock(page)
})

test.describe('axe: no serious or critical issues', () => {
  test('My trips, empty and with a trip', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: 'Mis viajes' })).toBeVisible()
    await expectNoSeriousViolations(page, 'My trips (empty)')

    await planPorto(page)
    await page.goto('/')
    await expect(page.getByRole('link', { name: /Oporto/ }).first()).toBeVisible()
    await expectNoSeriousViolations(page, 'My trips (with a trip)')
  })

  test('New trip with validation errors shown', async ({ page }) => {
    await page.goto('/trips/new')
    await page.getByRole('button', { name: 'Crear viaje' }).click()
    await expect(page.getByLabel('Destino')).toHaveAttribute('aria-invalid', 'true')
    await expectNoSeriousViolations(page, 'New trip (errors)')
  })

  test('Trip page, quick-add, an expanded stop and the delete dialog', async ({ page }) => {
    await planPorto(page)
    await expectNoSeriousViolations(page, 'Trip')

    const day1 = page.getByRole('region', { name: /^Día 1\b/ })
    await day1.getByRole('button', { name: /^Añadir (la primera )?actividad$/ }).click()
    await expect(day1.getByRole('textbox', { name: 'Nombre', exact: true })).toBeFocused()
    await expectNoSeriousViolations(page, 'Trip (quick-add open)')
    await page.keyboard.press('Escape')

    await day1.getByRole('button', { name: 'Librería Lello' }).click()
    await expectNoSeriousViolations(page, 'Trip (stop expanded)')

    await day1.getByRole('button', { name: 'Borrar actividad…' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expectNoSeriousViolations(page, 'Trip (delete dialog)')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })

  test('Trip info with the checklist', async ({ page, browserName }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await planPorto(page)
    await page
      .getByRole('navigation', { name: 'Secciones del viaje' })
      .getByRole('button', { name: 'Info' })
      .click()
    await page.getByRole('textbox', { name: 'Nueva tarea' }).fill(LONG_TASK)
    await page.getByRole('button', { name: 'Añadir tarea' }).click()
    const box = page.getByRole('checkbox', { name: LONG_TASK })
    await expect(box).toBeVisible()
    await expectNoSeriousViolations(page, 'Trip info (checklist)')

    // Keyboard: the list sits above the form, so Shift+Tab from the field reaches the checkbox.
    await page.getByRole('textbox', { name: 'Nueva tarea' }).focus()
    await page.keyboard.press('Shift+Tab')
    // WebKit's Tab order skips checkboxes unless a system setting is on, so there the checkbox is
    // focused directly; Space and the focus ring are still exercised by the keyboard.
    if (browserName === 'webkit') await box.focus()
    await expect(box).toBeFocused()
    await page.keyboard.press('Space')
    await expect(box).toBeChecked()
    // The ring shows once the keyboard is used on it (WebKit ignores a programmatic focus).
    expect(await box.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none')
    await expect(box).toBeFocused()
    await expect(page.getByText(LONG_TASK)).toHaveCSS('text-decoration-line', 'line-through')
    await expectNoSeriousViolations(page, 'Trip info (task done)')

    await page.keyboard.press('Space')
    await expect(box).not.toBeChecked()
    await expect(box).toBeFocused()
    await expect(page.getByText(LONG_TASK)).toHaveCSS('text-decoration-line', 'none')
  })

  test('My trips with the local import notice and the offline copy notice', async ({
    page,
    context,
    browserName,
  }) => {
    // The offline copy needs the service worker, which Playwright supports reliably in Chromium only.
    test.skip(browserName !== 'chromium', 'Service workers: Chromium only')
    await page.addInitScript(() => {
      localStorage.setItem(
        'travel-planner:data',
        JSON.stringify({
          schemaVersion: 2,
          trips: [
            {
              id: '6f1c2a4e-8b3d-4c5e-9f70-1a2b3c4d5e6f',
              destination: 'Sevilla',
              dates: null,
              currency: 'EUR',
              activities: [],
              stays: [],
              notes: [],
              contacts: [],
              checklist: [],
              dismissedNights: [],
              createdAt: '2026-05-01T10:00:00.000Z',
              updatedAt: '2026-05-01T10:00:00.000Z',
            },
          ],
        }),
      )
    })
    await planPorto(page)
    await page.goto('/')
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await expect(
      page.getByRole('heading', { level: 2, name: /guardado solo en este dispositivo/ }),
    ).toBeVisible()
    await expect(page.getByRole('link', { name: /^Oporto/ }).first()).toBeVisible()
    await expectNoSeriousViolations(page, 'My trips (local import notice)')

    await context.setOffline(true)
    await page.reload()
    await expect(
      page.getByRole('status').filter({ hasText: /^Sin conexión\. Estás viendo la copia/ }),
    ).toBeVisible()
    await expect(
      page.getByRole('heading', { level: 2, name: /guardado solo en este dispositivo/ }),
    ).toBeVisible()
    await expectNoSeriousViolations(page, 'My trips (offline copy notice)')
  })

  test('Import dialog', async ({ page }) => {
    await page.goto('/')
    await page.getByLabel('Importar una copia').setInputFiles({
      name: 'copia.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          schemaVersion: 1,
          trips: [
            {
              id: '6f1c2a4e-8b3d-4c5e-9f70-1a2b3c4d5e6f',
              destination: 'Sevilla',
              dates: null,
              currency: 'EUR',
              activities: [],
              stays: [],
              notes: [],
              contacts: [],
              dismissedNights: [],
              createdAt: '2026-05-01T10:00:00.000Z',
              updatedAt: '2026-05-01T10:00:00.000Z',
            },
          ],
        }),
      ),
    })
    await expect(page.getByRole('dialog')).toBeVisible()
    await expectNoSeriousViolations(page, 'Import')
  })
})

test.describe('responsive', () => {
  test('no horizontal scroll from 360 to 1440 px', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'The width sweep resizes a desktop browser')
    const id = await planPorto(page)
    for (const width of [360, 390, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await eachScreen(page, id, (label) =>
        expectNoHorizontalScroll(page, `${label} at ${String(width)}px`),
      )
    }
  })

  test('text at 200 % at 360 px: no horizontal scroll', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 })
    const id = await planPorto(page)
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        document.documentElement.style.fontSize = '200%'
      })
    })
    await eachScreen(page, id, (label) => expectNoHorizontalScroll(page, `${label} at 200 %`))
  })

  test('checklist with a long task at 360 px and 200 % text: no horizontal scroll', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 })
    const id = await planPorto(page)
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        document.documentElement.style.fontSize = '200%'
      })
    })
    await page.goto(`/trips/${id}`)
    await page
      .getByRole('navigation', { name: 'Secciones del viaje' })
      .getByRole('button', { name: 'Info' })
      .click()
    await page.getByRole('textbox', { name: 'Nueva tarea' }).fill(LONG_TASK)
    await page.getByRole('button', { name: 'Añadir tarea' }).click()
    await expect(page.getByRole('checkbox', { name: LONG_TASK })).toBeVisible()
    await expectNoHorizontalScroll(page, 'Checklist at 360 px and 200 %')
  })
})

test.describe('motion', () => {
  test('the route draws itself when a trip opens', async ({ page }) => {
    const id = await planPorto(page)
    // The trip arrives from the account after the page loads and the drawing lasts well under a
    // second, so record animation starts instead of sampling once.
    await page.addInitScript(() => {
      const started: string[] = []
      ;(window as unknown as { started: string[] }).started = started
      document.addEventListener(
        'animationstart',
        (event) => started.push(event.animationName),
        true,
      )
    })
    await page.goto(`/trips/${id}`)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Oporto')
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { started: string[] }).started))
      .toContain('route-draw')
  })

  test('switching tabs on a phone does not draw the route again', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const id = await planPorto(page)
    await page.goto(`/trips/${id}`)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Oporto')
    // Right after the segments finish (well within any fixed timer), go to Ideas and back.
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)))
    const tabs = page
      .getByRole('navigation')
      .filter({ has: page.getByRole('button', { name: 'Ideas' }) })
    await tabs.getByRole('button', { name: 'Ideas' }).click()
    await tabs.getByRole('button', { name: 'Ruta' }).click()
    const running = await page.evaluate(
      () =>
        document
          .getAnimations()
          .filter(
            (a) => (a as CSSAnimation).animationName === 'route-draw' && a.playState === 'running',
          ).length,
    )
    expect(running).toBe(0)
  })

  test.describe('with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' })

    test('nothing animates when a trip opens', async ({ page }) => {
      const id = await planPorto(page)
      await page.goto(`/trips/${id}`)
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Oporto')
      const long = await page.evaluate(() =>
        document
          .getAnimations()
          .map((a) => Number(a.effect?.getComputedTiming().duration ?? 0))
          .filter((d) => d > 1),
      )
      expect(long).toEqual([])
    })
  })
})

test.describe('keyboard', () => {
  /** Presses Tab until `target` has focus, checking every stop on the way has a visible outline. */
  async function tabTo(page: Page, target: Locator, max = 60): Promise<void> {
    for (let i = 0; i < max; i++) {
      await page.keyboard.press('Tab')
      const focused = await page.evaluate(() => {
        const el = document.activeElement
        if (!el || el === document.body) return { outline: 'body', what: 'body' }
        const label = el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent : null
        const name = el.getAttribute('aria-label') ?? label ?? el.textContent.trim().slice(0, 40)
        const what = `${el.tagName} "${name}" at ${location.pathname}`
        return { outline: getComputedStyle(el).outlineStyle, what }
      })
      expect(focused.outline, `visible focus on ${focused.what}`).not.toBe('none')
      if (await target.evaluate((el) => el === document.activeElement)) return
    }
    throw new Error(`Tab never reached ${target.toString()}`)
  }

  test('create a trip and add an activity with the keyboard only', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Typing into a native date field is engine-specific')
    await page.goto('/')
    await tabTo(page, page.getByRole('navigation').getByRole('link', { name: 'Nuevo viaje' }))
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { level: 1, name: 'Nuevo viaje' })).toBeFocused()

    await tabTo(page, page.getByLabel('Destino'))
    await page.keyboard.type('Granada')
    await tabTo(page, page.getByLabel('Ida'))
    await page.keyboard.type('06102026') // Headless Chromium's date field is month-first
    await tabTo(page, page.getByLabel('Vuelta'))
    await page.keyboard.type('06112026')
    await tabTo(page, page.getByRole('button', { name: 'Crear viaje' }))
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Granada')

    const day1 = page.getByRole('region', { name: /^Día 1\b/ })
    await tabTo(page, day1.getByRole('button', { name: /^Añadir (la primera )?actividad$/ }))
    await page.keyboard.press('Enter')
    await expect(day1.getByRole('textbox', { name: 'Nombre', exact: true })).toBeFocused()
    await page.keyboard.type('Alhambra')
    await page.keyboard.press('Enter')
    await expect(day1.getByRole('heading', { level: 3, name: 'Alhambra' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(
      day1.getByRole('button', { name: /^Añadir (la primera )?actividad$/ }),
    ).toBeFocused()
  })
})
