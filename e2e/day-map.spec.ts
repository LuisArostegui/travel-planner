import AxeBuilder from '@axe-core/playwright'
import type { BrowserContext, Locator, Page } from '@playwright/test'
import { addActivity, createTrip, expect, fixClock, test } from './helpers.ts'

// The day map (TP-30). No test reaches the real tile server: every tile request is answered here
// (or aborted on purpose), and counted, so "no tile request" is something a test can prove.

const TILE_HOST = 'https://tile.openstreetmap.org/**'
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGN48OABAAVEAqEuYekCAAAAAElFTkSuQmCC',
  'base64',
)

/** Answers every tile with a 1x1 PNG and returns a counter of the requests made. */
async function serveTiles(context: BrowserContext): Promise<{ count: () => number }> {
  let requests = 0
  await context.route(TILE_HOST, (route) => {
    requests += 1
    return route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL })
  })
  return { count: () => requests }
}

/** Opens the stop on `day` by its title and saves `location` through the real edit form. */
async function setLocation(page: Page, day: Locator, title: string, location: string) {
  await day.getByRole('button', { name: title, exact: true }).click()
  await day.getByRole('textbox', { name: /^Ubicación/ }).fill(location)
  await day.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(page.getByText('Cambios guardados').first()).toBeVisible()
  await day.getByRole('button', { name: title, exact: true }).press('Escape')
}

/** Day 1: 10:00 with coordinates, 12:00 with only an address, 16:00 with coordinates. */
async function planDay(page: Page, { fromCurrentPage = false } = {}): Promise<Locator> {
  await createTrip(
    page,
    { destination: 'Oporto', start: '2026-06-10', end: '2026-06-12' },
    { fromCurrentPage },
  )
  await addActivity(page, 'Día 1', { title: 'Librería Lello', time: '10:00' })
  await addActivity(page, 'Día 1', { title: 'Comida en la Ribeira', time: '12:00' })
  await addActivity(page, 'Día 1', { title: 'Bodegas de Gaia', time: '16:00' })
  const day = page.getByRole('region', { name: /^Día 1\b/ })
  await setLocation(page, day, 'Librería Lello', '41.1469, -8.6149')
  await setLocation(page, day, 'Comida en la Ribeira', 'Cais da Ribeira, Oporto')
  await setLocation(page, day, 'Bodegas de Gaia', '41.1374, -8.6137')
  return day
}

