import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import {
  addActivity,
  createTrip,
  exportTrip,
  expect,
  fixClock,
  joinAccount,
  test,
} from './helpers.ts'

const TRIP = { destination: 'Lisboa', start: '2026-06-10', end: '2026-06-12' }

const DAYS = [
  {
    heading: 'Día 1',
    activities: [
      { title: 'Castillo de San Jorge', time: '10:00' },
      { title: 'Cena en Alfama', time: '20:30' },
    ],
  },
  {
    heading: 'Día 2',
    activities: [{ title: 'Tranvía 28', time: '09:15' }, { title: 'Museo del Azulejo' }],
  },
  { heading: 'Día 3', activities: [{ title: 'Belém', time: '11:00' }] },
]

/** Adds the activities in an order that is not the expected one, so sorting is what is tested. */
async function planLisbon(page: Page): Promise<string> {
  const id = await createTrip(page, TRIP)
  for (const day of DAYS) {
    for (const activity of [...day.activities].reverse()) {
      await addActivity(page, day.heading, activity)
    }
  }
  return id
}

/** Each day's stops in order; with the stay, its untimed check-in ends day 1 and check-out starts day 3 (D-32). */
async function expectItinerary(page: Page, { withStay = false } = {}): Promise<void> {
  for (const [index, day] of DAYS.entries()) {
    const titles = day.activities.map((activity) => activity.title)
    if (withStay && index === 0) titles.push(`Entrada · ${EXTRAS.stay.name}`)
    if (withStay && index === DAYS.length - 1) titles.unshift(`Salida · ${EXTRAS.stay.name}`)
    const region = page.getByRole('region', { name: new RegExp(`^${day.heading}\\b`) })
    await expect(region.getByRole('heading', { level: 3 })).toHaveText(titles)
  }
}

const EXTRAS = {
  idea: 'Pastéis de Belém',
  stay: { name: 'Hotel Baixa', checkIn: '2026-06-10', checkOut: '2026-06-12' },
  note: 'Seguro de viaje: póliza 0000 (ficticia)',
  contact: { name: 'Anfitrión Rui', phone: '+351 000 000 000' },
  tasks: { done: 'Comprar billetes de tranvía', open: 'Imprimir la reserva del hotel' },
}

/** Phones show one trip section at a time from a bottom tab bar; desktop shows them all. */
async function openSection(page: Page, name: 'Ruta' | 'Ideas' | 'Info'): Promise<void> {
  // The trip loads from the account, so the tab bar only exists once the page has its heading.
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  const tab = page.getByRole('navigation', { name: 'Secciones del viaje' }).getByRole('button', {
    name,
  })
  if (await tab.isVisible()) await tab.click()
}

