import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { strings } from '../shared/strings'
import { OfflineNotice } from './OfflineNotice'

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
})