async function openDayMap(page: Page, day: Locator): Promise<Locator> {
  await day.getByRole('button', { name: /^Mapa/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Mapa del día 1' })
  await expect(dialog).toBeVisible()
  return dialog
}

async function expectNoHorizontalScroll(page: Page, label: string): Promise<void> {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(scrollWidth, `horizontal scroll on ${label}`).toBeLessThanOrEqual(clientWidth)
}

test.beforeEach(async ({ page }) => {
  await fixClock(page)
})

test('the map shows markers 1 and 3, requests tiles, credits OpenStreetMap and lists every stop', async ({
  page,
  context,
}) => {
  const tiles = await serveTiles(context)
  const day = await planDay(page)
  const dialog = await openDayMap(page, day)

  const list = dialog.getByRole('list', { name: 'Paradas del día 1' })
  await expect(list.getByRole('listitem')).toHaveCount(3)
  await expect(list.getByRole('button', { name: /Comida en la Ribeira/ })).toContainText(
    'Solo dirección',
  )
  await expect(dialog.getByText('Falta 1 parada por ubicar.')).toBeVisible()

  const map = dialog.getByRole('group', { name: /^Mapa del día 1, con las paradas/ })
  const markers = map.locator('.leaflet-marker-icon')
  await expect(markers).toHaveCount(2)
  await expect(markers.nth(0)).toHaveText('1')
  await expect(markers.nth(1)).toHaveText('3')
  await expect.poll(tiles.count).toBeGreaterThan(0)
  // The served tile is a valid image: at least one really decodes.
  await expect
    .poll(() =>
      map
        .locator('img.leaflet-tile')
        .evaluateAll((images) =>
          images.some((image) => (image as HTMLImageElement).naturalWidth > 0),
        ),
    )
    .toBe(true)
  // One line, from marker 1 to marker 3 (the stop with only an address has no marker).
  await expect(map.locator('path.stroke-abismo')).toHaveCount(1)
  await expect(dialog.getByRole('link', { name: '© Colaboradores de OpenStreetMap' })).toBeVisible()
  await expect(dialog.getByRole('alert')).toHaveCount(0)
})

test.describe('initial framing at 390 px', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  async function planAt(page: Page, locations: string[]): Promise<Locator> {
    await createTrip(page, { destination: 'Oporto', start: '2026-06-10', end: '2026-06-12' })
    const day = page.getByRole('region', { name: /^Día 1\b/ })
    for (const [index, location] of locations.entries()) {
      const title = `Parada ${'ABCDEFGH'.charAt(index)}`
      await addActivity(page, 'Día 1', { title, time: `1${String(index)}:00` })
      await setLocation(page, day, title, location)
    }
    return openDayMap(page, day)
  }

  async function box(locator: Locator) {
    const found = await locator.boundingBox()
    if (!found) throw new Error('not visible')
    return {
      left: found.x,
      top: found.y,
      right: found.x + found.width,
      bottom: found.y + found.height,
    }
  }

  /** Every marker is whole inside the map, and no control over the map touches it. */
  async function expectMarkersClear(dialog: Locator, count: number) {
    const map = dialog.getByRole('group', { name: /^Mapa del día 1/ })
    const markers = map.locator('.leaflet-marker-icon > span')
    await expect(markers).toHaveCount(count)
    // The dialog slides in: measure once it has stopped.
    await dialog.page().evaluate(async () => {
      await Promise.allSettled(document.getAnimations().map((a) => a.finished))
    })
    const frame = await box(map)
    const controls = {
      Acercar: await box(dialog.getByRole('button', { name: 'Acercar' })),
      Alejar: await box(dialog.getByRole('button', { name: 'Alejar' })),
      // The whole link, not only its text: its touch area is taller.
      credit: await box(dialog.getByRole('link', { name: /OpenStreetMap/ })),
    }
    for (const marker of await markers.all()) {
      const m = await box(marker)
      const label = `marker ${(await marker.textContent()) ?? ''}`
      expect(m.left, label).toBeGreaterThanOrEqual(frame.left)
      expect(m.top, label).toBeGreaterThanOrEqual(frame.top)
      expect(m.right, label).toBeLessThanOrEqual(frame.right)
      expect(m.bottom, label).toBeLessThanOrEqual(frame.bottom)
      for (const [name, c] of Object.entries(controls)) {
        const overlaps =
          m.left < c.right && m.right > c.left && m.top < c.bottom && m.bottom > c.top
        expect(overlaps, `${label} under ${name}`).toBe(false)
      }
    }
  }

  test('no marker starts under the zoom buttons', async ({ page, context }) => {
    await serveTiles(context)
    const dialog = await planAt(page, ['0, 0', '0.00455, 0.00575'])
    await expectMarkersClear(dialog, 2)
  })

  test('no marker starts under the credit, nor a wide one outside the map', async ({
    page,
    context,
  }) => {
    await serveTiles(context)
    // Stops 1, 3 and 4 share the west point, so that marker is wide.
    const dialog = await planAt(page, ['0.0046, 0', '0, 0.00575', '0.0046, 0', '0.0046, 0'])
    await expectMarkersClear(dialog, 2)
  })

  test("no marker starts under the credit's touch area", async ({ page, context }) => {
    await serveTiles(context)
    const dialog = await planAt(page, ['0.004, 0', '0, 0.003'])
    await expectMarkersClear(dialog, 2)
  })

  test('close stops stay apart when no marker is near a control', async ({ page, context }) => {
    await serveTiles(context)
    const dialog = await planAt(page, ['0, 0', '0, 0.0007', '0, 0.00575'])
    await expectMarkersClear(dialog, 3)
    const markers = dialog.locator('.leaflet-marker-icon > span')
    const first = await box(markers.nth(0))
    const second = await box(markers.nth(1))
    // Half a pixel of tolerance for rounding.
    expect(second.left).toBeGreaterThan(first.right - 0.5)
  })

  test('a single marker stays centred', async ({ page, context }) => {
    await serveTiles(context)
    const dialog = await planAt(page, ['0, 0'])
    await expectMarkersClear(dialog, 1)
    const map = await box(dialog.getByRole('group', { name: /^Mapa del día 1/ }))
    const marker = await box(dialog.locator('.leaflet-marker-icon > span'))
    expect((marker.left + marker.right) / 2).toBeCloseTo((map.left + map.right) / 2, -1)
    expect((marker.top + marker.bottom) / 2).toBeCloseTo((map.top + map.bottom) / 2, -1)
  })
})

test('pressing a row closes the map and focuses that stop on the route', async ({
  page,
  context,
}) => {
  await serveTiles(context)
  const day = await planDay(page)
  const dialog = await openDayMap(page, day)

  await dialog.getByRole('button', { name: /Bodegas de Gaia/ }).click()
  await expect(dialog).toBeHidden()
  await expect(day.getByRole('button', { name: 'Bodegas de Gaia', exact: true })).toBeFocused()
})

test('closing the map returns focus to "Mapa"', async ({ page, context }) => {
  await serveTiles(context)
  const day = await planDay(page)
  const dialog = await openDayMap(page, day)
  await expect(dialog.getByRole('heading', { name: 'Mapa del día 1' })).toBeFocused()

  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(day.getByRole('button', { name: /^Mapa/ })).toBeFocused()
})

test('a day with only an address lists it with a notice and requests no tiles', async ({
  page,
  context,
}) => {
  const tiles = await serveTiles(context)
  await createTrip(page, { destination: 'Oporto', start: '2026-06-10', end: '2026-06-12' })
  await addActivity(page, 'Día 1', { title: 'Comida en la Ribeira', time: '12:00' })
  const day = page.getByRole('region', { name: /^Día 1\b/ })
  await setLocation(page, day, 'Comida en la Ribeira', 'Cais da Ribeira, Oporto')

  const dialog = await openDayMap(page, day)
  await expect(dialog.getByRole('button', { name: /Comida en la Ribeira/ })).toContainText(
    'Solo dirección',
  )
  await expect(dialog.getByText('Falta 1 parada por ubicar.')).toBeVisible()
  await expect(dialog.getByRole('group', { name: /^Mapa del día 1/ })).toHaveCount(0)
  // Give a wrongly started map time to ask for tiles before the count is read.
  await page.waitForTimeout(500)
  expect(tiles.count()).toBe(0)
})

test('when tiles fail the message shows and the list stays usable', async ({ page, context }) => {
  await context.route(TILE_HOST, (route) => route.abort('failed'))
  const day = await planDay(page)
  const dialog = await openDayMap(page, day)

  await expect(dialog.getByRole('alert')).toContainText(
    'No se ha podido cargar el mapa. La lista de paradas sigue disponible.',
  )
  await expect(
    dialog.getByRole('list', { name: 'Paradas del día 1' }).getByRole('listitem'),
  ).toHaveCount(3)
  await dialog.getByRole('button', { name: /Librería Lello/ }).click()
  await expect(dialog).toBeHidden()
  await expect(day.getByRole('button', { name: 'Librería Lello', exact: true })).toBeFocused()
})

test.describe('axe and layout with the map open', () => {
  async function expectNoSeriousViolations(page: Page, screen: string) {
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)))
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .include('dialog[open]')
      .analyze()
    const serious = violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map(
        (v) =>
          `${v.id} (${String(v.impact)}): ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
      )
    expect(serious, `axe on ${screen}`).toEqual([])
  }

  for (const width of [undefined, 390, 1280]) {
    const label = width ? `${String(width)} px` : 'the project width'
    test(`no serious axe issue and no horizontal scroll at ${label}`, async ({ page, context }) => {
      const tiles = await serveTiles(context)
      if (width) await page.setViewportSize({ width, height: 844 })
      const day = await planDay(page)
      const dialog = await openDayMap(page, day)
      await expect(dialog.locator('.leaflet-marker-icon')).toHaveCount(2)
      await expect.poll(tiles.count).toBeGreaterThan(0)
      await expectNoSeriousViolations(page, `the day map at ${label}`)
      await expectNoHorizontalScroll(page, `the day map at ${label}`)
    })
  }
})

test.describe('offline', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Service workers: Chromium only')

  test('offline: list and note; back online, the map appears from the precached chunk', async ({
    page,
    context,
  }) => {
    const tiles = await serveTiles(context)
    // One online visit installs the service worker, which precaches the app, the map chunk
    // included; then the trip is planned inside the same page load.
    await page.goto('/')
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await planDay(page, { fromCurrentPage: true })
    const id = new URL(page.url()).pathname.split('/').pop() ?? ''
    // The offline copy is refreshed by loads: reload online so it holds every saved location.
    await page.reload()
    await expect(page.getByRole('heading', { level: 3, name: 'Bodegas de Gaia' })).toBeVisible()

    await context.setOffline(true)
    await page.close()
    const offline = await context.newPage()
    await fixClock(offline)
    await offline.goto(`/trips/${id}`)
    const day = offline.getByRole('region', { name: /^Día 1\b/ })
    const dialog = await openDayMap(offline, day)

    await expect(
      dialog.getByRole('list', { name: 'Paradas del día 1' }).getByRole('listitem'),
    ).toHaveCount(3)
    await expect(
      dialog.getByText('Sin conexión: los mapas necesitan conexión para abrirse.'),
    ).toBeVisible()
    expect(tiles.count()).toBe(0)

    await context.setOffline(false)
    await expect(dialog.locator('.leaflet-marker-icon')).toHaveCount(2)
    await expect.poll(tiles.count).toBeGreaterThan(0)
    await expect(
      dialog.getByText('Sin conexión: los mapas necesitan conexión para abrirse.'),
    ).toBeHidden()
  })
})