/** One idea, one stay, one pinned note and one contact, so round trips cover every kind of data. */
async function planExtras(page: Page): Promise<void> {
  await openSection(page, 'Ideas')
  await page.getByRole('button', { name: 'Nueva idea' }).filter({ visible: true }).first().click()
  const name = page.getByRole('textbox', { name: 'Nombre', exact: true })
  await name.fill(EXTRAS.idea)
  await name.press('Enter')
  await expect(page.getByText(EXTRAS.idea).filter({ visible: true }).first()).toBeVisible()
  await name.press('Escape')

  await openSection(page, 'Info')
  await page.getByRole('button', { name: 'Añadir nota' }).click()
  await page.getByLabel('Texto de la nota').fill(EXTRAS.note)
  await page.getByRole('button', { name: 'Guardar nota' }).click()
  await expect(page.getByText(EXTRAS.note)).toBeVisible()
  await page.getByRole('button', { name: 'Añadir contacto' }).click()
  await page.getByRole('textbox', { name: 'Nombre', exact: true }).fill(EXTRAS.contact.name)
  await page.getByLabel('Teléfono').fill(EXTRAS.contact.phone)
  await page.getByRole('button', { name: 'Guardar contacto' }).click()
  await expect(page.getByText(EXTRAS.contact.name, { exact: true }).first()).toBeVisible()

  // One task done and one open; entry order is asserted in expectExtras.
  const taskBox = page.getByRole('textbox', { name: 'Nueva tarea' })
  for (const task of [EXTRAS.tasks.done, EXTRAS.tasks.open]) {
    await taskBox.fill(task)
    await page.getByRole('button', { name: 'Añadir tarea' }).click()
    await expect(page.getByRole('checkbox', { name: task })).toBeVisible()
  }
  // The checkbox follows the saved state, so wait for it instead of expecting an instant change.
  await page.getByRole('checkbox', { name: EXTRAS.tasks.done }).click()
  await expect(page.getByRole('checkbox', { name: EXTRAS.tasks.done })).toBeChecked()

  await openSection(page, 'Ruta')
  await page
    .getByRole('button', { name: 'Añadir estancia' })
    .filter({ visible: true })
    .first()
    .click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Nombre', exact: true }).fill(EXTRAS.stay.name)
  await dialog.getByLabel('Entrada', { exact: true }).fill(EXTRAS.stay.checkIn)
  await dialog.getByLabel('Salida', { exact: true }).fill(EXTRAS.stay.checkOut)
  await dialog.getByRole('button', { name: 'Guardar estancia' }).click()
  // Saving shows the stay's own view in the same dialog.
  await expect(dialog.getByRole('button', { name: 'Editar estancia' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Cerrar' }).click()
  await expect(dialog).toBeHidden()
}

async function expectExtras(page: Page): Promise<void> {
  await openSection(page, 'Ruta')
  await expect(page.getByText(EXTRAS.stay.name).filter({ visible: true }).first()).toBeVisible()
  await openSection(page, 'Ideas')
  await expect(page.getByText(EXTRAS.idea).filter({ visible: true }).first()).toBeVisible()
  await openSection(page, 'Info')
  await expect(page.getByText(EXTRAS.note)).toBeVisible()
  await expect(page.getByText(EXTRAS.contact.name, { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('checkbox', { name: EXTRAS.tasks.done })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: EXTRAS.tasks.open })).not.toBeChecked()
  const list = page.getByRole('region', { name: 'Tareas' }).getByRole('listitem')
  await expect(list).toHaveText([EXTRAS.tasks.done, EXTRAS.tasks.open])
  // The completed task keeps its position and is struck through; the open one is not.
  await expect(page.getByText(EXTRAS.tasks.done, { exact: true })).toHaveCSS(
    'text-decoration-line',
    'line-through',
  )
  await expect(page.getByText(EXTRAS.tasks.open, { exact: true })).toHaveCSS(
    'text-decoration-line',
    'none',
  )
  await openSection(page, 'Ruta')
}

test.beforeEach(async ({ page }) => {
  await fixClock(page)
})

test('first trip: three days with five activities in time order', async ({ page }) => {
  await planLisbon(page)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Lisboa')
  await expectItinerary(page)
})

test('day order: "hacia las 14:00" sits between 12:00 and 16:00', async ({ page }) => {
  await createTrip(page, TRIP)
  await addActivity(page, 'Día 1', { title: 'Cena', time: '16:00' })
  await addActivity(page, 'Día 1', { title: 'Mercado', time: '12:00' })

  await addActivity(page, 'Día 1', { title: 'Paseo' })

  // An untimed stop ends the day until "Hacia las" places it.
  const day = page.getByRole('region', { name: /^Día 1\b/ })
  await expect(day.getByRole('heading', { level: 3 })).toHaveText(['Mercado', 'Cena', 'Paseo'])
  await day.getByRole('button', { name: 'Paseo' }).click()
  await day.getByRole('textbox', { name: /^Hacia las/ }).fill('14:00')
  await day.getByRole('button', { name: 'Guardar cambios' }).click()

  const order = ['Mercado', 'Paseo', 'Cena']
  const stops = day.getByRole('heading', { level: 3 })
  await expect(stops).toHaveText(order)
  await expect(day.getByText('hacia las 14:00')).toBeVisible()

  await page.reload()
  await expect(day.getByRole('heading', { level: 3 })).toHaveText(order)
  await expect(day.getByText('hacia las 14:00')).toBeVisible()
})

test('persistence: activities, ideas, stays and trip info survive a reload', async ({ page }) => {
  const id = await planLisbon(page)
  await planExtras(page)

  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Lisboa')
  await expectItinerary(page, { withStay: true })
  await expectExtras(page)

  await page.goto('/')
  await expect(page.getByRole('heading', { level: 2, name: 'Próximos' })).toBeVisible()
  await expect(page.locator(`a[href="/trips/${id}"]`)).toContainText('Lisboa')
  await page.reload()
  await expect(page.locator(`a[href="/trips/${id}"]`)).toContainText('Lisboa')
})

test('backup: export then import into clean storage reproduces the trip', async ({
  page,
  browser,
}) => {
  const id = await planLisbon(page)
  await planExtras(page)
  const before = await readFile(await exportTrip(page), 'utf8')
  // The file must hold every kind of data, or deep equality below would prove little.
  const [saved] = (JSON.parse(before) as { trips: Record<string, unknown[]>[] }).trips
  expect(saved.activities.length).toBe(6)
  for (const key of ['stays', 'notes', 'contacts', 'checklist'])
    expect(saved[key]).toHaveLength(key === 'checklist' ? 2 : 1)

  // A new context starts with empty storage, as a second device or a cleared browser would.
  // It gets its own new account, so it is a second, empty one.
  const fresh = await browser.newContext(test.info().project.use)
  try {
    await joinAccount(fresh, randomUUID())
    const other = await fresh.newPage()
    await fixClock(other)
    await other.goto('/')
    await expect(
      other.getByRole('heading', { level: 2, name: 'Tu primera ruta empieza aquí' }),
    ).toBeVisible()
    await other.getByLabel('Importar una copia').setInputFiles({
      name: 'lisboa.json',
      mimeType: 'application/json',
      buffer: Buffer.from(before),
    })
    const dialog = other.getByRole('dialog', { name: 'Importar copia' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Importar', exact: true }).click()
    await expect(other.getByRole('status').filter({ hasText: '1 viaje importado' })).toBeVisible()

    await other.locator(`a[href="/trips/${id}"]`).click()
    await expect(other.getByRole('heading', { level: 1 })).toContainText('Lisboa')
    await expectExtras(other)
    const after = await readFile(await exportTrip(other), 'utf8')

    // With no existing trip the import keeps ids, order and timestamps, so nothing is excluded.
    const trips = (text: string) => (JSON.parse(text) as { trips: unknown[] }).trips
    expect(trips(after)).toEqual(trips(before))
  } finally {
    await fresh.close()
  }
})

test('backup: an invalid file is rejected and changes nothing', async ({ page }) => {
  await createTrip(page, TRIP)
  await page.goto('/')
  const card = page.getByRole('link', { name: /Lisboa/ })
  await expect(card).toBeVisible()

  await page.getByLabel('Importar copia', { exact: true }).setInputFiles({
    name: 'roto.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"foo":1}'),
  })

  await expect(page.getByRole('alert')).toContainText(
    'Este archivo no es una copia de Travel Planner.',
  )
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('link', { name: /Lisboa/ })).toHaveCount(1)
  await page.reload()
  await expect(page.getByRole('link', { name: /Lisboa/ })).toHaveCount(1)
})

test('checklist: each trip, dated or not, keeps its own tasks in entry order', async ({ page }) => {
  const dated = await createTrip(page, TRIP)
  const addTasks = async (tasks: string[]) => {
    await openSection(page, 'Info')
    for (const task of tasks) {
      await page.getByRole('textbox', { name: 'Nueva tarea' }).fill(task)
      await page.getByRole('button', { name: 'Añadir tarea' }).click()
      await expect(page.getByRole('checkbox', { name: task })).toBeVisible()
    }
  }
  const expectTasks = async (tasks: string[]) => {
    await openSection(page, 'Info')
    await expect(page.getByRole('region', { name: 'Tareas' }).getByRole('listitem')).toHaveText(
      tasks,
    )
  }
  const datedTasks = ['Renovar el DNI', 'Contratar seguro', 'Hacer la maleta']
  const undatedTasks = ['Mirar vuelos', 'Pedir vacaciones']
  await addTasks(datedTasks)

  const undated = await createTrip(page, { destination: 'Granada' })
  await addTasks(undatedTasks)

  await page.reload()
  await expectTasks(undatedTasks)
  await page.goto(`/trips/${dated}`)
  await expectTasks(datedTasks)
  await page.goto(`/trips/${undated}`)
  await expectTasks(undatedTasks)
})

test('backup: restoring an MVP (v1) backup shows an empty checklist and keeps the trip', async ({
  page,
}) => {
  const id = '6f1c2a4e-8b3d-4c5e-9f70-1a2b3c4d5e6f'
  await page.goto('/')
  await page.getByLabel('Importar una copia').setInputFiles({
    name: 'mvp.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        schemaVersion: 1,
        trips: [
          {
            id,
            destination: 'Sevilla',
            dates: null,
            currency: 'EUR',
            activities: [],
            stays: [],
            notes: [],
            contacts: [
              {
                id: '7a1c2a4e-8b3d-4c5e-9f70-1a2b3c4d5e6f',
                name: EXTRAS.contact.name,
                createdAt: '2026-05-01T10:00:00.000Z',
              },
            ],
            dismissedNights: [],
            createdAt: '2026-05-01T10:00:00.000Z',
            updatedAt: '2026-05-01T10:00:00.000Z',
          },
        ],
      }),
    ),
  })
  const dialog = page.getByRole('dialog', { name: 'Importar copia' })
  await dialog.getByRole('button', { name: 'Importar', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: '1 viaje importado' })).toBeVisible()

  await page.locator(`a[href="/trips/${id}"]`).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Sevilla')
  await openSection(page, 'Info')
  await expect(page.getByText(EXTRAS.contact.name, { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Tareas' })).toBeVisible()
  await expect(page.getByRole('checkbox')).toHaveCount(0)
})
