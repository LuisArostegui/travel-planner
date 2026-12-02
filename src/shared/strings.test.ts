import { describe, expect, it } from 'vitest'
import { strings } from './strings'

describe('edit warnings', () => {
  it('agree in number', () => {
    const { movedOnDay, movedAll, keepData } = strings.editTrip
    expect(movedOnDay(1, '16 mar')).toBe('1 actividad del 16 mar pasará a Ideas.')
    expect(movedOnDay(2, '12 mar')).toBe('2 actividades del 12 mar pasarán a Ideas.')
    expect(movedAll(9)).toBe('Las 9 actividades pasarán a Ideas.')
    expect(movedAll(1)).toBe('La actividad pasará a Ideas.')
    expect(keepData(1)).toBe('Conserva todos sus datos.')
    expect(keepData(2)).toBe('Conservan todos sus datos.')
  })
})

describe('stay errors', () => {
  it('agree in number', () => {
    const { staysOutside, staysNeedDates } = strings.editTrip
    const list = '«Apartamento Belém» (15–16 mar)'
    expect(staysOutside(list, 1, '12', '16 de marzo')).toBe(
      '«Apartamento Belém» (15–16 mar) queda fuera de las nuevas fechas. Ajústala o bórrala en el viaje, o elige unas fechas que incluyan del 12 al 16 de marzo.',
    )
    expect(staysOutside(list, 2, '12', '16 de marzo')).toContain(' quedan fuera ')
    expect(staysNeedDates(2)).toBe(
      'Este viaje tiene 2 estancias y necesitan fechas. Bórralas en el viaje o mantén unas fechas que las incluyan.',
    )
    expect(staysNeedDates(1)).toBe(
      'Este viaje tiene 1 estancia y necesita fechas. Bórrala en el viaje o mantén unas fechas que la incluyan.',
    )
  })
})

function flatten(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).flatMap(flatten)
  }
  return []
}

describe('storage copy', () => {
  it('never mentions backups or exports', () => {
    const storageValues = flatten(strings.storage)
    expect(storageValues.length).toBeGreaterThan(0)
    for (const text of storageValues) {
      expect(text).not.toMatch(/copia|export|descarg|archivo/i)
    }
  })

  it('write-failure bodies are full sentences', () => {
    for (const text of Object.values(strings.storage.writeFailure)) {
      expect(text.endsWith('.')).toBe(true)
      expect(text.charAt(0)).toBe(text.charAt(0).toUpperCase())
      expect(text.charAt(0)).not.toBe(text.charAt(0).toLowerCase())
    }
  })
})

describe('conflict copy', () => {
  it('no conflict text names only another tab', () => {
    for (const text of flatten(strings)) {
      if (text === strings.newTab) continue
      expect(text).not.toContain('otra pestaña')
    }
  })
})

describe('import counts', () => {
  it('agree in number', () => {
    const { notice, done } = strings.sync.import
    expect(notice(1)).toBe('1 viaje guardado solo en este dispositivo')
    expect(notice(3)).toBe('3 viajes guardados solo en este dispositivo')
    expect(done(1)).toBe('1 viaje añadido a tu cuenta')
    expect(done(2)).toBe('2 viajes añadidos a tu cuenta')
  })
})

describe('approximate time copy', () => {
  const end = 'Sin hora ni «hacia las» va al final del día.'
  it('words the time on the route and the help texts', () => {
    expect(strings.trip.approxAt('14:00')).toBe('hacia las 14:00')
    expect(strings.activity.timeHelp.endsWith(end)).toBe(true)
    expect(strings.ideas.timeHelp.endsWith(end)).toBe(true)
    expect(strings.activity.approxTimeLabel).toBe('Hacia las')
    expect(strings.activity.errors.timeAndApprox).toBe(
      'Elige una hora fija o «hacia las», no las dos.',
    )
  })
})
