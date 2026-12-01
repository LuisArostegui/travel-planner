import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSyncStatusStore } from '../persistence'
import { formatCopyTime } from '../shared/format'
import { strings } from '../shared/strings'
import { OfflineNotice } from './OfflineNotice'
import { SyncContext } from './syncContext'

function setOnline(value: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value)
}

describe('OfflineNotice', () => {
  afterEach(() => vi.restoreAllMocks())

  // The live region is always there and only its content changes, so screen readers (VoiceOver
  // included) announce the notice; a region inserted already filled is often not read.
  it('keeps an empty live region while online', () => {
    setOnline(true)
    render(<OfflineNotice />)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('shows the notice when the app starts offline', () => {
    setOnline(false)
    render(<OfflineNotice />)
    expect(screen.getByRole('status')).toHaveTextContent(strings.offline.notice)
  })

  it('appears after an offline event and disappears after online', () => {
    setOnline(true)
    render(<OfflineNotice />)
    act(() => {
      setOnline(false)
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByRole('status')).toHaveTextContent(strings.offline.notice)
    act(() => {
      setOnline(true)
      window.dispatchEvent(new Event('online'))
    })
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('offline with a cached copy names its time', () => {
    setOnline(false)
    const cachedAt = '2026-11-30T09:42:00.000Z'
    const status = createSyncStatusStore({ cachedAt, sessionExpired: false })
    render(
      <SyncContext value={{ status, localImport: null }}>
        <OfflineNotice />
      </SyncContext>,
    )
    expect(screen.getByRole('status')).toHaveTextContent(
      strings.sync.offlineCopy(formatCopyTime(cachedAt)),
    )
  })

  it('a cached copy on screen names its time even while the browser reports online', () => {
    setOnline(true)
    const cachedAt = '2026-11-30T09:42:00.000Z'
    const status = createSyncStatusStore({ cachedAt, sessionExpired: false })
    render(
      <SyncContext value={{ status, localImport: null }}>
        <OfflineNotice />
      </SyncContext>,
    )
    expect(screen.getByRole('status')).toHaveTextContent(
      strings.sync.offlineCopy(formatCopyTime(cachedAt)),
    )
    act(() => {
      status.set({ cachedAt: null })
    })
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })
})
