import { describe, expect, it } from 'vitest'
import { describeWriteFailure } from './describeWriteFailure'
import { RepositoryError } from './TripRepository'

describe('describeWriteFailure', () => {
  it('maps each cause to the copy it needs', () => {
    expect(
      describeWriteFailure(new RepositoryError('write-failed', 'm', { reason: 'quota' })),
    ).toBe('full')
    expect(
      describeWriteFailure(new RepositoryError('write-failed', 'm', { reason: 'blocked' })),
    ).toBe('blocked')
    expect(describeWriteFailure(new RepositoryError('write-failed', 'm'))).toBe('blocked')
    expect(describeWriteFailure(new RepositoryError('unavailable', 'm'))).toBe('blocked')
    expect(describeWriteFailure(new RepositoryError('corrupt-data', 'm'))).toBe('unreadable')
    expect(describeWriteFailure(new RepositoryError('unsupported-version', 'm'))).toBe('unreadable')
    expect(describeWriteFailure(new RepositoryError('conflict', 'm', { reason: 'stale' }))).toBe(
      'conflict',
    )
    expect(describeWriteFailure(new RepositoryError('offline', 'x'))).toBe('offline')
    expect(describeWriteFailure(new RepositoryError('session-expired', 'x'))).toBe(
      'session-expired',
    )
    expect(
      describeWriteFailure(new RepositoryError('write-failed', 'x', { reason: 'server' })),
    ).toBe('server')
    expect(
      describeWriteFailure(new RepositoryError('unavailable', 'x', { reason: 'server' })),
    ).toBe('server')
    expect(
      describeWriteFailure(new RepositoryError('write-failed', 'x', { reason: 'outdated' })),
    ).toBe('outdated')
    expect(describeWriteFailure(new RepositoryError('invalid-trip', 'm'))).toBe('other')
    expect(describeWriteFailure(new Error('x'))).toBe('other')
    expect(describeWriteFailure('x')).toBe('other')
  })
})
