import { describe, expect, it } from 'vitest'
import { RepositoryError } from '../../persistence'
import { storageProblemCopy, writeFailureText } from './storageCopy'

describe('storageProblemCopy', () => {
  it('chooses problem copy by code', () => {
    expect(storageProblemCopy(new RepositoryError('corrupt-data', 'x'))).toMatchObject({
      title: 'No podemos leer tus viajes guardados',
      canReset: true,
    })
    expect(storageProblemCopy(new RepositoryError('unsupported-version', 'x'))).toMatchObject({
      title: 'Tus viajes son de una versión más nueva',
      canReset: false,
    })
    expect(storageProblemCopy(new RepositoryError('unavailable', 'x'))).toMatchObject({
      title: 'El navegador no deja leer tus viajes',
      canReset: false,
    })
    expect(storageProblemCopy(new Error('x'))).toBeNull()
    expect(storageProblemCopy(new RepositoryError('write-failed', 'x'))).toBeNull()
  })
})

describe('writeFailureText', () => {
  it('builds the write-failure text from what was kept and the cause', () => {
    const kept = 'Tus datos siguen en el formulario.'
    expect(
      writeFailureText(new RepositoryError('write-failed', 'x', { reason: 'quota' }), kept, 'otro'),
    ).toBe(
      'Tus datos siguen en el formulario. El almacenamiento de este navegador está lleno. Libera espacio en este navegador y vuelve a intentarlo.',
    )
    expect(writeFailureText(new RepositoryError('conflict', 'x'), kept, 'otro')).toBe('otro')
    expect(writeFailureText(new RepositoryError('invalid-trip', 'x'), kept, 'otro')).toBe('otro')
    expect(
      writeFailureText(new RepositoryError('write-failed', 'x', { reason: 'quota' }), '', 'otro'),
    ).toMatch(/^El almacenamiento/)
  })
})
