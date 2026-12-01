import { act, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createSyncStatusStore } from '../persistence'
import { strings } from '../shared/strings'
import { SessionExpiredNotice } from './SessionExpiredNotice'
import { SyncContext } from './syncContext'

describe('SessionExpiredNotice', () => {
  it('appears when the session expires and links to /sign-in', () => {
    const status = createSyncStatusStore()
    render(
      <SyncContext value={{ status, localImport: null }}>
        <SessionExpiredNotice />
      </SyncContext>,
    )
    // The live region is mounted and empty first, so the change is announced.
    expect(screen.getByRole('status')).toBeEmptyDOMElement()

    act(() => {
      status.set({ sessionExpired: true })
    })

    expect(screen.getByRole('status')).toHaveTextContent(strings.sync.sessionExpired)
    expect(screen.getByRole('link', { name: strings.update.signIn })).toHaveAttribute(
      'href',
      '/sign-in',
    )
  })
})
